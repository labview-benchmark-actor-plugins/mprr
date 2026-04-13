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
  'runReviewCaptureSuccessorShadowLiveTailWindowsShell.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedShellContractSchema: string;
  expectedShellStateSchema: string;
};

function readJson(filePath: string) {
  return JSON.parse(
    fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')
  ) as Record<string, unknown>;
}

describe('runReviewCaptureSuccessorShadowLiveTailWindowsShell script', () => {
  it('retains the governed live-tail Windows shell over the incremental stream', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-live-tail-shell-')
    );
    const outputDirectory = path.join(tempRoot, 'shell');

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
      governingRequirements: ['MPRR-REQ-179'],
      governingAdrs: ['ADR-0045'],
      artifactRoot: {
        kind: 'attempt-output-directory'
      },
      shellBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard',
        shellMode: 'local-static-html-live-tail-shell',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        requiredAuthoritativeSurfaces: [
          'current-governed-capture',
          'raw-replay-family',
          'stop-path-authority'
        ],
        shadowPromotionAllowed: false,
        surfaceAuthorityFloorExplicitly: true,
        keepGovernedCaptureFloorExplicit: true
      },
      synchronizedReview: {
        graphMetricField: 'cpuUsagePercent',
        synchronizedPointCount: 4,
        selectedPointId: expect.any(String),
        selectedPacketTimestamp: '2026-04-12T00:00:15.120Z'
      }
    });

    const shellArtifacts = payload.shellArtifacts as Record<string, string>;
    const shellContract = readJson(shellArtifacts.shellContractPath);
    const shellState = readJson(shellArtifacts.shellStatePath);
    const shellHtml = fs.readFileSync(shellArtifacts.shellHtmlPath, 'utf8');

    expect(shellContract).toMatchObject({
      schemaVersion: script.expectedShellContractSchema,
      shellBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard',
        shellMode: 'local-static-html-live-tail-shell',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      synchronizedReview: {
        graphMetricField: 'cpuUsagePercent',
        graphSelectionMode: 'click-selects-timepoint',
        timestampNavigationMode: 'buttons-select-same-timepoint',
        preserveOperatorSelectableTimepoint: true
      }
    });
    expect(shellState).toMatchObject({
      schemaVersion: script.expectedShellStateSchema,
      shellTitle: 'MPRR Successor Shadow Live-Tail Review',
      shellMode: 'local-static-html-live-tail-shell',
      reviewBoundary: {
        consumerMode: 'live-tail-advisory',
        reviewMode: 'advisory-live-dashboard',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false,
        surfaceAuthorityFloorExplicitly: true,
        keepGovernedCaptureFloorExplicit: true
      },
      graphMetricField: 'cpuUsagePercent',
      selectedPacketTimestamp: '2026-04-12T00:00:15.120Z',
      integratedSegmentCount: 2,
      ignoredSegmentCount: 1
    });
    expect(Array.isArray(shellState.points)).toBe(true);
    expect((shellState.points as unknown[])).toHaveLength(4);
    expect(shellHtml).toContain('MPRR Successor Shadow Live-Tail Review');
    expect(shellHtml).toContain('Authority Floor: governed-capture-floor-only');
    expect(shellHtml).toContain('Click a graph point or a packet timestamp button.');
    expect(shellHtml).toContain('Packet-Derived Image');
    expect(shellHtml).toContain('Screenshot Fallback');
    expect(shellHtml).toContain('applyPointSelection');
  });
});
