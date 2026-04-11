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

function countKinds(entries: Array<Record<string, unknown>>) {
  return entries.reduce<Record<string, number>>((counts, entry) => {
    const kind = String(entry.EntryKind);
    counts[kind] = (counts[kind] ?? 0) + 1;
    return counts;
  }, {});
}

describe('ReviewCaptureWindowsZeroCopyRing dotnet project', () => {
  it('retains one authoritative Windows-hosted short-packet zero-copy ring proof', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-short-ring-'));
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
      quotePowerShell('mprr-windows-zero-copy-short-ring-smoke'),
      quotePowerShell('--block-duration-milliseconds'),
      quotePowerShell('120')
    ].join(' ')}`;

    const result = runPowerShell(command);
    expect(result.status, result.stderr || result.stdout).toBe(0);
    const summary = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(summary).toMatchObject({
      AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      AuthoritativeOutcome: 'authoritative',
      ScenarioId: 'warmup-current-plus-next',
      StreamId: 'short-packet',
      Topology: 'SPSC',
      MappingMode: 'pagefile-backed-placeholder-double-map',
      WrapObserved: true,
      ProducerWaitObserved: true,
      ConsumerWaitObserved: true,
      SteadyStateReached: true,
      RolloverCount: 3,
      BoundaryTriggerPlacementObserved: false,
      ConfigPath: 'ring-buffer-config.json',
      BlockClockSummaryPath: 'control/block-clock-summary.json',
      BlockJournalPath: 'control/block-journal.jsonl',
      EventWindowJournalPath: 'control/event-window-journal.jsonl',
      PersistenceJournalPath: 'control/persistence-journal.jsonl',
      ActionLogPath: 'control/action-log.jsonl',
      PersistedRangeIndexPath: 'control/persisted-range-index.json',
      RecoveryClassificationPath: 'control/recovery-classification.json',
      SourceShortPacketPath: 'short-packet/source-short.tdms',
      DualPacketBridgeSummary: {
        AuthoritativeOutcome: 'authoritative',
        SharedBlockClock: true,
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketPath: 'short.tdms',
        LongPacketPath: 'long.tdms',
        SharedPersistedBlockIds: [0, 1]
      }
    });
    expect(summary.BlockArtifactPaths).toEqual([
      'short-packet/blocks/block-000000-00000000000000000000-short.bin',
      'short-packet/blocks/block-000001-00000000000001200000-short.bin'
    ]);

    const receiptPath = path.join(outputDirectory, 'windows-zero-copy-short-ring-receipt.json');
    const configPath = path.join(outputDirectory, 'ring-buffer-config.json');
    const blockClockSummaryPath = path.join(outputDirectory, 'control', 'block-clock-summary.json');
    const blockJournalPath = path.join(outputDirectory, 'control', 'block-journal.jsonl');
    const eventWindowJournalPath = path.join(outputDirectory, 'control', 'event-window-journal.jsonl');
    const persistenceJournalPath = path.join(outputDirectory, 'control', 'persistence-journal.jsonl');
    const actionLogPath = path.join(outputDirectory, 'control', 'action-log.jsonl');
    const persistedRangeIndexPath = path.join(outputDirectory, 'control', 'persisted-range-index.json');
    const recoveryClassificationPath = path.join(outputDirectory, 'control', 'recovery-classification.json');
    const sourceShortPacketPath = path.join(outputDirectory, 'short-packet', 'source-short.tdms');
    const blockZeroPath = path.join(
      outputDirectory,
      'short-packet',
      'blocks',
      'block-000000-00000000000000000000-short.bin'
    );
    const blockOnePath = path.join(
      outputDirectory,
      'short-packet',
      'blocks',
      'block-000001-00000000000001200000-short.bin'
    );

    for (const filePath of [
      receiptPath,
      configPath,
      blockClockSummaryPath,
      blockJournalPath,
      eventWindowJournalPath,
      persistenceJournalPath,
      actionLogPath,
      persistedRangeIndexPath,
      recoveryClassificationPath,
      sourceShortPacketPath,
      blockZeroPath,
      blockOnePath
    ]) {
      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(0);
    }

    const receipt = readJson(receiptPath);
    const config = readJson(configPath);
    const blockClockSummary = readJson(blockClockSummaryPath);
    const persistedRangeIndex = readJson(persistedRangeIndexPath);
    const recoveryClassification = readJson(recoveryClassificationPath);
    const blockJournalEntries = fs
      .readFileSync(blockJournalPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const eventWindowJournalEntries = fs
      .readFileSync(eventWindowJournalPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    const persistenceJournalEntries = fs
      .readFileSync(persistenceJournalPath, 'utf8')
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>);

    expect(config).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-ring-config-v1',
      AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      ScenarioId: 'warmup-current-plus-next',
      GoverningDefaultBlockDurationMilliseconds: 45000,
      ConfiguredBlockDurationMilliseconds: 120,
      ConfiguredCapacityBytes: 58000,
      AlignedCapacityBytes: 65536,
      AllocationGranularityBytes: 65536,
      Topology: 'SPSC',
      StreamId: 'short-packet',
      MappingMode: 'pagefile-backed-placeholder-double-map',
      WaitPrimitive: 'WaitOnAddress',
      ExportBoundary: 'beneath-current-dual-packet-path'
    });

    expect(receipt).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-short-ring-proof-v1',
      AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      ScenarioId: 'warmup-current-plus-next',
      StreamId: 'short-packet',
      PacketSchemaId: '2.0',
      Topology: 'SPSC',
      MappingMode: 'pagefile-backed-placeholder-double-map',
      AliasCheckPassed: true,
      WrapObserved: true,
      ProducerWaitObserved: true,
      ConsumerWaitObserved: true,
      SteadyStateReached: true,
      SteadyStateReachedAtBlockId: 2,
      BoundaryTriggerPlacementObserved: false,
      RolloverCount: 3,
      CurrentPlusNextPinApplied: true,
      RecoveryFixtureMode: 'none',
      AuthoritativeOutcome: 'authoritative',
      ConfigPath: 'ring-buffer-config.json',
      BlockClockSummaryPath: 'control/block-clock-summary.json',
      BlockJournalPath: 'control/block-journal.jsonl',
      EventWindowJournalPath: 'control/event-window-journal.jsonl',
      PersistenceJournalPath: 'control/persistence-journal.jsonl',
      ActionLogPath: 'control/action-log.jsonl',
      PersistedRangeIndexPath: 'control/persisted-range-index.json',
      RecoveryClassificationPath: 'control/recovery-classification.json',
      SourceShortPacketPath: 'short-packet/source-short.tdms',
      ReceiptPath: 'windows-zero-copy-short-ring-receipt.json',
      RecoveryClassificationSummary: {
        AuthoritativeOutcome: 'authoritative',
        CompleteArtifactCount: 2,
        IncompleteArtifactCount: 0,
        OrphanedArtifactCount: 0,
        MissingCommittedArtifactCount: 0
      },
      DualPacketBridgeSummary: {
        AuthoritativeOutcome: 'authoritative',
        SharedBlockClock: true,
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketPath: 'short.tdms',
        LongPacketPath: 'long.tdms',
        SharedPersistedBlockIds: [0, 1]
      }
    });
    expect(receipt.BlockArtifactPaths).toEqual([
      'short-packet/blocks/block-000000-00000000000000000000-short.bin',
      'short-packet/blocks/block-000001-00000000000001200000-short.bin'
    ]);
    expect(blockClockSummary).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-block-clock-summary-v1',
      AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      ScenarioId: 'warmup-current-plus-next',
      TriggerPacketIndex: 1,
      TriggerBlockId: 0,
      BoundaryTriggerPlacementObserved: false,
      SteadyStateReached: true,
      SteadyStateReachedAtBlockId: 2,
      RolloverCount: 3,
      TotalBlocksStarted: 4,
      LiveBlockHighWatermark: 4,
      ReclaimEligibleBlockIds: [0],
      ReclaimedBlockIds: [0],
      ResolvedEventWindowBlockIds: [0, 1]
    });

    expect(receipt.BlockSummaries).toMatchObject([
      {
        BlockId: 0,
        State: 'reclaimed',
        PersistDisposition: 'reclaimed',
        RelativeBlockPath: 'short-packet/blocks/block-000000-00000000000000000000-short.bin',
        PayloadVerifiedAgainstSource: true
      },
      {
        BlockId: 1,
        State: 'persisted',
        PersistDisposition: 'persisted',
        RelativeBlockPath: 'short-packet/blocks/block-000001-00000000000001200000-short.bin',
        PayloadVerifiedAgainstSource: true
      },
      {
        BlockId: 2,
        State: 'sealed-unpinned'
      },
      {
        BlockId: 3,
        State: 'sealed-unpinned'
      }
    ]);
    expect(receipt.EventWindowSummaries).toMatchObject([
      {
        EventWindowId: 'synthetic-event-window-001',
        EventSource: 'synthetic-proof',
        PersistSetId: 'persist-set-000000-000001',
        CurrentBlockId: 0,
        ReservedNextBlockId: 1,
        TriggerPacketSequence: 2,
        ResolvedBlockIds: [0, 1]
      }
    ]);

    expect(persistedRangeIndex).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-persisted-range-index-v1',
      AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      ActionLogPath: 'control/action-log.jsonl',
      EventWindows: [
        {
          EventWindowId: 'synthetic-event-window-001',
          EventSource: 'synthetic-proof',
          PersistSetId: 'persist-set-000000-000001',
          CurrentBlockId: 0,
          ReservedNextBlockId: 1,
          TriggerPacketSequence: 2,
          PersistedBlocks: [
            {
              BlockId: 0,
              RelativeBlockPath: 'short-packet/blocks/block-000000-00000000000000000000-short.bin',
              PayloadVerifiedAgainstSource: true
            },
            {
              BlockId: 1,
              RelativeBlockPath: 'short-packet/blocks/block-000001-00000000000001200000-short.bin',
              PayloadVerifiedAgainstSource: true
            }
          ]
        }
      ]
    });

    expect(recoveryClassification).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-recovery-classification-v1',
      AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      RecoveryFixtureMode: 'none',
      ArtifactDirectory: 'short-packet/blocks',
      PersistenceJournalPath: 'control/persistence-journal.jsonl',
      BlockJournalPath: 'control/block-journal.jsonl',
      AuthoritativeOutcome: 'authoritative',
      CompleteArtifactCount: 2,
      IncompleteArtifactCount: 0,
      OrphanedArtifactCount: 0,
      MissingCommittedArtifactPaths: []
    });
    expect(recoveryClassification.Artifacts).toMatchObject([
      {
        RelativePath: 'short-packet/blocks/block-000000-00000000000000000000-short.bin',
        FileKind: 'final',
        Classification: 'complete',
        JournalPromotedFinalObserved: true,
        BlockPersistedObserved: true,
        CompletionMarkerValid: true
      },
      {
        RelativePath: 'short-packet/blocks/block-000001-00000000000001200000-short.bin',
        FileKind: 'final',
        Classification: 'complete',
        JournalPromotedFinalObserved: true,
        BlockPersistedObserved: true,
        CompletionMarkerValid: true
      }
    ]);

    expect(countKinds(blockJournalEntries)).toEqual({
      'block-started': 4,
      'block-sealed': 4,
      'block-persisted': 2,
      'block-reclaimed': 1
    });
    expect(countKinds(persistenceJournalEntries)).toEqual({
      'persist-begin': 2,
      'partial-written': 2,
      'promoted-final': 2
    });
    expect(persistenceJournalEntries.map((entry) => entry.EntrySource)).toEqual([
      'runtime',
      'runtime',
      'runtime',
      'runtime',
      'runtime',
      'runtime'
    ]);
    expect(blockJournalEntries.some((entry) => entry.BlockId === 0 && entry.EntryKind === 'block-reclaimed')).toBe(
      true
    );
    expect(
      blockJournalEntries.filter((entry) => entry.EntryKind === 'block-persisted').map((entry) => entry.BlockId)
    ).toEqual(expect.arrayContaining([0, 1]));
    expect(eventWindowJournalEntries.map((entry) => entry.EntryKind)).toEqual([
      'event-window-created',
      'current-block-pinned',
      'next-block-reserved',
      'reserved-next-attached'
    ]);

    const blockZeroBytes = fs.readFileSync(blockZeroPath);
    const blockOneBytes = fs.readFileSync(blockOnePath);
    for (const blockBytes of [blockZeroBytes, blockOneBytes]) {
      expect(blockBytes.subarray(0, 8).toString('ascii')).toBe('MPRRBLK1');
      expect(blockBytes.subarray(blockBytes.length - 24, blockBytes.length - 16).toString('ascii')).toBe(
        'MPRRBEND'
      );
    }
  });
});
