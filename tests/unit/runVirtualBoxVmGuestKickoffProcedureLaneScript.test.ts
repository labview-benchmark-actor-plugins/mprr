import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestKickoffProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestKickoffProcedureLane.js');

function buildKickoffProfile(
  profilePath = '/tmp/vihs-vm-guest-kickoff-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-kickoff',
    procedureLabel: 'VIHS VirtualBox VM guest kickoff',
    procedureKind: 'virtualbox-vm-guest-kickoff',
    description: 'zero-lineage vm kickoff lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmReviewCaptureRoot: '/tmp/vm-review-capture',
      vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts',
      vmGuestKickoffAttemptRoot: '/tmp/vm-review-capture/guest-kickoff-attempts',
      vmAutoinstallSeedRoot: '/tmp/vm-autoinstall-seeds'
    },
    attemptIdPrefix: 'vihs-vm-guest-kickoff',
    defaults: {
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile: '/tmp/vihs-password.txt'
    },
    guestKickoff: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      reviewCaptureSurfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

function buildWindowInfo() {
  return {
    Found: true,
    Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
    SelectionMode: 'title-match',
    ScreenPrimary: true,
    ScreenX: 0,
    ScreenY: 0,
    ScreenWidth: 1280,
    ScreenHeight: 800,
    WindowLeft: 0,
    WindowTop: 0,
    WindowRight: 1280,
    WindowBottom: 800,
    ClientLeftOnScreen: 0,
    ClientTopOnScreen: 0,
    ClientWidth: 1280,
    ClientHeight: 800
  };
}

function buildOffPrimaryWindowInfo() {
  return {
    Found: true,
    Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
    SelectionMode: 'title-match',
    ScreenPrimary: false,
    ScreenX: -5160,
    ScreenY: 0,
    ScreenWidth: 5160,
    ScreenHeight: 2160,
    WindowLeft: -3070,
    WindowTop: 597,
    WindowRight: -2086,
    WindowBottom: 1457,
    ClientLeftOnScreen: -3058,
    ClientTopOnScreen: 644,
    ClientWidth: 960,
    ClientHeight: 801
  };
}

function buildWindowedPrimaryWindowInfo() {
  return {
    Found: true,
    Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
    SelectionMode: 'title-match',
    ScreenPrimary: true,
    ScreenX: 0,
    ScreenY: 0,
    ScreenWidth: 1920,
    ScreenHeight: 1200,
    WindowLeft: -11,
    WindowTop: -11,
    WindowRight: 1931,
    WindowBottom: 1139,
    ClientLeftOnScreen: 0,
    ClientTopOnScreen: 34,
    ClientWidth: 1920,
    ClientHeight: 1094
  };
}

function buildCaptureSurface() {
  return {
    ScreenPrimary: true,
    ScreenX: 0,
    ScreenY: 0,
    ScreenWidth: 1280,
    ScreenHeight: 800,
    WindowLeft: 0,
    WindowTop: 0,
    WindowRight: 1280,
    WindowBottom: 800,
    ClientLeftOnScreen: 0,
    ClientTopOnScreen: 0,
    ClientWidth: 1280,
    ClientHeight: 800
  };
}

