import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const liveCaptureScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSelfTestDualPacketLiveCapture.js'
);
const consolidationScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureDualPacketPostSealConsolidation.js'
);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeSelfTestInputs(root: string) {
  const surfaceMetadataPath = path.join(root, 'surface-metadata.json');
  const groundTruthLedgerPath = path.join(root, 'ground-truth-ledger.json');

  writeJson(surfaceMetadataPath, {
    schemaVersion: 'mprr-self-test-surface-v1',
    surfaceId: 'mprr-windows-primary-monitor-self-test',
    logicalSurface: { width: 1600, height: 900 },
    fiducials: {
      binaryStripRect: { x: 96, y: 96, width: 1408, height: 68 },
      cornerMarkers: [
        { markerId: 'corner-top-left', rect: { x: 96, y: 40, width: 48, height: 48 }, insetPixels: 12 },
        { markerId: 'corner-top-right', rect: { x: 1456, y: 40, width: 48, height: 48 }, insetPixels: 12 },
        { markerId: 'corner-bottom-left', rect: { x: 96, y: 812, width: 48, height: 48 }, insetPixels: 12 },
        { markerId: 'corner-bottom-right', rect: { x: 1456, y: 812, width: 48, height: 48 }, insetPixels: 12 }
      ]
    },
    labels: [
      { elementId: 'label-alpha', label: 'LABEL ALPHA', color: '#D1E3FF', rect: { x: 96, y: 360, width: 440, height: 60 } },
      { elementId: 'label-beta', label: 'LABEL BETA', color: '#DDF4E4', rect: { x: 580, y: 360, width: 440, height: 60 } },
      { elementId: 'label-gamma', label: 'LABEL GAMMA', color: '#FBE7C6', rect: { x: 1064, y: 360, width: 440, height: 60 } }
    ],
    clickTargets: [
      { elementId: 'click-target-alpha', label: 'CLICK TARGET ALPHA', color: '#2A6FDB', rect: { x: 96, y: 452, width: 440, height: 118 } },
      { elementId: 'click-target-beta', label: 'CLICK TARGET BETA', color: '#2F8F5B', rect: { x: 580, y: 452, width: 440, height: 118 } },
      { elementId: 'click-target-gamma', label: 'CLICK TARGET GAMMA', color: '#CE7B20', rect: { x: 1064, y: 452, width: 440, height: 118 } }
    ],
    triggers: [
      { elementId: 'trigger-start', label: 'F1 / TRIGGER START', color: '#F6E7A1', keyBinding: 'F1', rect: { x: 96, y: 608, width: 440, height: 86 } },
      { elementId: 'trigger-mark', label: 'F2 / TRIGGER MARK', color: '#FAD7A0', keyBinding: 'F2', rect: { x: 580, y: 608, width: 440, height: 86 } },
      { elementId: 'trigger-stop', label: 'F3 / TRIGGER STOP', color: '#F5C6C6', keyBinding: 'F3', rect: { x: 1064, y: 608, width: 440, height: 86 } }
    ]
  });

  writeJson(groundTruthLedgerPath, {
    schemaVersion: 'mprr-self-test-ground-truth-ledger-v1',
    timingAuthority: { tickIntervalMilliseconds: 10 },
    binaryStripEncoding: { prefixBits: '10100101' },
    eventSchedule: {
      inputDriven: [
        { eventId: 'trigger-start-fire' },
        { eventId: 'click-target-beta-press' },
        { eventId: 'trigger-mark-fire' }
      ]
    }
  });

  return { surfaceMetadataPath, groundTruthLedgerPath };
}

function runLiveCapture(tempRoot: string, attemptId: string) {
  const { surfaceMetadataPath, groundTruthLedgerPath } = writeSelfTestInputs(tempRoot);
  const liveOutputDirectory = path.join(tempRoot, `${attemptId}-live`);
  const result = spawnSync(
    'node',
    [
      liveCaptureScriptPath,
      '--surface-metadata-path',
      surfaceMetadataPath,
      '--ground-truth-ledger-path',
      groundTruthLedgerPath,
      '--output-dir',
      liveOutputDirectory,
      '--attempt-id',
      attemptId,
      '--json'
    ],
    {
      cwd: tempRoot,
      encoding: 'utf8',
      shell: false
    }
  );

  expect(result.status, result.stderr || result.stdout).toBe(0);
  return liveOutputDirectory;
}

