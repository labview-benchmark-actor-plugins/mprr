import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const writerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-dual-packet-self-test-writer',
  'ReviewCaptureDualPacketSelfTestWriter.csproj'
);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('ReviewCaptureDualPacketSelfTestWriter dotnet project', () => {
  it('retains one authoritative short.tdms and long.tdms self-test live-capture proof', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-live-'));
    const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
    const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
    const outputDirectory = path.join(tempRoot, 'output');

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

    const result = spawnSync(
      'dotnet',
      [
        'run',
        '--project',
        writerProject,
        '--',
        '--surface-metadata-path',
        surfaceMetadataPath,
        '--ground-truth-ledger-path',
        groundTruthLedgerPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-self-test-live-smoke'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const summary = JSON.parse(result.stdout);
    expect(summary).toMatchObject({
      attemptId: 'mprr-self-test-live-smoke',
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

    const receiptPath = path.join(outputDirectory, 'dual-packet-live-capture-receipt.json');
    const manifestPath = path.join(outputDirectory, 'dual-packet-manifest.json');
    const correlationReceiptPath = path.join(outputDirectory, 'dual-packet-correlation-receipt.json');
    const analysisSummaryPath = path.join(outputDirectory, 'short-packet-analysis-summary.json');
    const shortPacketPath = path.join(outputDirectory, 'short.tdms');
    const longPacketPath = path.join(outputDirectory, 'long.tdms');

    for (const filePath of [
      receiptPath,
      manifestPath,
      correlationReceiptPath,
      analysisSummaryPath,
      shortPacketPath,
      longPacketPath
    ]) {
      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(0);
    }

    const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8').replace(/^\uFEFF/, ''));
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8').replace(/^\uFEFF/, ''));
    const correlationReceipt = JSON.parse(
      fs.readFileSync(correlationReceiptPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const analysisSummary = JSON.parse(
      fs.readFileSync(analysisSummaryPath, 'utf8').replace(/^\uFEFF/, '')
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'mprr-self-test-dual-packet-live-capture-v1',
      authoritativeOutcome: 'authoritative',
      primaryAnalysisSurface: 'short-packet',
      readerFriendlyShortPacketStream: true,
      manifestPath: 'dual-packet-manifest.json',
      correlationReceiptPath: 'dual-packet-correlation-receipt.json',
      shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json'
    });

    expect(manifest).toMatchObject({
      schemaVersion: 'mprr-dual-packet-manifest-v1',
      attemptId: 'mprr-self-test-live-smoke',
      packetSchemaId: '2.0',
      primaryAnalysisSurface: 'short-packet'
    });
    expect(manifest.streamArtifacts).toHaveLength(2);
    expect(manifest.streamArtifacts[0]).toMatchObject({
      streamId: 'short-packet',
      relativePath: 'short.tdms',
      role: 'primary-analysis-surface',
      packetCount: 20
    });
    expect(manifest.streamArtifacts[1]).toMatchObject({
      streamId: 'long-packet',
      relativePath: 'long.tdms',
      role: 'payload-surface',
      packetCount: 4
    });

    expect(correlationReceipt).toMatchObject({
      schemaVersion: 'mprr-dual-packet-correlation-receipt-v1',
      attemptId: 'mprr-self-test-live-smoke'
    });
    expect(correlationReceipt.frameCorrelations).toHaveLength(4);
    expect(
      correlationReceipt.frameCorrelations.every(
        (entry: { correlationOutcome: string; driftClass: string }) =>
          entry.correlationOutcome === 'authoritative' && entry.driftClass === 'none'
      )
    ).toBe(true);

    expect(analysisSummary).toMatchObject({
      schemaVersion: 'mprr-dual-packet-short-analysis-summary-v1',
      analysisSource: 'short-packet',
      frameCount: 4
    });
    expect(analysisSummary.countsByPacketKind).toMatchObject({
      'frame-start': 4,
      'frame-end': 4,
      'operator-annotation': 4,
      'cursor-sample': 1,
      click: 1,
      keyboard: 2,
      'ungoverned-trigger': 2,
      'governed-trigger': 2
    });
  });
});