function buildReadyLiveProgressSurfaceSession(
  tempRoot: string,
  attemptId: string,
  processId: number
) {
  const surfaceRoot = path.join(tempRoot, attemptId, 'live-progress-surface');
  fs.mkdirSync(surfaceRoot, { recursive: true });
  const sessionReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-session.json');
  const readyReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-ready.json');
  const heartbeatPath = path.join(surfaceRoot, 'vm-live-progress-surface-heartbeat.json');
  const crashReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-crash.json');
  const failureReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-failure.json');
  const launchBoundaryReceiptPath = path.join(
    surfaceRoot,
    'vm-live-progress-surface-launch-boundary.json'
  );
  const statePath = path.join(tempRoot, attemptId, 'vm-live-progress-state.json');
  const liveAtUtc = new Date().toISOString();

  fs.writeFileSync(
    readyReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-ready-v1',
        readyAtUtc: liveAtUtc,
        processId,
        statePath
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  fs.writeFileSync(
    heartbeatPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-heartbeat-v1',
        lastSeenAliveAtUtc: liveAtUtc,
        processId,
        statePath,
        surfacePhase: 'ready'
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
        schemaVersion: 'vm-live-progress-surface-session-v1',
        attemptId,
        processId,
        statePath,
        status: 'ready',
        readyAtUtc: liveAtUtc,
        lastObservedAtUtc: liveAtUtc,
        sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath,
        failureReceiptPath,
        launchBoundaryReceiptPath,
        launchMode: 'repo-local-debug-dll-via-dotnet',
        binaryBoundaryClass: 'diagnostic-only',
        linuxBinaryPath: '/tmp/ReviewCaptureLiveProgressSurface.dll',
        windowsBinaryPath: 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll',
        targetMonitorPolicy: 'secondary-monitor-then-primary'
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  return {
    processId,
    sessionReceiptPath,
    readyReceiptPath,
    heartbeatPath,
    crashReceiptPath,
    failureReceiptPath,
    launchBoundaryReceiptPath,
    statePath,
    windowTitle: `MPRR Live Progress · ${attemptId}`,
    targetMonitorPolicy: 'secondary-monitor-then-primary',
    launchMode: 'repo-local-debug-dll-via-dotnet',
    binaryBoundaryClass: 'diagnostic-only',
    linuxBinaryPath: '/tmp/ReviewCaptureLiveProgressSurface.dll',
    windowsBinaryPath: 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll',
    launchedAt: liveAtUtc
  };
}

describe('runVirtualBoxVmGuestKickoffProcedureLane script', () => {
  it('derives the governed kickoff defaults from the procedure profile', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T05:00:00.000Z'),
      loadProcedureProfileImpl: () => buildKickoffProfile()
    });

    expect(options.attemptId).toBe('vihs-vm-guest-kickoff-20260411-050000z');
    expect(options.outputRoot).toBe('/tmp/vm-review-capture/guest-kickoff-attempts');
    expect(options.attemptOutputDirectory).toBe(
      '/tmp/vm-review-capture/guest-kickoff-attempts/vihs-vm-guest-kickoff-20260411-050000z'
    );
    expect(options.targetFps).toBe(12);
    expect(options.seedRoot).toBe('/tmp/vm-autoinstall-seeds');
    expect(options.seedPort).toBe(3080);
  });

  it('fails closed before kickoff when no guest password file is given or derivable', () => {
    const profile = buildKickoffProfile();
    // The loader leaves an underivable ${MPRR_GUEST_PASSWORD_FILE} default as null.
    const underivableProfile = { ...profile, defaults: { ...profile.defaults, guestPasswordFile: null } };
    const deps = { loadProcedureProfileImpl: () => underivableProfile };

    expect(() =>
      resolveEffectiveOptions(
        parseArgs(['--procedure-profile', '/tmp/vihs-vm-guest-kickoff-procedure-profile.json']),
        deps
      )
    ).toThrow(/No guest password file: pass --guest-password-file or set MPRR_GUEST_PASSWORD_FILE/);
    expect(
      resolveEffectiveOptions(
        parseArgs([
          '--procedure-profile',
          '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
          '--guest-password-file',
          '/tmp/explicit-guest-password.txt'
        ]),
        deps
      ).guestPasswordFile
    ).toBe(path.resolve('/tmp/explicit-guest-password.txt'));
  });

  it('fails closed before kickoff bootstrapping when the shared VM operator-control session requests stop', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-stop-'));
    const operatorControlStatePath = path.join(
      tempRoot,
      'operator-control',
      'vm-operator-control-state.json'
    );
    const stopRequestPath = path.join(
      tempRoot,
      'operator-control',
      'requests',
      'stop-request.json'
    );
    fs.mkdirSync(path.dirname(operatorControlStatePath), { recursive: true });
    fs.mkdirSync(path.dirname(stopRequestPath), { recursive: true });
    fs.writeFileSync(
      operatorControlStatePath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-operator-control-state-v1',
          controlSessionState: 'trigger-issued',
          authoritativeOutcome: 'pending'
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      stopRequestPath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-operator-control-request-v1',
          requestType: 'stop',
          requestedAtUtc: '2026-04-11T05:09:00.000Z',
          sourceControlId: 'off-target-stop-control'
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    const runBootstrapImpl = vi.fn();

    await expect(
      runVirtualBoxVmGuestKickoffProcedureLane(
        {
          procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
          attemptId: 'vihs-vm-guest-kickoff-stop',
          outputRoot: tempRoot,
          operatorControl: {
            statePath: operatorControlStatePath,
            stopRequestPath,
            abortRequestPath: path.join(tempRoot, 'operator-control', 'requests', 'abort-request.json')
          }
        },
        {
          now: new Date('2026-04-11T05:10:00.000Z'),
          loadProcedureProfileImpl: () => buildKickoffProfile(),
          enforceFixtureSelfTestGateImpl: () => ({
            gateStatus: 'authoritative',
            evaluatedAtUtc: '2026-04-11T05:10:00.000Z',
            nextAdvisedAction: 'allow-downstream-promotion'
          }),
          runBootstrapImpl
        }
      )
    ).rejects.toThrow('operator-control-stop-requested-during-kickoff');

    expect(runBootstrapImpl).not.toHaveBeenCalled();
    expect(JSON.parse(fs.readFileSync(operatorControlStatePath, 'utf8'))).toMatchObject({
      controlSessionState: 'stop-requested',
      authoritativeOutcome: 'pending'
    });
    expect(fs.existsSync(stopRequestPath)).toBe(false);
  });

  it('retains one authoritative launched receipt when the kickoff proof boundaries succeed', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-success-'));
    let staleHelpWindowCleaned = false;
    const progressStatePath = path.join(
      tempRoot,
      'vihs-vm-guest-kickoff-smoke',
      'vm-live-progress-state.json'
    );
    const startZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      processId: 8181,
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const stopZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      supervisionStatus: 'completed',
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return { status: 1, stdout: '', stderr: 'VBOX_E_OBJECT_NOT_FOUND' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-smoke',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:10:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'C:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 2222,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-smoke-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptLiveProgressSurfaceImpl: () =>
          buildReadyLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-kickoff-smoke',
            1111
          ),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt'),
          expectedVideoPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'review-capture.mp4'),
          targetFps: 12,
          attemptId: 'vihs-vm-guest-kickoff-smoke',
          primaryMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'review-capture-final.json')
        }),
        startVmAttemptOperatorEventRecorderImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json'),
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'operator-event-recorder', 'operator-event-recorder-final.json'),
          transportOutputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'operator-event-transport'),
          expectedTransportReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'operator-event-transport', 'operator-event-transport-receipt.json'),
          expectedFixtureManifestPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'operator-event-transport', 'fixture-manifest.json'),
          expectedCaptureBusPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-smoke', 'full-attempt', 'operator-event-transport', 'capture-bus.jsonl')
        }),
        startZeroLineageStartupWatchdogImpl,
        stopZeroLineageStartupWatchdogImpl,
        cleanupStaleVirtualBoxVmHelpWindowsImpl: () => {
          staleHelpWindowCleaned = true;
          return {
            CleanedCount: 1,
            ExaminedCount: 1,
            Results: [
              {
                ProcessId: 27180,
                Name: 'VirtualBoxVM.exe',
                CommandLine: 'VirtualBoxVM.exe --help',
                MainWindowTitle: 'Oracle VirtualBox Runner v7.2.6 - Command Line Options',
                Status: 'terminated'
              }
            ]
          };
        },
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        launchVmFrontendImpl: () => ({
          status: 0,
          pid: 3333,
          detached: true
        }),
        readHostWindowInfoImpl: (() => {
          let count = 0;
          return () => {
            if (!staleHelpWindowCleaned) {
              return {
                Found: true,
                TitleLike: 'vi-history-suite-ubuntu-24.04.4',
                SelectionMode: 'single-window-fallback',
                Title: 'Oracle VirtualBox Runner v7.2.6 - Command Line Options'
              };
            }
            count += 1;
            if (count === 1) {
              return { Found: false, TitleLike: 'vi-history-suite-ubuntu-24.04.4' };
            }
            return buildWindowInfo();
          };
        })(),
        capturePrimaryMonitorScreenshotImpl: () => buildCaptureSurface(),
        readWindowsImageOcrImpl: (imagePath: string) => {
          const fileName = path.basename(imagePath);
          if (fileName === 'host-primary-monitor-proof.png') {
            return {
              text: 'GNU GRUB Try or Install Ubuntu',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-console-ready.png') {
            return {
              text:
                'GNU GRUB version 2.12 Minimal BASH-like line editing is supported. For the first word, TAB lists possible command completions.',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-linux-command-rendered.png') {
            return {
              text:
                'grub > I inux / casper,vvml i nuz auto install ds=nocloud—net:s=http://1@.@.2.2:3@8@.vvi -kickoff-smoke-seed/ quiet splash',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-post-route-outcome.png') {
            return {
              text: 'Loading Linux ...',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          return {
            text: '',
            width: 1280,
            height: 800,
            lines: []
          };
        },
        enforceFixtureSelfTestGateImpl: () => ({
          gateStatus: 'authoritative',
          nextAdvisedAction: 'allow-downstream-promotion',
          blockingReasons: [],
          requiredProofSet: ['dual-packet', 'windows-zero-copy'],
          outputPath: path.join(tempRoot, 'self-test-gate', 'fixture-self-test-gate.json'),
          dualPacketGate: {
            gateStatus: 'authoritative'
          },
          windowsZeroCopyGate: {
            gateStatus: 'authoritative'
          },
          evaluatedAtUtc: '2026-04-11T05:10:00.000Z'
        }),
        spawnImpl,
        spawnSyncImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.kickoffStatus).toBe('launched');
    expect(receipt.autoinstallSeed.serverPid).toBe(2222);
    expect(receipt.progressSurface.processId).toBe(1111);
    expect(receipt.lowerLayerSelfTestGate).toMatchObject({
      gateStatus: 'authoritative',
      nextAdvisedAction: 'allow-downstream-promotion'
    });
    expect(receipt.startupWatchdog.supervisionStatus).toBe('completed');
    expect(receipt.reviewCapture.sessionReceiptPath).toContain('review-capture-session.json');
    expect(receipt.operatorEventRecorder.sessionReceiptPath).toContain('operator-event-recorder-session.json');
    expect(receipt.proofBoundaries['stale-vbox-help-window-cleanup']).toMatchObject({
      outcome: 'succeeded',
      cleanedCount: 1,
      examinedCount: 1
    });
    expect(receipt.proofBoundaries['operator-event-recorder-started'].outcome).toBe('succeeded');
    expect(receipt.proofBoundaries['grub-post-route-outcome-classified'].outcome).toBe('success');
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
    const progressState = JSON.parse(fs.readFileSync(progressStatePath, 'utf8'));
    expect(progressState.summary).toContain('MPRR lower-layer self-test gate passed');
    expect(progressState.lowerLayerSelfTestGate).toMatchObject({
      gateStatus: 'authoritative',
      nextAdvisedAction: 'allow-downstream-promotion'
    });
    expect(progressState.operatorAction).toMatchObject({
      status: 'attention'
    });
    expect(progressState.operatorAction.message).toContain('Continue the Ubuntu install');
    expect(progressState.stages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'lower-layer-gate',
          label: 'MPRR lower-layer gate',
          status: 'completed',
          progressPercent: 100
        })
      ])
    );
    expect(progressState.events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: 'MPRR lower-layer self-test gate passed and downstream promotion is allowed.'
        })
      ])
    );
  });

  it('tolerates one transient missing-window capture while waiting for the real vm review surface', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-transient-'));
    const startZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      processId: 8282,
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const stopZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      supervisionStatus: 'completed',
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const capturePrimaryMonitorScreenshotImpl = vi.fn(() => {
      const callCount = capturePrimaryMonitorScreenshotImpl.mock.calls.length;
      if (callCount === 2) {
        throw new Error(
          'host-capture-primary-monitor-screenshot failed: VirtualBoxVM window not found for vi-history-suite-ubuntu-24.04.4'
        );
      }
      return buildCaptureSurface();
    });
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return { status: 1, stdout: '', stderr: 'VBOX_E_OBJECT_NOT_FOUND' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-transient',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:12:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'C:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-transient-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-transient-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 2323,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-transient-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-transient-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptLiveProgressSurfaceImpl: () =>
          buildReadyLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-kickoff-transient',
            1212
          ),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt'),
          expectedVideoPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-transient',
            'full-attempt',
            'review-capture.mp4'
          ),
          targetFps: 12,
          attemptId: 'vihs-vm-guest-kickoff-transient',
          primaryMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt', 'review-capture-final.json')
        }),
        startVmAttemptOperatorEventRecorderImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json'),
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt', 'operator-event-recorder', 'operator-event-recorder-final.json'),
          transportOutputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt', 'operator-event-transport'),
          expectedTransportReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt', 'operator-event-transport', 'operator-event-transport-receipt.json'),
          expectedFixtureManifestPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt', 'operator-event-transport', 'fixture-manifest.json'),
          expectedCaptureBusPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-transient', 'full-attempt', 'operator-event-transport', 'capture-bus.jsonl')
        }),
        startZeroLineageStartupWatchdogImpl,
        stopZeroLineageStartupWatchdogImpl,
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        launchVmFrontendImpl: () => ({
          status: 0,
          pid: 3333,
          detached: true
        }),
        readHostWindowInfoImpl: (() => {
          let count = 0;
          return () => {
            count += 1;
            if (count === 1) {
              return { Found: false, TitleLike: 'vi-history-suite-ubuntu-24.04.4' };
            }
            return buildWindowInfo();
          };
        })(),
        capturePrimaryMonitorScreenshotImpl,
        readWindowsImageOcrImpl: (imagePath: string) => {
          const fileName = path.basename(imagePath);
          if (fileName === 'host-primary-monitor-proof.png') {
            return {
              text: 'Starting virtual machine (2/2)',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'host-review-surface-ready.png') {
            return {
              text: 'GNU GRUB Try or Install Ubuntu',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-console-ready.png') {
            return {
              text:
                'GNU GRUB version 2.12 Minimal BASH-like line editing is supported. For the first word, TAB lists possible command completions.',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-linux-command-rendered.png') {
            return {
              text:
                'grub > I inux / casper,vvml i nuz auto install ds=nocloud—net:s=http://1@.@.2.2:3@8@.vvi -kickoff-transient-seed/ quiet splash',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-post-route-outcome.png') {
            return {
              text: 'Loading Linux ...',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          return {
            text: '',
            width: 1280,
            height: 800,
            lines: []
          };
        },
        spawnImpl,
        spawnSyncImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.kickoffStatus).toBe('launched');
    expect(receipt.startupWatchdog.supervisionStatus).toBe('completed');
    expect(receipt.operatorEventRecorder.sessionReceiptPath).toContain('operator-event-recorder-session.json');
    expect(receipt.proofBoundaries['host-review-surface-ready-classified'].outcome).toBe('success');
    expect(receipt.nonAuthoritativeReasons).toHaveLength(0);
  });

  it('accepts one full-width primary-monitor VM client without forcing fullscreen when the real VM review surface is already visible', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-windowed-primary-'));
    const startZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      processId: 8384,
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const stopZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      supervisionStatus: 'completed',
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return { status: 1, stdout: '', stderr: 'VBOX_E_OBJECT_NOT_FOUND' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-windowed-primary',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-13T08:08:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'C:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-windowed-primary-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-windowed-primary-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 2424,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-windowed-primary-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-windowed-primary-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptLiveProgressSurfaceImpl: () =>
          buildReadyLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            1313
          ),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-windowed-primary', 'full-attempt'),
          expectedVideoPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'review-capture.mp4'
          ),
          targetFps: 12,
          attemptId: 'vihs-vm-guest-kickoff-windowed-primary',
          primaryMonitorBounds: { x: 0, y: 0, width: 1920, height: 1200 },
          finalReceiptPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'review-capture-final.json'
          )
        }),
        startVmAttemptOperatorEventRecorderImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json'),
          finalReceiptPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'operator-event-recorder',
            'operator-event-recorder-final.json'
          ),
          transportOutputDirectory: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'operator-event-transport'
          ),
          expectedTransportReceiptPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'operator-event-transport',
            'operator-event-transport-receipt.json'
          ),
          expectedFixtureManifestPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'operator-event-transport',
            'fixture-manifest.json'
          ),
          expectedCaptureBusPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-windowed-primary',
            'full-attempt',
            'operator-event-transport',
            'capture-bus.jsonl'
          )
        }),
        startZeroLineageStartupWatchdogImpl,
        stopZeroLineageStartupWatchdogImpl,
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        moveWindowToPrimaryImpl: () => ({
          Title: 'vi-history-suite-ubuntu-24.04.4 [Running] - Oracle VirtualBox',
          Id: 31380,
          PrimaryX: 0,
          PrimaryY: 0,
          PrimaryWidth: 1920,
          PrimaryHeight: 1200
        }),
        readHostWindowInfoImpl: (() => {
          let count = 0;
          return () => {
            count += 1;
            if (count === 1) {
              return { Found: false, TitleLike: 'vi-history-suite-ubuntu-24.04.4' };
            }
            if (count === 2) {
              return buildOffPrimaryWindowInfo();
            }
            return buildWindowedPrimaryWindowInfo();
          };
        })(),
        capturePrimaryMonitorScreenshotImpl: () => buildWindowedPrimaryWindowInfo(),
        readWindowsImageOcrImpl: (imagePath: string) => {
          const fileName = path.basename(imagePath);
          if (fileName === 'host-primary-monitor-proof.png') {
            return {
              text: 'GNU GRUB Try or Install Ubuntu',
              width: 1920,
              height: 1200,
              lines: []
            };
          }
          if (fileName === 'grub-console-ready.png') {
            return {
              text:
                'GNU GRUB version 2.12 Minimal BASH-like line editing is supported. For the first word, TAB lists possible command completions.',
              width: 1920,
              height: 1200,
              lines: []
            };
          }
          if (fileName === 'grub-linux-command-rendered.png') {
            return {
              text:
                'grub > linux /casper/vmlinuz autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-windowed-primary-seed/ quiet splash',
              width: 1920,
              height: 1200,
              lines: []
            };
          }
          if (fileName === 'grub-post-route-outcome.png') {
            return {
              text: 'Loading Linux ...',
              width: 1920,
              height: 1200,
              lines: []
            };
          }
          return {
            text: '',
            width: 1920,
            height: 1200,
            lines: []
          };
        },
        spawnImpl,
        spawnSyncImpl,
        sleepImpl: () => {}
      }
    );

    const normalizedWindow = JSON.parse(
      fs.readFileSync(
        path.join(
          tempRoot,
          'vihs-vm-guest-kickoff-windowed-primary',
          'kickoff',
          'host-window-normalized.json'
        ),
        'utf8'
      )
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.kickoffStatus).toBe('launched');
    expect(receipt.proofBoundaries['host-review-surface-ready-classified'].outcome).toBe('success');
    expect(normalizedWindow.normalizedWindow).toMatchObject({
      action: 'host-remediate-off-primary-launch',
      status: 'remediated',
      fullscreenPolicy: 'do-not-toggle-display-or-fullscreen'
    });
    expect(normalizedWindow.normalizedWindowInfo.ClientTopOnScreen).toBe(34);
    expect(normalizedWindow.normalizedWindowInfo.ClientHeight).toBe(1094);
  });

  it('tolerates one transient missing-window capture during the first primary-monitor proof after normalization', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-primary-race-'));
    const startZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      processId: 8283,
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const stopZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      supervisionStatus: 'completed',
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const capturePrimaryMonitorScreenshotImpl = vi.fn(() => {
      const callCount = capturePrimaryMonitorScreenshotImpl.mock.calls.length;
      if (callCount === 1) {
        throw new Error(
          'host-capture-primary-monitor-screenshot failed: VirtualBoxVM window not found for vi-history-suite-ubuntu-24.04.4'
        );
      }
      return buildCaptureSurface();
    });
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return { status: 1, stdout: '', stderr: 'VBOX_E_OBJECT_NOT_FOUND' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-primary-race',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:13:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'C:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-primary-race-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-primary-race-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 2424,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-primary-race-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-primary-race-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptLiveProgressSurfaceImpl: () =>
          buildReadyLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-kickoff-primary-race',
            1313
          ),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt'),
          expectedVideoPath: path.join(
            tempRoot,
            'vihs-vm-guest-kickoff-primary-race',
            'full-attempt',
            'review-capture.mp4'
          ),
          targetFps: 12,
          attemptId: 'vihs-vm-guest-kickoff-primary-race',
          primaryMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt', 'review-capture-final.json')
        }),
        startVmAttemptOperatorEventRecorderImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json'),
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt', 'operator-event-recorder', 'operator-event-recorder-final.json'),
          transportOutputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt', 'operator-event-transport'),
          expectedTransportReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt', 'operator-event-transport', 'operator-event-transport-receipt.json'),
          expectedFixtureManifestPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt', 'operator-event-transport', 'fixture-manifest.json'),
          expectedCaptureBusPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'full-attempt', 'operator-event-transport', 'capture-bus.jsonl')
        }),
        startZeroLineageStartupWatchdogImpl,
        stopZeroLineageStartupWatchdogImpl,
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        launchVmFrontendImpl: () => ({
          status: 0,
          pid: 3334,
          detached: true
        }),
        readHostWindowInfoImpl: (() => {
          let count = 0;
          return () => {
            count += 1;
            if (count === 1) {
              return { Found: false, TitleLike: 'vi-history-suite-ubuntu-24.04.4' };
            }
            return buildWindowInfo();
          };
        })(),
        capturePrimaryMonitorScreenshotImpl,
        readWindowsImageOcrImpl: (imagePath: string) => {
          const fileName = path.basename(imagePath);
          if (fileName === 'host-primary-monitor-proof.png') {
            return {
              text: 'Starting virtual machine (2/2)',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'host-review-surface-ready.png') {
            return {
              text: 'GNU GRUB Try or Install Ubuntu',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-console-ready.png') {
            return {
              text:
                'GNU GRUB version 2.12 Minimal BASH-like line editing is supported. For the first word, TAB lists possible command completions.',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-linux-command-rendered.png') {
            return {
              text:
                'grub > I inux / casper,vvml i nuz auto install ds=nocloud—net:s=http://1@.@.2.2:3@8@.vvi -kickoff-primary-race-seed/ quiet splash',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          if (fileName === 'grub-post-route-outcome.png') {
            return {
              text: 'Loading Linux ...',
              width: 1280,
              height: 800,
              lines: []
            };
          }
          return {
            text: '',
            width: 1280,
            height: 800,
            lines: []
          };
        },
        spawnImpl,
        spawnSyncImpl,
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.kickoffStatus).toBe('launched');
    expect(receipt.startupWatchdog.supervisionStatus).toBe('completed');
    expect(capturePrimaryMonitorScreenshotImpl.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(fs.existsSync(path.join(tempRoot, 'vihs-vm-guest-kickoff-primary-race', 'kickoff', 'host-window-normalized.json'))).toBe(true);
    expect(receipt.proofBoundaries['host-review-surface-ready-classified'].outcome).toBe('success');
    expect(receipt.nonAuthoritativeReasons).toHaveLength(0);
  });

  it('retains one non-authoritative poisoned receipt and destroys the VM lineage when kickoff fails after capture started', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-fail-'));
    let fakeNow = Date.parse('2026-04-11T05:15:00.000Z');
    const startZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      processId: 8383,
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const stopZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      supervisionStatus: 'completed',
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const captureFinalReceiptPath = path.join(
      tempRoot,
      'vihs-vm-guest-kickoff-fail',
      'full-attempt',
      'review-capture-final.json'
    );
    const stopVmAttemptReviewCaptureImpl = vi.fn(() => {
      fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
      fs.writeFileSync(
        captureFinalReceiptPath,
        JSON.stringify({
          authorityStatus: 'non-authoritative',
          finalStatus: 'sealed',
          frameCount: 10
        }),
        'utf8'
      );
      return {
        authorityStatus: 'non-authoritative',
        finalStatus: 'sealed',
        outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt')
      };
    });
    const stopVmAttemptOperatorEventRecorderImpl = vi.fn(() => ({
      authorityStatus: 'non-authoritative',
      status: 'non-authoritative'
    }));
    const killImpl = vi.fn();
    const spawnSyncImpl = vi.fn((command: string, args: string[]) => {
      if (args[0] === 'showvminfo') {
        return {
          status: 0,
          stdout: 'VMState="poweroff"\nname="vi-history-suite-ubuntu-24.04.4"\n',
          stderr: ''
        };
      }
      if (args[0] === 'unregistervm') {
        return { status: 0, stdout: '', stderr: '' };
      }
      return { status: 0, stdout: '', stderr: '' };
    });
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-fail',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:15:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => ({
          result: {
            basefolder: 'D:\\VirtualBox VMs',
            vmPaths: {
              vmDirectory: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4',
              diskPath: 'D:\\VirtualBox VMs\\vi-history-suite-ubuntu-24.04.4\\disk.vdi'
            },
            isoSurface: {
              expectedWindowsPath: 'C:\\ubuntu-24.04.4-desktop-amd64.iso'
            },
            finalVmInfo: {
              VMState: 'poweroff'
            }
          }
        }),
        generateAutoinstallSeedImpl: () => ({
          receipt: {
            files: {
              receiptPath: path.join(tempRoot, 'seed', 'seed-receipt.json')
            },
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/'
          }
        }),
        startDetachedAutoinstallSeedServerImpl: async () => ({
          pid: 4444,
          serverReceiptPath: path.join(tempRoot, 'kickoff', 'seed-server-receipt.json'),
          localVerificationPath: path.join(tempRoot, 'kickoff', 'delivery-verification.json'),
          serverReceipt: {
            port: 3080,
            guestSeedUrl: 'http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/',
            kernelAppend:
              'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/vihs-vm-guest-kickoff-fail-seed/'
          },
          verificationReceipt: {
            probes: {
              healthz: {
                statusCode: 200
              }
            }
          }
        }),
        startVmAttemptLiveProgressSurfaceImpl: () =>
          buildReadyLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-kickoff-fail',
            1313
          ),
        startVmAttemptReviewCaptureImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
          outputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt'),
          expectedVideoPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'review-capture.mp4'),
          targetFps: 12,
          attemptId: 'vihs-vm-guest-kickoff-fail',
          primaryMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          finalReceiptPath: captureFinalReceiptPath
        }),
        startVmAttemptOperatorEventRecorderImpl: () => ({
          sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json'),
          finalReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'operator-event-recorder', 'operator-event-recorder-final.json'),
          transportOutputDirectory: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'operator-event-transport'),
          expectedTransportReceiptPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'operator-event-transport', 'operator-event-transport-receipt.json'),
          expectedFixtureManifestPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'operator-event-transport', 'fixture-manifest.json'),
          expectedCaptureBusPath: path.join(tempRoot, 'vihs-vm-guest-kickoff-fail', 'full-attempt', 'operator-event-transport', 'capture-bus.jsonl')
        }),
        startZeroLineageStartupWatchdogImpl,
        stopZeroLineageStartupWatchdogImpl,
        stopVmAttemptReviewCaptureImpl,
        stopVmAttemptOperatorEventRecorderImpl,
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        resolveVirtualBoxVmCommandImpl: () => 'VirtualBoxVM.exe',
        readHostWindowInfoImpl: () => ({
          Found: false,
          TitleLike: 'vi-history-suite-ubuntu-24.04.4',
          SelectionMode: 'not-found'
        }),
        launchVmFrontendImpl: () => {
          throw new Error('frontend launch failed');
        },
        spawnImpl,
        spawnSyncImpl,
        killImpl,
        sleepImpl: (milliseconds = 0) => {
          fakeNow += milliseconds;
        },
        nowMsImpl: () => fakeNow
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.kickoffStatus).toBe('poisoned');
    expect(receipt.startupWatchdog.supervisionStatus).toBe('completed');
    expect(receipt.nonAuthoritativeReasons[0]).toContain('never appeared within');
    expect(stopVmAttemptReviewCaptureImpl).toHaveBeenCalledTimes(1);
    expect(stopVmAttemptOperatorEventRecorderImpl).toHaveBeenCalledTimes(1);
    expect(killImpl).toHaveBeenCalledWith(4444, 'SIGTERM');
    expect(receipt.cleanup.destroyVmLineage.status).toBe('destroyed');
    expect(receipt.poisonedAttemptClassification?.lastCompletedStage?.stageId).toBe(
      'operator-event-recorder'
    );
    expect(receipt.poisonedAttemptClassification?.firstMissingOrFailedStage?.stageId).toBe(
      'vm-frontend'
    );
    expect(receipt.poisonedAttemptClassification?.evidenceBoundary.kind).toBe(
      'late-stage-evidence'
    );
    expect(receipt.poisonedAttemptClassification?.cleanupOutcome.status).toBe('completed');
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });

  it('stops the startup watchdog when bootstrap fails before the fresh VM shell is created', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-bootstrap-fail-'));
    const startZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      processId: 8484,
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const stopZeroLineageStartupWatchdogImpl = vi.fn(() => ({
      supervisionStatus: 'stopped',
      receiptPath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-receipt.json'),
      stopFilePath: path.join(tempRoot, 'watchdog-supervisor', 'zero-lineage-startup-watchdog-stop.json')
    }));
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-bootstrap-fail',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:17:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        runBootstrapImpl: async () => {
          throw new Error('bootstrap shell failed');
        },
        startVmAttemptLiveProgressSurfaceImpl: () =>
          buildReadyLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-kickoff-bootstrap-fail',
            1414
          ),
        startZeroLineageStartupWatchdogImpl,
        stopZeroLineageStartupWatchdogImpl,
        resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
        spawnImpl,
        spawnSyncImpl: () => ({ status: 1, stdout: '', stderr: 'VBOX_E_OBJECT_NOT_FOUND' }),
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.kickoffStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons[0]).toContain('bootstrap shell failed');
    expect(startZeroLineageStartupWatchdogImpl).toHaveBeenCalledTimes(1);
    expect(stopZeroLineageStartupWatchdogImpl).toHaveBeenCalledTimes(1);
    expect(receipt.startupWatchdog.supervisionStatus).toBe('stopped');
    expect(receipt.poisonedAttemptClassification?.firstMissingOrFailedStage?.stageId).toBe(
      'bootstrap-shell'
    );
    expect(receipt.poisonedAttemptClassification?.evidenceBoundary.kind).toBe(
      'late-stage-evidence'
    );
  });

  it('fails closed when the live progress surface is blocked before readiness', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-kickoff-progress-blocked-'));

    const receipt = await runVirtualBoxVmGuestKickoffProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-kickoff-procedure-profile.json',
        attemptId: 'vihs-vm-guest-kickoff-progress-blocked',
        outputRoot: tempRoot
      },
      {
        now: new Date('2026-04-11T05:18:00.000Z'),
        loadProcedureProfileImpl: () => buildKickoffProfile(),
        enforceFixtureSelfTestGateImpl: () => ({
          gateStatus: 'authoritative',
          nextAdvisedAction: 'allow-downstream-promotion',
          blockingReasons: [],
          requiredProofSet: ['dual-packet', 'windows-zero-copy'],
          outputPath: path.join(tempRoot, 'self-test-gate', 'fixture-self-test-gate.json'),
          dualPacketGate: {
            gateStatus: 'authoritative'
          },
          windowsZeroCopyGate: {
            gateStatus: 'authoritative'
          },
          evaluatedAtUtc: '2026-04-11T05:18:00.000Z'
        }),
        startVmAttemptLiveProgressSurfaceImpl: () => {
          throw new Error(
            'live-progress-surface-failed-closed: windows-application-control-blocked'
          );
        },
        sleepImpl: () => {}
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.kickoffStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons[0]).toContain(
      'live-progress-surface-failed-closed: windows-application-control-blocked'
    );
    expect(receipt.progressSurface).toBeNull();
    expect(receipt.startupWatchdog).toBeNull();
    expect(receipt.cleanup.destroyVmLineage.status).toBe('skipped');

    const progressStatePath = path.join(
      tempRoot,
      'vihs-vm-guest-kickoff-progress-blocked',
      'vm-live-progress-state.json'
    );
    const progressState = JSON.parse(fs.readFileSync(progressStatePath, 'utf8'));
    expect(progressState.stages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'progress-surface',
          status: 'failed',
          failureClass: 'live-progress-surface-failed-closed'
        })
      ])
    );
  });
});
