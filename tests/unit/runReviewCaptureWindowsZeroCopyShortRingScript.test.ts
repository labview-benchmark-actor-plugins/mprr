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
        configuredCapacityBytes: number;
        blockDurationMilliseconds: number;
        packetCount: number;
        packetSpacingMilliseconds: number;
        packetPayloadBytes: number;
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
    streamId: string;
    topology: string;
    mappingMode: string;
    wrapObserved: boolean;
    producerWaitObserved: boolean;
    consumerWaitObserved: boolean;
    configPath: string;
    blockJournalPath: string;
    eventWindowJournalPath: string;
    persistedRangeIndexPath: string;
    sourceShortPacketPath: string;
    blockArtifactPaths: string[];
  };
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    surfaceMetadataPath: string;
    groundTruthLedgerPath: string;
    outputDirectory: string | null;
    attemptId: string | null;
    configuredCapacityBytes: number;
    blockDurationMilliseconds: number;
    packetCount: number;
    packetSpacingMilliseconds: number;
    packetPayloadBytes: number;
  };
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
      configuredCapacityBytes: 58_000,
      blockDurationMilliseconds: 120,
      packetCount: 12,
      packetSpacingMilliseconds: 40,
      packetPayloadBytes: 6144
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
        StreamId: 'short-packet',
        Topology: 'SPSC',
        MappingMode: 'pagefile-backed-placeholder-double-map',
        WrapObserved: true,
        ProducerWaitObserved: true,
        ConsumerWaitObserved: true,
        ConfigPath: 'ring-buffer-config.json',
        BlockJournalPath: 'control/block-journal.jsonl',
        EventWindowJournalPath: 'control/event-window-journal.jsonl',
        PersistedRangeIndexPath: 'control/persisted-range-index.json',
        SourceShortPacketPath: 'short-packet/source-short.tdms',
        BlockArtifactPaths: ['short-packet/blocks/block-000001.bin']
      })
    ).toEqual({
      attemptId: 'mprr-windows-zero-copy-short-ring-smoke',
      authoritativeOutcome: 'authoritative',
      outputDirectory: 'E:\\MPRR\\windows-zero-copy-short-ring\\smoke',
      streamId: 'short-packet',
      topology: 'SPSC',
      mappingMode: 'pagefile-backed-placeholder-double-map',
      wrapObserved: true,
      producerWaitObserved: true,
      consumerWaitObserved: true,
      configPath: 'ring-buffer-config.json',
      blockJournalPath: 'control/block-journal.jsonl',
      eventWindowJournalPath: 'control/event-window-journal.jsonl',
      persistedRangeIndexPath: 'control/persisted-range-index.json',
      sourceShortPacketPath: 'short-packet/source-short.tdms',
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
        configuredCapacityBytes: 58_000,
        blockDurationMilliseconds: 120,
        packetCount: 12,
        packetSpacingMilliseconds: 40,
        packetPayloadBytes: 6144
      },
      resolveAttemptIdImpl: () => 'mprr-windows-zero-copy-short-ring-smoke',
      resolveOutputDirectoryImpl: () => '/tmp/mprr-windows-zero-copy-short-ring-smoke',
      ensureSurfaceArtifactsImpl: () => ({ launchedSurface: false }),
      runWindowsProofImpl: () => ({
        attemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        authoritativeOutcome: 'authoritative',
        outputDirectory: 'E:\\MPRR\\review-capture-self-test-surface\\windows-zero-copy-short-ring\\smoke',
        streamId: 'short-packet',
        topology: 'SPSC',
        mappingMode: 'pagefile-backed-placeholder-double-map',
        wrapObserved: true,
        producerWaitObserved: true,
        consumerWaitObserved: true,
        configPath: 'ring-buffer-config.json',
        blockJournalPath: 'control/block-journal.jsonl',
        eventWindowJournalPath: 'control/event-window-journal.jsonl',
        persistedRangeIndexPath: 'control/persisted-range-index.json',
        sourceShortPacketPath: 'short-packet/source-short.tdms',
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
      streamId: 'short-packet',
      topology: 'SPSC',
      mappingMode: 'pagefile-backed-placeholder-double-map',
      wrapObserved: true,
      producerWaitObserved: true,
      consumerWaitObserved: true,
      configPath: 'ring-buffer-config.json',
      blockJournalPath: 'control/block-journal.jsonl',
      eventWindowJournalPath: 'control/event-window-journal.jsonl',
      persistedRangeIndexPath: 'control/persisted-range-index.json',
      sourceShortPacketPath: 'short-packet/source-short.tdms',
      blockArtifactPaths: [
        'short-packet/blocks/block-000000-00000000000000000000-short.bin',
        'short-packet/blocks/block-000001-00000000000001200000-short.bin'
      ]
    });
  });
});
