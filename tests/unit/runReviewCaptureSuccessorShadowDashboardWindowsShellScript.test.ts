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
  'runReviewCaptureSuccessorShadowDashboardWindowsShell.js'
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

describe('runReviewCaptureSuccessorShadowDashboardWindowsShell script', () => {
  it('retains the governed Windows-local dashboard shell over one sealed dataset', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-successor-shadow-dashboard-shell-')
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
      governingRequirements: ['MPRR-REQ-174'],
      governingAdrs: ['ADR-0044'],
      artifactRoot: {
        kind: 'attempt-output-directory'
      },
      shellBoundary: {
        hostPlatform: 'windows-workstation-local',
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        shellMode: 'local-static-html-shell',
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
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        shellMode: 'local-static-html-shell',
        mutatesRetainedAttemptArtifactsInPlace: false
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false
      }
    });
    expect(shellState).toMatchObject({
      schemaVersion: script.expectedShellStateSchema,
      shellTitle: 'MPRR Successor Shadow Review',
      shellMode: 'local-static-html-shell',
      readOnlyBoundary: {
        consumerMode: 'sealed-only',
        reviewMode: 'read-only-local-dashboard',
        mutatesRetainedAttemptArtifactsInPlace: false,
        showReadOnlyWorkstationBoundary: true
      },
      authorityPresentation: {
        authoritativeAttemptClassification: 'governed-capture-floor-only',
        shadowPromotionAllowed: false,
        surfaceAuthorityFloorExplicitly: true,
        keepGovernedCaptureFloorExplicit: true
      }
    });
    expect(shellHtml).toContain('MPRR Successor Shadow Review');
    expect(shellHtml).toContain('Authority Floor: governed-capture-floor-only');
    expect(shellHtml).toContain('This shell stays read-only');
    expect(shellHtml).toContain('Shell State JSON');
    expect(shellHtml).toContain('Packet-Derived Image');
    // Regression: the sealed shell HTML must render artifact paths RELATIVE to the
    // output directory -- it must not embed the absolute screenshot-fallback path
    // (cross-platform byte determinism + no local-path/username leak).
    expect(shellHtml).not.toContain(shellState.timepointSummary.screenshotFallbackPath);
    expect(shellHtml).not.toContain(shellState.artifactRoot.path);
  });
});
