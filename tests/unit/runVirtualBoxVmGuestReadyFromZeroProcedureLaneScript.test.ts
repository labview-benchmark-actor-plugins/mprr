import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestReadyFromZeroProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestReadyFromZeroProcedureLane.js');

function buildReadyFromZeroProfile(
  profilePath = '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-ready-from-zero',
    procedureLabel: 'VIHS VirtualBox VM guest ready from zero',
    procedureKind: 'virtualbox-vm-guest-ready-from-zero',
    description: 'zero-lineage guest ready lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmGuestReadyReceiptRoot: '/tmp/vm-review-capture/guest-ready-receipts'
    },
    attemptIdPrefix: 'vihs-vm-guest-ready-from-zero',
    defaults: {
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile: '/tmp/vihs-password.txt',
      waitTimeoutMs: 7200000,
      pollIntervalMs: 15000,
      installTimeoutMs: 1800000
    },
    zeroLineageReady: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      kickoffProcedureProfilePath: '/tmp/virtualbox-vm-guest-kickoff.procedure-profile.json',
      preparationProcedureProfilePath: '/tmp/virtualbox-vm-guest-preparation.procedure-profile.json'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true,
      operatorControl: {
        requireStartGateBeforeKickoff: true,
        countdownSeconds: 5,
        startAcceptanceTimeoutMs: 7200000,
        surfaceReadyTimeoutMs: 15000,
        heartbeatStaleAfterMs: 5000,
        targetMonitorControlId: 'target-monitor-start-control',
        offTargetStopControlId: 'off-target-stop-control',
        emergencyAbortHotkey: 'Ctrl+Shift+F12'
      }
    }
  };
}

