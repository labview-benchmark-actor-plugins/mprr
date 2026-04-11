import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  isProcessRunning: isStartProcessRunning,
  runCalibrationOraclePreflight,
  startVmAttemptReviewCapture,
  waitForCalibrationMetadata
} = require('../../scripts/startVmAttemptReviewCapture.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  isProcessRunning: isStopProcessRunning,
  stopVmAttemptReviewCapture
} = require('../../scripts/stopVmAttemptReviewCapture.js');

describe('VM attempt review capture scripts', () => {
  it('treats zombie children as exited for launcher and stopper liveness checks', () => {
    const zombieProcessId = 424242;
    const zombieProcStatPath = `/proc/${zombieProcessId}/stat`;
    const deps = {
      existsSyncImpl: (candidatePath: fs.PathLike) => String(candidatePath) === zombieProcStatPath,
      readFileSyncImpl: (candidatePath: fs.PathOrFileDescriptor) => {
        if (String(candidatePath) === zombieProcStatPath) {
          return `${zombieProcessId} (dotnet) Z 1 1 1 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n`;
        }
        throw new Error(`Unexpected read: ${String(candidatePath)}`);
      }
    };

    expect(isStartProcessRunning(zombieProcessId, deps)).toBe(false);
    expect(isStopProcessRunning(zombieProcessId, deps)).toBe(false);
  });

  it('writes one durable running-session receipt on start', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-vm-attempt-review-start-'));
    const sessionReceiptPath = path.join(tempRoot, 'attempt', 'review-capture-session.json');
    const spawnCalls: Array<{ command: string; args: string[] }> = [];

    const receipt = startVmAttemptReviewCapture(
      {
        attemptId: 'attempt-123',
        outputRoot: path.join(tempRoot, 'output'),
        sessionReceiptPath,
        targetFps: 18
      },
      {
        now: new Date('2026-04-09T23:59:00.000Z'),
        probeRuntimeImpl: () => ({
          linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
          windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
        }),
        probeValidationChokePointRuntimeImpl: () => ({
          command: 'probe',
          image: 'vi-history-suite-review-capture-validator:local',
          dockerCommand: 'docker.exe',
          dockerExtraArgs: ['--context', 'desktop-linux'],
          serverReachable: true,
          imageAvailable: true
        }),
        runCalibrationOraclePreflightImpl: () => ({
          schemaVersion: 'review-capture-calibration-preflight-v1',
          authorityStatus: 'authoritative',
          manifestPath: path.join(tempRoot, 'output', 'attempt-123', 'calibration-preflight', 'run-manifest.json')
        }),
        captureAuthoritativeScreenshotImpl: () => ({
          schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
          capturedAtUtc: '2026-04-09T23:59:00.100Z',
          outputPath: path.join(tempRoot, 'output', 'attempt-123', 'authoritative-host-screenshot-start.png'),
          receiptPath: path.join(tempRoot, 'output', 'attempt-123', 'authoritative-host-screenshot-start.json'),
          sha256: 'a'.repeat(64),
          screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
          authority: 'independent-host-screenshot-primary-monitor'
        }),
        captureHostSetupProfileImpl: () => ({
          schemaVersion: 'review-capture-setup-profile-v1',
          outputPath: path.join(tempRoot, 'output', 'attempt-123', 'setup-profile.json'),
          hostPlatform: 'windows-host-with-wsl-controller',
          storageVolumes: [{ driveLetter: 'E', roles: ['artifactRoot'] }]
        }),
        getPrimaryMonitorBoundsImpl: () => ({ x: 0, y: 0, width: 1280, height: 800 }),
        buildEngineAssemblyImpl: () => '/tmp/ReviewCaptureEngine.dll',
        spawnImpl: (command: string, args: string[]) => {
          spawnCalls.push({ command, args });
          return { pid: 43210, unref() {} };
        }
      }
    );

    expect(receipt.processId).toBe(43210);
    expect(receipt.outputDirectory.startsWith(path.join(tempRoot, 'output', 'attempt-123'))).toBe(true);
    expect(fs.existsSync(sessionReceiptPath)).toBe(true);
    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0].command).toBe('dotnet');
    expect(spawnCalls[0].args).toContain('--stop-file');
    expect(spawnCalls[0].args).toContain('--emit-derived-video');
    expect(spawnCalls[0].args).toContain('--max-ram-mib');
    expect(spawnCalls[0].args).toContain('2048');
    expect(spawnCalls[0].args).toContain('--target-tail-frames');
    expect(spawnCalls[0].args).toContain('180');
    expect(spawnCalls[0].args).toContain('--min-tail-frames');
    expect(spawnCalls[0].args).toContain('90');
    expect(spawnCalls[0].args).toContain('--setup-profile-path');
    expect(spawnCalls[0].args).toContain('--expected-capture-geometry-json');
    expect(spawnCalls[0].args).toContain('{"widthPixels":1280,"heightPixels":800}');
    expect(receipt.authorityStatus).toBe('unknown');
    expect(receipt.bufferGovernor).toEqual({
      maxRamMiB: 2048,
      targetTailFrames: 180,
      minTailFrames: 90
    });
    expect(receipt.validationChokePointRuntime.serverReachable).toBe(true);
    expect(receipt.setupProfilePath).toBe(path.join(receipt.outputDirectory, 'setup-profile.json'));
    expect(receipt.hostSetupProfile.hostPlatform).toBe('windows-host-with-wsl-controller');
    expect(receipt.calibrationOraclePreflight.authorityStatus).toBe('authoritative');
    expect(receipt.authoritativeHostScreenshotStart.authority).toBe(
      'independent-host-screenshot-primary-monitor'
    );
    expect(receipt.independentWitnessStartComparison).toEqual({
      authorityStatus: 'pending',
      reason: 'awaiting-sealed-first-frame-materialization',
      witnessImagePath: receipt.authoritativeHostScreenshotStart.outputPath,
      witnessGeometry: {
        widthPixels: 1280,
        heightPixels: 800
      }
    });
  });

  it('forwards the governed validator image into calibration-oracle validation', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-calibration-preflight-'));
    const attemptOutputDirectory = path.join(tempRoot, 'attempt', 'run');
    const outputDirectory = path.join(attemptOutputDirectory, 'calibration-preflight');
    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
    const metadataPath = path.join(tempRoot, 'surface', 'surface-metadata.json');
    const framePath = path.join(outputDirectory, 'frames', 'frame-000000.png');
    const validationCalls: Array<Record<string, unknown>> = [];

    fs.mkdirSync(path.dirname(metadataPath), { recursive: true });
    fs.writeFileSync(
      metadataPath,
      JSON.stringify({
        schemaVersion: 'review-capture-calibration-surface-v1',
        screenBounds: {
          x: 0,
          y: 0,
          width: 1920,
          height: 1200
        }
      })
    );

    const receipt = runCalibrationOraclePreflight(
      {
        attemptId: 'attempt-456',
        bounds: { x: 0, y: 0, width: 1280, height: 800 },
        engineAssembly: '/tmp/ReviewCaptureEngine.dll',
        outputDirectory: attemptOutputDirectory,
        runtime: {
          linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
          windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
        },
        targetFps: 18,
        validationImage: 'vi-history-suite-review-capture-validator:local'
      },
      {
        calibrationPreflightDurationMs: 0,
        startCalibrationSurfaceImpl: () => ({
          processId: 24680,
          launchedAtUtc: '2026-04-10T08:00:00.000Z',
          metadataPath
        }),
        waitForCalibrationMetadataImpl: () => ({
          metadataPath,
          capturedAtUtc: '2026-04-10T08:00:00.010Z',
          payload: {
            screenBounds: {
              x: 0,
              y: 0,
              width: 1920,
              height: 1200
            }
          }
        }),
        spawnImpl: () => {
          fs.mkdirSync(path.join(outputDirectory, 'frames'), { recursive: true });
          fs.writeFileSync(framePath, 'frame');
          fs.writeFileSync(
            manifestPath,
            JSON.stringify({
              frames: [{ imagePath: 'frames/frame-000000.png' }]
            })
          );
          fs.writeFileSync(
            stdoutLogPath,
            `${JSON.stringify({
              manifestPath,
              frameCount: 1,
              authorityStatus: 'authoritative'
            })}\n`
          );
          return { pid: 999999999 };
        },
        stopCalibrationSurfaceProcessImpl: () => {},
        runCalibrationValidationImpl: (options: Record<string, unknown>) => {
          validationCalls.push(options);
          return {
            calibration: {
              classification: 'full-frame-authoritative',
              passed: true
            }
          };
        }
      }
    );

    expect(validationCalls).toHaveLength(1);
    expect(validationCalls[0].image).toBe('vi-history-suite-review-capture-validator:local');
    expect(receipt.authorityStatus).toBe('authoritative');
  });

  it('accepts freshly recreated calibration metadata even when the file timestamp predates the launch receipt timestamp', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-calibration-metadata-race-'));
    const metadataPath = path.join(tempRoot, 'surface-metadata.json');
    fs.writeFileSync(
      metadataPath,
      JSON.stringify({
        updatedAtUtc: '2026-04-10T08:00:00.000Z',
        screenBounds: {
          x: 0,
          y: 0,
          width: 1920,
          height: 1200
        }
      })
    );

    const result = waitForCalibrationMetadata(
      metadataPath,
      {
        launchedAtUtc: '2026-04-10T08:00:00.250Z',
        metadataReset: {
          existedBeforeLaunch: true,
          removedBeforeLaunch: true
        }
      },
      0
    );

    expect(result.metadataPath).toBe(metadataPath);
    expect(result.payload.screenBounds.width).toBe(1920);
  });

  it('retains witness divergence as diagnostics while keeping primary authority on the frame ledger plus calibration oracle', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-vm-attempt-review-stop-'));
    const outputDirectory = path.join(tempRoot, 'output');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
    const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
    const stopFilePath = path.join(outputDirectory, 'stop.json');
    const finalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
    const sessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    fs.mkdirSync(path.join(outputDirectory, 'frames'), { recursive: true });
    fs.writeFileSync(manifestPath, JSON.stringify({
      frames: [
        { imagePath: 'frames/frame-000000.png' },
        { imagePath: 'frames/frame-000001.png' }
      ]
    }));

    fs.writeFileSync(
      stdoutLogPath,
      `${JSON.stringify(
        {
          outputDirectory,
          manifestPath,
          frameCount: 12,
          firstFramePath: 'frames/frame-000000.png',
          lastRelativeMilliseconds: 1200,
          stagingMode: 'ram-spool',
          authorityStatus: 'authoritative',
          authoritativeFrameCount: 12,
          nonAuthoritativeFrameCount: 0,
          diagnosticOnlyFrameCount: 0,
          firstNonAuthoritativeFrameIndex: null,
          firstDiagnosticOnlyFrameIndex: null,
          bufferTelemetry: {
            stagingMode: 'ram-spool',
            sealStartedAtUtc: '2026-04-09T23:59:01.000Z',
            sealCompletedAtUtc: '2026-04-09T23:59:01.250Z',
            sealedFrameCount: 12,
            sealedFrameByteCount: 123456,
            diskFlushFrameCount: 12,
            diskFlushByteCount: 123456
          },
          videoPath: path.join(outputDirectory, 'review-capture.mp4'),
          captureMode: 'until-stop-file'
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(stderrLogPath, '', 'utf8');
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-attempt-session-v1',
          attemptId: 'attempt-123',
          status: 'running',
          processId: 999999,
          outputDirectory,
          stopFilePath,
          stdoutLogPath,
          stderrLogPath,
          manifestPath,
          expectedVideoPath: path.join(outputDirectory, 'review-capture.mp4'),
          finalReceiptPath,
          calibrationOraclePreflight: {
            schemaVersion: 'review-capture-calibration-preflight-v1',
            authorityStatus: 'authoritative',
            validationAttempts: [
              {
                classification: 'full-frame-authoritative',
                passed: true
              }
            ]
          },
          authoritativeHostScreenshotStart: {
            schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
            capturedAtUtc: '2026-04-09T23:59:00.100Z',
            outputPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            receiptPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.json'),
            sha256: 'a'.repeat(64),
            screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
            authority: 'independent-host-screenshot-primary-monitor'
          },
          independentWitnessStartComparison: {
            authorityStatus: 'pending',
            reason: 'awaiting-sealed-first-frame-materialization',
            witnessImagePath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            witnessGeometry: {
              widthPixels: 1280,
              heightPixels: 800
            }
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const result = stopVmAttemptReviewCapture({
      sessionReceiptPath,
      reason: 'attempt-completed',
      waitMs: 0,
      probeRuntimeImpl: () => ({
        linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
        windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
      }),
      verifyIndependentWitnessImpl: ({ candidateFramePaths }) => ({
        authorityStatus: 'non-authoritative',
        reason: candidateFramePaths[0]?.endsWith('frame-000000.png')
          ? 'geometry-mismatch:1280x800!=1278x800'
          : 'ssim-below-threshold:0.970000<0.980000',
        bestCandidate: candidateFramePaths[0]
          ? {
              candidateFramePath: candidateFramePaths[0],
              ssimAll: 0.97
            }
          : null
      })
    });

    expect(result.attemptId).toBe('attempt-123');
    expect(result.captureMode).toBe('until-stop-file');
    expect(result.authorityStatus).toBe('authoritative');
    expect(result.finalStatus).toBe('sealed');
    expect(result.secondaryWitnessAuthorityStatus).toBe('non-authoritative');
    expect(result.nonAuthoritativeFrameCount).toBe(0);
    expect(result.firstNonAuthoritativeFrameIndex).toBe(null);
    expect(result.independentWitnessStartComparison.authorityStatus).toBe('non-authoritative');
    expect(result.authoritativeHostScreenshotStop).toBeNull();
    expect(result.independentWitnessStopComparison.authorityStatus).toBe('unknown');
    expect(fs.existsSync(stopFilePath)).toBe(true);
    expect(fs.existsSync(finalReceiptPath)).toBe(true);
    const updatedSession = JSON.parse(fs.readFileSync(sessionReceiptPath, 'utf8'));
    expect(updatedSession.status).toBe('sealed');
    expect(updatedSession.poisonReason).toBeUndefined();
  });

  it('poisons the session when the review capture engine is stuck in D state after stop is requested', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-vm-attempt-review-stop-stuck-'));
    const outputDirectory = path.join(tempRoot, 'output');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
    const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
    const stopFilePath = path.join(outputDirectory, 'stop.json');
    const finalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
    const sessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const progressStatePath = path.join(tempRoot, 'vm-live-progress-state.json');

    fs.writeFileSync(stdoutLogPath, '', 'utf8');
    fs.writeFileSync(stderrLogPath, '', 'utf8');
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-attempt-session-v1',
          attemptId: 'attempt-stuck',
          status: 'running',
          processId: 654321,
          outputDirectory,
          liveProgressStatePath: progressStatePath,
          stopFilePath,
          stdoutLogPath,
          stderrLogPath,
          manifestPath: path.join(outputDirectory, 'run-manifest.json'),
          expectedVideoPath: path.join(outputDirectory, 'review-capture.mp4'),
          finalReceiptPath,
          calibrationOraclePreflight: {
            schemaVersion: 'review-capture-calibration-preflight-v1',
            authorityStatus: 'authoritative'
          },
          authoritativeHostScreenshotStart: {
            schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
            capturedAtUtc: '2026-04-10T16:00:00.000Z',
            outputPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            receiptPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.json'),
            sha256: 'b'.repeat(64),
            screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
            authority: 'independent-host-screenshot-primary-monitor'
          },
          independentWitnessStartComparison: {
            authorityStatus: 'pending',
            reason: 'awaiting-sealed-first-frame-materialization',
            witnessImagePath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            witnessGeometry: {
              widthPixels: 1280,
              heightPixels: 800
            }
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const result = stopVmAttemptReviewCapture({
      sessionReceiptPath,
      reason: 'attempt-destroyed',
      waitMs: 1000,
      stuckProcessGraceMs: 0,
      isProcessRunningImpl: () => true,
      getProcessStateImpl: () => 'D',
      probeRuntimeImpl: () => ({
        linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
        windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
      })
    });

    expect(result.attemptId).toBe('attempt-stuck');
    expect(result.authorityStatus).toBe('non-authoritative');
    expect(result.finalStatus).toBe('poisoned');
    expect(result.engineShutdownStatus).toBe('stuck-d-state');
    expect(result.engineShutdownProcessState).toBe('D');
    expect(result.engineShutdownObservedDState).toBe(true);
    expect(result.engineShutdownObservedDStateAfterGrace).toBe(true);
    expect(result.engineAuthorityStatus).toBe('non-authoritative');
    expect(result.engineStopFailure?.processStillRunning).toBe(true);
    expect(result.independentWitnessStartComparison.authorityStatus).toBe('unknown');
    expect(result.independentWitnessStopComparison.authorityStatus).toBe('unknown');
    expect(fs.existsSync(stopFilePath)).toBe(true);
    expect(fs.existsSync(finalReceiptPath)).toBe(true);
    const updatedSession = JSON.parse(fs.readFileSync(sessionReceiptPath, 'utf8'));
    expect(updatedSession.status).toBe('poisoned');
    expect(updatedSession.poisonReason).toBe('review-capture-engine-stuck-d-state-d');
    const progressState = JSON.parse(fs.readFileSync(progressStatePath, 'utf8'));
    expect(progressState.operatorAction.status).toBe('blocked');
    expect(progressState.operatorAction.message).toContain('Review-capture sealing');
    expect(progressState.operatorAction.message).toMatch(/\d+ ms lateness budget/);
    expect(progressState.operatorAction.message).toContain('start a fresh attempt');
  });

  it('recovers retained engine facts from attempt artifacts when stdout summary is unreadable after a clean exit', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-vm-attempt-review-stop-artifacts-'));
    const outputDirectory = path.join(tempRoot, 'output');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
    const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
    const stopFilePath = path.join(outputDirectory, 'stop.json');
    const finalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
    const sessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    const attemptSummaryPath = path.join(outputDirectory, 'attempt-summary.json');
    fs.mkdirSync(path.join(outputDirectory, 'frames'), { recursive: true });

    fs.writeFileSync(stdoutLogPath, '{"frameCount":12', 'utf8');
    fs.writeFileSync(stderrLogPath, '', 'utf8');
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify(
        {
          captureMode: 'until-stop-file',
          frameLedgerDiagnostics: {
            authorityStatus: 'authoritative',
            authoritativeFrameCount: 12,
            nonAuthoritativeFrameCount: 0,
            diagnosticOnlyFrameCount: 0,
            firstNonAuthoritativeFrameIndex: null,
            firstDiagnosticOnlyFrameIndex: null
          },
          bufferTelemetry: {
            stagingMode: 'ram-spool',
            sealStartedAtUtc: '2026-04-10T16:00:00.000Z',
            sealCompletedAtUtc: '2026-04-10T16:00:01.000Z',
            sealedFrameCount: 12,
            sealedFrameByteCount: 123456,
            diskFlushFrameCount: 12,
            diskFlushByteCount: 123456
          },
          frames: [
            { imagePath: 'frames/frame-000000.png', relativeMilliseconds: 0 },
            { imagePath: 'frames/frame-000001.png', relativeMilliseconds: 1200 }
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      attemptSummaryPath,
      `${JSON.stringify(
        {
          captureMode: 'until-stop-file',
          frameCount: 12,
          authorityStatus: 'authoritative',
          setupProfile: {
            path: 'setup-profile.json'
          },
          bufferTelemetry: {
            stagingMode: 'ram-spool',
            sealStartedAtUtc: '2026-04-10T16:00:00.000Z',
            sealCompletedAtUtc: '2026-04-10T16:00:01.000Z',
            sealedFrameCount: 12,
            sealedFrameByteCount: 123456,
            diskFlushFrameCount: 12,
            diskFlushByteCount: 123456
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-attempt-session-v1',
          attemptId: 'attempt-artifacts',
          status: 'running',
          processId: 999998,
          outputDirectory,
          stopFilePath,
          stdoutLogPath,
          stderrLogPath,
          manifestPath,
          expectedAttemptSummaryPath: attemptSummaryPath,
          expectedVideoPath: path.join(outputDirectory, 'review-capture.mp4'),
          finalReceiptPath,
          calibrationOraclePreflight: {
            schemaVersion: 'review-capture-calibration-preflight-v1',
            authorityStatus: 'authoritative'
          },
          authoritativeHostScreenshotStart: {
            schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
            capturedAtUtc: '2026-04-10T16:00:00.000Z',
            outputPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            receiptPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.json'),
            sha256: 'c'.repeat(64),
            screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
            authority: 'independent-host-screenshot-primary-monitor'
          },
          independentWitnessStartComparison: {
            authorityStatus: 'pending',
            reason: 'awaiting-sealed-first-frame-materialization',
            witnessImagePath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            witnessGeometry: {
              widthPixels: 1280,
              heightPixels: 800
            }
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const result = stopVmAttemptReviewCapture({
      sessionReceiptPath,
      reason: 'attempt-completed',
      waitMs: 0,
      isProcessRunningImpl: () => false,
      probeRuntimeImpl: () => ({
        linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
        windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
      })
    });

    expect(result.attemptId).toBe('attempt-artifacts');
    expect(result.engineSummarySource).toBe('retained-artifacts');
    expect(result.frameCount).toBe(12);
    expect(result.captureMode).toBe('until-stop-file');
    expect(result.lastRelativeMilliseconds).toBe(1200);
    expect(result.authorityStatus).toBe('authoritative');
    expect(result.finalStatus).toBe('sealed');
    expect(result.engineShutdownStatus).toBe('clean');
    expect(result.engineStopFailure).toBeNull();
  });

  it('keeps a sealed result when a transient D state clears before exit', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-vm-attempt-review-stop-transient-d-'));
    const outputDirectory = path.join(tempRoot, 'output');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
    const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
    const stopFilePath = path.join(outputDirectory, 'stop.json');
    const finalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
    const sessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const manifestPath = path.join(outputDirectory, 'run-manifest.json');

    fs.writeFileSync(
      stdoutLogPath,
      `${JSON.stringify(
        {
          outputDirectory,
          manifestPath,
          frameCount: 12,
          firstFramePath: 'frames/frame-000000.png',
          lastRelativeMilliseconds: 1200,
          stagingMode: 'ram-spool',
          authorityStatus: 'authoritative',
          authoritativeFrameCount: 12,
          nonAuthoritativeFrameCount: 0,
          diagnosticOnlyFrameCount: 0,
          firstNonAuthoritativeFrameIndex: null,
          firstDiagnosticOnlyFrameIndex: null,
          bufferTelemetry: {
            stagingMode: 'ram-spool',
            sealStartedAtUtc: '2026-04-10T16:00:00.000Z',
            sealCompletedAtUtc: '2026-04-10T16:00:01.000Z',
            sealedFrameCount: 12,
            sealedFrameByteCount: 123456,
            diskFlushFrameCount: 12,
            diskFlushByteCount: 123456
          },
          videoPath: path.join(outputDirectory, 'review-capture.mp4'),
          captureMode: 'until-stop-file'
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(stderrLogPath, '', 'utf8');
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-attempt-session-v1',
          attemptId: 'attempt-transient-d',
          status: 'running',
          processId: 654322,
          outputDirectory,
          stopFilePath,
          stdoutLogPath,
          stderrLogPath,
          manifestPath,
          expectedVideoPath: path.join(outputDirectory, 'review-capture.mp4'),
          finalReceiptPath,
          calibrationOraclePreflight: {
            schemaVersion: 'review-capture-calibration-preflight-v1',
            authorityStatus: 'authoritative'
          },
          authoritativeHostScreenshotStart: {
            schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
            capturedAtUtc: '2026-04-10T16:00:00.000Z',
            outputPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            receiptPath: path.join(outputDirectory, 'authoritative-host-screenshot-start.json'),
            sha256: 'd'.repeat(64),
            screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
            authority: 'independent-host-screenshot-primary-monitor'
          },
          independentWitnessStartComparison: {
            authorityStatus: 'pending',
            reason: 'awaiting-sealed-first-frame-materialization',
            witnessImagePath: path.join(outputDirectory, 'authoritative-host-screenshot-start.png'),
            witnessGeometry: {
              widthPixels: 1280,
              heightPixels: 800
            }
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const runningStates = [true, true, false, false];
    const processStates = ['D', 'D', null];
    const result = stopVmAttemptReviewCapture({
      sessionReceiptPath,
      reason: 'attempt-completed',
      waitMs: 1000,
      stuckProcessGraceMs: 0,
      isProcessRunningImpl: () => runningStates.shift() ?? false,
      getProcessStateImpl: () => processStates.shift() ?? null,
      probeRuntimeImpl: () => ({
        linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
        windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
      })
    });

    expect(result.authorityStatus).toBe('authoritative');
    expect(result.finalStatus).toBe('sealed');
    expect(result.engineShutdownStatus).toBe('clean');
    expect(result.engineShutdownObservedDState).toBe(true);
    expect(result.engineShutdownObservedDStateAfterGrace).toBe(true);
    expect(result.engineStopFailure).toBeNull();
  });

  it('emits operator-visible wait-budget progress while seal and video post-processing are pending', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-vm-attempt-review-stop-progress-'));
    const outputDirectory = path.join(tempRoot, 'output');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const stdoutLogPath = path.join(outputDirectory, 'review-capture-engine.stdout.log');
    const stderrLogPath = path.join(outputDirectory, 'review-capture-engine.stderr.log');
    const stopFilePath = path.join(outputDirectory, 'stop.json');
    const finalReceiptPath = path.join(outputDirectory, 'review-capture-final.json');
    const sessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const manifestPath = path.join(outputDirectory, 'run-manifest.json');
    const attemptSummaryPath = path.join(outputDirectory, 'attempt-summary.json');

    fs.writeFileSync(manifestPath, `${JSON.stringify({ frames: [] }, null, 2)}\n`, 'utf8');
    fs.writeFileSync(
      stdoutLogPath,
      `${JSON.stringify(
        {
          outputDirectory,
          manifestPath,
          frameCount: 1,
          firstFramePath: 'frames/frame-000000.png',
          lastRelativeMilliseconds: 0,
          stagingMode: 'ram-spool',
          authorityStatus: 'authoritative',
          authoritativeFrameCount: 1,
          nonAuthoritativeFrameCount: 0,
          diagnosticOnlyFrameCount: 0,
          bufferTelemetry: {
            stagingMode: 'ram-spool'
          },
          videoPath: path.join(outputDirectory, 'review-capture.mp4'),
          captureMode: 'until-stop-file'
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(stderrLogPath, '', 'utf8');
    fs.writeFileSync(
      attemptSummaryPath,
      `${JSON.stringify({ authorityStatus: 'authoritative' }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify(
        {
          schemaVersion: 'review-capture-attempt-session-v1',
          attemptId: 'attempt-progress',
          status: 'running',
          processId: 765432,
          outputDirectory,
          stopFilePath,
          stdoutLogPath,
          stderrLogPath,
          manifestPath,
          expectedAttemptSummaryPath: attemptSummaryPath,
          expectedVideoPath: path.join(outputDirectory, 'review-capture.mp4'),
          finalReceiptPath,
          calibrationOraclePreflight: {
            schemaVersion: 'review-capture-calibration-preflight-v1',
            authorityStatus: 'authoritative'
          }
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const writes: string[] = [];
    const progressOutput = {
      write(chunk: string) {
        writes.push(chunk);
      }
    };
    let nowValue = 0;
    const runningStates = [true, true, false, false];
    const result = stopVmAttemptReviewCapture({
      sessionReceiptPath,
      reason: 'attempt-completed',
      waitMs: 3000,
      progressOutput,
      progressIntervalMs: 1000,
      nowMsImpl: () => nowValue,
      sleepImpl: (milliseconds: number) => {
        nowValue += milliseconds;
      },
      isProcessRunningImpl: () => runningStates.shift() ?? false,
      getProcessStateImpl: () => 'S',
      probeRuntimeImpl: () => ({
        linuxFfmpeg: { path: '/usr/bin/ffmpeg', source: 'test' },
        windowsFfmpeg: { path: 'C:\\ffmpeg\\ffmpeg.exe', source: 'test' }
      })
    });

    expect(result.finalStatus).toBe('sealed');
    expect(writes.some((entry) => entry.includes('[review-capture-stop-progress]'))).toBe(true);
    expect(writes.some((entry) => entry.includes('eta<='))).toBe(true);
  });
});
