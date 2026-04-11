import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
  defaultViHistorySuiteVmAttemptReviewCaptureProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
} = require('../../scripts/loadProcedureProfile.js');

describe('loadProcedureProfile helper', () => {
  it('loads the governed vi-history-suite Windows-host replay procedure profile', () => {
    const profile = loadProcedureProfile();

    expect(profile.profilePath).toBe(defaultViHistorySuiteWindowsHostReplayProcedureProfilePath);
    expect(profile.procedureId).toBe('vi-history-suite.windows-host-primary-monitor-replay');
    expect(profile.procedureKind).toBe('windows-host-primary-monitor-replay-attempt');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.fixtureProfilePath).toContain('fixtures/vi-history-suite.fixture-profile.json');
    expect(profile.attemptIdPrefix).toBe('vihs-host-replay');
    expect(profile.acceptedReplaySources).toEqual([
      'fixture-manifest',
      'segment',
      'synthetic-proof-receipt'
    ]);
    expect(profile.defaults).toEqual({
      mode: 'dry-run',
      countdownSeconds: 5,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'vi-history-suite-ubuntu-24.04.4'
    });
    expect(profile.operatorWorkflow).toEqual({
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    });
  });

  it('summarizes the retained procedure-lane lineage used in procedure receipts', () => {
    const summary = summarizeProcedureProfile(loadProcedureProfile());

    expect(summary).toEqual({
      procedureId: 'vi-history-suite.windows-host-primary-monitor-replay',
      procedureLabel: 'VI History Suite Windows host primary-monitor replay lane',
      procedureKind: 'windows-host-primary-monitor-replay-attempt',
      procedureProfilePath: defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
      fixtureId: 'vi-history-suite',
      fixtureProfilePath: expect.stringContaining('fixtures/vi-history-suite.fixture-profile.json'),
      attemptIdPrefix: 'vihs-host-replay',
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    });
  });

  it('loads the governed vi-history-suite VM-capture procedure profile', () => {
    const profile = loadProcedureProfile(
      defaultViHistorySuiteVmAttemptReviewCaptureProcedureProfilePath
    );

    expect(profile.profilePath).toBe(
      defaultViHistorySuiteVmAttemptReviewCaptureProcedureProfilePath
    );
    expect(profile.procedureId).toBe('vi-history-suite.vm-attempt-review-capture');
    expect(profile.procedureKind).toBe('vm-attempt-review-capture');
    expect(profile.fixtureId).toBe('vi-history-suite');
    expect(profile.fixtureProfilePath).toContain('fixtures/vi-history-suite.fixture-profile.json');
    expect(profile.attemptIdPrefix).toBe('vihs-vm-capture');
    expect(profile.supportedPhases).toEqual(['start', 'stop']);
    expect(profile.defaults).toEqual({
      targetFps: 12,
      stopReason: 'attempt-sealed',
      stopWaitMs: 300000
    });
    expect(profile.operatorWorkflow).toEqual({
      canonicalLiveTarget: 'windows-primary-laptop-screen',
      operatorObservationSurface: 'secondary-monitor',
      requiresSecondaryMonitorForObservation: true
    });
  });
});