function buildOperatorControlGateDeps(tempRoot: string) {
  const writeLiveSelfTestFiles = () => {
    const liveSelfTestDirectory = path.join(tempRoot, 'lower-layer-live-self-test');
    const stopwatchTimingValidationDirectory = path.join(
      liveSelfTestDirectory,
      'stopwatch-timing-validation'
    );
    fs.mkdirSync(liveSelfTestDirectory, { recursive: true });
    fs.mkdirSync(stopwatchTimingValidationDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(liveSelfTestDirectory, 'live-fiducial-receipt.json'),
      `${JSON.stringify({ receiptStatus: 'completed' }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(liveSelfTestDirectory, 'live-stopwatch-receipt.json'),
      `${JSON.stringify({ receiptStatus: 'completed' }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'image-derived-stopwatch-progression.json'),
      '{}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'short-packet-timing-evidence.json'),
      '{}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'long-packet-timing-evidence.json'),
      '{}\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(stopwatchTimingValidationDirectory, 'live-stopwatch-timing-validation-receipt.json'),
      `${JSON.stringify(
        {
          receiptStatus: 'authoritative',
          enforcementStatus: 'fail-closed-before-kickoff',
          observedWindowMilliseconds: 12000,
          validationOutcome: {
            authorityStatus: 'authoritative'
          },
          evidencePaths: {
            imageDerivedStopwatchProgressionPath: path.join(
              stopwatchTimingValidationDirectory,
              'image-derived-stopwatch-progression.json'
            ),
            shortPacketTimingEvidencePath: path.join(
              stopwatchTimingValidationDirectory,
              'short-packet-timing-evidence.json'
            ),
            longPacketTimingEvidencePath: path.join(
              stopwatchTimingValidationDirectory,
              'long-packet-timing-evidence.json'
            )
          },
          blockingReasons: []
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      path.join(liveSelfTestDirectory, 'live-self-test-gate.json'),
      `${JSON.stringify(
        {
          gateStatus: 'authoritative',
          priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
          preKickoffSequence: [
            { id: 'operator-control-start-accepted', status: 'completed' },
            { id: 'live-fiducial', status: 'completed' },
            { id: 'live-stopwatch', status: 'completed' },
            { id: 'zero-lineage-kickoff', status: 'pending' }
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    );
  };
  return {
    startVmAttemptOperatorControlSurfaceImpl: vi.fn((options: Record<string, unknown>) => {
      fs.mkdirSync(path.dirname(options.statePath as string), { recursive: true });
      const surfaceDirectory = path.join(path.dirname(options.statePath as string), 'surface');
      const readyReceiptPath = path.join(
        surfaceDirectory,
        'vm-operator-control-surface-ready.json'
      );
      const heartbeatPath = path.join(
        surfaceDirectory,
        'vm-operator-control-surface-heartbeat.json'
      );
      fs.mkdirSync(surfaceDirectory, { recursive: true });
      fs.writeFileSync(
        options.statePath as string,
        `${JSON.stringify(
          {
            schemaVersion: 'vm-operator-control-state-v1',
            controlSessionState: 'armed',
            authoritativeOutcome: 'pending',
            operatorPromptEligible: true,
            surfaceStatus: 'ready',
            surfaceReadyAtUtc: '2026-04-11T06:05:01.000Z',
            surfaceLastSeenAliveAtUtc: '2026-04-11T06:05:01.000Z'
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      fs.writeFileSync(
        readyReceiptPath,
        `${JSON.stringify({ readyAtUtc: '2026-04-11T06:05:01.000Z' }, null, 2)}\n`,
        'utf8'
      );
      fs.writeFileSync(
        heartbeatPath,
        `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T06:05:01.000Z' }, null, 2)}\n`,
        'utf8'
      );
      return {
        schemaVersion: 'vm-operator-control-surface-session-v1',
        attemptId: 'vihs-vm-guest-ready-from-zero-test',
        processId: 6262,
        statePath: options.statePath,
        startRequestPath: options.startRequestPath,
        stopRequestPath: options.stopRequestPath,
        abortRequestPath: options.abortRequestPath,
        sessionReceiptPath: options.sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath: path.join(surfaceDirectory, 'vm-operator-control-surface-crash.json'),
        countdownSeconds: 5
      };
    }),
    waitForVmOperatorControlSurfaceReadyImpl: vi.fn(),
    waitForVmOperatorStartAcceptanceImpl: vi.fn(),
    runVmLiveSelfTestSequenceImpl: vi.fn(() => {
      writeLiveSelfTestFiles();
      return {
        liveSelfTestDirectory: path.join(tempRoot, 'lower-layer-live-self-test'),
        stopwatchTimingValidationDirectory: path.join(
          tempRoot,
          'lower-layer-live-self-test',
          'stopwatch-timing-validation'
        ),
        liveFiducialReceiptPath: path.join(
          tempRoot,
          'lower-layer-live-self-test',
          'live-fiducial-receipt.json'
        ),
        liveStopwatchReceiptPath: path.join(
          tempRoot,
          'lower-layer-live-self-test',
          'live-stopwatch-receipt.json'
        ),
        liveStopwatchTimingValidationReceiptPath: path.join(
          tempRoot,
          'lower-layer-live-self-test',
          'stopwatch-timing-validation',
          'live-stopwatch-timing-validation-receipt.json'
        ),
        liveSelfTestGateReceiptPath: path.join(
          tempRoot,
          'lower-layer-live-self-test',
          'live-self-test-gate.json'
        ),
        gateStatus: 'authoritative',
        priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
        timingValidationStatus: 'authoritative',
        timingValidationAuthorityStatus: 'authoritative',
        timingValidationEnforcementStatus: 'fail-closed-before-kickoff',
        timingValidationObservedWindowMilliseconds: 12000,
        preKickoffSequence: [
          { id: 'operator-control-start-accepted', status: 'completed' },
          { id: 'live-fiducial', status: 'completed' },
          { id: 'live-stopwatch', status: 'completed' },
          { id: 'zero-lineage-kickoff', status: 'pending' }
        ]
      };
    }),
    evaluateVmLiveSelfTestGateImpl: vi.fn(() => {
      fs.writeFileSync(
        path.join(tempRoot, 'lower-layer-live-self-test', 'live-self-test-gate.json'),
        `${JSON.stringify(
          {
            gateStatus: 'authoritative',
            priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
            preKickoffSequence: [
              { id: 'operator-control-start-accepted', status: 'completed' },
              { id: 'live-fiducial', status: 'completed' },
              { id: 'live-stopwatch', status: 'completed' },
              { id: 'zero-lineage-kickoff', status: 'pending' }
            ],
            blockingReasons: [],
            nextAdvisedAction: 'allow-zero-lineage-kickoff'
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      return {
        gateStatus: 'authoritative',
        blockingReasons: [],
        nextAdvisedAction: 'allow-zero-lineage-kickoff'
      };
    })
  };
}

function buildLiveProgressSurfaceSession(
  tempRoot: string,
  attemptId: string,
  progressStatePath: string,
  processId = 7171
) {
  const surfaceDirectory = path.join(path.dirname(progressStatePath), 'live-progress-surface');
  fs.mkdirSync(surfaceDirectory, { recursive: true });
  const liveAtUtc = new Date().toISOString();
  const sessionReceiptPath = path.join(surfaceDirectory, 'vm-live-progress-surface-session.json');
  const readyReceiptPath = path.join(surfaceDirectory, 'vm-live-progress-surface-ready.json');
  const heartbeatPath = path.join(surfaceDirectory, 'vm-live-progress-surface-heartbeat.json');
  const crashReceiptPath = path.join(surfaceDirectory, 'vm-live-progress-surface-crash.json');
  const failureReceiptPath = path.join(surfaceDirectory, 'vm-live-progress-surface-failure.json');
  const launchBoundaryReceiptPath = path.join(
    surfaceDirectory,
    'vm-live-progress-surface-launch-boundary.json'
  );

  fs.writeFileSync(
    readyReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-ready-v1',
        readyAtUtc: liveAtUtc,
        processId,
        statePath: progressStatePath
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
        statePath: progressStatePath,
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
        statePath: progressStatePath,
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
        windowsBinaryPath: 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll'
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  return {
    statePath: progressStatePath,
    processId,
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
    launchedAt: liveAtUtc
  };
}

describe('runVirtualBoxVmGuestReadyFromZeroProcedureLane script', () => {
  it('derives the governed ready-from-zero defaults from the procedure profile', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
      '--successor-shadow-profile',
      '/tmp/successor-shadow.profile.json',
      '--successor-shadow-reader-profile',
      '/tmp/successor-shadow-reader.profile.json',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T06:00:00.000Z'),
      loadProcedureProfileImpl: () => buildReadyFromZeroProfile()
    });

    expect(options.attemptId).toBe('vihs-vm-guest-ready-from-zero-20260411-060000z');
    expect(options.outputRoot).toBe('/tmp/vm-review-capture/guest-ready-receipts');
    expect(options.outputDirectory).toBe(
      '/tmp/vm-review-capture/guest-ready-receipts/vihs-vm-guest-ready-from-zero-20260411-060000z'
    );
    expect(options.targetFps).toBe(12);
    expect(options.seedPort).toBe(3080);
    expect(options.waitTimeoutMs).toBe(7200000);
    expect(options.successorShadowProfilePath).toBe('/tmp/successor-shadow.profile.json');
    expect(options.successorShadowReaderProfilePath).toBe(
      '/tmp/successor-shadow-reader.profile.json'
    );
    expect(options.operatorControlPaths).toMatchObject({
      statePath: expect.stringContaining('/operator-control/vm-operator-control-state.json'),
      startRequestPath: expect.stringContaining('/operator-control/requests/start-request.json'),
      stopRequestPath: expect.stringContaining('/operator-control/requests/stop-request.json'),
      abortRequestPath: expect.stringContaining('/operator-control/requests/abort-request.json')
    });
    expect(options.liveSelfTestPaths).toMatchObject({
      liveFiducialReceiptPath: expect.stringContaining(
        '/lower-layer-live-self-test/live-fiducial-receipt.json'
      ),
      liveStopwatchReceiptPath: expect.stringContaining(
        '/lower-layer-live-self-test/live-stopwatch-receipt.json'
      ),
      liveSelfTestGateReceiptPath: expect.stringContaining(
        '/lower-layer-live-self-test/live-self-test-gate.json'
      )
    });
  });

  it('fails closed before kickoff when no guest password file is given or derivable', () => {
    const profile = buildReadyFromZeroProfile();
    // The loader leaves an underivable ${MPRR_GUEST_PASSWORD_FILE} default as null.
    const underivableProfile = { ...profile, defaults: { ...profile.defaults, guestPasswordFile: null } };
    const deps = { loadProcedureProfileImpl: () => underivableProfile };

    expect(() =>
      resolveEffectiveOptions(
        parseArgs(['--procedure-profile', '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json']),
        deps
      )
    ).toThrow(/No guest password file: pass --guest-password-file or set MPRR_GUEST_PASSWORD_FILE/);
    expect(
      resolveEffectiveOptions(
        parseArgs([
          '--procedure-profile',
          '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
          '--guest-password-file',
          '/tmp/explicit-guest-password.txt'
        ]),
        deps
      ).guestPasswordFilePath
    ).toBe(path.resolve('/tmp/explicit-guest-password.txt'));
  });

  it('launches the VM operator-control surface and requires start acceptance before kickoff begins', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-gate-'));
    const attemptRoot = path.join(tempRoot, 'vihs-vm-guest-ready-from-zero-gate');
    const events: string[] = [];
    const startVmAttemptOperatorControlSurfaceImpl = vi.fn((options: Record<string, unknown>) => {
      events.push('surface-started');
      fs.mkdirSync(path.dirname(options.statePath as string), { recursive: true });
      const surfaceDirectory = path.join(path.dirname(options.statePath as string), 'surface');
      const readyReceiptPath = path.join(
        surfaceDirectory,
        'vm-operator-control-surface-ready.json'
      );
      const heartbeatPath = path.join(
        surfaceDirectory,
        'vm-operator-control-surface-heartbeat.json'
      );
      fs.mkdirSync(surfaceDirectory, { recursive: true });
      fs.writeFileSync(
        options.statePath as string,
        `${JSON.stringify(
          {
            schemaVersion: 'vm-operator-control-state-v1',
            controlSessionState: 'armed',
            authoritativeOutcome: 'pending',
            operatorPromptEligible: true,
            surfaceStatus: 'ready',
            surfaceReadyAtUtc: '2026-04-11T06:05:01.000Z',
            surfaceLastSeenAliveAtUtc: '2026-04-11T06:05:01.000Z'
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      fs.writeFileSync(
        readyReceiptPath,
        `${JSON.stringify({ readyAtUtc: '2026-04-11T06:05:01.000Z' }, null, 2)}\n`,
        'utf8'
      );
      fs.writeFileSync(
        heartbeatPath,
        `${JSON.stringify({ lastSeenAliveAtUtc: '2026-04-11T06:05:01.000Z' }, null, 2)}\n`,
        'utf8'
      );
      return {
        schemaVersion: 'vm-operator-control-surface-session-v1',
        attemptId: 'vihs-vm-guest-ready-from-zero-gate',
        processId: 9191,
        statePath: options.statePath,
        startRequestPath: options.startRequestPath,
        stopRequestPath: options.stopRequestPath,
        abortRequestPath: options.abortRequestPath,
        sessionReceiptPath: options.sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath: path.join(surfaceDirectory, 'vm-operator-control-surface-crash.json'),
        countdownSeconds: 5
      };
    });
    const waitForVmOperatorControlSurfaceReadyImpl = vi.fn(() => {
      events.push('surface-ready');
    });
    const waitForVmOperatorStartAcceptanceImpl = vi.fn(() => {
      events.push('start-accepted');
    });
    const initializeVmLiveSelfTestContractImpl = vi.fn(() => {
      events.push('contract-retained');
      const liveSelfTestDirectory = path.join(attemptRoot, 'lower-layer-live-self-test');
      fs.mkdirSync(liveSelfTestDirectory, { recursive: true });
      fs.writeFileSync(
        path.join(liveSelfTestDirectory, 'live-fiducial-receipt.json'),
        `${JSON.stringify({ receiptStatus: 'pending' }, null, 2)}\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(liveSelfTestDirectory, 'live-stopwatch-receipt.json'),
        `${JSON.stringify({ receiptStatus: 'pending' }, null, 2)}\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(liveSelfTestDirectory, 'live-self-test-gate.json'),
        `${JSON.stringify(
          {
            gateStatus: 'pending-live-attempt-proof',
            priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
            preKickoffSequence: []
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      return {
        paths: {
          liveSelfTestDirectory: path.join(attemptRoot, 'lower-layer-live-self-test'),
          liveFiducialReceiptPath: path.join(
            attemptRoot,
            'lower-layer-live-self-test',
            'live-fiducial-receipt.json'
          ),
          liveStopwatchReceiptPath: path.join(
            attemptRoot,
            'lower-layer-live-self-test',
            'live-stopwatch-receipt.json'
          ),
          liveSelfTestGateReceiptPath: path.join(
            attemptRoot,
            'lower-layer-live-self-test',
            'live-self-test-gate.json'
          )
        },
        gateReceipt: {
          gateStatus: 'pending-live-attempt-proof',
          priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
          preKickoffSequence: []
        }
      };
    });
    const runVmLiveSelfTestSequenceImpl = vi.fn(() => {
      events.push('sequence-completed');
      const liveSelfTestDirectory = path.join(attemptRoot, 'lower-layer-live-self-test');
      fs.writeFileSync(
        path.join(liveSelfTestDirectory, 'live-fiducial-receipt.json'),
        `${JSON.stringify({ receiptStatus: 'completed' }, null, 2)}\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(liveSelfTestDirectory, 'live-stopwatch-receipt.json'),
        `${JSON.stringify({ receiptStatus: 'completed' }, null, 2)}\n`,
        'utf8'
      );
      fs.writeFileSync(
        path.join(liveSelfTestDirectory, 'live-self-test-gate.json'),
        `${JSON.stringify(
          {
            gateStatus: 'authoritative',
            priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
            preKickoffSequence: [
              { id: 'operator-control-start-accepted', status: 'completed' },
              { id: 'live-fiducial', status: 'completed' },
              { id: 'live-stopwatch', status: 'completed' },
              { id: 'zero-lineage-kickoff', status: 'pending' }
            ]
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      return {
        liveSelfTestDirectory: path.join(attemptRoot, 'lower-layer-live-self-test'),
        liveFiducialReceiptPath: path.join(
          attemptRoot,
          'lower-layer-live-self-test',
          'live-fiducial-receipt.json'
        ),
        liveStopwatchReceiptPath: path.join(
          attemptRoot,
          'lower-layer-live-self-test',
          'live-stopwatch-receipt.json'
        ),
        liveSelfTestGateReceiptPath: path.join(
          attemptRoot,
          'lower-layer-live-self-test',
          'live-self-test-gate.json'
        ),
        gateStatus: 'pending-live-attempt-proof',
        priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
        preKickoffSequence: [
          { id: 'operator-control-start-accepted', status: 'completed' },
          { id: 'live-fiducial', status: 'completed' },
          { id: 'live-stopwatch', status: 'completed' },
          { id: 'zero-lineage-kickoff', status: 'pending' }
        ]
      };
    });
    const evaluateVmLiveSelfTestGateImpl = vi.fn(() => {
      fs.writeFileSync(
        path.join(attemptRoot, 'lower-layer-live-self-test', 'live-self-test-gate.json'),
        `${JSON.stringify(
          {
            gateStatus: 'authoritative',
            priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane',
            preKickoffSequence: [
              { id: 'operator-control-start-accepted', status: 'completed' },
              { id: 'live-fiducial', status: 'completed' },
              { id: 'live-stopwatch', status: 'completed' },
              { id: 'zero-lineage-kickoff', status: 'pending' }
            ],
            blockingReasons: [],
            nextAdvisedAction: 'allow-zero-lineage-kickoff'
          },
          null,
          2
        )}\n`,
        'utf8'
      );
      return {
        gateStatus: 'authoritative',
        blockingReasons: [],
        nextAdvisedAction: 'allow-zero-lineage-kickoff'
      };
    });
    const runVirtualBoxVmGuestKickoffProcedureLaneImpl = vi.fn(async (options: Record<string, unknown>) => {
      events.push('kickoff-started');
      return {
        files: { receiptPath: path.join(tempRoot, 'kickoff', 'kickoff-receipt.json') },
        authorityStatus: 'authoritative',
        kickoffStatus: 'launched',
        attemptId: 'vihs-vm-guest-ready-from-zero-gate',
        vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
        vmName: 'vi-history-suite-ubuntu-24.04.4',
        outputDirectory: path.join(tempRoot, 'kickoff-output'),
        kickoffDirectory: path.join(tempRoot, 'kickoff'),
        operatorControl: options.operatorControl
      };
    });

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-gate'
      },
      {
        now: new Date('2026-04-11T06:05:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        startVmAttemptOperatorControlSurfaceImpl,
        waitForVmOperatorControlSurfaceReadyImpl,
        waitForVmOperatorStartAcceptanceImpl,
        initializeVmLiveSelfTestContractImpl,
        runVmLiveSelfTestSequenceImpl,
        evaluateVmLiveSelfTestGateImpl,
        runVirtualBoxVmGuestKickoffProcedureLaneImpl,
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'authoritative',
          preparationStatus: 'prepared',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'prep-output'),
          guestReadyReceipt: {
            guestReadyReceiptPath: path.join(tempRoot, 'ready', 'virtualbox-vm-guest-ready-receipt.json'),
            authorityStatus: 'authoritative',
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
            installedExtensionId: 'svelderrainruiz.vi-history-suite',
            capturedAt: '2026-04-11T06:08:00.000Z'
          }
        }))
      }
    );

    expect(events).toEqual([
      'surface-started',
      'surface-ready',
      'start-accepted',
      'contract-retained',
      'sequence-completed',
      'kickoff-started'
    ]);
    expect(startVmAttemptOperatorControlSurfaceImpl).toHaveBeenCalledTimes(1);
    expect(waitForVmOperatorControlSurfaceReadyImpl).toHaveBeenCalledTimes(1);
    expect(waitForVmOperatorStartAcceptanceImpl).toHaveBeenCalledTimes(1);
    expect(initializeVmLiveSelfTestContractImpl).toHaveBeenCalledTimes(1);
    expect(runVmLiveSelfTestSequenceImpl).toHaveBeenCalledTimes(1);
    expect(evaluateVmLiveSelfTestGateImpl).toHaveBeenCalledTimes(1);
    expect(runVirtualBoxVmGuestKickoffProcedureLaneImpl).toHaveBeenCalledTimes(1);
    expect(receipt.operatorControl).toMatchObject({
      statePath: expect.stringContaining('/operator-control/vm-operator-control-state.json')
    });
    expect(receipt.lowerLayerLiveSelfTest).toMatchObject({
      liveSelfTestGateReceiptPath: expect.stringContaining(
        '/lower-layer-live-self-test/live-self-test-gate.json'
      ),
      gateStatus: 'authoritative',
      priorRetainedProofPolicy: 'diagnostic-only-for-real-vm-lane'
    });
  });

  it('retains one authoritative combined receipt when kickoff and preparation both succeed', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-'));
    const kickoffReceiptPath = path.join(tempRoot, 'kickoff', 'kickoff-receipt.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'kickoff-output', 'review-capture-final.json');
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({ authorityStatus: 'authoritative', finalStatus: 'sealed', frameCount: 100 })}\n`,
      'utf8'
    );

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-smoke'
      },
      {
        now: new Date('2026-04-11T06:05:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlGateDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: kickoffReceiptPath },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-smoke',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff'),
          progressSurface: buildLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-ready-from-zero-smoke',
            progressStatePath
          ),
          reviewCapture: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
            finalReceiptPath: captureFinalReceiptPath
          },
          operatorEventRecorder: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
          }
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'authoritative',
          preparationStatus: 'prepared',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'prep-output'),
          guestReadyReceipt: {
            guestReadyReceiptPath: path.join(tempRoot, 'ready', 'virtualbox-vm-guest-ready-receipt.json'),
            authorityStatus: 'authoritative',
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
            installedExtensionId: 'svelderrainruiz.vi-history-suite',
            capturedAt: '2026-04-11T06:08:00.000Z'
          }
        })),
        stopVmAttemptReviewCaptureImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          finalStatus: 'sealed',
          outputDirectory: path.join(tempRoot, 'kickoff-output')
        })),
        stopVmAttemptOperatorEventRecorderImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          status: 'sealed',
          files: {
            finalReceiptPath: path.join(
              tempRoot,
              'kickoff-output',
              'operator-event-recorder',
              'operator-event-recorder-final.json'
            )
          }
        })),
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 203,
          longPacketCount: 100
        })),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: vi.fn(() => ({
          attempted: true,
          status: 'completed',
          portabilityOutcome: 'authoritative',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: path.join(tempRoot, 'kickoff-output', 'consolidated.tdms'),
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json',
          reason: null
        })),
        spawnImpl: vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }))
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.readyStatus).toBe('ready');
    expect(receipt.kickoff?.kickoffStatus).toBe('launched');
    expect(receipt.preparation?.preparationStatus).toBe('prepared');
    expect(receipt.guestReadyReceipt?.authorityStatus).toBe('authoritative');
    expect(receipt.supportingRuntimeCleanup?.postSealConsolidation?.portabilityOutcome).toBe(
      'authoritative'
    );
  });

  it('emits successor shadow segments after capture-live when explicit opt-in is enabled', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-shadow-'));
    const kickoffReceiptPath = path.join(tempRoot, 'kickoff', 'kickoff-receipt.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'kickoff-output', 'review-capture-final.json');
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({ authorityStatus: 'authoritative', finalStatus: 'sealed', frameCount: 100 })}\n`,
      'utf8'
    );
    const shadowImpl = vi.fn(() => ({
      schemaVersion: 'mprr-successor-fixture-shadow-segment-emission-receipt-v1',
      authoritativeOutcome: 'authoritative',
      attemptId: 'vihs-vm-guest-ready-from-zero-shadow',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      shadowDirectory: path.join(tempRoot, 'kickoff-output', 'successor-shadow'),
      targetSegmentDurationSeconds: 10,
      sharedSegmentIdentityField: 'segmentId',
      retainedSegments: [
        {
          segmentId: 'vihs-vm-guest-ready-from-zero-shadow-segment-0001'
        }
      ]
    }));

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-shadow',
        successorShadowProfile: '/tmp/successor-shadow.profile.json'
      },
      {
        now: new Date('2026-04-11T06:05:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlGateDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: kickoffReceiptPath },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-shadow',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff'),
          progressSurface: buildLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-ready-from-zero-shadow',
            progressStatePath
          ),
          reviewCapture: {
            outputDirectory: path.join(tempRoot, 'kickoff-output'),
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
            finalReceiptPath: captureFinalReceiptPath
          },
          operatorEventRecorder: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
          }
        })),
        runReviewCaptureSuccessorFixtureShadowSegmentEmissionImpl: shadowImpl,
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'authoritative',
          preparationStatus: 'prepared',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'prep-output'),
          guestReadyReceipt: {
            guestReadyReceiptPath: path.join(tempRoot, 'ready', 'virtualbox-vm-guest-ready-receipt.json'),
            authorityStatus: 'authoritative',
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
            installedExtensionId: 'svelderrainruiz.vi-history-suite',
            capturedAt: '2026-04-11T06:08:00.000Z'
          }
        })),
        stopVmAttemptReviewCaptureImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          finalStatus: 'sealed',
          outputDirectory: path.join(tempRoot, 'kickoff-output')
        })),
        stopVmAttemptOperatorEventRecorderImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          status: 'sealed',
          files: {
            finalReceiptPath: path.join(
              tempRoot,
              'kickoff-output',
              'operator-event-recorder',
              'operator-event-recorder-final.json'
            )
          }
        })),
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 203,
          longPacketCount: 100
        })),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: vi.fn(() => ({
          attempted: true,
          status: 'completed',
          portabilityOutcome: 'authoritative',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: path.join(tempRoot, 'kickoff-output', 'consolidated.tdms'),
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json',
          reason: null
        })),
        spawnImpl: vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }))
      }
    );

    expect(shadowImpl).toHaveBeenCalledTimes(1);
    expect(shadowImpl.mock.calls[0]?.[0]).toMatchObject({
      attemptId: 'vihs-vm-guest-ready-from-zero-shadow',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      profilePath: '/tmp/successor-shadow.profile.json'
    });
    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.successorShadow).toMatchObject({
      authoritativeOutcome: 'authoritative',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      shadowDirectory: path.join(tempRoot, 'kickoff-output', 'successor-shadow'),
      targetSegmentDurationSeconds: 10,
      sharedSegmentIdentityField: 'segmentId'
    });
    expect(receipt.successorShadowAuthorityFloor).toMatchObject({
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      shadowPromotionAllowed: false,
      shadowOutcomeStatus: 'shadow-feedback-missing',
      shadowOutcomeRetainedExplicitly: true
    });
  });

  it('retains advisory successor shadow agent feedback when the explicit reader profile is enabled', async () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-shadow-feedback-')
    );
    const kickoffReceiptPath = path.join(tempRoot, 'kickoff', 'kickoff-receipt.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'kickoff-output', 'review-capture-final.json');
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({ authorityStatus: 'authoritative', finalStatus: 'sealed', frameCount: 100 })}\n`,
      'utf8'
    );
    const shadowReceipt = {
      schemaVersion: 'mprr-successor-fixture-shadow-segment-emission-receipt-v1',
      authoritativeOutcome: 'authoritative',
      attemptId: 'vihs-vm-guest-ready-from-zero-shadow-feedback',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      shadowDirectory: path.join(tempRoot, 'kickoff-output', 'successor-shadow'),
      targetSegmentDurationSeconds: 10,
      sharedSegmentIdentityField: 'segmentId',
      retainedSegments: [
        {
          segmentId: 'vihs-vm-guest-ready-from-zero-shadow-feedback-segment-0001'
        }
      ]
    };
    const shadowImpl = vi.fn(() => shadowReceipt);
    const shadowReaderImpl = vi.fn(() => ({
      schemaVersion: 'mprr-successor-fixture-shadow-agent-feedback-reader-receipt-v1',
      authoritativeOutcome: 'authoritative',
      attemptId: 'vihs-vm-guest-ready-from-zero-shadow-feedback',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      shadowDirectory: path.join(tempRoot, 'kickoff-output', 'successor-shadow'),
      feedbackClassification: {
        classification: 'advisory-agent-feedback',
        advisorySurface: 'agent-or-operator-assistance',
        authoritativeCaptureTruth: false,
        preserveAuthorityFloor: true
      },
      resolvedSegmentId: 'vihs-vm-guest-ready-from-zero-shadow-feedback-segment-0001',
      resolvedPacketTimestamp: '2026-04-11T06:05:00.000Z',
      byteEquivalent: true,
      sameSegmentCrossCheck: true
    }));

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-shadow-feedback',
        successorShadowProfile: '/tmp/successor-shadow.profile.json',
        successorShadowReaderProfile: '/tmp/successor-shadow-reader.profile.json'
      },
      {
        now: new Date('2026-04-11T06:05:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlGateDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: kickoffReceiptPath },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-shadow-feedback',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff'),
          progressSurface: buildLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-ready-from-zero-shadow-feedback',
            progressStatePath
          ),
          reviewCapture: {
            outputDirectory: path.join(tempRoot, 'kickoff-output'),
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
            finalReceiptPath: captureFinalReceiptPath
          },
          operatorEventRecorder: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
          }
        })),
        runReviewCaptureSuccessorFixtureShadowSegmentEmissionImpl: shadowImpl,
        runReviewCaptureSuccessorFixtureShadowAgentFeedbackReaderImpl: shadowReaderImpl,
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'authoritative',
          preparationStatus: 'prepared',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'prep-output'),
          guestReadyReceipt: {
            guestReadyReceiptPath: path.join(tempRoot, 'ready', 'virtualbox-vm-guest-ready-receipt.json'),
            authorityStatus: 'authoritative',
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
            installedExtensionId: 'svelderrainruiz.vi-history-suite',
            capturedAt: '2026-04-11T06:08:00.000Z'
          }
        })),
        stopVmAttemptReviewCaptureImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          finalStatus: 'sealed',
          outputDirectory: path.join(tempRoot, 'kickoff-output')
        })),
        stopVmAttemptOperatorEventRecorderImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          status: 'sealed',
          files: {
            finalReceiptPath: path.join(
              tempRoot,
              'kickoff-output',
              'operator-event-recorder',
              'operator-event-recorder-final.json'
            )
          }
        })),
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 203,
          longPacketCount: 100
        })),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: vi.fn(() => ({
          attempted: true,
          status: 'completed',
          portabilityOutcome: 'authoritative',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: path.join(tempRoot, 'kickoff-output', 'consolidated.tdms'),
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json',
          reason: null
        })),
        spawnImpl: vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }))
      }
    );

    expect(shadowImpl).toHaveBeenCalledTimes(1);
    expect(shadowReaderImpl).toHaveBeenCalledTimes(1);
    expect(shadowReaderImpl.mock.calls[0]?.[0]).toMatchObject({
      attemptId: 'vihs-vm-guest-ready-from-zero-shadow-feedback',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      profilePath: '/tmp/successor-shadow-reader.profile.json',
      shadowReceipt
    });
    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.successorShadowAgentFeedback).toMatchObject({
      authoritativeOutcome: 'authoritative',
      attemptRoot: path.join(tempRoot, 'kickoff-output'),
      shadowDirectory: path.join(tempRoot, 'kickoff-output', 'successor-shadow'),
      feedbackClassification: {
        classification: 'advisory-agent-feedback',
        authoritativeCaptureTruth: false,
        preserveAuthorityFloor: true
      },
      byteEquivalent: true,
      sameSegmentCrossCheck: true
    });
    expect(receipt.successorShadowAuthorityFloor).toMatchObject({
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      shadowPromotionAllowed: false,
      shadowOutcomeStatus: 'shadow-feedback-advisory-available',
      advisoryShadowFeedbackAvailable: true
    });
  });

  it('retains one explicit shadow-disabled authority-floor outcome when the shadow path is not enabled', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-no-shadow-'));
    const kickoffReceiptPath = path.join(tempRoot, 'kickoff', 'kickoff-receipt.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'kickoff-output', 'review-capture-final.json');
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({ authorityStatus: 'authoritative', finalStatus: 'sealed', frameCount: 100 })}\n`,
      'utf8'
    );

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-no-shadow'
      },
      {
        now: new Date('2026-04-11T06:05:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlGateDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: kickoffReceiptPath },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-no-shadow',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff'),
          progressSurface: buildLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-ready-from-zero-no-shadow',
            progressStatePath
          ),
          reviewCapture: {
            outputDirectory: path.join(tempRoot, 'kickoff-output'),
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
            finalReceiptPath: captureFinalReceiptPath
          },
          operatorEventRecorder: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
          }
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'authoritative',
          preparationStatus: 'prepared',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'prep-output'),
          guestReadyReceipt: {
            guestReadyReceiptPath: path.join(tempRoot, 'ready', 'virtualbox-vm-guest-ready-receipt.json'),
            authorityStatus: 'authoritative',
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'vi-history-suite-ubuntu-24.04.4',
            guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
            installedExtensionId: 'svelderrainruiz.vi-history-suite',
            capturedAt: '2026-04-11T06:08:00.000Z'
          }
        })),
        stopVmAttemptReviewCaptureImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          finalStatus: 'sealed',
          outputDirectory: path.join(tempRoot, 'kickoff-output')
        })),
        stopVmAttemptOperatorEventRecorderImpl: vi.fn(() => ({
          authorityStatus: 'authoritative',
          status: 'sealed',
          files: {
            finalReceiptPath: path.join(
              tempRoot,
              'kickoff-output',
              'operator-event-recorder',
              'operator-event-recorder-final.json'
            )
          }
        })),
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 203,
          longPacketCount: 100
        })),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: vi.fn(() => ({
          attempted: true,
          status: 'completed',
          portabilityOutcome: 'authoritative',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: path.join(tempRoot, 'kickoff-output', 'consolidated.tdms'),
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json',
          reason: null
        })),
        spawnImpl: vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' }))
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.successorShadow).toBeNull();
    expect(receipt.successorShadowAgentFeedback).toBeNull();
    expect(receipt.successorShadowAuthorityFloor).toMatchObject({
      authoritativeOutcome: 'authoritative',
      authoritativeAttemptClassification: 'governed-capture-floor-only',
      shadowPromotionAllowed: false,
      shadowOutcomeStatus: 'shadow-disabled',
      shadowOutcomeRetainedExplicitly: true
    });
  });

  it('fails closed before preparation when kickoff is non-authoritative', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-fail-'));
    const prepImpl = vi.fn();

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-fail'
      },
      {
        now: new Date('2026-04-11T06:10:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlGateDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: path.join(tempRoot, 'kickoff', 'kickoff-receipt.json') },
          authorityStatus: 'non-authoritative',
          kickoffStatus: 'poisoned',
          attemptId: 'vihs-vm-guest-ready-from-zero-fail',
          nonAuthoritativeReasons: ['kickoff failed'],
          poisonedAttemptClassification: {
            lane: 'kickoff',
            lastCompletedStage: {
              stageId: 'progress-surface',
              label: 'Live progress surface',
              status: 'completed'
            },
            firstMissingOrFailedStage: {
              stageId: 'bootstrap-shell',
              label: 'VM shell bootstrap',
              status: 'failed'
            }
          }
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: prepImpl
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.readyStatus).toBe('poisoned');
    expect(receipt.nonAuthoritativeReasons[0]).toContain('kickoff-not-authoritative');
    expect(receipt.poisonedAttemptClassification?.firstMissingOrFailedStage?.stageId).toBe(
      'bootstrap-shell'
    );
    expect(receipt.poisonedAttemptClassification?.cleanupOutcome.status).toBe('not-started');
    expect(prepImpl).not.toHaveBeenCalled();
  });

  it('cleans up kickoff seed and review-capture runtime when preparation poisons after authoritative kickoff', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-ready-from-zero-cleanup-'));
    const captureFinalReceiptPath = path.join(
      tempRoot,
      'kickoff-output',
      'review-capture-final.json'
    );
    fs.mkdirSync(path.dirname(captureFinalReceiptPath), { recursive: true });
    fs.writeFileSync(
      captureFinalReceiptPath,
      JSON.stringify({ authorityStatus: 'authoritative', finalStatus: 'sealed', frameCount: 100 }),
      'utf8'
    );
    const stopVmAttemptReviewCaptureImpl = vi.fn(() => ({
      authorityStatus: 'authoritative',
      finalStatus: 'sealed',
      outputDirectory: path.join(tempRoot, 'kickoff-output')
    }));
    const stopVmAttemptOperatorEventRecorderImpl = vi.fn(() => ({
      authorityStatus: 'authoritative',
      status: 'sealed',
      files: {
        finalReceiptPath: path.join(
          tempRoot,
          'kickoff-output',
          'operator-event-recorder',
          'operator-event-recorder-final.json'
        )
      }
    }));
    const killImpl = vi.fn(() => ({
      attempted: true,
      status: 'terminated'
    }));
    const progressStatePath = path.join(tempRoot, 'kickoff-output', 'vm-live-progress-state.json');
    fs.mkdirSync(path.dirname(progressStatePath), { recursive: true });
    fs.writeFileSync(
      progressStatePath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-live-progress-state-v1',
          updatedAt: '2026-04-11T06:09:30.000Z',
          stages: [
            { id: 'progress-surface', label: 'Live progress surface', status: 'completed' },
            { id: 'bootstrap-shell', label: 'VM shell bootstrap', status: 'completed' },
            { id: 'seed-server', label: 'Seed server', status: 'completed' },
            { id: 'review-capture', label: 'Review capture', status: 'completed' },
            { id: 'operator-event-recorder', label: 'Operator-event recorder', status: 'completed' },
            { id: 'vm-frontend', label: 'VM frontend', status: 'completed' },
            { id: 'grub-route', label: 'GRUB proof route', status: 'completed' },
            { id: 'kickoff', label: 'Kickoff', status: 'completed' },
            {
              id: 'preparation',
              label: 'Preparation',
              status: 'failed',
              detail: 'guestcontrol-not-ready-before-timeout'
            },
            { id: 'guest-ready', label: 'Guest-ready proof', status: 'pending' }
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const receipt = await runVirtualBoxVmGuestReadyFromZeroProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-ready-from-zero-procedure-profile.json',
        outputRoot: tempRoot,
        attemptId: 'vihs-vm-guest-ready-from-zero-cleanup'
      },
      {
        now: new Date('2026-04-11T06:09:00.000Z'),
        loadProcedureProfileImpl: () => buildReadyFromZeroProfile(),
        ...buildOperatorControlGateDeps(tempRoot),
        runVirtualBoxVmGuestKickoffProcedureLaneImpl: vi.fn(async () => ({
          files: { receiptPath: path.join(tempRoot, 'kickoff', 'kickoff-receipt.json') },
          authorityStatus: 'authoritative',
          kickoffStatus: 'launched',
          attemptId: 'vihs-vm-guest-ready-from-zero-cleanup',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          outputDirectory: path.join(tempRoot, 'kickoff-output'),
          kickoffDirectory: path.join(tempRoot, 'kickoff'),
          progressSurface: buildLiveProgressSurfaceSession(
            tempRoot,
            'vihs-vm-guest-ready-from-zero-cleanup',
            progressStatePath
          ),
          reviewCapture: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'review-capture-session.json'),
            finalReceiptPath: captureFinalReceiptPath
          },
          operatorEventRecorder: {
            sessionReceiptPath: path.join(tempRoot, 'kickoff', 'operator-event-recorder-session.json')
          },
          autoinstallSeed: {
            serverPid: 4444
          }
        })),
        runVirtualBoxVmGuestPreparationProcedureLaneImpl: vi.fn(() => ({
          files: { receiptPath: path.join(tempRoot, 'prep', 'prep-receipt.json') },
          authorityStatus: 'non-authoritative',
          preparationStatus: 'poisoned',
          nonAuthoritativeReasons: ['guestcontrol-not-ready-before-timeout']
        })),
        stopVmAttemptReviewCaptureImpl,
        stopVmAttemptOperatorEventRecorderImpl,
        runReviewCaptureRealAttemptDualPacketExportImpl: vi.fn(() => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 203,
          longPacketCount: 100
        })),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: vi.fn(() => ({
          attempted: true,
          status: 'completed',
          portabilityOutcome: 'authoritative',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: path.join(tempRoot, 'kickoff-output', 'consolidated.tdms'),
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json',
          reason: null
        })),
        spawnImpl: vi.fn(() => ({ status: 0, stdout: 'alive\n', stderr: '' })),
        killImpl
      }
    );

    expect(receipt.authorityStatus).toBe('non-authoritative');
    expect(receipt.readyStatus).toBe('poisoned');
    expect(receipt.supportingRuntimeCleanup?.reviewCaptureStop?.finalStatus).toBe('sealed');
    expect(receipt.supportingRuntimeCleanup?.operatorEventRecorderStop?.status).toBe('sealed');
    expect(receipt.supportingRuntimeCleanup?.dualPacketExport?.authoritativeOutcome).toBe(
      'authoritative'
    );
    expect(receipt.supportingRuntimeCleanup?.postSealConsolidation?.portabilityOutcome).toBe(
      'authoritative'
    );
    expect(receipt.poisonedAttemptClassification?.lastCompletedStage?.stageId).toBe('kickoff');
    expect(receipt.poisonedAttemptClassification?.firstMissingOrFailedStage?.stageId).toBe(
      'preparation'
    );
    expect(receipt.poisonedAttemptClassification?.evidenceBoundary.kind).toBe(
      'failed-stage-evidence'
    );
    expect(receipt.poisonedAttemptClassification?.cleanupOutcome.status).toBe('completed');
    expect(stopVmAttemptReviewCaptureImpl).toHaveBeenCalledTimes(1);
    expect(stopVmAttemptOperatorEventRecorderImpl).toHaveBeenCalledTimes(1);
    expect(killImpl).toHaveBeenCalledWith(4444, 'SIGTERM');
  });
});
