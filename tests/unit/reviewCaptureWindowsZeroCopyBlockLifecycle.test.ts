import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const projectPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-windows-zero-copy-ring',
  'ReviewCaptureWindowsZeroCopyRing.csproj'
);
const assemblyPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-windows-zero-copy-ring',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureWindowsZeroCopyRing.dll'
);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function toWindowsPath(linuxPath: string) {
  const result = spawnSync('wslpath', ['-w', linuxPath], {
    encoding: 'utf8',
    shell: false
  });

  expect(result.status, result.stderr || result.stdout).toBe(0);
  return String(result.stdout).trim();
}

function runPowerShell(command: string) {
  return spawnSync('powershell.exe', ['-NoProfile', '-Command', command], {
    cwd: '/mnt/c',
    encoding: 'utf8',
    shell: false
  });
}

function quotePowerShell(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

function runScenarioProof(
  scenarioId: string,
  attemptId: string,
  packetCount = 15
) {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), `mprr-${scenarioId}-`));
  const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
  const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
  const outputDirectory = path.join(tempRoot, 'output');

  writeJson(surfaceMetadataPath, {
    schemaVersion: 'mprr-self-test-surface-v1',
    surfaceId: 'mprr-windows-primary-monitor-self-test'
  });
  writeJson(groundTruthLedgerPath, {
    schemaVersion: 'mprr-self-test-ground-truth-ledger-v1'
  });

  const build = spawnSync('dotnet', ['build', projectPath, '-nologo'], {
    cwd: tempRoot,
    encoding: 'utf8',
    shell: false
  });
  expect(build.status, build.stderr || build.stdout).toBe(0);
  expect(fs.existsSync(assemblyPath)).toBe(true);

  const command = `& dotnet ${[
    quotePowerShell(toWindowsPath(assemblyPath)),
    quotePowerShell('--surface-metadata-path'),
    quotePowerShell(toWindowsPath(surfaceMetadataPath)),
    quotePowerShell('--ground-truth-ledger-path'),
    quotePowerShell(toWindowsPath(groundTruthLedgerPath)),
    quotePowerShell('--output-dir'),
    quotePowerShell(toWindowsPath(outputDirectory)),
    quotePowerShell('--attempt-id'),
    quotePowerShell(attemptId),
    quotePowerShell('--scenario'),
    quotePowerShell(scenarioId),
    quotePowerShell('--block-duration-milliseconds'),
    quotePowerShell('120'),
    quotePowerShell('--packet-count'),
    quotePowerShell(String(packetCount))
  ].join(' ')}`;

  const result = runPowerShell(command);
  expect(result.status, result.stderr || result.stdout).toBe(0);

  return {
    summary: JSON.parse(result.stdout) as Record<string, unknown>,
    receipt: readJson(path.join(outputDirectory, 'windows-zero-copy-short-ring-receipt.json')),
    blockClockSummary: readJson(path.join(outputDirectory, 'control', 'block-clock-summary.json')),
    blockJournalEntries: fs
      .readFileSync(path.join(outputDirectory, 'control', 'block-journal.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
  };
}

describe('ReviewCaptureWindowsZeroCopyRing lifecycle scenarios', () => {
  it('retains steady-state rollover, reclaim eligibility, and current-plus-next persistence', () => {
    const proof = runScenarioProof(
      'steady-state-current-plus-next',
      'mprr-windows-zero-copy-steady-state-smoke'
    );

    expect(proof.summary).toMatchObject({
      AttemptId: 'mprr-windows-zero-copy-steady-state-smoke',
      AuthoritativeOutcome: 'authoritative',
      ScenarioId: 'steady-state-current-plus-next',
      SteadyStateReached: true,
      RolloverCount: 4,
      BoundaryTriggerPlacementObserved: false,
      BlockClockSummaryPath: 'control/block-clock-summary.json'
    });
    expect(proof.summary.BlockArtifactPaths).toEqual([
      'short-packet/blocks/block-000002-00000000000002400000-short.bin',
      'short-packet/blocks/block-000003-00000000000003600000-short.bin'
    ]);

    expect(proof.blockClockSummary).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-block-clock-summary-v1',
      AttemptId: 'mprr-windows-zero-copy-steady-state-smoke',
      ScenarioId: 'steady-state-current-plus-next',
      TriggerPacketIndex: 7,
      TriggerBlockId: 2,
      BoundaryTriggerPlacementObserved: false,
      SteadyStateReached: true,
      SteadyStateReachedAtBlockId: 2,
      RolloverCount: 4,
      TotalBlocksStarted: 5,
      LiveBlockHighWatermark: 4,
      ReclaimEligibleBlockIds: [0, 1],
      ReclaimedBlockIds: [0, 1],
      ResolvedEventWindowBlockIds: [2, 3]
    });

    expect(proof.receipt).toMatchObject({
      ScenarioId: 'steady-state-current-plus-next',
      AuthoritativeOutcome: 'authoritative',
      SteadyStateReached: true,
      SteadyStateReachedAtBlockId: 2,
      BoundaryTriggerPlacementObserved: false,
      RolloverCount: 4,
      BlockClockSummaryPath: 'control/block-clock-summary.json'
    });
    expect(proof.receipt.BlockSummaries).toMatchObject([
      { BlockId: 0, State: 'reclaimed', PersistDisposition: 'reclaimed' },
      { BlockId: 1, State: 'reclaimed', PersistDisposition: 'reclaimed' },
      { BlockId: 2, State: 'persisted', PersistDisposition: 'persisted' },
      { BlockId: 3, State: 'persisted', PersistDisposition: 'persisted' },
      { BlockId: 4, State: 'sealed-unpinned' }
    ]);
    expect(proof.receipt.EventWindowSummaries).toMatchObject([
      {
        CurrentBlockId: 2,
        ReservedNextBlockId: 3,
        ResolvedBlockIds: [2, 3]
      }
    ]);

    expect(
      proof.blockJournalEntries
        .filter((entry) => entry.EntryKind === 'block-reclaimed')
        .map((entry) => entry.BlockId)
    ).toEqual([0, 1]);
    expect(
      proof.blockJournalEntries
        .filter((entry) => entry.EntryKind === 'block-persisted')
        .map((entry) => entry.BlockId)
    ).toEqual([2, 3]);
  });

  it('retains one boundary-crossing trigger placement near rollover while persisting current-plus-next', () => {
    const proof = runScenarioProof(
      'boundary-crossing-current-plus-next',
      'mprr-windows-zero-copy-boundary-smoke'
    );

    expect(proof.summary).toMatchObject({
      AttemptId: 'mprr-windows-zero-copy-boundary-smoke',
      AuthoritativeOutcome: 'authoritative',
      ScenarioId: 'boundary-crossing-current-plus-next',
      SteadyStateReached: true,
      RolloverCount: 4,
      BoundaryTriggerPlacementObserved: true,
      BlockClockSummaryPath: 'control/block-clock-summary.json'
    });
    expect(proof.summary.BlockArtifactPaths).toEqual([
      'short-packet/blocks/block-000002-00000000000002400000-short.bin',
      'short-packet/blocks/block-000003-00000000000003600000-short.bin'
    ]);

    expect(proof.blockClockSummary).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-block-clock-summary-v1',
      AttemptId: 'mprr-windows-zero-copy-boundary-smoke',
      ScenarioId: 'boundary-crossing-current-plus-next',
      TriggerPacketIndex: 8,
      TriggerBlockId: 2,
      TriggerTicksIntoBlock: 800000,
      TriggerTicksUntilBoundary: 400000,
      BoundaryTriggerPlacementObserved: true,
      SteadyStateReached: true,
      SteadyStateReachedAtBlockId: 2,
      RolloverCount: 4,
      TotalBlocksStarted: 5,
      LiveBlockHighWatermark: 4,
      ReclaimEligibleBlockIds: [0, 1],
      ReclaimedBlockIds: [0, 1],
      ResolvedEventWindowBlockIds: [2, 3]
    });

    expect(proof.receipt).toMatchObject({
      ScenarioId: 'boundary-crossing-current-plus-next',
      AuthoritativeOutcome: 'authoritative',
      SteadyStateReached: true,
      SteadyStateReachedAtBlockId: 2,
      BoundaryTriggerPlacementObserved: true,
      RolloverCount: 4,
      BlockClockSummaryPath: 'control/block-clock-summary.json'
    });
    expect(proof.receipt.BlockSummaries).toMatchObject([
      { BlockId: 0, State: 'reclaimed', PersistDisposition: 'reclaimed' },
      { BlockId: 1, State: 'reclaimed', PersistDisposition: 'reclaimed' },
      { BlockId: 2, State: 'persisted', PersistDisposition: 'persisted' },
      { BlockId: 3, State: 'persisted', PersistDisposition: 'persisted' },
      { BlockId: 4, State: 'sealed-unpinned' }
    ]);
    expect(proof.receipt.EventWindowSummaries).toMatchObject([
      {
        CurrentBlockId: 2,
        ReservedNextBlockId: 3,
        ResolvedBlockIds: [2, 3]
      }
    ]);
  });
});
