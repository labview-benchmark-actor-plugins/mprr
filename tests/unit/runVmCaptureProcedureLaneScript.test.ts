import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildDefaultSessionReceiptPath,
  parseArgs,
  resolveEffectiveOptions,
  runVmCaptureProcedureLane,
  startProcedureReceiptFileName,
  stopProcedureReceiptFileName
} = require('../../scripts/runVmCaptureProcedureLane.js');

describe('runVmCaptureProcedureLane script', () => {
  it('parses the governed VM-capture procedure arguments and resolves one generated attempt id', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-vm-capture-procedure-profile.json',
      '--phase',
      'start',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T03:15:00.000Z'),
      loadProcedureProfileImpl: () => ({
        profilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
        procedureId: 'vi-history-suite.vm-attempt-review-capture',
        procedureKind: 'vm-attempt-review-capture',
        description: 'vm capture lane',
        fixtureId: 'vi-history-suite',
        fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
        fixture: { fixtureId: 'vi-history-suite' },
        fixtureArtifactRoots: {
          vmReviewCaptureRoot: '/tmp/vm-review-capture',
          vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts'
        },
        attemptIdPrefix: 'vihs-vm-capture',
        supportedPhases: ['start', 'stop'],
        defaults: {
          targetFps: 18,
          stopReason: 'attempt-sealed',
          stopWaitMs: 300000
        },
        operatorWorkflow: {
          canonicalLiveTarget: 'windows-primary-laptop-screen',
          operatorObservationSurface: 'secondary-monitor',
          requiresSecondaryMonitorForObservation: true
        }
      })
    });

    expect(options.attemptId).toBe('vihs-vm-capture-20260411-031500z');
    expect(options.outputRoot).toBe('/tmp/vm-review-capture/attempts');
    expect(options.targetFps).toBe(18);
    expect(options.sessionReceiptPath).toBe(
      '/tmp/vm-review-capture/sessions/vihs-vm-capture-20260411-031500z-session.json'
    );
  });

  it('retains one start-phase procedure-lane receipt by delegating to the review-capture start surface', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-capture-start-'));
    const receipt = runVmCaptureProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
        phase: 'start',
        attemptId: 'vihs-vm-capture-smoke'
      },
      {
        loadProcedureProfileImpl: () => ({
          profilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
          procedureId: 'vi-history-suite.vm-attempt-review-capture',
          procedureLabel: 'VIHS VM capture',
          procedureKind: 'vm-attempt-review-capture',
          description: 'vm capture lane',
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
          attemptIdPrefix: 'vihs-vm-capture',
          supportedPhases: ['start', 'stop'],
          defaults: {
            targetFps: 18,
            stopReason: 'attempt-sealed',
            stopWaitMs: 300000
          },
          operatorWorkflow: {
            canonicalLiveTarget: 'windows-primary-laptop-screen',
            operatorObservationSurface: 'secondary-monitor',
            requiresSecondaryMonitorForObservation: true
          }
        }),
        startVmAttemptReviewCaptureImpl: (options: Record<string, unknown>) => {
          expect(options).toMatchObject({
            attemptId: 'vihs-vm-capture-smoke',
            outputRoot: '/tmp/vm-review-capture/attempts',
            targetFps: 18,
            sessionReceiptPath:
              '/tmp/vm-review-capture/sessions/vihs-vm-capture-smoke-session.json'
          });

          fs.mkdirSync(outputDirectory, { recursive: true });
          return {
            attemptId: 'vihs-vm-capture-smoke',
            status: 'running',
            authorityStatus: 'unknown',
            outputDirectory,
            sessionReceiptPath: '/tmp/vm-review-capture/sessions/vihs-vm-capture-smoke-session.json',
            finalReceiptPath: path.join(outputDirectory, 'review-capture-final.json'),
            targetFps: 18,
            surfaceId: 'windows-host-primary-monitor-virtualbox-full-attempt',
            validationSinkId: 'review-capture-attempt-primary-monitor-v1',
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
        }
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'vm-capture-procedure-lane-runner-v1',
      phase: 'start',
      procedure: {
        procedureId: 'vi-history-suite.vm-attempt-review-capture',
        procedureKind: 'vm-attempt-review-capture'
      },
      attemptId: 'vihs-vm-capture-smoke',
      capture: {
        status: 'running',
        targetFps: 18,
        calibrationOracleAuthorityStatus: 'authoritative',
        independentWitnessStartAuthorityStatus: 'pending'
      }
    });

    expect(receipt.files.sessionReceiptPath).toBe(
      '/tmp/vm-review-capture/sessions/vihs-vm-capture-smoke-session.json'
    );
    expect(receipt.files.receiptPath).toBe(
      path.join(outputDirectory, startProcedureReceiptFileName)
    );
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });

  it('retains one stop-phase procedure-lane receipt by delegating to the review-capture stop surface', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-capture-stop-'));
    const receipt = runVmCaptureProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
        phase: 'stop',
        sessionReceiptPath: '/tmp/vm-review-capture/sessions/vihs-vm-capture-smoke-session.json'
      },
      {
        loadProcedureProfileImpl: () => ({
          profilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
          procedureId: 'vi-history-suite.vm-attempt-review-capture',
          procedureLabel: 'VIHS VM capture',
          procedureKind: 'vm-attempt-review-capture',
          description: 'vm capture lane',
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
          attemptIdPrefix: 'vihs-vm-capture',
          supportedPhases: ['start', 'stop'],
          defaults: {
            targetFps: 18,
            stopReason: 'attempt-sealed',
            stopWaitMs: 300000
          },
          operatorWorkflow: {
            canonicalLiveTarget: 'windows-primary-laptop-screen',
            operatorObservationSurface: 'secondary-monitor',
            requiresSecondaryMonitorForObservation: true
          }
        }),
        stopVmAttemptReviewCaptureImpl: (options: Record<string, unknown>) => {
          expect(options).toMatchObject({
            sessionReceiptPath:
              '/tmp/vm-review-capture/sessions/vihs-vm-capture-smoke-session.json',
            reason: 'attempt-sealed',
            waitMs: 300000
          });

          fs.mkdirSync(outputDirectory, { recursive: true });
          return {
            attemptId: 'vihs-vm-capture-smoke',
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
        }
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'vm-capture-procedure-lane-runner-v1',
      phase: 'stop',
      procedure: {
        procedureId: 'vi-history-suite.vm-attempt-review-capture',
        procedureKind: 'vm-attempt-review-capture'
      },
      attemptId: 'vihs-vm-capture-smoke',
      capture: {
        reason: 'attempt-sealed',
        waitMs: 300000,
        authorityStatus: 'authoritative',
        finalStatus: 'sealed',
        frameCount: 243,
        calibrationOracleAuthorityStatus: 'authoritative',
        secondaryWitnessAuthorityStatus: 'authoritative'
      }
    });

    expect(receipt.files.receiptPath).toBe(path.join(outputDirectory, stopProcedureReceiptFileName));
    expect(receipt.files.finalReceiptPath).toBe(
      path.join(outputDirectory, 'review-capture-final.json')
    );
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
  });

  it('fails closed on unsupported procedure phases', () => {
    expect(() =>
      resolveEffectiveOptions(
        {
          procedureProfilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
          phase: 'seal',
          helpRequested: false,
          json: false,
          attemptId: null,
          sessionReceiptPath: null,
          outputRoot: null,
          targetFps: null,
          reason: null,
          waitMs: null
        },
        {
          loadProcedureProfileImpl: () => ({
            profilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
            procedureId: 'vi-history-suite.vm-attempt-review-capture',
            procedureKind: 'vm-attempt-review-capture',
            description: 'vm capture lane',
            fixtureId: 'vi-history-suite',
            fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
            fixture: { fixtureId: 'vi-history-suite' },
            fixtureArtifactRoots: {
              vmReviewCaptureRoot: '/tmp/vm-review-capture',
              vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts'
            },
            attemptIdPrefix: 'vihs-vm-capture',
            supportedPhases: ['start', 'stop'],
            defaults: {
              targetFps: 18,
              stopReason: 'attempt-sealed',
              stopWaitMs: 300000
            },
            operatorWorkflow: {
              canonicalLiveTarget: 'windows-primary-laptop-screen',
              operatorObservationSurface: 'secondary-monitor',
              requiresSecondaryMonitorForObservation: true
            }
          })
        }
      )
    ).toThrow('does not support phase seal');
  });

  it('fails closed when stop phase omits the retained session receipt', () => {
    expect(() =>
      resolveEffectiveOptions(
        {
          procedureProfilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
          phase: 'stop',
          helpRequested: false,
          json: false,
          attemptId: null,
          sessionReceiptPath: null,
          outputRoot: null,
          targetFps: null,
          reason: null,
          waitMs: null
        },
        {
          loadProcedureProfileImpl: () => ({
            profilePath: '/tmp/vihs-vm-capture-procedure-profile.json',
            procedureId: 'vi-history-suite.vm-attempt-review-capture',
            procedureKind: 'vm-attempt-review-capture',
            description: 'vm capture lane',
            fixtureId: 'vi-history-suite',
            fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
            fixture: { fixtureId: 'vi-history-suite' },
            fixtureArtifactRoots: {
              vmReviewCaptureRoot: '/tmp/vm-review-capture',
              vmAttemptReviewCaptureRoot: '/tmp/vm-review-capture/attempts'
            },
            attemptIdPrefix: 'vihs-vm-capture',
            supportedPhases: ['start', 'stop'],
            defaults: {
              targetFps: 18,
              stopReason: 'attempt-sealed',
              stopWaitMs: 300000
            },
            operatorWorkflow: {
              canonicalLiveTarget: 'windows-primary-laptop-screen',
              operatorObservationSurface: 'secondary-monitor',
              requiresSecondaryMonitorForObservation: true
            }
          })
        }
      )
    ).toThrow('requires --session-receipt-path');
  });

  it('builds one governed default session receipt path from the fixture artifact root', () => {
    const sessionReceiptPath = buildDefaultSessionReceiptPath(
      {
        fixtureArtifactRoots: {
          vmReviewCaptureRoot: '/tmp/vm-review-capture'
        }
      },
      'vihs-vm-capture-smoke'
    );

    expect(sessionReceiptPath).toBe(
      '/tmp/vm-review-capture/sessions/vihs-vm-capture-smoke-session.json'
    );
  });
});
