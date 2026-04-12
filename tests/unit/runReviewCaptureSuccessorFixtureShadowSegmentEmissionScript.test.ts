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
  'runReviewCaptureSuccessorFixtureShadowSegmentEmission.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedShadowSegmentEmissionReceiptSchema: string;
};

describe('runReviewCaptureSuccessorFixtureShadowSegmentEmission script', () => {
  it('retains one successor shadow paired sealed segment beneath the attempt root', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-fixture-shadow-segment-emission-')
    );
    const attemptRoot = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-attempt');
    const attemptId = 'vihs-vm-guest-ready-from-zero-shadow-segment';

    const result = spawnSync(
      'node',
      [scriptPath, '--attempt-root', attemptRoot, '--attempt-id', attemptId, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedShadowSegmentEmissionReceiptSchema,
      authoritativeOutcome: 'authoritative',
      attemptId,
      attemptRoot,
      shadowDirectory: path.join(attemptRoot, 'successor-shadow'),
      governingRequirements: ['MPRR-REQ-168'],
      governingAdrs: ['ADR-0043'],
      fixtureLaneBoundary: {
        laneId: 'virtualbox-vm-guest-ready-from-zero',
        procedureKind: 'virtualbox-vm-guest-ready-from-zero',
        shadowActivationMode: 'explicit-opt-in-only',
        captureActivationPhase: 'capture-live'
      },
      publicationMode: 'sealed-only',
      targetSegmentDurationSeconds: 10,
      sharedSegmentIdentityField: 'segmentId',
      writerPublicationReceiptCount: 1,
      readerEvidenceReceiptCount: 1,
      sameSegmentScreenshotFallbackCount: 1
    });

    const retainedSegments = payload.retainedSegments as Array<Record<string, unknown>>;
    expect(retainedSegments).toHaveLength(1);
    expect(retainedSegments[0]).toMatchObject({
      segmentId: `${attemptId}-segment-0001`
    });
    expect(String(retainedSegments[0].shortArtifactPath)).toContain('successor-short.tdms');
    expect(String(retainedSegments[0].longArtifactPath)).toContain('successor-long.tdms');
    expect(String(retainedSegments[0].screenshotFallbackPath)).toContain(
      'successor-shadow-segment-screenshot-fallback.png'
    );
    expect(fs.existsSync(String(payload.runtimeManifestPath))).toBe(true);
    expect(fs.existsSync(String(payload.shadowContractReceiptPath))).toBe(true);
    expect(fs.existsSync(String(payload.receiptPath))).toBe(true);
  });
});
