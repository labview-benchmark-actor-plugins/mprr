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
const zeroCopyPressureScript = require('../../scripts/runReviewCaptureWindowsZeroCopyPressureProfiles.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const operatorControlScript = require('../../scripts/runReviewCaptureDualPacketOperatorControlContract.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const timingAuthorityScript = require('../../scripts/runReviewCaptureDualPacketTimingAuthorityContract.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const triggerHandshakeScript = require('../../scripts/runReviewCaptureDualPacketTriggerHandshakeContract.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const optimizationScript = require('../../scripts/runReviewCaptureDualPacketOptimizationTelemetry.js');

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildFixtureGatePolicy(tempRoot: string) {
  return {
    gateType: 'dual-packet-proof-set',
    requiredForFixtureProcedures: true,
    liveCaptureRoot: path.join(tempRoot, 'dual-packet-live-capture'),
    operatorControlRoot: path.join(tempRoot, 'dual-packet-operator-control'),
    timingAuthorityRoot: path.join(tempRoot, 'dual-packet-timing-authority'),
    triggerHandshakeRoot: path.join(tempRoot, 'dual-packet-trigger-handshake'),
    bufferingEvidenceRoot: path.join(tempRoot, 'dual-packet-optimization'),
    consolidationRoot: path.join(tempRoot, 'dual-packet-post-seal'),
    windowsZeroCopyProofRoot: path.join(tempRoot, 'windows-zero-copy-proof'),
    windowsZeroCopyPressureRoot: path.join(tempRoot, 'windows-zero-copy-pressure'),
    fixtureGateReceiptRoot: path.join(tempRoot, 'fixture-self-test-gate'),
    maxAgeHours: 24
  };
}

function seedAuthoritativeDualPacketProofSet(fixtureGatePolicy: ReturnType<typeof buildFixtureGatePolicy>) {
  const generatedAtUtc = new Date().toISOString();

  const liveAttemptRoot = path.join(fixtureGatePolicy.liveCaptureRoot, 'attempt-a');
  fs.mkdirSync(liveAttemptRoot, { recursive: true });
  fs.writeFileSync(path.join(liveAttemptRoot, 'short.tdms'), 'short', 'utf8');
  fs.writeFileSync(path.join(liveAttemptRoot, 'long.tdms'), 'long', 'utf8');
  writeJson(path.join(liveAttemptRoot, 'dual-packet-manifest.json'), {
    runId: 'run-a'
  });
  writeJson(path.join(liveAttemptRoot, 'dual-packet-live-capture-receipt.json'), {
    schemaVersion: 'mprr-self-test-dual-packet-live-capture-v1',
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    runId: 'run-a',
    outputDirectory: liveAttemptRoot
  });

  const operatorRoot = path.join(fixtureGatePolicy.operatorControlRoot, 'contract-a');
  const sessionPath = path.join(operatorRoot, 'operator-control-session.contract.json');
  writeJson(sessionPath, { schemaVersion: operatorControlScript.expectedSessionContractSchema });
  writeJson(path.join(operatorRoot, 'operator-control-lifecycle.contract.json'), {
    schemaVersion: operatorControlScript.expectedLifecycleContractSchema
  });
  writeJson(path.join(operatorRoot, 'dual-packet-operator-control-contract-receipt.json'), {
    schemaVersion: operatorControlScript.expectedReceiptSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    sessionContractPath: sessionPath
  });

  const timingRoot = path.join(fixtureGatePolicy.timingAuthorityRoot, 'contract-a');
  const heartbeatPath = path.join(timingRoot, 'timing-authority-heartbeat.contract.json');
  writeJson(path.join(timingRoot, 'timing-authority-interface.contract.json'), {
    schemaVersion: timingAuthorityScript.expectedInterfaceContractSchema
  });
  writeJson(heartbeatPath, {
    schemaVersion: timingAuthorityScript.expectedHeartbeatContractSchema
  });
  writeJson(path.join(timingRoot, 'dual-packet-timing-authority-contract-receipt.json'), {
    schemaVersion: timingAuthorityScript.expectedReceiptSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    heartbeatContractPath: heartbeatPath
  });

  const triggerRoot = path.join(fixtureGatePolicy.triggerHandshakeRoot, 'contract-a');
  const handshakePath = path.join(triggerRoot, 'trigger-handshake.contract.json');
  writeJson(path.join(triggerRoot, 'trigger-readiness.contract.json'), {
    schemaVersion: triggerHandshakeScript.expectedReadinessContractSchema
  });
  writeJson(handshakePath, {
    schemaVersion: triggerHandshakeScript.expectedHandshakeContractSchema
  });
  writeJson(path.join(triggerRoot, 'dual-packet-trigger-handshake-contract-receipt.json'), {
    schemaVersion: triggerHandshakeScript.expectedReceiptSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    handshakeContractPath: handshakePath
  });

  const optimizationRoot = path.join(fixtureGatePolicy.bufferingEvidenceRoot, 'optimization-a');
  const contractReceiptPath = path.join(
    optimizationRoot,
    'buffering-policy-contract',
    'dual-packet-buffering-policy-receipt.json'
  );
  writeJson(contractReceiptPath, {
    schemaVersion: 'mprr-dual-packet-buffering-policy-receipt-v1',
    generatedAtUtc,
    authoritativeOutcome: 'authoritative'
  });
  const profileReceiptPaths: string[] = [];
  const preferredVariants = ['burst', 'soak', 'resource-pressure'].map((profileName) => ({
    profileName,
    preferredVariant: 'tuned',
    profileOutcome: 'authoritative'
  }));
  for (const profileName of ['burst', 'soak', 'resource-pressure']) {
    const profileRoot = path.join(optimizationRoot, profileName);
    const tunedRoot = path.join(profileRoot, 'tuned');
    const shortTelemetryPath = path.join(tunedRoot, 'short-packet-buffering-telemetry.json');
    const longTelemetryPath = path.join(tunedRoot, 'long-packet-buffering-telemetry.json');
    writeJson(shortTelemetryPath, {
      schemaVersion: optimizationScript.expectedRuntimeTelemetrySchema,
      authoritativeOutcome: 'authoritative'
    });
    writeJson(longTelemetryPath, {
      schemaVersion: optimizationScript.expectedRuntimeTelemetrySchema,
      authoritativeOutcome: profileName === 'burst' ? 'non-authoritative' : 'authoritative'
    });
    const profileReceiptPath = path.join(profileRoot, 'dual-packet-optimization-profile-receipt.json');
    writeJson(profileReceiptPath, {
      schemaVersion: optimizationScript.expectedProfileReceiptSchema,
      generatedAtUtc,
      profileName,
      preferredVariant: 'tuned',
      profileOutcome: 'authoritative',
      tuned: {
        shortPacketTelemetryPath: shortTelemetryPath,
        longPacketTelemetryPath: longTelemetryPath
      }
    });
    profileReceiptPaths.push(profileReceiptPath);
  }
  writeJson(path.join(optimizationRoot, 'dual-packet-optimization-receipt-set.json'), {
    schemaVersion: optimizationScript.expectedReceiptSetSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    contractReceiptPath,
    profileReceiptPaths,
    preferredVariants
  });

  const consolidationRoot = path.join(fixtureGatePolicy.consolidationRoot, 'post-seal-a');
  fs.mkdirSync(consolidationRoot, { recursive: true });
  fs.writeFileSync(path.join(consolidationRoot, 'consolidated.tdms'), 'merged', 'utf8');
  writeJson(path.join(consolidationRoot, 'dual-packet-consolidation-receipt.json'), {
    schemaVersion: 'mprr-dual-packet-consolidation-receipt-v1',
    generatedAtUtc,
    consolidatedArtifactRelativePath: 'consolidated.tdms',
    mergeAuthorityClass: 'authoritative-merge',
    verificationOutcome: 'authoritative'
  });
  writeJson(path.join(consolidationRoot, 'dual-packet-verification-receipt.json'), {
    schemaVersion: 'mprr-dual-packet-verification-receipt-v1',
    generatedAtUtc,
    mergeAuthorityClass: 'authoritative-merge',
    verificationOutcome: 'authoritative'
  });
}

function seedAuthoritativeWindowsZeroCopyProofSet(
  fixtureGatePolicy: ReturnType<typeof buildFixtureGatePolicy>
) {
  const generatedAtUtc = new Date().toISOString();
  const proofAttemptRoot = path.join(fixtureGatePolicy.windowsZeroCopyProofRoot, 'attempt-a');
  const touch = (relativePath: string) => {
    const absolutePath = path.join(proofAttemptRoot, relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, 'ok', 'utf8');
    return relativePath;
  };

  writeJson(path.join(proofAttemptRoot, 'windows-zero-copy-short-ring-receipt.json'), {
    SchemaVersion: 'mprr-windows-zero-copy-short-ring-proof-v1',
    GeneratedAtUtc: generatedAtUtc,
    OutputDirectory: proofAttemptRoot,
    AuthoritativeOutcome: 'authoritative',
    BlockJournalPath: touch('control/block-journal.jsonl'),
    EventWindowJournalPath: touch('control/event-window-journal.jsonl'),
    PersistenceJournalPath: touch('control/persistence-journal.jsonl'),
    ActionLogPath: touch('control/action-log.jsonl'),
    PersistedRangeIndexPath: touch('control/persisted-range-index.json'),
    RecoveryClassificationPath: touch('control/recovery-classification.json'),
    SourceShortPacketPath: touch('short-packet/source-short.tdms'),
    DualPacketBridgeSummary: {
      AuthoritativeOutcome: 'authoritative',
      ManifestPath: touch('dual-packet-manifest.json'),
      CorrelationReceiptPath: touch('dual-packet-correlation-receipt.json'),
      ShortPacketPath: touch('short.tdms'),
      LongPacketPath: touch('long.tdms')
    }
  });

  const pressureAttemptRoot = path.join(fixtureGatePolicy.windowsZeroCopyPressureRoot, 'attempt-a');
  fs.mkdirSync(pressureAttemptRoot, { recursive: true });
  writeJson(path.join(pressureAttemptRoot, 'windows-zero-copy-pressure-receipt-set.json'), {
    schemaVersion: zeroCopyPressureScript.expectedReceiptSetSchema,
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    profileResults: [
      { profileName: 'overflow-pressure', profileOutcome: 'authoritative' },
      { profileName: 'reclaim-pressure', profileOutcome: 'authoritative' },
      { profileName: 'live-long-pressure', profileOutcome: 'authoritative' },
      { profileName: 'crash-recovery', profileOutcome: 'authoritative' }
    ]
  });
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
    seedAuthoritativeDualPacketProofSet(procedureProfile.fixtureLowerLayerSelfTestGate);
    seedAuthoritativeWindowsZeroCopyProofSet(procedureProfile.fixtureLowerLayerSelfTestGate);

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
