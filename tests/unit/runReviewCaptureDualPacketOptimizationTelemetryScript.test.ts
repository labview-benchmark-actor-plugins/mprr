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
  'runReviewCaptureDualPacketOptimizationTelemetry.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSetSchema: string;
  expectedProfileReceiptSchema: string;
  expectedRuntimeTelemetrySchema: string;
};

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

describe('runReviewCaptureDualPacketOptimizationTelemetry script', () => {
  it('retains governed comparative optimization receipts for burst, soak, and resource-pressure profiles', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-optimization-'));
    const { surfaceMetadataPath, groundTruthLedgerPath } = writeSelfTestInputs(tempRoot);
    const outputDirectory = path.join(tempRoot, 'optimization-output');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--surface-metadata-path',
        surfaceMetadataPath,
        '--ground-truth-ledger-path',
        groundTruthLedgerPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-dual-packet-optimization-smoke',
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
      schemaVersion: script.expectedReceiptSetSchema,
      attemptId: 'mprr-dual-packet-optimization-smoke',
      outputDirectory,
      authoritativeOutcome: 'authoritative',
      implementedRequirements: ['MPRR-REQ-096'],
      nextGate: 'feature/mprr-self-test-post-seal-consolidation'
    });
    expect(payload.profileReceiptPaths).toHaveLength(3);
    expect(payload.preferredVariants).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          profileName: 'burst',
          preferredVariant: 'tuned',
          improvementClassification: 'budget-increase-reduced-long-overflow',
          profileOutcome: 'authoritative'
        }),
        expect.objectContaining({
          profileName: 'soak',
          preferredVariant: 'tuned',
          improvementClassification: 'spill-threshold-relaxed-authority-classification',
          profileOutcome: 'authoritative'
        }),
        expect.objectContaining({
          profileName: 'resource-pressure',
          preferredVariant: 'tuned',
          improvementClassification: 'degradation-policy-shed-long-backlog-before-short-risk',
          profileOutcome: 'authoritative'
        })
      ])
    );

    const receiptSetPath = path.join(outputDirectory, 'dual-packet-optimization-receipt-set.json');
    expect(fs.existsSync(receiptSetPath)).toBe(true);
    expect(fs.existsSync(payload.contractReceiptPath)).toBe(true);

    for (const receiptPath of payload.profileReceiptPaths as string[]) {
      expect(fs.existsSync(receiptPath)).toBe(true);
      const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8').replace(/^\uFEFF/, ''));
      expect(receipt.schemaVersion).toBe(script.expectedProfileReceiptSchema);
      expect(receipt.preferredVariant).toBe('tuned');
      for (const variantKey of ['baseline', 'tuned'] as const) {
        const variant = receipt[variantKey];
        expect(fs.existsSync(variant.liveCaptureReceiptPath)).toBe(true);
        expect(fs.existsSync(variant.shortPacketTelemetryPath)).toBe(true);
        expect(fs.existsSync(variant.longPacketTelemetryPath)).toBe(true);

        const shortTelemetry = JSON.parse(
          fs.readFileSync(variant.shortPacketTelemetryPath, 'utf8').replace(/^\uFEFF/, '')
        );
        const longTelemetry = JSON.parse(
          fs.readFileSync(variant.longPacketTelemetryPath, 'utf8').replace(/^\uFEFF/, '')
        );

        expect(shortTelemetry).toMatchObject({
          schemaVersion: script.expectedRuntimeTelemetrySchema,
          streamId: 'short-packet',
          profileName: receipt.profileName,
          variantId: variantKey
        });
        expect(longTelemetry).toMatchObject({
          schemaVersion: script.expectedRuntimeTelemetrySchema,
          streamId: 'long-packet',
          profileName: receipt.profileName,
          variantId: variantKey
        });
      }
    }
  });
});
