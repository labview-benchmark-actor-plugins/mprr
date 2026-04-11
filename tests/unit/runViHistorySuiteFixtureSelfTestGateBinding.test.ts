import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runProcedureLane } = require('../../scripts/runProcedureLane.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runWindowsHostCaptureProcedureLane
} = require('../../scripts/runWindowsHostCaptureProcedureLane.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  runVirtualBoxVmGuestKickoffProcedureLane
} = require('../../scripts/runVirtualBoxVmGuestKickoffProcedureLane.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildFixtureSelfTestGateOutputPath
} = require('../../scripts/enforceFixtureSelfTestGate.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const stressProfilesScript = require('../../scripts/runReviewCaptureSelfTestStressProfiles.js');

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildStressReceipt(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    schemaVersion: stressProfilesScript.expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    executedProfileCount: stressProfilesScript.supportedProfiles.length,
    profilesExecuted: stressProfilesScript.supportedProfiles,
    profileResults: stressProfilesScript.supportedProfiles.map((profile: string) => ({
      profile,
      profileExpectationSatisfied: true
    })),
    ...overrides
  };
}

function buildFixtureGatePolicy(tempRoot: string) {
  return {
    requiredForFixtureProcedures: true,
    stressEvidenceRoot: path.join(tempRoot, 'self-test-stress'),
    fixtureGateReceiptRoot: path.join(tempRoot, 'fixture-self-test-gate'),
    maxAgeHours: 24
  };
}

function buildReplayProcedureProfile(tempRoot: string) {
  return {
    profilePath: path.join(tempRoot, 'replay.procedure-profile.json'),
    procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
    procedureLabel: 'VI History Suite Windows host primary-monitor replay lane',
    procedureKind: 'windows-host-primary-monitor-replay-attempt',
    description: 'Replay lane bound to the vi-history-suite fixture gate.',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: path.join(tempRoot, 'vi-history-suite.fixture-profile.json'),
    fixture: { fixtureId: 'vi-history-suite' },
    fixtureLowerLayerSelfTestGate: buildFixtureGatePolicy(tempRoot),
    attemptIdPrefix: 'vihs-host-replay',
    requiresLowerLayerSelfTestGate: true,
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    },
    acceptedReplaySources: ['synthetic-proof-receipt'],
    defaults: {
      mode: 'dry-run',
      countdownSeconds: 5,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4'
    }
  };
}

function buildWindowsHostCaptureProcedureProfile(tempRoot: string) {
  return {
    profilePath: path.join(tempRoot, 'windows-host-capture.procedure-profile.json'),
    procedureId: 'vi-history-suite.windows-host-review-capture',
    procedureLabel: 'VI History Suite Windows host review-capture lane',
    procedureKind: 'windows-host-review-capture',
    description: 'Windows host capture lane bound to the vi-history-suite fixture gate.',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: path.join(tempRoot, 'vi-history-suite.fixture-profile.json'),
    fixture: { fixtureId: 'vi-history-suite' },
    fixtureArtifactRoots: {
      vmReviewCaptureRoot: path.join(tempRoot, 'vm-review-capture'),
      vmAttemptReviewCaptureRoot: path.join(tempRoot, 'vm-review-capture', 'attempts')
    },
    fixtureLowerLayerSelfTestGate: buildFixtureGatePolicy(tempRoot),
    attemptIdPrefix: 'vihs-windows-host-capture',
    requiresLowerLayerSelfTestGate: true,
    supportedPhases: ['start', 'stop'],
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    },
    defaults: {
      targetFps: 12,
      stopReason: 'attempt-sealed',
      stopWaitMs: 300000
    }
  };
}

function buildKickoffProcedureProfile(tempRoot: string) {
  return {
    profilePath: path.join(tempRoot, 'vm-kickoff.procedure-profile.json'),
    procedureId: 'vi-history-suite.virtualbox-vm-guest-kickoff',
    procedureLabel: 'VI History Suite VirtualBox VM guest zero-lineage kickoff lane',
    procedureKind: 'virtualbox-vm-guest-kickoff',
    description: 'Kickoff lane bound to the vi-history-suite fixture gate.',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: path.join(tempRoot, 'vi-history-suite.fixture-profile.json'),
    fixture: { fixtureId: 'vi-history-suite' },
    fixtureArtifactRoots: {
      vmGuestKickoffAttemptRoot: path.join(tempRoot, 'vm-kickoff-attempts'),
      vmAutoinstallSeedRoot: path.join(tempRoot, 'vm-autoinstall-seeds')
    },
    fixtureLowerLayerSelfTestGate: buildFixtureGatePolicy(tempRoot),
    attemptIdPrefix: 'vihs-vm-guest-kickoff',
    requiresLowerLayerSelfTestGate: true,
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    },
    defaults: {
      targetFps: 12,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      seedPort: 3080,
      guestHost: '10.0.2.2',
      guestPasswordFile: path.join(tempRoot, 'vihs-password.txt')
    },
    guestKickoff: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      reviewCaptureSurfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt'
    }
  };
}

