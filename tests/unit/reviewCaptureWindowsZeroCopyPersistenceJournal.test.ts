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

function countKinds(entries: Array<Record<string, unknown>>) {
  return entries.reduce<Record<string, number>>((counts, entry) => {
    const kind = String(entry.EntryKind);
    counts[kind] = (counts[kind] ?? 0) + 1;
    return counts;
  }, {});
}

describe('ReviewCaptureWindowsZeroCopyRing persistence journal', () => {
  it('classifies complete, incomplete, and orphaned artifacts from the staged persistence journal', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-persistence-journal-'));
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
        'mprr-windows-zero-copy-persistence-journal-harness',
        '--scenario',
        'warmup-current-plus-next',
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
      quotePowerShell('mprr-windows-zero-copy-persistence-journal-smoke'),
      quotePowerShell('--recovery-fixture-mode'),
      quotePowerShell('mixed')
    ].join(' ')}`;

    const result = runPowerShell(command);
    expect(result.status, result.stderr || result.stdout).toBe(0);

    const receipt = readJson(path.join(outputDirectory, 'windows-zero-copy-short-ring-receipt.json'));
    const recoveryClassification = readJson(path.join(outputDirectory, 'control', 'recovery-classification.json'));
    const persistenceJournalEntries = fs
      .readFileSync(path.join(outputDirectory, 'control', 'persistence-journal.jsonl'), 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    expect(receipt).toMatchObject({
      AttemptId: 'mprr-windows-zero-copy-persistence-journal-smoke',
      RecoveryFixtureMode: 'mixed',
      RecoveryClassificationSummary: {
        AuthoritativeOutcome: 'authoritative',
        CompleteArtifactCount: 2,
        IncompleteArtifactCount: 1,
        OrphanedArtifactCount: 1,
        MissingCommittedArtifactCount: 0
      }
    });

    expect(recoveryClassification).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-recovery-classification-v1',
      AttemptId: 'mprr-windows-zero-copy-persistence-journal-smoke',
      RecoveryFixtureMode: 'mixed',
      AuthoritativeOutcome: 'authoritative',
      CompleteArtifactCount: 2,
      IncompleteArtifactCount: 1,
      OrphanedArtifactCount: 1,
      MissingCommittedArtifactPaths: []
    });

    const artifacts = recoveryClassification.Artifacts as Array<Record<string, unknown>>;
    expect(artifacts).toHaveLength(4);
    expect(
      artifacts.filter((artifact) => artifact.Classification === 'complete').map((artifact) => artifact.FileKind)
    ).toEqual(['final', 'final']);
    expect(
      artifacts.find(
        (artifact) => artifact.Classification === 'incomplete' && artifact.FileKind === 'partial'
      )
    ).toMatchObject({
      CompletionMarkerValid: false,
      JournalPromotedFinalObserved: false,
      BlockPersistedObserved: false
    });
    expect(
      artifacts.find((artifact) => artifact.Classification === 'orphaned' && artifact.FileKind === 'final')
    ).toMatchObject({
      CompletionMarkerValid: true,
      JournalPromotedFinalObserved: false,
      BlockPersistedObserved: false
    });

    expect(countKinds(persistenceJournalEntries)).toEqual({
      'persist-begin': 4,
      'partial-written': 3,
      'promoted-final': 2
    });
    expect(
      persistenceJournalEntries.filter((entry) => entry.EntrySource === 'recovery-fixture').map((entry) => entry.EntryKind)
    ).toEqual(['persist-begin', 'partial-written', 'persist-begin']);

    const blockArtifactFiles = fs
      .readdirSync(path.join(outputDirectory, 'short-packet', 'blocks'))
      .sort((left, right) => left.localeCompare(right));
    expect(blockArtifactFiles.filter((name) => name.endsWith('.bin'))).toHaveLength(3);
    expect(blockArtifactFiles.filter((name) => name.endsWith('.partial'))).toHaveLength(1);
  });
});
