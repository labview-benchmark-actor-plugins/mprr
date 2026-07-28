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
  'runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurface.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedSurfaceContractSchema: string;
  expectedSurfaceStateSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurface script', () => {
  it('retains one synchronized review surface over one sealed dashboard shell', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-dashboard-sync-')
    );
    const outputDirectory = path.join(tempRoot, 'surface');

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
      governingRequirements: ['MPRR-REQ-175'],
      governingAdrs: ['ADR-0044'],
      artifactRoot: {
        kind: 'attempt-output-directory'
      },
      synchronizedSurface: {
        graphMetricField: 'cpuUsagePercent',
        synchronizedPointCount: 2
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false
      }
    });

    const surfaceArtifacts = payload.surfaceArtifacts as Record<string, string>;
    const contract = readJson(surfaceArtifacts.surfaceContractPath);
    const state = readJson(surfaceArtifacts.surfaceStatePath);
    const html = fs.readFileSync(surfaceArtifacts.surfaceHtmlPath, 'utf8');

    expect(contract).toMatchObject({
      schemaVersion: script.expectedSurfaceContractSchema,
      surfaceBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        surfaceMode: 'local-static-html-synchronized-review',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      synchronizedSurface: {
        graphMetricField: 'cpuUsagePercent',
        graphSelectionMode: 'click-selects-timepoint',
        timestampNavigationMode: 'vertical-slider-scrubs-timepoint',
        requireSameSegmentContext: true
      }
    });
    expect(state).toMatchObject({
      schemaVersion: script.expectedSurfaceStateSchema,
      graphMetricField: 'cpuUsagePercent',
      selectedPointId: expect.any(String),
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false
      }
    });
    expect(Array.isArray(state.points)).toBe(true);
    expect((state.points as unknown[]).length).toBe(2);
    expect(html).toContain('Synchronized Sealed Review');
    expect(html).toContain('Benchmark Graph');
    expect(html).toContain('Packet-Derived Image');
    expect(html).toContain('Screenshot Fallback');
    expect(html).toContain('Drag the vertical slider to scrub the benchmark timeline.');
    expect(html).toContain('id="scrub-slider"');
    expect(html).not.toContain('Click a point or a timestamp button.');
  });

  it('renders timestamp buttons without a scrubber when the profile selects buttons navigation', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-dashboard-buttons-')
    );
    const defaultProfilePath = path.resolve(
      __dirname,
      '..',
      '..',
      'profiles',
      'review-capture',
      'successor-shadow.dashboard-synchronized-review.profile.json'
    );
    const buttonsProfile = readJson(defaultProfilePath);
    (buttonsProfile.synchronizedSurface as Record<string, unknown>).timestampNavigationMode =
      'buttons-select-same-timepoint';
    const profilePath = path.join(tempRoot, 'buttons-navigation.profile.json');
    fs.writeFileSync(profilePath, JSON.stringify(buttonsProfile), 'utf8');

    const outputDirectory = path.join(tempRoot, 'surface');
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
    const surfaceArtifacts = payload.surfaceArtifacts as Record<string, string>;
    const contract = readJson(surfaceArtifacts.surfaceContractPath);
    const html = fs.readFileSync(surfaceArtifacts.surfaceHtmlPath, 'utf8');

    expect(contract).toMatchObject({
      synchronizedSurface: {
        timestampNavigationMode: 'buttons-select-same-timepoint'
      }
    });
    expect(html).toContain('Click a point or a timestamp button.');
    expect(html).not.toContain('id="scrub-slider"');
    expect(html).not.toContain('Drag the vertical slider');
  });
});