describe('runReviewCaptureDualPacketPostSealConsolidation script', () => {
  it('retains one authoritative consolidated artifact plus verification and live-progress receipts', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-consolidation-'));
    const liveOutputDirectory = runLiveCapture(tempRoot, 'mprr-dual-packet-consolidation-smoke');
    const consolidationOutputDirectory = path.join(tempRoot, 'consolidation-output');

    const result = spawnSync(
      'node',
      [
        consolidationScriptPath,
        '--input-dir',
        liveOutputDirectory,
        '--output-dir',
        consolidationOutputDirectory,
        '--attempt-id',
        'mprr-dual-packet-consolidation-smoke',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      attemptId: 'mprr-dual-packet-consolidation-smoke',
      outputDirectory: consolidationOutputDirectory,
      mergeAuthorityClass: 'authoritative-merge',
      verificationOutcome: 'authoritative',
      consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
      verificationReceiptPath: 'dual-packet-verification-receipt.json'
    });

    const artifactPath = path.join(consolidationOutputDirectory, 'consolidated.tdms');
    const consolidationReceiptPath = path.join(
      consolidationOutputDirectory,
      'dual-packet-consolidation-receipt.json'
    );
    const verificationReceiptPath = path.join(
      consolidationOutputDirectory,
      'dual-packet-verification-receipt.json'
    );
    const statePath = path.join(consolidationOutputDirectory, 'vm-live-progress-state.json');

    for (const filePath of [artifactPath, consolidationReceiptPath, verificationReceiptPath, statePath]) {
      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(0);
    }

    const consolidationReceipt = JSON.parse(
      fs.readFileSync(consolidationReceiptPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const verificationReceipt = JSON.parse(
      fs.readFileSync(verificationReceiptPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8').replace(/^\uFEFF/, ''));

    expect(consolidationReceipt).toMatchObject({
      schemaVersion: 'mprr-dual-packet-consolidation-receipt-v1',
      attemptId: 'mprr-dual-packet-consolidation-smoke',
      mergeAuthorityClass: 'authoritative-merge',
      verificationOutcome: 'authoritative',
      consolidatedArtifactRelativePath: 'consolidated.tdms'
    });
    expect(verificationReceipt).toMatchObject({
      schemaVersion: 'mprr-dual-packet-verification-receipt-v1',
      attemptId: 'mprr-dual-packet-consolidation-smoke',
      verificationOutcome: 'authoritative',
      mergeAuthorityClass: 'authoritative-merge',
      manifestCoherenceOutcome: 'authoritative',
      correlationCompletenessOutcome: 'authoritative',
      startSkewClass: 'within-threshold',
      stopSkewClass: 'within-threshold'
    });
    expect(state).toMatchObject({
      overallStatus: 'completed',
      currentPhase: {
        id: 'post-seal-consolidation',
        label: 'Post-seal consolidation',
        status: 'completed'
      },
      operatorAction: {
        status: 'complete'
      }
    });
    expect(String(state.currentPhase.detail)).toContain('Merge status: verified');
    expect(String(state.currentPhase.detail)).toContain('ETA 0s');
  });

  it('retains one failed-merge classification when a required raw stream is missing', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-consolidation-fail-'));
    const liveOutputDirectory = runLiveCapture(tempRoot, 'mprr-dual-packet-consolidation-fail');
    fs.rmSync(path.join(liveOutputDirectory, 'long.tdms'));
    const consolidationOutputDirectory = path.join(tempRoot, 'consolidation-output');

    const result = spawnSync(
      'node',
      [
        consolidationScriptPath,
        '--input-dir',
        liveOutputDirectory,
        '--output-dir',
        consolidationOutputDirectory,
        '--attempt-id',
        'mprr-dual-packet-consolidation-fail',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      mergeAuthorityClass: 'failed-merge',
      verificationOutcome: 'failed',
      consolidatedArtifactPath: null
    });

    const verificationReceipt = JSON.parse(
      fs.readFileSync(
        path.join(consolidationOutputDirectory, 'dual-packet-verification-receipt.json'),
        'utf8'
      ).replace(/^\uFEFF/, '')
    );
    const state = JSON.parse(
      fs.readFileSync(
        path.join(consolidationOutputDirectory, 'vm-live-progress-state.json'),
        'utf8'
      ).replace(/^\uFEFF/, '')
    );

    expect(verificationReceipt.mergeAuthorityClass).toBe('failed-merge');
    expect(verificationReceipt.verificationOutcome).toBe('failed');
    expect(verificationReceipt.issues).toEqual(
      expect.arrayContaining([expect.stringContaining('Missing raw stream long.tdms')])
    );
    expect(state.overallStatus).toBe('failed');
    expect(state.operatorAction.status).toBe('blocked');
  });
});
