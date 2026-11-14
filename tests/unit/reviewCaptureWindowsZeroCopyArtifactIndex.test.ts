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
const generatorScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js'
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

describe('ReviewCaptureWindowsZeroCopyRing replay artifact index', () => {
  it('retains one action log and persisted-range index that map governed events back to exported dual-packet artifacts', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-artifact-index-'));
    const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
    const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
    const harnessOutputDirectory = path.join(tempRoot, 'packet-harness');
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

    const generator = spawnSync(
      'node',
      [
        generatorScriptPath,
        '--output-dir',
        harnessOutputDirectory,
        '--attempt-id',
        'mprr-windows-zero-copy-artifact-index-harness',
        '--scenario',
        'steady-state-current-plus-next',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );
    expect(generator.status, generator.stderr || generator.stdout).toBe(0);
    const generatorReceiptSet = JSON.parse(generator.stdout) as Record<string, unknown>;
    const scenarioResult = (generatorReceiptSet.scenarioResults as Array<Record<string, unknown>>)[0];
    const packetHarnessManifestPath = path.join(
      String(scenarioResult.outputDirectory),
      String(scenarioResult.manifestPath)
    );

    const command = `& dotnet ${[
      quotePowerShell(toWindowsPath(assemblyPath)),
      quotePowerShell('--surface-metadata-path'),
      quotePowerShell(toWindowsPath(surfaceMetadataPath)),
      quotePowerShell('--ground-truth-ledger-path'),
      quotePowerShell(toWindowsPath(groundTruthLedgerPath)),
      quotePowerShell('--packet-harness-manifest-path'),
      quotePowerShell(toWindowsPath(packetHarnessManifestPath)),
      quotePowerShell('--output-dir'),
      quotePowerShell(toWindowsPath(outputDirectory)),
      quotePowerShell('--attempt-id'),
      quotePowerShell('mprr-windows-zero-copy-artifact-index-smoke')
    ].join(' ')}`;

    const result = runPowerShell(command);
    expect(result.status, result.stderr || result.stdout).toBe(0);

    const actionLogPath = path.join(outputDirectory, 'control', 'action-log.jsonl');
    const persistedRangeIndexPath = path.join(outputDirectory, 'control', 'persisted-range-index.json');
    expect(fs.existsSync(actionLogPath)).toBe(true);
    expect(fs.existsSync(persistedRangeIndexPath)).toBe(true);

    const actionLogEntries = fs
      .readFileSync(actionLogPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const persistedRangeIndex = readJson(persistedRangeIndexPath);

    expect(actionLogEntries).toHaveLength(1);
    expect(actionLogEntries[0]).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-action-log-v1',
      ActionId: 'action-0001',
      EventWindowId: 'synthetic-event-window-001',
      EventSource: 'synthetic-proof',
      ActionKind: 'synthetic-current-plus-next-trigger',
      PersistSetId: 'persist-set-000002-000003',
      CurrentBlockId: 2,
      ReservedNextBlockId: 3,
      TriggerPacketSequence: 6,
      ResolvedBlockIds: [2, 3],
      FrameIds: [1, 2, 3, 4],
      PayloadDescriptorIds: [5000, 5001, 5002, 5003],
      ManifestPath: 'dual-packet-manifest.json',
      CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
      ShortPacketPath: 'short.tdms',
      LongPacketPath: 'long.tdms',
      ShortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
      BridgeReceiptPath: 'dual-packet-bridge-receipt.json',
      PrimaryAnalysisSurface: 'short-packet',
      AuthoritativeOutcome: 'authoritative'
    });

    expect(persistedRangeIndex).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-persisted-range-index-v1',
      AttemptId: 'mprr-windows-zero-copy-artifact-index-smoke',
      ActionLogPath: 'control/action-log.jsonl',
      ActionLogEntryCount: 1,
      ExportedArtifacts: {
        ShortPacketPath: 'short.tdms',
        LongPacketPath: 'long.tdms',
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
        BridgeReceiptPath: 'dual-packet-bridge-receipt.json',
        PrimaryAnalysisSurface: 'short-packet'
      },
      EventWindows: [
        {
          EventWindowId: 'synthetic-event-window-001',
          EventSource: 'synthetic-proof',
          PersistSetId: 'persist-set-000002-000003',
          CurrentBlockId: 2,
          ReservedNextBlockId: 3,
          TriggerPacketSequence: 6,
          ResolvedBlockIds: [2, 3],
          ActionIds: ['action-0001'],
          PersistedBlocks: expect.any(Array),
          ExportedFrames: [
            {
              FrameId: 1,
              BlockId: 2,
              PayloadDescriptorId: 5000,
              CorrelationOutcome: 'authoritative',
              DriftClass: 'none'
            },
            {
              FrameId: 2,
              BlockId: 2,
              PayloadDescriptorId: 5001,
              CorrelationOutcome: 'authoritative',
              DriftClass: 'none'
            },
            {
              FrameId: 3,
              BlockId: 3,
              PayloadDescriptorId: 5002,
              CorrelationOutcome: 'authoritative',
              DriftClass: 'none'
            },
            {
              FrameId: 4,
              BlockId: 3,
              PayloadDescriptorId: 5003,
              CorrelationOutcome: 'authoritative',
              DriftClass: 'none'
            }
          ]
        }
      ]
    });
    const persistedBlocks = (
      (persistedRangeIndex.EventWindows as Array<Record<string, unknown>>)[0].PersistedBlocks as Array<Record<string, unknown>>
    );
    expect(persistedBlocks.map((entry) => entry.BlockId)).toEqual([2, 3]);
    expect(persistedBlocks.every((entry) => entry.PersistedAcrossBothStreams === true)).toBe(true);

    const eventWindow = (persistedRangeIndex.EventWindows as Array<Record<string, unknown>>)[0];
    const persistedBlocksFromEventWindow = eventWindow.PersistedBlocks as Array<Record<string, unknown>>;
    for (const block of persistedBlocksFromEventWindow) {
      expect(fs.existsSync(path.join(outputDirectory, String(block.ShortPacketRelativeBlockPath)))).toBe(true);
      expect(fs.existsSync(path.join(outputDirectory, String(block.LongPacketRelativeBlockPath)))).toBe(true);
    }
  });
});
