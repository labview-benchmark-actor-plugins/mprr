import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const scriptsDirectory = path.resolve(__dirname, '..', '..', 'scripts');
const producerScriptPath = path.join(scriptsDirectory, 'runReviewCaptureRealFrameAttemptProducer.js');
const surfaceScriptPath = path.join(
  scriptsDirectory,
  'runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurface.js'
);
const resolverScriptPath = path.join(
  scriptsDirectory,
  'runReviewCaptureSuccessorShadowDashboardTimepointResolver.js'
);
const loaderScriptPath = path.join(
  scriptsDirectory,
  'loadSuccessorShadowDashboardTimepointResolverProfile.js'
);

const frameOnePath = path.resolve(
  __dirname,
  '..',
  'fixtures',
  'successor-shadow-benchmark-frames',
  'frame-one.png'
);
const frameTwoPath = path.resolve(
  __dirname,
  '..',
  'fixtures',
  'successor-shadow-benchmark-frames',
  'frame-two.png'
);

const placeholderBase64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+bY7sAAAAASUVORK5CYII=';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const producer = require(producerScriptPath) as { expectedReceiptSchema: string };
// eslint-disable-next-line @typescript-eslint/no-var-requires
const resolver = require(resolverScriptPath) as {
  materializeSyntheticDataset: (
    outputDirectory: string,
    profile: Record<string, unknown>,
    frameImages?: { frameOneBytes?: Buffer; frameTwoBytes?: Buffer } | null
  ) => string;
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const loader = require(loaderScriptPath) as {
  defaultSuccessorShadowDashboardTimepointResolverProfilePath: string;
  loadSuccessorShadowDashboardTimepointResolverProfile: (
    profilePath: string
  ) => Record<string, unknown>;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<
    string,
    unknown
  >;
}

function sha256(buffer: Buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function framePayloads(longArtifact: Record<string, unknown>) {
  return (longArtifact.packets as Array<Record<string, unknown>>).filter(
    (packet) => packet.packetKind === 'frame-payload'
  );
}

function shadowSegmentPaths(readyReceiptPath: string) {
  const readyReceipt = readJson(readyReceiptPath);
  const successorShadow = readyReceipt.successorShadow as Record<string, string>;
  const shadowDirectory = successorShadow.shadowDirectory;
  const segmentDirectory = path.join(shadowDirectory, 'segments', 'segment-0001');
  return {
    longArtifactPath: path.join(segmentDirectory, 'successor-long.tdms'),
    screenshotFallbackPath: path.join(
      segmentDirectory,
      'successor-shadow-segment-screenshot-fallback.png'
    )
  };
}

describe('runReviewCaptureRealFrameAttemptProducer script', () => {
  it('materializes an attempt whose frame-payload long packets carry the real captured frame bytes', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-frame-producer-'));
    const outputDir = path.join(tempRoot, 'attempt');

    const result = spawnSync(
      'node',
      [
        producerScriptPath,
        '--frame-one',
        frameOnePath,
        '--frame-two',
        frameTwoPath,
        '--output-dir',
        outputDir,
        '--json'
      ],
      { cwd: tempRoot, encoding: 'utf8', shell: false }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const receipt = JSON.parse(result.stdout) as Record<string, any>;

    const frameOneBytes = fs.readFileSync(frameOnePath);
    const frameTwoBytes = fs.readFileSync(frameTwoPath);
    const frameOneBase64 = frameOneBytes.toString('base64');
    const frameTwoBase64 = frameTwoBytes.toString('base64');

    expect(receipt.schemaVersion).toBe(producer.expectedReceiptSchema);
    expect(receipt.framesAreDistinct).toBe(true);
    expect(receipt.frameOne.sha256).toBe(sha256(frameOneBytes));
    expect(receipt.frameTwo.sha256).toBe(sha256(frameTwoBytes));
    expect(receipt.frameOne.byteCount).toBe(frameOneBytes.length);
    expect(receipt.frameTwo.byteCount).toBe(frameTwoBytes.length);

    const { longArtifactPath, screenshotFallbackPath } = shadowSegmentPaths(receipt.readyReceiptPath);
    const longArtifact = readJson(longArtifactPath);
    const payloads = framePayloads(longArtifact);
    expect(payloads).toHaveLength(2);
    expect(payloads[0]).toMatchObject({
      frameId: 'frame-0001',
      payloadByteCount: frameOneBytes.length,
      payloadBytesBase64: frameOneBase64
    });
    expect(payloads[1]).toMatchObject({
      frameId: 'frame-0002',
      payloadByteCount: frameTwoBytes.length,
      payloadBytesBase64: frameTwoBase64
    });
    expect(payloads[0].payloadBytesBase64).not.toBe(payloads[1].payloadBytesBase64);

    // The screenshot fallback stays byte-equivalent to frame-0001, satisfying the
    // resolver's byte-equivalent same-packet reconstruction gate.
    expect(fs.readFileSync(screenshotFallbackPath).equals(frameOneBytes)).toBe(true);
  });

  it('replays through the shipped surface so the scrubber walks the two distinct real frames', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-frame-surface-'));
    const outputDir = path.join(tempRoot, 'attempt');

    const producerResult = spawnSync(
      'node',
      [
        producerScriptPath,
        '--frame-one',
        frameOnePath,
        '--frame-two',
        frameTwoPath,
        '--output-dir',
        outputDir,
        '--json'
      ],
      { cwd: tempRoot, encoding: 'utf8', shell: false }
    );
    expect(producerResult.status, producerResult.stderr || producerResult.stdout).toBe(0);
    const receipt = JSON.parse(producerResult.stdout) as Record<string, any>;

    const surfaceOutputDir = path.join(tempRoot, 'surface');
    const surfaceResult = spawnSync(
      'node',
      [
        surfaceScriptPath,
        '--artifact-root',
        receipt.attemptOutputDirectory,
        '--output-dir',
        surfaceOutputDir,
        '--json'
      ],
      { cwd: tempRoot, encoding: 'utf8', shell: false }
    );
    expect(surfaceResult.status, surfaceResult.stderr || surfaceResult.stdout).toBe(0);

    const imagesDir = path.join(surfaceOutputDir, 'packet-derived-images');
    const images = fs
      .readdirSync(imagesDir)
      .filter((name) => name.endsWith('.png'))
      .sort();
    expect(images).toHaveLength(2);
    const shas = images.map((name) => sha256(fs.readFileSync(path.join(imagesDir, name))));
    expect(shas[0]).not.toBe(shas[1]);
    expect(shas).toContain(sha256(fs.readFileSync(frameOnePath)));
    expect(shas).toContain(sha256(fs.readFileSync(frameTwoPath)));
  });

  it('keeps the synthetic self-test dataset on the byte-identical placeholder when no frames are supplied', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-frame-synthetic-'));
    const profile = loader.loadSuccessorShadowDashboardTimepointResolverProfile(
      loader.defaultSuccessorShadowDashboardTimepointResolverProfilePath
    );
    const attemptOutputDirectory = resolver.materializeSyntheticDataset(tempRoot, profile);
    const readyReceiptFileName = (profile.datasetContract as Record<string, string>)
      .readyReceiptFileName;
    const { longArtifactPath } = shadowSegmentPaths(
      path.join(attemptOutputDirectory, readyReceiptFileName)
    );
    const payloads = framePayloads(readJson(longArtifactPath));
    expect(payloads).toHaveLength(2);
    expect(payloads[0].payloadBytesBase64).toBe(placeholderBase64);
    expect(payloads[1].payloadBytesBase64).toBe(placeholderBase64);
  });

  it('rejects a non-PNG frame input at the boundary', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-frame-reject-'));
    const notPng = path.join(tempRoot, 'not-a-frame.txt');
    fs.writeFileSync(notPng, 'this is not a png', 'utf8');
    const result = spawnSync(
      'node',
      [
        producerScriptPath,
        '--frame-one',
        notPng,
        '--frame-two',
        frameTwoPath,
        '--output-dir',
        path.join(tempRoot, 'attempt'),
        '--json'
      ],
      { cwd: tempRoot, encoding: 'utf8', shell: false }
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('is not a PNG');
  });
});
