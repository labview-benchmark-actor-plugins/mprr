import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSelfTestDualPacketLiveCapture.js'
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
      waitForFileImpl?: typeof vi.fn;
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
        frameCount: number;
        frameIntervalMilliseconds: number;
      };
      resolveAttemptIdImpl?: () => string;
      resolveOutputDirectoryImpl?: () => string;
      ensureSurfaceArtifactsImpl?: () => { launchedSurface: boolean };
      runDualPacketWriterImpl?: () => Record<string, unknown>;
      stdout?: { write: (text: string) => void };
    }
  ) => void;
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    surfaceMetadataPath: string;
    groundTruthLedgerPath: string;
    outputDirectory: string | null;
    attemptId: string | null;
    frameCount: number;
    frameIntervalMilliseconds: number;
  };
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolvePortableSelfTestSurfaceRoot } = require('../../scripts/resolvePortableSelfTestSurfaceRoot.js') as {
  resolvePortableSelfTestSurfaceRoot: (leaf: string, ...segments: string[]) => string;
};

describe('runReviewCaptureSelfTestDualPacketLiveCapture script', () => {
  it('defaults the surface inputs and output root to the portable self-test surface root', () => {
    expect(script.defaultMetadataPath).toBe(
      resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'surface-metadata.json')
    );
    expect(script.defaultGroundTruthLedgerPath).toBe(
      resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'ground-truth-ledger.json')
    );
    expect(script.defaultOutputRoot).toBe(resolvePortableSelfTestSurfaceRoot('dual-packet-live-capture'));
  });

  it('parses the governed metadata, ledger, and capture defaults', () => {
    expect(script.parseArgs([])).toEqual({
      helpRequested: false,
      json: false,
      surfaceMetadataPath: script.defaultMetadataPath,
      groundTruthLedgerPath: script.defaultGroundTruthLedgerPath,
      outputDirectory: null,
      attemptId: null,
      frameCount: 4,
      frameIntervalMilliseconds: 100
    });
  });

  it('launches the governed self-test surface when metadata artifacts are missing', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const waitForFileImpl = vi.fn();
    const existsImpl = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false);

    const result = script.ensureSurfaceArtifacts(
      {
        surfaceMetadataPath:
          '/mnt/d/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/surface-metadata.json',
        groundTruthLedgerPath:
          '/mnt/d/MPRR/review-capture-self-test-surface/dual-packet-live-inputs/ground-truth-ledger.json'
      },
      {
        existsImpl,
        spawnImpl,
        waitForFileImpl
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
    expect(waitForFileImpl).toHaveBeenCalledTimes(2);
  });

  it('prints one dual-packet capture summary that keeps the short-packet stream primary', () => {
    const stdout = { write: vi.fn() };

    script.main([], {
      parseArgsImpl: {
        helpRequested: false,
        json: true,
        surfaceMetadataPath: '/tmp/surface-metadata.json',
        groundTruthLedgerPath: '/tmp/ground-truth-ledger.json',
        outputDirectory: null,
        attemptId: null,
        frameCount: 4,
        frameIntervalMilliseconds: 100
      },
      resolveAttemptIdImpl: () => 'mprr-self-test-dual-packet-live-smoke',
      resolveOutputDirectoryImpl: () => '/tmp/mprr-self-test-dual-packet-live-smoke',
      ensureSurfaceArtifactsImpl: () => ({ launchedSurface: false }),
      runDualPacketWriterImpl: () => ({
        attemptId: 'mprr-self-test-dual-packet-live-smoke',
        authoritativeOutcome: 'authoritative',
        packetSchemaId: '2.0',
        primaryAnalysisSurface: 'short-packet',
        shortPacketPath: 'short.tdms',
        longPacketPath: 'long.tdms',
        manifestPath: 'dual-packet-manifest.json',
        correlationReceiptPath: 'dual-packet-correlation-receipt.json',
        shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
        shortPacketCount: 20,
        longPacketCount: 4
      }),
      stdout
    });

    const payload = JSON.parse(String(stdout.write.mock.calls[0][0]).trim());
    expect(payload).toMatchObject({
      attemptId: 'mprr-self-test-dual-packet-live-smoke',
      outputDirectory: '/tmp/mprr-self-test-dual-packet-live-smoke',
      surfaceArtifactsRefreshed: false,
      authoritativeOutcome: 'authoritative',
      packetSchemaId: '2.0',
      primaryAnalysisSurface: 'short-packet',
      shortPacketPath: 'short.tdms',
      longPacketPath: 'long.tdms',
      manifestPath: 'dual-packet-manifest.json',
      correlationReceiptPath: 'dual-packet-correlation-receipt.json',
      shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
      shortPacketCount: 20,
      longPacketCount: 4
    });
  });
});
