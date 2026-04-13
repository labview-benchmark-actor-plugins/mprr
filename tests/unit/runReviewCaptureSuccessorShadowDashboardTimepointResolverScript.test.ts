import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowDashboardTimepointResolver.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedTimepointResolutionSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath: string) {
  return JSON.parse(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorShadowDashboardTimepointResolver script', () => {
  it('retains one timepoint resolution for an operator-selected packet timestamp', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-dashboard-timepoint-')
    );
    const attemptId = 'vihs-vm-guest-ready-from-zero-dashboard-timepoint';
    const attemptOutputDirectory = path.join(tempRoot, attemptId);
    const fullAttemptRoot = path.join(attemptOutputDirectory, 'full-attempt-2026-04-13T00-52-43-367Z');
    const shadowDirectory = path.join(fullAttemptRoot, 'successor-shadow');
    const segmentDirectory = path.join(shadowDirectory, 'segments', 'segment-0001');
    const runtimeManifestPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-runtime-manifest.json'
    );
    const shadowReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-segment-emission-receipt.json'
    );
    const authorityFloorReceiptPath = path.join(
      shadowDirectory,
      'successor-fixture-shadow-authority-floor-gate-receipt.json'
    );
    const readyReceiptPath = path.join(
      attemptOutputDirectory,
      'virtualbox-vm-guest-ready-from-zero-receipt.json'
    );
    const shortArtifactPath = path.join(segmentDirectory, 'successor-short.tdms');
    const longArtifactPath = path.join(segmentDirectory, 'successor-long.tdms');
    const segmentManifestPath = path.join(segmentDirectory, 'successor-shadow-segment-manifest.json');
    const screenshotFallbackPath = path.join(
      segmentDirectory,
      'successor-shadow-segment-screenshot-fallback.png'
    );
    const outputDirectory = path.join(tempRoot, 'resolver');
    const firstTimestamp = '2026-04-12T00:00:00.120Z';
    const secondTimestamp = '2026-04-12T00:00:05.120Z';
    const payloadBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bY7sAAAAASUVORK5CYII=';
    const payloadBuffer = Buffer.from(payloadBase64, 'base64');

    writeJson(shortArtifactPath, {
      packets: [
        {
          packetKind: 'frame-start',
          packetTimestamp: '2026-04-12T00:00:00.000Z',
          frameId: 'frame-0001',
          frameOrdinal: 1,
          payload: {
            sampleCadenceHz: 1,
            samplingStatus: 'fresh',
            metrics: {
              cpuUsagePercent: 17.5,
              ramUsageBytes: 8606711808,
              governedCaptureVolumeId: 'active-capture-volume',
              activeTimePercent: 11.2,
              transferRateBytesPerSecond: 11010048,
              availableStorageBytes: 812334567790
            }
          }
        },
        {
          packetKind: 'frame-start',
          packetTimestamp: '2026-04-12T00:00:05.000Z',
          frameId: 'frame-0002',
          frameOrdinal: 2,
          payload: {
            sampleCadenceHz: 1,
            samplingStatus: 'carried-forward',
            carriedForwardFromPacketTimestamp: '2026-04-12T00:00:00.000Z',
            metrics: {
              cpuUsagePercent: 17.5,
              ramUsageBytes: 8606711808,
              governedCaptureVolumeId: 'active-capture-volume',
              activeTimePercent: 11.2,
              transferRateBytesPerSecond: 11010048,
              availableStorageBytes: 812334567790
            }
          }
        }
      ]
    });
    writeJson(longArtifactPath, {
      packets: [
        {
          packetKind: 'frame-payload',
          packetTimestamp: firstTimestamp,
          frameId: 'frame-0001',
          payloadByteCount: payloadBuffer.length,
          payloadBytesBase64: payloadBase64
        },
        {
          packetKind: 'frame-payload',
          packetTimestamp: secondTimestamp,
          frameId: 'frame-0002',
          payloadByteCount: payloadBuffer.length,
          payloadBytesBase64: payloadBase64
        }
      ]
    });
    fs.mkdirSync(path.dirname(screenshotFallbackPath), { recursive: true });
    fs.writeFileSync(screenshotFallbackPath, payloadBuffer);
    writeJson(segmentManifestPath, {
      segmentId: `${attemptId}-segment-0001`,
      segmentOrdinal: 1,
      publicationState: 'published-readable',
      segmentStartTimestamp: '2026-04-12T00:00:00.000Z',
      segmentEndTimestamp: '2026-04-12T00:00:05.000Z',
      screenshotFallbackPacketTimestamp: firstTimestamp
    });
    writeJson(runtimeManifestPath, {
      segments: [
        {
          segmentId: `${attemptId}-segment-0001`,
          segmentOrdinal: 1,
          publicationState: 'published-readable',
          longArtifactRelativePath: 'segments/segment-0001/successor-long.tdms',
          shortArtifactRelativePath: 'segments/segment-0001/successor-short.tdms',
          screenshotFallbackRelativePath:
            'segments/segment-0001/successor-shadow-segment-screenshot-fallback.png',
          screenshotFallbackPacketTimestamp: firstTimestamp,
          segmentManifestRelativePath: 'segments/segment-0001/successor-shadow-segment-manifest.json'
        }
      ]
    });
    writeJson(shadowReceiptPath, {
      authoritativeOutcome: 'authoritative',
      attemptId,
      attemptRoot: fullAttemptRoot,
      shadowDirectory,
      runtimeManifestPath,
      publicationMode: 'sealed-only'
    });
    writeJson(authorityFloorReceiptPath, {
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      requiredAuthoritativeSurfaces: [
        'current-governed-capture',
        'raw-replay-family',
        'stop-path-authority'
      ],
      shadowPromotionAllowed: false
    });
    writeJson(readyReceiptPath, {
      attemptId,
      successorShadow: {
        shadowDirectory,
        attemptRoot: fullAttemptRoot
      }
    });

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--artifact-root',
        attemptOutputDirectory,
        '--packet-timestamp',
        secondTimestamp,
        '--output-dir',
        outputDirectory,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      governingRequirements: ['MPRR-REQ-173'],
      governingAdrs: ['ADR-0044'],
      artifactRoot: {
        path: attemptOutputDirectory,
        kind: 'attempt-output-directory'
      },
      resolvedTimepoint: {
        attemptId,
        segmentId: `${attemptId}-segment-0001`,
        selectedPacketTimestamp: secondTimestamp,
        screenshotFallbackPacketTimestamp: firstTimestamp,
        benchmarkOverlayPacketTimestamp: '2026-04-12T00:00:05.000Z'
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        requiredAuthoritativeSurfaces: [
          'current-governed-capture',
          'raw-replay-family',
          'stop-path-authority'
        ],
        shadowPromotionAllowed: false
      }
    });

    const resolution = readJson(
      String((payload.resolutionArtifacts as Record<string, unknown>).timepointResolutionPath)
    );
    expect(resolution).toMatchObject({
      schemaVersion: script.expectedTimepointResolutionSchema,
      artifactRoot: {
        path: attemptOutputDirectory,
        kind: 'attempt-output-directory'
      },
      selection: {
        primaryLookupKey: 'packetTimestamp',
        selectedPacketTimestamp: secondTimestamp
      },
      resolvedSegment: {
        segmentId: `${attemptId}-segment-0001`,
        segmentOrdinal: 1,
        publicationState: 'published-readable',
        segmentStartTimestamp: '2026-04-12T00:00:00.000Z',
        segmentEndTimestamp: '2026-04-12T00:00:05.000Z'
      },
      packetDerivedImage: {
        packetTimestamp: secondTimestamp,
        packetKind: 'frame-payload',
        longPacketIndex: 1,
        payloadByteCount: payloadBuffer.length
      },
      screenshotFallback: {
        screenshotFallbackPath,
        screenshotFallbackPacketTimestamp: firstTimestamp,
        sameSegment: true,
        samePacketTimestamp: false
      },
      benchmarkOverlay: {
        selectionMode: 'nearest-preceding-frame-start',
        resolvedPacketTimestamp: '2026-04-12T00:00:05.000Z',
        frameId: 'frame-0002',
        frameOrdinal: 2,
        samplingStatus: 'carried-forward',
        sampleCadenceHz: 1,
        metrics: {
          cpuUsagePercent: 17.5,
          ramUsageBytes: 8606711808,
          governedCaptureVolumeId: 'active-capture-volume',
          activeTimePercent: 11.2,
          transferRateBytesPerSecond: 11010048,
          availableStorageBytes: 812334567790
        }
      }
    });
  });

  it('can self-materialize one sealed synthetic dataset when no artifact root is provided', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-dashboard-timepoint-self-')
    );
    const outputDirectory = path.join(tempRoot, 'resolver');

    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory
    });
  });
});
