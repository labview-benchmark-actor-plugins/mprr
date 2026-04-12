import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  assertGuestReadyReceipt,
  buildDefaultSessionReceiptPath,
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxVmGuestCaptureProcedureLane,
  startProcedureReceiptFileName,
  stopProcedureReceiptFileName
} = require('../../scripts/runVirtualBoxVmGuestCaptureProcedureLane.js');

function buildGuestCaptureProfile(
  profilePath = '/tmp/vihs-vm-guest-capture-procedure-profile.json'
) {
  return {
    profilePath,
    procedureId: 'vi-history-suite.virtualbox-vm-guest-review-capture',
    procedureLabel: 'VIHS VirtualBox VM guest capture',
    procedureKind: 'virtualbox-vm-guest-review-capture',
    description: 'vm guest capture lane',
    fixtureId: 'vi-history-suite',
    fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
    fixture: {
      fixtureId: 'vi-history-suite',
      fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
    },
    fixtureArtifactRoots: {
      vmReviewCaptureRoot: '/tmp/vm-review-capture',
      vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts'
    },
    attemptIdPrefix: 'vihs-vm-guest-capture',
    supportedPhases: ['start', 'stop'],
    defaults: {
      targetFps: 12,
      stopReason: 'attempt-sealed',
      stopWaitMs: 300000,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4'
    },
    guestPrerequisites: {
      guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4',
      installedExtensionId: 'svelderrainruiz.vi-history-suite',
      readinessReceiptSchema: 'virtualbox-vm-guest-ready-receipt-v1'
    },
    operatorWorkflow: {
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    }
  };
}

function buildGuestReadyReceipt() {
  return {
    schemaVersion: 'virtualbox-vm-guest-ready-receipt-v1',
    authorityStatus: 'authoritative',
    vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: 'vi-history-suite-ubuntu-24.04.4',
    guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
    installedExtensionId: 'svelderrainruiz.vi-history-suite',
    capturedAt: '2026-04-11T04:00:00.000Z'
  };
}

