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
const script = require(scriptPath);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolvePortableSelfTestSurfaceRoot } = require('../../scripts/resolvePortableSelfTestSurfaceRoot.js') as {
  resolvePortableSelfTestSurfaceRoot: (leaf: string, ...segments: string[]) => string;
};

describe('runReviewCaptureWindowsZeroCopyShortRing script', () => {
  it('defaults the surface inputs and output root to the portable self-test surface root', () => {
    expect(script.defaultMetadataPath).toBe(
      resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'surface-metadata.json')
    );
    expect(script.defaultGroundTruthLedgerPath).toBe(
      resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'ground-truth-ledger.json')
    );
    expect(script.defaultOutputRoot).toBe(
      resolvePortableSelfTestSurfaceRoot('windows-zero-copy-short-ring')
    );
  });

  it('parses the governed short-ring defaults through the packet-harness boundary', () => {
    expect(script.parseArgs([])).toEqual({
      helpRequested: false,
      json: false,
      surfaceMetadataPath: script.defaultMetadataPath,
      groundTruthLedgerPath: script.defaultGroundTruthLedgerPath,
      packetHarnessManifestPath: null,
      inputProvisioningMode: 'legacy-compatibility',
      payloadSourceMode: 'generated-synthetic',
      payloadCorpusId: 'generated-synthetic-v1',
      payloadCorpusRoot: null,
      profileConfigPath: null,
      rateProfileId: 'steady',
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
      pressureHarnessEnabled: false,
      liveLongPacketPressureEnabled: false,
      longPacketPersistenceBytesPerSecond: 0
    });
  });

  it('launches the governed self-test surface when metadata artifacts are missing', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(false);

    const result = script.ensureSurfaceArtifacts(
      {
        surfaceMetadataPath:
          '/mnt/d/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/surface-metadata.json',
        groundTruthLedgerPath:
          '/mnt/d/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/ground-truth-ledger.json'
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
        '/mnt/d/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/surface-metadata.json',
        '--ground-truth-ledger-path',
        '/mnt/d/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/ground-truth-ledger.json'
      ],
      expect.objectContaining({ shell: false })
    );
  });

  it('normalizes the Windows-host proof summary into the repo script contract', () => {
    expect(
      script.normalizeProofSummary({
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        AuthoritativeOutcome: 'authoritative',
        OutputDirectory: 'D:\\MPRR\\windows-zero-copy-short-ring\\smoke',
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
        PacketHarnessSummary: {
          ManifestPath: 'packet-harness-inputs/packet-harness-manifest.json',
          SchedulePath: 'packet-harness-inputs/packet-harness-schedule.json',
          SourceShortPacketPath: 'packet-harness-inputs/source-short.tdms',
          SourceLongPacketPath: 'packet-harness-inputs/source-long.tdms',
          PayloadSourceMode: 'generated-synthetic',
          PayloadCorpusId: 'generated-synthetic-v1',
          RateProfileId: 'steady'
        },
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
      outputDirectory: 'D:\\MPRR\\windows-zero-copy-short-ring\\smoke',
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
      packetHarnessSummary: {
        ManifestPath: 'packet-harness-inputs/packet-harness-manifest.json',
        SchedulePath: 'packet-harness-inputs/packet-harness-schedule.json',
        SourceShortPacketPath: 'packet-harness-inputs/source-short.tdms',
        SourceLongPacketPath: 'packet-harness-inputs/source-long.tdms',
        PayloadSourceMode: 'generated-synthetic',
        PayloadCorpusId: 'generated-synthetic-v1',
        RateProfileId: 'steady'
      },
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

  it('passes the staged packet-harness manifest into the Windows-host proof command', () => {
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        AttemptId: 'mprr-windows-zero-copy-boundary-smoke',
        AuthoritativeOutcome: 'authoritative',
        OutputDirectory: 'D:\\MPRR\\review-capture-self-test-surface\\windows-zero-copy-short-ring\\boundary',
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
        PersistenceJournalPath: 'control/persistence-journal.jsonl',
        PressureJournalPath: 'control/pressure-journal.jsonl',
        ActionLogPath: 'control/action-log.jsonl',
        PersistedRangeIndexPath: 'control/persisted-range-index.json',
        PressureClassificationPath: 'control/pressure-classification.json',
        RecoveryClassificationPath: 'control/recovery-classification.json',
        SourceShortPacketPath: 'short-packet/source-short.tdms',
        PacketHarnessSummary: {
          ManifestPath: 'packet-harness-inputs/packet-harness-manifest.json',
          SchedulePath: 'packet-harness-inputs/packet-harness-schedule.json',
          SourceShortPacketPath: 'packet-harness-inputs/source-short.tdms',
          SourceLongPacketPath: 'packet-harness-inputs/source-long.tdms',
          PayloadSourceMode: 'generated-synthetic',
          PayloadCorpusId: 'generated-synthetic-v1',
          RateProfileId: 'steady'
        },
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
        packetHarnessManifestPath: null,
        inputProvisioningMode: 'generator-cli',
        payloadSourceMode: 'generated-synthetic',
        payloadCorpusId: 'generated-synthetic-v1',
        payloadCorpusRoot: null,
        rateProfileId: 'steady',
        outputDirectory: null,
        attemptId: null,
        scenarioId: 'boundary-crossing-current-plus-next',
        recoveryFixtureMode: 'none',
        configuredCapacityBytes: 58_000,
        blockDurationMilliseconds: 45_000,
        packetCount: 12,
        packetSpacingMilliseconds: 40,
        packetPayloadBytes: 6144,
        persistenceDelayMilliseconds: 0,
        persistenceHoldUntilActiveBlockId: -1,
        pressureHarnessEnabled: false
      },
      'mprr-windows-zero-copy-boundary-smoke',
      '/tmp/mprr-windows-zero-copy-boundary-smoke',
      {
        buildExecutableImpl: () => '/tmp/ReviewCaptureWindowsZeroCopyRing.dll',
        preparePacketHarnessInputsImpl: () => ({
          packetHarnessManifestPath:
            '/tmp/mprr-windows-zero-copy-boundary-smoke/packet-harness-inputs/packet-harness-manifest.json',
          provisioningMode: 'generator-cli'
        }),
        toWindowsPathImpl: (linuxPath: string) => linuxPath.replace(/\//g, '\\'),
        spawnImpl
      }
    );

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        expect.stringContaining(
          "'--packet-harness-manifest-path' '\\tmp\\mprr-windows-zero-copy-boundary-smoke\\packet-harness-inputs\\packet-harness-manifest.json'"
        )
      ],
      expect.objectContaining({ shell: false })
    );
    expect(spawnImpl.mock.calls[0][1][2]).not.toContain("'--scenario'");
  });
});