describe('vi-history-suite fixture self-test gate binding', () => {
  it('blocks the replay procedure lane before the attempt surface runs when self-test evidence is missing', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-fixture-gate-replay-'));
    const now = new Date('2026-04-11T18:00:00.000Z');
    const procedureProfile = buildReplayProcedureProfile(tempRoot);
    const expectedGateReceiptPath = buildFixtureSelfTestGateOutputPath(
      procedureProfile.fixtureLowerLayerSelfTestGate,
      procedureProfile,
      'vihs-host-replay-smoke',
      now
    );

    let attemptCalled = false;
    expect(() =>
      runProcedureLane(
        {
          procedureProfilePath: procedureProfile.profilePath,
          attemptId: 'vihs-host-replay-smoke',
          syntheticProofReceiptPath: path.join(tempRoot, 'synthetic-proof.json')
        },
        {
          now,
          loadProcedureProfileImpl: () => procedureProfile,
          runWindowsHostPrimaryMonitorReplayAttemptImpl: () => {
            attemptCalled = true;
            throw new Error('should not run');
          }
        }
      )
    ).toThrow(/fixture-self-test-gate-blocked/);
    expect(attemptCalled).toBe(false);
    expect(fs.existsSync(expectedGateReceiptPath)).toBe(true);
  });

  it('retains the authoritative gate summary in the Windows-host capture start receipt', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-fixture-gate-capture-'));
    const now = new Date('2026-04-11T18:05:00.000Z');
    const procedureProfile = buildWindowsHostCaptureProcedureProfile(tempRoot);
    writeJson(
      path.join(
        procedureProfile.fixtureLowerLayerSelfTestGate.stressEvidenceRoot,
        'self-test-stress-profiles-receipt.json'
      ),
      buildStressReceipt()
    );

    const receipt = runWindowsHostCaptureProcedureLane(
      {
        procedureProfilePath: procedureProfile.profilePath,
        phase: 'start',
        attemptId: 'vihs-windows-host-capture-smoke'
      },
      {
        now,
        loadProcedureProfileImpl: () => procedureProfile,
        startVmAttemptReviewCaptureImpl: () => ({
          attemptId: 'vihs-windows-host-capture-smoke',
          status: 'running',
          authorityStatus: 'authoritative',
          targetFps: 12,
          outputDirectory: path.join(tempRoot, 'capture-output'),
          finalReceiptPath: path.join(tempRoot, 'capture-output', 'review-capture-final.json'),
          surfaceId: 'windows-host-primary-monitor-full-attempt',
          validationSinkId: 'validator',
          primaryMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          hostSetupProfile: { fixture: procedureProfile.fixture },
          calibrationOraclePreflight: { authorityStatus: 'authoritative' },
          independentWitnessStartComparison: { authorityStatus: 'authoritative' }
        }),
        startVmAttemptOperatorEventRecorderImpl: () => ({
          status: 'running',
          sessionReceiptPath: path.join(tempRoot, 'capture-output', 'operator-event-session.json'),
          finalReceiptPath: path.join(tempRoot, 'capture-output', 'operator-event-final.json'),
          transportOutputDirectory: path.join(tempRoot, 'capture-output', 'operator-event-transport'),
          expectedTransportReceiptPath: path.join(tempRoot, 'capture-output', 'operator-event-transport', 'operator-event-transport-receipt.json'),
          expectedFixtureManifestPath: path.join(tempRoot, 'capture-output', 'operator-event-transport', 'fixture-manifest.json'),
          expectedCaptureBusPath: path.join(tempRoot, 'capture-output', 'operator-event-transport', 'capture-bus.jsonl'),
          outputDirectory: path.join(tempRoot, 'capture-output', 'operator-event-transport'),
          sourceMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          pollIntervalMs: 100
        })
      }
    );

    expect(receipt.lowerLayerSelfTestGate).toMatchObject({
      gateStatus: 'authoritative',
      blockingReasons: [],
      nextAdvisedAction: 'allow-downstream-promotion'
    });
    expect(fs.existsSync(String(receipt.lowerLayerSelfTestGate.outputPath))).toBe(true);
  });

  it('blocks the zero-lineage kickoff lane before bootstrap when self-test evidence is missing', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-fixture-gate-kickoff-'));
    const now = new Date('2026-04-11T18:10:00.000Z');
    const procedureProfile = buildKickoffProcedureProfile(tempRoot);
    const expectedGateReceiptPath = buildFixtureSelfTestGateOutputPath(
      procedureProfile.fixtureLowerLayerSelfTestGate,
      procedureProfile,
      'vihs-vm-guest-kickoff-smoke',
      now
    );

    let bootstrapCalled = false;
    await expect(
      runVirtualBoxVmGuestKickoffProcedureLane(
        {
          procedureProfilePath: procedureProfile.profilePath,
          attemptId: 'vihs-vm-guest-kickoff-smoke'
        },
        {
          now,
          loadProcedureProfileImpl: () => procedureProfile,
          runBootstrapImpl: () => {
            bootstrapCalled = true;
            throw new Error('should not run');
          }
        }
      )
    ).rejects.toThrow(/fixture-self-test-gate-blocked/);

    expect(bootstrapCalled).toBe(false);
    expect(fs.existsSync(expectedGateReceiptPath)).toBe(true);
  });
});
