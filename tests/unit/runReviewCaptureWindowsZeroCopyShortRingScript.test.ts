import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsZeroCopyShortRing.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  defaultGroundTruthLedgerPath: string;
  defaultMetadataPath: string;
  defaultOutputRoot: string;
  ensureSurfaceArtifacts: (
    parsed: {
      surfaceMetadataPath: string;
      groundTruthLedgerPath: string;
    },
    deps?: {
      existsImpl?: (filePath: string) => boolean;
      spawnImpl?: typeof vi.fn;
    }
  ) => { launchedSurface: boolean };
  main: (
    argv?: string[],
    deps?: {
      parseArgsImpl?: {
        helpRequested: boolean;
        json: boolean;
        surfaceMetadataPath: string;
        groundTruthLedgerPath: string;
        outputDirectory: string | null;
        attemptId: string | null;
        scenarioId: string;
        recoveryFixtureMode: string;
        configuredCapacityBytes: number;
        blockDurationMilliseconds: number;
        packetCount: number;
        packetSpacingMilliseconds: number;
        packetPayloadBytes: number;
        persistenceDelayMilliseconds: number;
        persistenceHoldUntilActiveBlockId: number;
        pressureHarnessEnabled: boolean;
      };
      resolveAttemptIdImpl?: () => string;
      resolveOutputDirectoryImpl?: () => string;
      ensureSurfaceArtifactsImpl?: () => { launchedSurface: boolean };
      runWindowsProofImpl?: () => Record<string, unknown>;
      stdout?: { write: (text: string) => void };
    }
  ) => void;
  normalizeProofSummary: (rawSummary: Record<string, unknown>) => {
    attemptId: string;
    authoritativeOutcome: string;
    outputDirectory: string;
    scenarioId: string;
    streamId: string;
    topology: string;
    mappingMode: string;
    wrapObserved: boolean;
    producerWaitObserved: boolean;
    consumerWaitObserved: boolean;
    steadyStateReached: boolean;
    rolloverCount: number;
    boundaryTriggerPlacementObserved: boolean;
    configPath: string;
    blockClockSummaryPath: string;
    blockJournalPath: string;
    eventWindowJournalPath: string;
    persistenceJournalPath: string;
    actionLogPath: string;
    persistedRangeIndexPath: string;
    pressureJournalPath: string;
    pressureClassificationPath: string;
    recoveryClassificationPath: string;
    sourceShortPacketPath: string;
    pressureSummary: Record<string, unknown> | null;
    recoveryClassificationSummary: Record<string, unknown> | null;
    dualPacketBridgeSummary: Record<string, unknown> | null;
    blockArtifactPaths: string[];
  };
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    surfaceMetadataPath: string;
    groundTruthLedgerPath: string;
    outputDirectory: string | null;
    attemptId: string | null;
    scenarioId: string;
    recoveryFixtureMode: string;
    configuredCapacityBytes: number;
    blockDurationMilliseconds: number;
    packetCount: number;
    packetSpacingMilliseconds: number;
    packetPayloadBytes: number;
    persistenceDelayMilliseconds: number;
    persistenceHoldUntilActiveBlockId: number;
    pressureHarnessEnabled: boolean;
  };
  runWindowsProof: (
    parsed: {
      helpRequested: boolean;
      json: boolean;
      surfaceMetadataPath: string;
      groundTruthLedgerPath: string;
      outputDirectory: string | null;
      attemptId: string | null;
      scenarioId: string;
      recoveryFixtureMode: string;
      configuredCapacityBytes: number;
      blockDurationMilliseconds: number;
      packetCount: number;
      packetSpacingMilliseconds: number;
      packetPayloadBytes: number;
      persistenceDelayMilliseconds: number;
      persistenceHoldUntilActiveBlockId: number;
      pressureHarnessEnabled: boolean;
    },
    attemptId: string,
    outputDirectory: string,
    deps?: {
      buildExecutableImpl?: () => string;
      toWindowsPathImpl?: (linuxPath: string) => string;
      spawnImpl?: typeof vi.fn;
    }
  ) => Record<string, unknown>;
};

