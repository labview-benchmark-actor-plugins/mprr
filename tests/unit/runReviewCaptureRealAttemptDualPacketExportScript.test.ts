import * as crypto from 'node:crypto';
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
  'runReviewCaptureRealAttemptDualPacketExport.js'
);

const recorderProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-recorder',
  'ReviewCaptureTransportRecorder.csproj'
);

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

function sha256Hex(payload: Buffer) {
  return crypto.createHash('sha256').update(payload).digest('hex');
}

describe('runReviewCaptureRealAttemptDualPacketExport script', () => {
  it(
    'bridges one sealed real attempt into the governed short and long packet TDMS family',
    { timeout: 30000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-attempt-dual-packet-'));
      const outputDirectory = path.join(tempRoot, 'attempt-output');
      const framesDirectory = path.join(outputDirectory, 'frames');
      fs.mkdirSync(framesDirectory, { recursive: true });

      const attemptId = 'vihs-real-attempt-dual-packet-smoke';
      const frameEntries = Array.from({ length: 8 }, (_, index) => {
        const payload = Buffer.from(`frame-payload-${index}`, 'utf8');
        const relativeImagePath = path.join('frames', `frame-${String(index).padStart(4, '0')}.png`);
        fs.writeFileSync(path.join(outputDirectory, relativeImagePath), payload);
        return {
          frameIndex: index,
          relativeMilliseconds: index * 80,
          imagePath: relativeImagePath.replace(/\\/g, '/'),
          sha256: sha256Hex(payload),
          byteCount: payload.length,
          geometry: {
            widthPixels: 1280,
            heightPixels: 800
          },
          authorityClassification: 'authoritative'
        };
      });

      const runManifestPath = path.join(outputDirectory, 'run-manifest.json');
      fs.writeFileSync(
        runManifestPath,
        `${JSON.stringify(
          {
            schemaVersion: 'review-capture-run-manifest-v1',
            runId: `${attemptId}-review-capture`,
            attemptId,
            surfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt',
            targetFps: 12,
            frames: frameEntries
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      const reviewCaptureFinalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
      fs.writeFileSync(
        reviewCaptureFinalReceiptPath,
        `${JSON.stringify(
          {
            attemptId,
            outputDirectory,
            manifestPath: runManifestPath,
            authorityStatus: 'authoritative',
            finalStatus: 'sealed'
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      const rawEventLogPath = path.join(tempRoot, 'operator-events.jsonl');
      fs.writeFileSync(
        rawEventLogPath,
        [
          JSON.stringify({
            schemaVersion: 'windows-host-operator-event-v1',
            kind: 'cursor-sample',
            relativeMilliseconds: 20,
            sourceCursorX: 640,
            sourceCursorY: 360,
            pointerStatusFlags: 1
          }),
          JSON.stringify({
            schemaVersion: 'windows-host-operator-event-v1',
            kind: 'click',
            relativeMilliseconds: 95,
            sourceCursorX: 640,
            sourceCursorY: 360,
            buttonId: 1,
            transitionId: 1,
            modifierFlags: 0
          })
        ].join('\n') + '\n',
        'utf8'
      );

      const transportOutputDirectory = path.join(outputDirectory, 'operator-event-transport');
      fs.mkdirSync(transportOutputDirectory, { recursive: true });
      const transportResult = spawnSync(
        'dotnet',
        [
          'run',
          '--project',
          recorderProject,
          '--',
          '--event-log-path',
          rawEventLogPath,
          '--output-dir',
          transportOutputDirectory,
          '--attempt-id',
          attemptId,
          '--target-fps',
          '12',
          '--captured-frame-count',
          '8',
          '--source-monitor-bounds-json',
          '{"x":0,"y":0,"width":1280,"height":800}'
        ],
        {
          cwd: outputDirectory,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(transportResult.status, transportResult.stderr || transportResult.stdout).toBe(0);
      const transportSummary = JSON.parse(transportResult.stdout) as Record<string, unknown>;

      const operatorEventDirectory = path.join(outputDirectory, 'operator-event-recorder');
      fs.mkdirSync(operatorEventDirectory, { recursive: true });
      const operatorEventFinalReceiptPath = path.join(
        operatorEventDirectory,
        'operator-event-recorder-final.json'
      );
      fs.writeFileSync(
        operatorEventFinalReceiptPath,
        `${JSON.stringify(
          {
            schemaVersion: 'vm-attempt-operator-event-recorder-final-v1',
            attemptId,
            authorityStatus: 'authoritative',
            outputDirectory,
            files: {
              transportOutputDirectory
            },
            transport: transportSummary
          },
          null,
          2
        )}\n`,
        'utf8'
      );

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--review-capture-final-receipt-path',
          reviewCaptureFinalReceiptPath,
          '--operator-event-final-receipt-path',
          operatorEventFinalReceiptPath,
          '--output-dir',
          outputDirectory,
          '--json'
        ],
        {
          cwd: outputDirectory,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        attemptId,
        outputDirectory,
        authoritativeOutcome: 'authoritative',
        shortPacketPath: 'short.tdms',
        longPacketPath: 'long.tdms',
        manifestPath: 'dual-packet-manifest.json',
        correlationReceiptPath: 'dual-packet-correlation-receipt.json',
        shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
        longPacketCount: 8
      });
      expect(Number(payload.shortPacketCount)).toBeGreaterThan(Number(payload.longPacketCount));

      const shortPacketPath = path.join(outputDirectory, 'short.tdms');
      const longPacketPath = path.join(outputDirectory, 'long.tdms');
      const manifestPath = path.join(outputDirectory, 'dual-packet-manifest.json');
      const correlationReceiptPath = path.join(outputDirectory, 'dual-packet-correlation-receipt.json');
      const analysisSummaryPath = path.join(outputDirectory, 'short-packet-analysis-summary.json');
      const exportReceiptPath = path.join(outputDirectory, 'real-attempt-dual-packet-export-receipt.json');

      for (const filePath of [
        shortPacketPath,
        longPacketPath,
        manifestPath,
        correlationReceiptPath,
        analysisSummaryPath,
        exportReceiptPath
      ]) {
        expect(fs.existsSync(filePath)).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(0);
      }

      const manifest = readJson(manifestPath);
      const correlationReceipt = readJson(correlationReceiptPath);
      const analysisSummary = readJson(analysisSummaryPath);
      const exportReceipt = readJson(exportReceiptPath);

      expect(manifest).toMatchObject({
        SchemaVersion: 'mprr-dual-packet-manifest-v1',
        AttemptId: attemptId,
        TransportSchemaId: 'mprr-real-attempt-dual-packet-export-v1',
        PrimaryAnalysisSurface: 'short-packet'
      });
      expect((manifest.StreamArtifacts as Array<Record<string, unknown>>).map((entry) => entry.StreamId)).toEqual(
        ['short-packet', 'long-packet']
      );

      expect(correlationReceipt).toMatchObject({
        SchemaVersion: 'mprr-dual-packet-correlation-receipt-v1',
        AttemptId: attemptId,
        TimingAuthorityId: 'review-capture-relative-milliseconds-100ns'
      });
      expect(correlationReceipt.FrameCorrelations).toHaveLength(8);
      expect(
        (correlationReceipt.FrameCorrelations as Array<Record<string, unknown>>).every(
          (entry) => entry.CorrelationOutcome === 'authoritative'
        )
      ).toBe(true);

      expect(analysisSummary).toMatchObject({
        SchemaVersion: 'mprr-dual-packet-short-analysis-summary-v1',
        AnalysisSource: 'short-packet',
        FrameCount: 8
      });
      expect(analysisSummary.CountsByPacketKind).toMatchObject({
        'frame-start': 8,
        'frame-end': 8,
        'governed-trigger': 2
      });

      expect(exportReceipt).toMatchObject({
        SchemaVersion: 'mprr-real-attempt-dual-packet-export-receipt-v1',
        AttemptId: attemptId,
        AuthoritativeOutcome: 'authoritative',
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
        FrameCount: 8,
        LongPacketFrameCount: 8,
        PrimaryAnalysisSurface: 'short-packet'
      });
      expect((exportReceipt.StreamSummaries as Array<Record<string, unknown>>)).toHaveLength(2);
    }
  );
});
