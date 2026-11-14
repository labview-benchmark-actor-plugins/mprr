import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const engineProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-engine',
  'ReviewCaptureEngine.csproj'
);
const engineAssembly = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-engine',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureEngine.dll'
);

describe('ReviewCaptureEngine stop-file mode', () => {
  it('seals one attempt-style manifest when one stop file is written', () => {
    if (!fs.existsSync(engineAssembly)) {
      const buildResult = spawnSync('dotnet', ['build', engineProject, '-nologo'], {
        cwd: path.dirname(engineProject),
        encoding: 'utf8',
        shell: false
      });
      expect(buildResult.status, buildResult.stderr || buildResult.stdout).toBe(0);
    }

    const outputDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'vihs-review-capture-engine-stopfile-')
    );
    const stopFilePath = path.join(outputDirectory, 'stop.json');
    const runId = `attempt-stop-file-${path.basename(outputDirectory)}`;
    const setupProfilePath = path.join(outputDirectory, 'setup-profile.json');
    fs.writeFileSync(
      setupProfilePath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-setup-profile-v1',
          capturedAtUtc: '2026-04-10T09:40:00.000Z',
          hostPlatform: 'windows-host-with-wsl-controller',
          storageVolumes: [{ driveLetter: 'E' }]
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const harness = `
const fs = require('fs');
const { spawn } = require('child_process');
const outputDirectory = ${JSON.stringify(outputDirectory)};
const stopFilePath = ${JSON.stringify(stopFilePath)};
const runId = ${JSON.stringify(runId)};
const child = spawn(
  'dotnet',
  [
    ${JSON.stringify(engineAssembly)},
    '--output-dir',
    outputDirectory,
    '--run-id',
    runId,
    '--attempt-id',
    runId,
    '--surface-id',
    'windows-host-primary-monitor-virtualbox-full-attempt',
    '--validation-sink-id',
    'review-capture-attempt-primary-monitor-v1',
    '--ffmpeg-path',
    '/usr/bin/ffmpeg',
    '--target-fps',
    '1',
    '--setup-profile-path',
    ${JSON.stringify(setupProfilePath)},
    '--expected-capture-geometry-json',
    '{"widthPixels":320,"heightPixels":240}',
    '--stop-file',
    stopFilePath,
    '--emit-derived-video',
    'true',
    '--run-schema-version',
    'review-capture-attempt-run-v1',
    '--ffmpeg-args-json',
    '["-f","lavfi","-i","testsrc=size=320x240:rate=30"]'
  ],
  { cwd: outputDirectory, stdio: ['ignore', 'pipe', 'pipe'] }
);
let stdout = '';
let stderr = '';
child.stdout.setEncoding('utf8');
child.stderr.setEncoding('utf8');
child.stdout.on('data', (chunk) => { stdout += chunk; });
child.stderr.on('data', (chunk) => { stderr += chunk; });
setTimeout(() => {
  fs.writeFileSync(
    stopFilePath,
    JSON.stringify({ requestedAt: new Date().toISOString(), reason: 'test-stop' }) + '\\n',
    'utf8'
  );
}, 1500);
const watchdog = setTimeout(() => {
  try { child.kill('SIGKILL'); } catch {}
  process.stdout.write(JSON.stringify({ timedOut: true, stdout, stderr }));
}, 20000);
child.on('exit', (code, signal) => {
  clearTimeout(watchdog);
  process.stdout.write(JSON.stringify({ code, signal, stdout, stderr }));
});
`;

    const result = spawnSync('node', ['-e', harness], {
      cwd: outputDirectory,
      encoding: 'utf8',
      shell: false,
      timeout: 30000
    });

    expect(result.status).toBe(0);
    const harnessPayload = JSON.parse(result.stdout.trim());
    expect(harnessPayload.timedOut).not.toBe(true);
    expect(harnessPayload.code, harnessPayload.stderr).toBe(0);

    const payload = JSON.parse(String(harnessPayload.stdout).trim());
    expect(payload.captureMode).toBe('until-stop-file');
    expect(payload.frameCount).toBeGreaterThanOrEqual(1);
    expect(payload.attemptSummaryPath).toBe(path.join(outputDirectory, 'attempt-summary.json'));
    expect(payload.frameLedgerPath).toBe(path.join(outputDirectory, 'frame-ledger.jsonl'));
    expect(payload.tailIndexPath).toBe(path.join(outputDirectory, 'tail-index.json'));
    expect(payload.setupProfilePath).toBe('setup-profile.json');
    expect(payload.bufferTelemetry.backlogEventCount).toBeGreaterThanOrEqual(0);
    expect(payload.bufferTelemetry.backlogEvents).toBeUndefined();
    expect(payload.bufferTelemetry.overflowEvents).toBeUndefined();

    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    const attemptSummaryPath = path.join(outputDirectory, 'attempt-summary.json');
    const tailIndexPath = path.join(outputDirectory, 'tail-index.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const attemptSummary = JSON.parse(fs.readFileSync(attemptSummaryPath, 'utf8'));
    const tailIndex = JSON.parse(fs.readFileSync(tailIndexPath, 'utf8'));
    expect(manifest.schemaVersion).toBe('review-capture-attempt-run-v1');
    expect(manifest.captureMode).toBe('until-stop-file');
    expect(manifest.setupProfile).toMatchObject({
      path: 'setup-profile.json',
      hostPlatform: 'windows-host-with-wsl-controller'
    });
    expect(manifest.frames.length).toBeGreaterThanOrEqual(1);
    expect(manifest.frameLedgerDiagnostics.authorityStatus).toBe('authoritative');
    expect(manifest.bufferTelemetry.sealedFrameCount).toBeGreaterThanOrEqual(1);
    expect(manifest.bufferTelemetry.targetTailFrames).toBe(10);
    expect(manifest.bufferTelemetry.minTailFrames).toBe(5);
    expect(manifest.bufferTelemetry.backlogEventCount).toBeGreaterThanOrEqual(0);
    expect(manifest.bufferTelemetry.backlogEvents).toHaveLength(
      manifest.bufferTelemetry.backlogEventCount
    );
    expect(manifest.bufferTelemetry.tailFloorSatisfied).toBe(true);
    expect(attemptSummary.captureState).toBe('sealed');
    expect(attemptSummary.setupProfile).toMatchObject({
      path: 'setup-profile.json'
    });
    expect(tailIndex.frameCount).toBeGreaterThanOrEqual(1);
    expect(tailIndex.nominalHorizonUs).toBeGreaterThanOrEqual(1_000_000);

    const videoPath = path.join(outputDirectory, 'review-capture.mp4');
    expect(fs.existsSync(videoPath)).toBe(true);
  }, 40000);
});