describe('runReviewCaptureWindowsZeroCopyShortRing script', () => {
  it('parses the governed zero-copy short-ring defaults', () => {
    expect(script.parseArgs([])).toEqual({
      helpRequested: false,
      json: false,
      surfaceMetadataPath: script.defaultMetadataPath,
      groundTruthLedgerPath: script.defaultGroundTruthLedgerPath,
      outputDirectory: null,
      attemptId: null,
      scenarioId: 'warmup-current-plus-next',
      recoveryFixtureMode: 'none',
      configuredCapacityBytes: 58_000,
      blockDurationMilliseconds: 120,
      packetCount: 12,
      packetSpacingMilliseconds: 40,
      packetPayloadBytes: 6144,
      persistenceDelayMilliseconds: 0,
      persistenceHoldUntilActiveBlockId: -1,
      pressureHarnessEnabled: false
    });
  });

  it('launches the governed self-test surface when metadata artifacts are missing', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);

    const result = script.ensureSurfaceArtifacts(
      {
        surfaceMetadataPath:
          '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/surface-metadata.json',
        groundTruthLedgerPath:
          '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/ground-truth-ledger.json'
      },
      {
        existsImpl,
        spawnImpl
      }
    );

    expect(result).toEqual({ launchedSurface: true });
    expect(spawnImpl).toHaveBeenCalledWith(
      'node',
      [
        expect.stringContaining('startReviewCaptureSelfTestSurface.js'),
        '--metadata-path',
        '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/surface-metadata.json',
        '--ground-truth-ledger-path',
        '/mnt/e/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/ground-truth-ledger.json'
      ],
      expect.objectContaining({ shell: false })
    );
  });

  it('normalizes the Windows-host proof summary into the repo script contract', () => {
    expect(
      script.normalizeProofSummary({
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        AuthoritativeOutcome: 'authoritative',
        OutputDirectory: 'E:\\MPRR\\windows-zero-copy-short-ring\\smoke',
        ScenarioId: 'steady-state-current-plus-next',
        StreamId: 'short-packet',
        Topology: 'SPSC',
        MappingMode: 'pagefile-backed-placeholder-double-map',
        WrapObserved: true,
        ProducerWaitObserved: true,
        ConsumerWaitObserved: true,
        SteadyStateReached: true,
        RolloverCount: 4,
        BoundaryTriggerPlacementObserved: false,
        ConfigPath: 'ring-buffer-config.json',
        BlockClockSummaryPath: 'control/block-clock-summary.json',
        BlockJournalPath: 'control/block-journal.jsonl',
        EventWindowJournalPath: 'control/event-window-journal.jsonl',
        PersistenceJournalPath: 'control/persistence-journal.jsonl',
        ActionLogPath: 'control/action-log.jsonl',
        PersistedRangeIndexPath: 'control/persisted-range-index.json',
        PressureJournalPath: 'control/pressure-journal.jsonl',
        PressureClassificationPath: 'control/pressure-classification.json',
        RecoveryClassificationPath: 'control/recovery-classification.json',
        SourceShortPacketPath: 'short-packet/source-short.tdms',
        PressureSummary: {
          ClassificationOutcome: 'authoritative'
        },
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
          SharedPersistedBlockIds: [2, 3]
        },
        BlockArtifactPaths: ['short-packet/blocks/block-000001.bin']
      })
    ).toEqual({
      attemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      authoritativeOutcome: 'authoritative',
      outputDirectory: 'E:\\MPRR\\windows-zero-copy-short-ring\\smoke',
      scenarioId: 'steady-state-current-plus-next',
      streamId: 'short-packet',
      topology: 'SPSC',
      mappingMode: 'pagefile-backed-placeholder-double-map',
      wrapObserved: true,
      producerWaitObserved: true,
      consumerWaitObserved: true,
      steadyStateReached: true,
      rolloverCount: 4,
      boundaryTriggerPlacementObserved: false,
      configPath: 'ring-buffer-config.json',
      blockClockSummaryPath: 'control/block-clock-summary.json',
      blockJournalPath: 'control/block-journal.jsonl',
      eventWindowJournalPath: 'control/event-window-journal.jsonl',
      persistenceJournalPath: 'control/persistence-journal.jsonl',
      actionLogPath: 'control/action-log.jsonl',
      persistedRangeIndexPath: 'control/persisted-range-index.json',
      pressureJournalPath: 'control/pressure-journal.jsonl',
      pressureClassificationPath: 'control/pressure-classification.json',
      recoveryClassificationPath: 'control/recovery-classification.json',
      sourceShortPacketPath: 'short-packet/source-short.tdms',
      pressureSummary: {
        ClassificationOutcome: 'authoritative'
      },
      recoveryClassificationSummary: {
        AuthoritativeOutcome: 'authoritative',
        CompleteArtifactCount: 2,
        IncompleteArtifactCount: 0,
        OrphanedArtifactCount: 0,
        MissingCommittedArtifactCount: 0
      },
      dualPacketBridgeSummary: {
        AuthoritativeOutcome: 'authoritative',
        SharedBlockClock: true,
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketPath: 'short.tdms',
        LongPacketPath: 'long.tdms',
        SharedPersistedBlockIds: [2, 3]
      },
      blockArtifactPaths: ['short-packet/blocks/block-000001.bin']
    });
  });

  it('prints one normalized short-ring proof summary', () => {
    const stdout = { write: vi.fn() };

    script.main([], {
      parseArgsImpl: {
        helpRequested: false,
        json: true,
        surfaceMetadataPath: '/tmp/surface-metadata.json',
        groundTruthLedgerPath: '/tmp/ground-truth-ledger.json',
        outputDirectory: null,
        attemptId: null,
        scenarioId: 'steady-state-current-plus-next',
        recoveryFixtureMode: 'none',
        configuredCapacityBytes: 58_000,
        blockDurationMilliseconds: 120,
        packetCount: 12,
        packetSpacingMilliseconds: 40,
        packetPayloadBytes: 6144,
        persistenceDelayMilliseconds: 0,
        persistenceHoldUntilActiveBlockId: -1,
        pressureHarnessEnabled: false
      },
      resolveAttemptIdImpl: () => 'mprr-windows-zero-copy-short-ring-smoke',
      resolveOutputDirectoryImpl: () => '/tmp/mprr-windows-zero-copy-short-ring-smoke',
      ensureSurfaceArtifactsImpl: () => ({ launchedSurface: false }),
      runWindowsProofImpl: () => ({
        attemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        authoritativeOutcome: 'authoritative',
        outputDirectory: 'E:\\MPRR\\review-capture-self-test-surface\\windows-zero-copy-short-ring\\smoke',
        scenarioId: 'steady-state-current-plus-next',
        streamId: 'short-packet',
        topology: 'SPSC',
        mappingMode: 'pagefile-backed-placeholder-double-map',
        wrapObserved: true,
        producerWaitObserved: true,
        consumerWaitObserved: true,
        steadyStateReached: true,
        rolloverCount: 4,
        boundaryTriggerPlacementObserved: false,
        configPath: 'ring-buffer-config.json',
        blockClockSummaryPath: 'control/block-clock-summary.json',
        blockJournalPath: 'control/block-journal.jsonl',
        eventWindowJournalPath: 'control/event-window-journal.jsonl',
        persistenceJournalPath: 'control/persistence-journal.jsonl',
        actionLogPath: 'control/action-log.jsonl',
        persistedRangeIndexPath: 'control/persisted-range-index.json',
        pressureJournalPath: 'control/pressure-journal.jsonl',
        pressureClassificationPath: 'control/pressure-classification.json',
        recoveryClassificationPath: 'control/recovery-classification.json',
        sourceShortPacketPath: 'short-packet/source-short.tdms',
        pressureSummary: {
          ClassificationOutcome: 'authoritative'
        },
        recoveryClassificationSummary: {
          AuthoritativeOutcome: 'authoritative',
          CompleteArtifactCount: 2,
          IncompleteArtifactCount: 0,
          OrphanedArtifactCount: 0,
          MissingCommittedArtifactCount: 0
        },
        dualPacketBridgeSummary: {
          AuthoritativeOutcome: 'authoritative',
          SharedBlockClock: true,
          ManifestPath: 'dual-packet-manifest.json',
          CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
          ShortPacketPath: 'short.tdms',
          LongPacketPath: 'long.tdms',
          SharedPersistedBlockIds: [2, 3]
        },
        blockArtifactPaths: [
          'short-packet/blocks/block-000000-00000000000000000000-short.bin',
          'short-packet/blocks/block-000001-00000000000001200000-short.bin'
        ]
      }),
      stdout
    });

    const payload = JSON.parse(String(stdout.write.mock.calls[0][0]).trim());
    expect(payload).toMatchObject({
      attemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      outputDirectory: 'E:\\MPRR\\review-capture-self-test-surface\\windows-zero-copy-short-ring\\smoke',
      surfaceArtifactsRefreshed: false,
      authoritativeOutcome: 'authoritative',
      scenarioId: 'steady-state-current-plus-next',
      streamId: 'short-packet',
      topology: 'SPSC',
      mappingMode: 'pagefile-backed-placeholder-double-map',
      wrapObserved: true,
      producerWaitObserved: true,
      consumerWaitObserved: true,
      steadyStateReached: true,
      rolloverCount: 4,
      boundaryTriggerPlacementObserved: false,
      configPath: 'ring-buffer-config.json',
      blockClockSummaryPath: 'control/block-clock-summary.json',
      blockJournalPath: 'control/block-journal.jsonl',
      eventWindowJournalPath: 'control/event-window-journal.jsonl',
      persistenceJournalPath: 'control/persistence-journal.jsonl',
      actionLogPath: 'control/action-log.jsonl',
      persistedRangeIndexPath: 'control/persisted-range-index.json',
      recoveryClassificationPath: 'control/recovery-classification.json',
      sourceShortPacketPath: 'short-packet/source-short.tdms',
      recoveryClassificationSummary: {
        AuthoritativeOutcome: 'authoritative',
        CompleteArtifactCount: 2,
        IncompleteArtifactCount: 0,
        OrphanedArtifactCount: 0,
        MissingCommittedArtifactCount: 0
      },
      dualPacketBridgeSummary: {
        AuthoritativeOutcome: 'authoritative',
        SharedBlockClock: true,
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketPath: 'short.tdms',
        LongPacketPath: 'long.tdms',
        SharedPersistedBlockIds: [2, 3]
      },
      blockArtifactPaths: [
        'short-packet/blocks/block-000000-00000000000000000000-short.bin',
        'short-packet/blocks/block-000001-00000000000001200000-short.bin'
      ]
    });
  });

  it('passes the requested lifecycle scenario through to the Windows-host proof command', () => {
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        AttemptId: 'mprr-windows-zero-copy-boundary-smoke',
        AuthoritativeOutcome: 'authoritative',
        OutputDirectory: 'E:\\MPRR\\review-capture-self-test-surface\\windows-zero-copy-short-ring\\boundary',
        ScenarioId: 'boundary-crossing-current-plus-next',
        StreamId: 'short-packet',
        Topology: 'SPSC',
        MappingMode: 'pagefile-backed-placeholder-double-map',
        WrapObserved: true,
        ProducerWaitObserved: true,
        ConsumerWaitObserved: true,
        SteadyStateReached: true,
        RolloverCount: 4,
        BoundaryTriggerPlacementObserved: true,
        ConfigPath: 'ring-buffer-config.json',
        BlockClockSummaryPath: 'control/block-clock-summary.json',
        BlockJournalPath: 'control/block-journal.jsonl',
        EventWindowJournalPath: 'control/event-window-journal.jsonl',
        PersistedRangeIndexPath: 'control/persisted-range-index.json',
        SourceShortPacketPath: 'short-packet/source-short.tdms',
        BlockArtifactPaths: ['short-packet/blocks/block-000002.bin', 'short-packet/blocks/block-000003.bin']
      }),
      stderr: ''
    }));

    script.runWindowsProof(
      {
        helpRequested: false,
        json: true,
        surfaceMetadataPath: '/tmp/surface-metadata.json',
        groundTruthLedgerPath: '/tmp/ground-truth-ledger.json',
        outputDirectory: null,
        attemptId: null,
        scenarioId: 'boundary-crossing-current-plus-next',
        recoveryFixtureMode: 'none',
        configuredCapacityBytes: 58_000,
        blockDurationMilliseconds: 120,
        packetCount: 15,
        packetSpacingMilliseconds: 40,
        packetPayloadBytes: 6144
      },
      'mprr-windows-zero-copy-boundary-smoke',
      '/tmp/mprr-windows-zero-copy-boundary-smoke',
      {
        buildExecutableImpl: () => '/tmp/ReviewCaptureWindowsZeroCopyRing.dll',
        toWindowsPathImpl: (linuxPath: string) => linuxPath.replace(/\//g, '\\'),
        spawnImpl
      }
    );

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        expect.stringContaining("'--scenario' 'boundary-crossing-current-plus-next'")
      ],
      expect.objectContaining({ shell: false })
    );
    expect(spawnImpl.mock.calls[0][1][2]).toContain("'--recovery-fixture-mode' 'none'");
  });
});
