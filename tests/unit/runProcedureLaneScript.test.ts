import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runProcedureLane
} = require('../../scripts/runProcedureLane.js');

describe('runProcedureLane script', () => {
  it('parses the governed procedure-lane arguments and resolves one generated attempt id', () => {
    const parsed = parseArgs([
      '--procedure-profile',
      '/tmp/vihs-procedure-profile.json',
      '--fixture-manifest',
      '/tmp/fixture-manifest.json',
      '--source-monitor-bounds-json',
      '{"x":0,"y":0,"width":1280,"height":800}',
      '--target-monitor-index',
      '1',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-11T02:45:00.000Z'),
      loadProcedureProfileImpl: () => ({
        profilePath: '/tmp/vihs-procedure-profile.json',
        procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
        procedureKind: 'windows-host-primary-monitor-replay-attempt',
        description: 'fixture lane',
        fixtureId: 'vi-history-suite',
        fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
        fixture: { fixtureId: 'vi-history-suite' },
        attemptIdPrefix: 'vihs-host-replay',
        acceptedReplaySources: ['fixture-manifest', 'synthetic-proof-receipt'],
        defaults: {
          mode: 'dry-run',
          countdownSeconds: 5,
          vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
          vmName: 'fixture-vm'
        },
        operatorWorkflow: {
          canonicalLiveTarget: 'windows-primary-laptop-screen',
          operatorObservationSurface: 'secondary-monitor',
          requiresSecondaryMonitorForObservation: true
        }
      })
    });

    expect(options.procedureProfilePath).toBe('/tmp/vihs-procedure-profile.json');
    expect(options.attemptId).toBe('vihs-host-replay-20260411-024500z');
    expect(options.fixtureManifestPath).toBe('/tmp/fixture-manifest.json');
    expect(options.sourceSelection).toBe('fixture-manifest');
    expect(options.mode).toBe('dry-run');
    expect(options.countdownSeconds).toBe(5);
    expect(options.vmProfile).toBe('ubuntu-24.04-lts-desktop-amd64');
    expect(options.vmName).toBe('fixture-vm');
    expect(options.targetMonitorIndex).toBe(1);
  });

  it('retains one procedure-lane receipt by delegating to the Windows-host attempt runner', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-procedure-lane-out-'));
    const attemptReceiptPath = path.join(
      outputDirectory,
      'windows-host-primary-monitor-replay-attempt.json'
    );

    const receipt = runProcedureLane(
      {
        procedureProfilePath: '/tmp/vihs-procedure-profile.json',
        attemptId: 'vihs-host-replay-smoke',
        syntheticProofReceiptPath: '/tmp/proof-receipt.json',
        mode: 'dry-run'
      },
      {
        loadProcedureProfileImpl: () => ({
          profilePath: '/tmp/vihs-procedure-profile.json',
          procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
          procedureLabel: 'VIHS host replay',
          procedureKind: 'windows-host-primary-monitor-replay-attempt',
          description: 'fixture lane',
          fixtureId: 'vi-history-suite',
          fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
          fixture: {
            fixtureId: 'vi-history-suite',
            fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
          },
          attemptIdPrefix: 'vihs-host-replay',
          acceptedReplaySources: ['fixture-manifest', 'segment', 'synthetic-proof-receipt'],
          defaults: {
            mode: 'dry-run',
            countdownSeconds: 5,
            vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'fixture-vm'
          },
          operatorWorkflow: {
            canonicalLiveTarget: 'windows-primary-laptop-screen',
            operatorObservationSurface: 'secondary-monitor',
            requiresSecondaryMonitorForObservation: true
          }
        }),
        runWindowsHostPrimaryMonitorReplayAttemptImpl: (options: Record<string, unknown>) => {
          expect(options).toMatchObject({
            attemptId: 'vihs-host-replay-smoke',
            syntheticProofReceiptPath: '/tmp/proof-receipt.json',
            fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
            mode: 'dry-run',
            vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
            vmName: 'fixture-vm'
          });

          fs.mkdirSync(outputDirectory, { recursive: true });
          fs.writeFileSync(attemptReceiptPath, '{}\n', 'utf8');

          return {
            attemptId: 'vihs-host-replay-smoke',
            outputDirectory,
            files: {
              receiptPath: attemptReceiptPath
            },
            fixture: {
              fixtureId: 'vi-history-suite',
              fixtureRepoSlug: 'svelderrainruiz/vi-history-suite'
            },
            source: {
              syntheticProofReceiptPath: '/tmp/proof-receipt.json'
            },
            replay: {
              actionCount: 8
            },
            delivery: {
              targetController: 'windows-host-primary-monitor-actuator-dry-run',
              targetSurfaceId: 'windows-host-primary-monitor',
              actualInputInjected: false
            },
            execution: {
              outcome: 'dry-run',
              actualInputInjected: false,
              executedActuationCount: 0,
              markerOnlyActionCount: 5
            }
          };
        }
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'procedure-lane-runner-v1',
      procedure: {
        procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
        procedureKind: 'windows-host-primary-monitor-replay-attempt'
      },
      attemptId: 'vihs-host-replay-smoke',
      sourceSelection: 'synthetic-proof-receipt',
      mode: 'dry-run',
      fixture: {
        fixtureId: 'vi-history-suite'
      },
      operatorWorkflow: {
        canonicalLiveTarget: 'windows-primary-laptop-screen',
        operatorObservationSurface: 'secondary-monitor',
        requiresSecondaryMonitorForObservation: true
      },
      execution: {
        outcome: 'dry-run',
        actualInputInjected: false,
        executedActuationCount: 0,
        markerOnlyActionCount: 5
      }
    });

    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
    expect(receipt.files.attemptReceiptPath).toBe(attemptReceiptPath);
  });

  it('fails closed when the procedure profile rejects the requested replay source', () => {
    expect(() =>
      resolveEffectiveOptions(
        {
          procedureProfilePath: '/tmp/vihs-procedure-profile.json',
          helpRequested: false,
          json: false,
          attemptId: null,
          fixtureManifestPath: '/tmp/fixture-manifest.json',
          segmentPath: null,
          syntheticProofReceiptPath: null,
          outputRoot: null,
          mode: null,
          countdownSeconds: null,
          stopFilePath: null,
          primaryMonitorBoundsJson: null,
          sourceMonitorBoundsJson: null,
          targetMonitorBoundsJson: null,
          targetMonitorIndex: null
        },
        {
          loadProcedureProfileImpl: () => ({
            profilePath: '/tmp/vihs-procedure-profile.json',
            procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
            procedureKind: 'windows-host-primary-monitor-replay-attempt',
            description: 'fixture lane',
            fixtureId: 'vi-history-suite',
            fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
            fixture: { fixtureId: 'vi-history-suite' },
            attemptIdPrefix: 'vihs-host-replay',
            acceptedReplaySources: ['synthetic-proof-receipt'],
            defaults: {
              mode: 'dry-run',
              countdownSeconds: 5,
              vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
              vmName: 'fixture-vm'
            },
            operatorWorkflow: {
              canonicalLiveTarget: 'windows-primary-laptop-screen',
              operatorObservationSurface: 'secondary-monitor',
              requiresSecondaryMonitorForObservation: true
            }
          })
        }
      )
    ).toThrow('does not accept replay source fixture-manifest');
  });

  it('fails closed on unsupported procedure kinds', () => {
    expect(() =>
      runProcedureLane(
        {
          procedureProfilePath: '/tmp/vihs-procedure-profile.json',
          syntheticProofReceiptPath: '/tmp/proof-receipt.json'
        },
        {
          loadProcedureProfileImpl: () => ({
            profilePath: '/tmp/vihs-procedure-profile.json',
            procedureId: 'vi-history-suite.unknown',
            procedureLabel: 'unknown',
            procedureKind: 'unsupported-kind',
            description: 'fixture lane',
            fixtureId: 'vi-history-suite',
            fixtureProfilePath: '/tmp/vihs-fixture-profile.json',
            fixture: { fixtureId: 'vi-history-suite' },
            attemptIdPrefix: 'vihs-host-replay',
            acceptedReplaySources: ['synthetic-proof-receipt'],
            defaults: {
              mode: 'dry-run',
              countdownSeconds: 5,
              vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
              vmName: 'fixture-vm'
            },
            operatorWorkflow: {
              canonicalLiveTarget: 'windows-primary-laptop-screen',
              operatorObservationSurface: 'secondary-monitor',
              requiresSecondaryMonitorForObservation: true
            }
          })
        }
      )
    ).toThrow('Unsupported procedure kind: unsupported-kind.');
  });
});