describe('runVirtualBoxVmGuestCaptureProcedureLane script', () => {
  it('parses the explicit VM guest procedure arguments and resolves one generated attempt id', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-guest-capture-procedure-profile.json',
      '--phase',
      'start',
      '--guest-ready-receipt-path',
      '/tmp/guest-ready.json',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T04:05:00.000Z'),
      loadProcedureProfileImpl: () => buildGuestCaptureProfile()
    });

    expect(options.attemptId).toBe('vihs-vm-guest-capture-20260411-040500z');
    expect(options.outputRoot).toBe('/tmp/vm-review-capture/attempts');
    expect(options.targetFps).toBe(12);
    expect(options.guestReadyReceiptPath).toBe('/tmp/guest-ready.json');
    expect(options.sessionReceiptPath).toBe(
      '/tmp/vm-review-capture/sessions/vihs-vm-guest-capture-20260411-040500z-session.json'
    );
  });

  it('retains one start-phase receipt only when the guest-ready receipt matches the governed VM and extension', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-capture-start-'));
    const outputDirectory = path.join(tempRoot, 'attempt-output');
    const guestReadyReceiptPath = path.join(tempRoot, 'guest-ready.json');
    const sessionReceiptPath =
      '/tmp/vm-review-capture/sessions/vihs-vm-guest-capture-smoke-session.json';
    fs.writeFileSync(guestReadyReceiptPath, `${JSON.stringify(buildGuestReadyReceipt())}\n`, 'utf8');

    const receipt = runVirtualBoxVmGuestCaptureProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-capture-procedure-profile.json',
        phase: 'start',
        attemptId: 'vihs-vm-guest-capture-smoke',
        guestReadyReceiptPath
      },
      {
        loadProcedureProfileImpl: () => buildGuestCaptureProfile(),
        startVmAttemptReviewCaptureImpl: (options: Record<string, unknown>) => {
          expect(options).toMatchObject({
            attemptId: 'vihs-vm-guest-capture-smoke',
            outputRoot: '/tmp/vm-review-capture/attempts',
            targetFps: 12,
            sessionReceiptPath
          });

          fs.mkdirSync(outputDirectory, { recursive: true });
          return {
            attemptId: 'vihs-vm-guest-capture-smoke',
            status: 'running',
            authorityStatus: 'unknown',
            outputDirectory,
            sessionReceiptPath,
            finalReceiptPath: path.join(outputDirectory, 'review-capture-final.json'),
            targetFps: 12,
            surfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt',
            validationSinkId: 'review-capture-attempt-primary-monitor-v1',
            primaryMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
            hostSetupProfile: {
              fixtureId: 'vi-history-suite'
            },
            calibrationOraclePreflight: {
              authorityStatus: 'authoritative'
            },
            independentWitnessStartComparison: {
              authorityStatus: 'pending'
            }
          };
        },
        startVmAttemptOperatorEventRecorderImpl: () => ({
          status: 'running',
          sessionReceiptPath: path.join(outputDirectory, 'operator-event-recorder-session.json'),
          outputDirectory,
          sourceMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          pollIntervalMs: 25,
          finalReceiptPath: path.join(
            outputDirectory,
            'operator-event-recorder',
            'operator-event-recorder-final.json'
          ),
          transportOutputDirectory: path.join(outputDirectory, 'operator-event-transport'),
          expectedTransportReceiptPath: path.join(
            outputDirectory,
            'operator-event-transport',
            'operator-event-transport-receipt.json'
          ),
          expectedFixtureManifestPath: path.join(
            outputDirectory,
            'operator-event-transport',
            'fixture-manifest.json'
          ),
          expectedCaptureBusPath: path.join(
            outputDirectory,
            'operator-event-transport',
            'capture-bus.jsonl'
          )
        })
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'virtualbox-vm-guest-capture-procedure-lane-runner-v1',
      phase: 'start',
      procedure: {
        procedureId: 'vi-history-suite.virtualbox-vm-guest-review-capture',
        procedureKind: 'virtualbox-vm-guest-review-capture'
      },
      guestReadiness: {
        guestReadyReceiptPath,
        authorityStatus: 'authoritative',
        installedExtensionId: 'svelderrainruiz.vi-history-suite'
      }
    });

    expect(receipt.files.receiptPath).toBe(
      path.join(outputDirectory, startProcedureReceiptFileName)
    );
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });

  it('retains one stop-phase receipt with guest-readiness lineage from the session receipt', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-guest-capture-stop-'));
    const outputDirectory = path.join(tempRoot, 'attempt-output');
    const guestReadyReceiptPath = path.join(tempRoot, 'guest-ready.json');
    const sessionReceiptPath = path.join(
      tempRoot,
      'sessions',
      'vihs-vm-guest-capture-smoke-session.json'
    );
    fs.mkdirSync(path.dirname(sessionReceiptPath), { recursive: true });
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify({
        guestReadiness: {
          guestReadyReceiptPath,
          authorityStatus: 'authoritative',
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'vi-history-suite-ubuntu-24.04.4',
          guestPlatformId: 'virtualbox-ubuntu-24.04.4-desktop',
          installedExtensionId: 'svelderrainruiz.vi-history-suite',
          capturedAt: '2026-04-11T04:00:00.000Z'
        },
        operatorEventRecorder: {
          sessionReceiptPath: path.join(outputDirectory, 'operator-event-recorder-session.json')
        }
      })}\n`,
      'utf8'
    );

    const receipt = runVirtualBoxVmGuestCaptureProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-guest-capture-procedure-profile.json',
        phase: 'stop',
        sessionReceiptPath
      },
      {
        loadProcedureProfileImpl: () => buildGuestCaptureProfile(),
        stopVmAttemptReviewCaptureImpl: () => {
          fs.mkdirSync(outputDirectory, { recursive: true });
          return {
            attemptId: 'vihs-vm-guest-capture-smoke',
            outputDirectory,
            manifestPath: path.join(outputDirectory, 'run-manifest.json'),
            videoPath: path.join(outputDirectory, 'review-capture.mp4'),
            frameCount: 243,
            authorityStatus: 'authoritative',
            finalStatus: 'sealed',
            calibrationOraclePreflight: {
              authorityStatus: 'authoritative'
            },
            secondaryWitnessAuthorityStatus: 'authoritative',
            independentWitnessStartComparison: {
              authorityStatus: 'authoritative'
            },
            independentWitnessStopComparison: {
              authorityStatus: 'authoritative'
            }
          };
        },
        stopVmAttemptOperatorEventRecorderImpl: () => ({
          authorityStatus: 'authoritative',
          status: 'sealed',
          shutdownStatus: 'clean',
          sourceMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
          summary: {
            totalCapturedInputEventCount: 3,
            unsupportedKeyboardEventCount: 0
          },
          transport: {
            packetCount: 5,
            cursorSampleCount: 1,
            clickCount: 1,
            keyboardCount: 1,
            governedTriggerCount: 2
          },
          files: {
            finalReceiptPath: path.join(
              outputDirectory,
              'operator-event-recorder',
              'operator-event-recorder-final.json'
            ),
            transportReceiptPath: path.join(
              outputDirectory,
              'operator-event-transport',
              'operator-event-transport-receipt.json'
            ),
            fixtureManifestPath: path.join(
              outputDirectory,
              'operator-event-transport',
              'fixture-manifest.json'
            )
          }
        }),
        runReviewCaptureRealAttemptDualPacketExportImpl: () => ({
          status: 'completed',
          authoritativeOutcome: 'authoritative',
          manifestPath: 'dual-packet-manifest.json',
          correlationReceiptPath: 'dual-packet-correlation-receipt.json',
          shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
          shortPacketCount: 491,
          longPacketCount: 243
        }),
        runReviewCaptureRealAttemptStreamingConsolidationImpl: () => ({
          attempted: true,
          status: 'completed',
          portabilityOutcome: 'authoritative',
          mergeAuthorityClass: 'authoritative-merge',
          verificationOutcome: 'authoritative',
          consolidatedArtifactPath: path.join(outputDirectory, 'consolidated.tdms'),
          consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
          verificationReceiptPath: 'dual-packet-verification-receipt.json',
          reason: null
        })
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'virtualbox-vm-guest-capture-procedure-lane-runner-v1',
      phase: 'stop',
      authorityStatus: 'authoritative',
      finalStatus: 'sealed',
      procedure: {
        procedureId: 'vi-history-suite.virtualbox-vm-guest-review-capture',
        procedureKind: 'virtualbox-vm-guest-review-capture'
      },
      guestReadiness: {
        guestReadyReceiptPath,
        authorityStatus: 'authoritative'
      },
      dualPacketExport: {
        authoritativeOutcome: 'authoritative',
        manifestPath: 'dual-packet-manifest.json',
        correlationReceiptPath: 'dual-packet-correlation-receipt.json',
        shortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
        shortPacketCount: 491,
        longPacketCount: 243
      },
      postSealConsolidation: {
        portabilityOutcome: 'authoritative',
        status: 'completed',
        mergeAuthorityClass: 'authoritative-merge',
        verificationOutcome: 'authoritative',
        consolidationReceiptPath: 'dual-packet-consolidation-receipt.json',
        verificationReceiptPath: 'dual-packet-verification-receipt.json',
        consolidatedArtifactPath: 'consolidated.tdms'
      }
    });

    expect(receipt.files.receiptPath).toBe(path.join(outputDirectory, stopProcedureReceiptFileName));
    expect(receipt.files.dualPacketExportReceiptPath).toBe(
      path.join(outputDirectory, 'real-attempt-dual-packet-export-receipt.json')
    );
    expect(receipt.files.dualPacketManifestPath).toBe(
      path.join(outputDirectory, 'dual-packet-manifest.json')
    );
    expect(receipt.files.shortPacketPath).toBe(path.join(outputDirectory, 'short.tdms'));
    expect(receipt.files.longPacketPath).toBe(path.join(outputDirectory, 'long.tdms'));
    expect(receipt.files.postSealConsolidationReceiptPath).toBe(
      path.join(outputDirectory, 'dual-packet-consolidation-receipt.json')
    );
    expect(receipt.files.postSealVerificationReceiptPath).toBe(
      path.join(outputDirectory, 'dual-packet-verification-receipt.json')
    );
    expect(receipt.files.consolidatedPacketPath).toBe(path.join(outputDirectory, 'consolidated.tdms'));
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });

  it('fails closed when the guest-ready receipt does not prove the governed installed extension', () => {
    expect(() =>
      assertGuestReadyReceipt(
        {
          ...buildGuestReadyReceipt(),
          installedExtensionId: 'some.other.extension'
        },
        buildGuestCaptureProfile()
      )
    ).toThrow('installed extension mismatch');
  });

  it('fails closed when start omits the guest-ready receipt path', () => {
    expect(() =>
      resolveEffectiveOptions(
        {
          procedureProfilePath: '/tmp/vihs-vm-guest-capture-procedure-profile.json',
          phase: 'start',
          helpRequested: false,
          json: false,
          attemptId: null,
          sessionReceiptPath: null,
          outputRoot: null,
          targetFps: null,
          guestReadyReceiptPath: null,
          reason: null,
          waitMs: null
        },
        {
          loadProcedureProfileImpl: () => buildGuestCaptureProfile()
        }
      )
    ).toThrow('requires --guest-ready-receipt-path');
  });

  it('builds one governed default session receipt path for the VM guest lane from the fixture artifact root', () => {
    const sessionReceiptPath = buildDefaultSessionReceiptPath(
      {
        fixtureArtifactRoots: {
          vmReviewCaptureRoot: '/tmp/vm-review-capture'
        }
      },
      'vihs-vm-guest-capture-smoke'
    );

    expect(sessionReceiptPath).toBe(
      '/tmp/vm-review-capture/sessions/vihs-vm-guest-capture-smoke-session.json'
    );
  });
});
