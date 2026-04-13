import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSuccessorShadowLiveTailLagGate.js'
);
const defaultProfilePath = path.resolve(
  __dirname,
  '..',
  '..',
  'profiles',
  'review-capture',
  'successor-shadow.live-tail-lag-gate.profile.json'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedCharacterizationSchema: string;
  expectedGateStateSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function runWithProfile(profilePath: string, outputDirectory: string) {
  return spawnSync(
    'node',
    [scriptPath, '--profile-path', profilePath, '--output-dir', outputDirectory, '--json'],
    {
      cwd: outputDirectory,
      encoding: 'utf8',
      shell: false
    }
  );
}

describe('runReviewCaptureSuccessorShadowLiveTailLagGate script', () => {
  it('retains one healthy live-tail lag characterization on the synthetic self-test surface', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-tail-lag-gate-healthy-'));
    const outputDirectory = path.join(tempRoot, 'lag-gate');

    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      governingRequirements: ['MPRR-REQ-180'],
      governingAdrs: ['ADR-0045'],
      liveTailModeClassification: 'healthy',
      failClosed: false,
      nextAdvisedAction: 'continue-live-tail-review',
      blockingReasons: [],
      degradedReasons: [],
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false
      }
    });
    const refreshBoundary = payload.refreshBoundary as Record<string, number>;
    expect(refreshBoundary.measuredRefreshLagMilliseconds).toBeGreaterThanOrEqual(0);
    expect(refreshBoundary.measuredRefreshLagMilliseconds).toBeLessThanOrEqual(10000);

    const artifacts = payload.gateArtifacts as Record<string, string>;
    const characterization = JSON.parse(fs.readFileSync(artifacts.characterizationPath, 'utf8'));
    const gateState = JSON.parse(fs.readFileSync(artifacts.gateStatePath, 'utf8'));
    expect(characterization).toMatchObject({
      schemaVersion: script.expectedCharacterizationSchema,
      characterizationBasis: 'reader-evidence-receipt-to-live-tail-shell-receipt',
      withinHealthyBoundary: true,
      withinGovernedBoundary: true
    });
    expect(gateState).toMatchObject({
      schemaVersion: script.expectedGateStateSchema,
      liveTailModeClassification: 'healthy',
      failClosed: false
    });
  });

  it('classifies live-tail mode as degraded when lag exceeds the healthy threshold but stays within budget', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-tail-lag-gate-degraded-'));
    const outputDirectory = path.join(tempRoot, 'lag-gate');
    const profilePath = path.join(tempRoot, 'profile.json');
    const profile = JSON.parse(fs.readFileSync(defaultProfilePath, 'utf8')) as Record<
      string,
      unknown
    >;
    (profile.refreshBoundary as Record<string, unknown>).healthyMaxRefreshLagSeconds = 0;
    writeJson(profilePath, profile);

    const result = spawnSync(
      'node',
      [scriptPath, '--profile-path', profilePath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      liveTailModeClassification: 'degraded',
      failClosed: false,
      nextAdvisedAction: 'surface-degraded-live-tail-review',
      blockingReasons: [],
      degradedReasons: ['live-tail-refresh-lag-degraded']
    });
  });

  it('fails closed to sealed-only fallback when live-tail lag exceeds the governed budget', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-tail-lag-gate-fallback-'));
    const outputDirectory = path.join(tempRoot, 'lag-gate');
    const profilePath = path.join(tempRoot, 'profile.json');
    const profile = JSON.parse(fs.readFileSync(defaultProfilePath, 'utf8')) as Record<
      string,
      unknown
    >;
    (profile.refreshBoundary as Record<string, unknown>).healthyMaxRefreshLagSeconds = 0;
    (profile.refreshBoundary as Record<string, unknown>).maxRefreshLagSeconds = 0;
    writeJson(profilePath, profile);

    const result = spawnSync(
      'node',
      [scriptPath, '--profile-path', profilePath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      liveTailModeClassification: 'sealed-only-fallback',
      failClosed: true,
      nextAdvisedAction: 'fail-closed-to-sealed-only-review'
    });
    expect(JSON.stringify(payload.blockingReasons)).toContain('live-tail-refresh-lag-over-budget');
  });
});
