import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const exportScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureRealAttemptDualPacketExport.js'
);

const consolidationScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureRealAttemptStreamingConsolidation.js'
);

const recorderProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-recorder',
  'ReviewCaptureTransportRecorder.csproj'
);

function sha256Hex(payload: Buffer) {
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function seedRealAttemptRawReplay(tempRoot: string, attemptId: string, frameCount = 16) {
  const outputDirectory = path.join(tempRoot, 'attempt-output');
  const framesDirectory = path.join(outputDirectory, 'frames');
  fs.mkdirSync(framesDirectory, { recursive: true });

  const frameEntries = Array.from({ length: frameCount }, (_, index) => {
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
  writeJson(runManifestPath, {
    schemaVersion: 'review-capture-run-manifest-v1',
    runId: `${attemptId}-review-capture`,
    attemptId,
    surfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt',
    targetFps: 12,
    frames: frameEntries
  });

  const reviewCaptureFinalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
  writeJson(reviewCaptureFinalReceiptPath, {
    attemptId,
    outputDirectory,
    manifestPath: runManifestPath,
    authorityStatus: 'authoritative',
    finalStatus: 'sealed'
  });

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
      String(frameCount),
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
  writeJson(operatorEventFinalReceiptPath, {
    schemaVersion: 'vm-attempt-operator-event-recorder-final-v1',
    attemptId,
    authorityStatus: 'authoritative',
    outputDirectory,
    files: {
      transportOutputDirectory
    },
    transport: transportSummary
  });

  const exportResult = spawnSync(
    'node',
    [
      exportScriptPath,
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

  expect(exportResult.status, exportResult.stderr || exportResult.stdout).toBe(0);
  return outputDirectory;
}

describe('runReviewCaptureRealAttemptStreamingConsolidation script', () => {
  it(
    'retains one streaming-safe consolidated artifact and verification receipt from a real-attempt raw replay family',
    { timeout: 30000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-attempt-consolidation-'));
      const attemptId = 'vihs-real-attempt-streaming-consolidation-smoke';
      const inputDirectory = seedRealAttemptRawReplay(tempRoot, attemptId, 16);

      const result = spawnSync(
        'node',
        [consolidationScriptPath, '--input-dir', inputDirectory, '--attempt-id', attemptId, '--json'],
        {
          cwd: inputDirectory,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        attemptId,
        inputDirectory,
        outputDirectory: inputDirectory,
        mergeAuthorityClass: 'authoritative-merge',
        verificationOutcome: 'authoritative',
        consolidatedArtifactPath: path.join(inputDirectory, 'consolidated.tdms'),
        consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
        verificationReceiptPath: 'dual-packet-verification-receipt.json'
      });

      const consolidatedArtifactPath = path.join(inputDirectory, 'consolidated.tdms');
      const consolidationReceiptPath = path.join(inputDirectory, 'dual-packet-consolidation-receipt.json');
      const verificationReceiptPath = path.join(inputDirectory, 'dual-packet-verification-receipt.json');

      for (const filePath of [consolidatedArtifactPath, consolidationReceiptPath, verificationReceiptPath]) {
        expect(fs.existsSync(filePath)).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(0);
      }

      const verificationReceipt = JSON.parse(
        fs.readFileSync(verificationReceiptPath, 'utf8').replace(/^\uFEFF/, '')
      );
      const consolidationReceipt = JSON.parse(
        fs.readFileSync(consolidationReceiptPath, 'utf8').replace(/^\uFEFF/, '')
      );

      expect(verificationReceipt).toMatchObject({
        schemaVersion: 'mprr-dual-packet-verification-receipt-v1',
        attemptId,
        verificationOutcome: 'authoritative',
        mergeAuthorityClass: 'authoritative-merge',
        readerMode: 'sequential-bounded-memory',
        failureStage: 'none',
        corruptionClass: 'none',
        manifestCoherenceOutcome: 'authoritative',
        correlationCompletenessOutcome: 'authoritative',
        startSkewClass: 'within-threshold',
        stopSkewClass: 'within-threshold'
      });
      expect(verificationReceipt.shortStream.packetCount).toBeGreaterThan(verificationReceipt.longStream.packetCount);
      expect(verificationReceipt.longStream.packetCount).toBe(16);
      expect(verificationReceipt.longStream.inputBytes).toBeGreaterThan(
        verificationReceipt.longStream.peakBufferedPacketBytes * 4
      );
      expect(verificationReceipt.verificationDurationMilliseconds).toBeGreaterThanOrEqual(0);
      expect(verificationReceipt.peakFrameMetadataEntries).toBe(16);

      expect(consolidationReceipt).toMatchObject({
        schemaVersion: 'mprr-dual-packet-consolidation-receipt-v1',
        attemptId,
        mergeAuthorityClass: 'authoritative-merge',
        verificationOutcome: 'authoritative',
        consolidatedArtifactRelativePath: 'consolidated.tdms'
      });
    }
  );
});
