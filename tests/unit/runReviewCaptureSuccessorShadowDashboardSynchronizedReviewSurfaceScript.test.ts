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
        timestampNavigationMode: 'buttons-select-same-timepoint',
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
    expect(html).toContain('Click a point or a timestamp button.');
  });
});
