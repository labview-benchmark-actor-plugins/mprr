import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildRealVmLiveProgressSurfaceProofPaths,
  resolveEffectiveOptions,
  runReviewCaptureRealVmLiveProgressSurfaceProof
} = require('../../scripts/runReviewCaptureRealVmLiveProgressSurfaceProof.js');

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function buildFixtureProfile(tempRoot: string) {
  return {
    profilePath: '/tmp/vihs-fixture-profile.json',
    artifactRoots: {
      vmReviewCaptureRoot: path.join(tempRoot, 'vm-review-capture')
    }
  };
}

describe('runReviewCaptureRealVmLiveProgressSurfaceProof', () => {
  it('retains one authoritative proof receipt when retained blocked evidence exists and the published path is healthy', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-proof-'));
    const fixtureProfile = buildFixtureProfile(tempRoot);
    const options = resolveEffectiveOptions(
      {
        helpRequested: false,
        json: false,
        fixtureProfilePath: fixtureProfile.profilePath,
        proofId: 'mprr-live-progress-proof-20260412-110000z',
        outputDirectory: null,
        outputPath: null
      },
      {
        now: new Date('2026-04-12T11:00:00.000Z'),
        loadFixtureProfileImpl: () => fixtureProfile
      }
    );
    writeJson(
      path.join(
        fixtureProfile.artifactRoots.vmReviewCaptureRoot,
        'guest-kickoff-attempts',
        'blocked-attempt',
        'live-progress-surface',
        'vm-live-progress-surface-launch-boundary.json'
      ),
      {
        schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
        status: 'failed',
        failedAtUtc: '2026-04-12T10:05:21.000Z',
        failureClass: 'windows-application-control-blocked',
        launchMode: 'repo-local-debug-dll-via-dotnet',
        binaryBoundaryClass: 'diagnostic-only',
        windowsBinaryPath: 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll'
      }
    );
    writeJson(
      path.join(
        fixtureProfile.artifactRoots.vmReviewCaptureRoot,
        'guest-kickoff-attempts',
        'blocked-attempt',
        'live-progress-surface',
        'vm-live-progress-surface-failure.json'
      ),
      {
        schemaVersion: 'vm-live-progress-surface-failure-v1',
        attemptId: 'vihs-blocked-attempt',
        failedAtUtc: '2026-04-12T10:05:21.000Z',
        failureClass: 'windows-application-control-blocked',
        message: 'Smart App Control blocked the debug DLL.',
        launchMode: 'repo-local-debug-dll-via-dotnet',
        binaryBoundaryClass: 'diagnostic-only',
        windowsBinaryPath: 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll',
        launchBoundaryReceiptPath: path.join(
          fixtureProfile.artifactRoots.vmReviewCaptureRoot,
          'guest-kickoff-attempts',
          'blocked-attempt',
          'live-progress-surface',
          'vm-live-progress-surface-launch-boundary.json'
        ),
        windowsEventEvidence: {
          collectionStatus: 'collected'
        }
      }
    );

    const receipt = runReviewCaptureRealVmLiveProgressSurfaceProof(options, {
      now: new Date('2026-04-12T11:00:10.000Z'),
      startVmAttemptLiveProgressSurfaceImpl: (launchOptions: Record<string, unknown>) => {
        const surfacePaths = buildRealVmLiveProgressSurfaceProofPaths(options.outputDirectory);
        writeJson(surfacePaths.published.surfacePaths.surfaceSessionReceiptPath, {
          schemaVersion: 'vm-live-progress-surface-session-v1',
          attemptId: launchOptions.attemptId,
          processId: 4200,
          launchMode: 'published-win-x64-single-file-exe',
          binaryBoundaryClass: 'authoritative-public',
          windowsBinaryPath:
            'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe',
          publishedBinaryManifestPath:
            '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json'
        });
        writeJson(surfacePaths.published.surfacePaths.surfaceLaunchBoundaryReceiptPath, {
          schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
          status: 'ready',
          launchMode: 'published-win-x64-single-file-exe',
          binaryBoundaryClass: 'authoritative-public',
          windowsBinaryPath:
            'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe',
          versionIdentity: 'git-0123456789ab-clean',
          publishedBinaryManifestPath:
            '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json'
        });
        writeJson(surfacePaths.published.surfacePaths.surfaceReadyReceiptPath, {
          schemaVersion: 'vm-live-progress-surface-ready-v1',
          readyAtUtc: '2026-04-12T11:00:04.000Z'
        });
        writeJson(surfacePaths.published.surfacePaths.surfaceHeartbeatPath, {
          schemaVersion: 'vm-live-progress-surface-heartbeat-v1',
          lastSeenAliveAtUtc: '2026-04-12T11:00:05.000Z'
        });
        writeJson(surfacePaths.published.surfacePaths.surfacePublishedBinaryManifestPath, {
          schemaVersion: 'vm-live-progress-surface-published-binary-manifest-v1',
          launchMode: 'published-win-x64-single-file-exe',
          binaryBoundaryClass: 'authoritative-public',
          versionIdentity: 'git-0123456789ab-clean',
          sourceRevision: '0123456789abcdef0123456789abcdef01234567',
          sourceTreeState: 'clean',
          runtimeIdentifier: 'win-x64',
          executablePath: path.join(
            surfacePaths.published.surfacePaths.surfacePublishedBinaryDirectory,
            'git-0123456789ab-clean',
            'ReviewCaptureLiveProgressSurface.exe'
          ),
          publishedFiles: [{ fileName: 'ReviewCaptureLiveProgressSurface.exe' }]
        });
        fs.mkdirSync(
          path.dirname(
            path.join(
              surfacePaths.published.surfacePaths.surfacePublishedBinaryDirectory,
              'git-0123456789ab-clean',
              'ReviewCaptureLiveProgressSurface.exe'
            )
          ),
          { recursive: true }
        );
        fs.writeFileSync(
          path.join(
            surfacePaths.published.surfacePaths.surfacePublishedBinaryDirectory,
            'git-0123456789ab-clean',
            'ReviewCaptureLiveProgressSurface.exe'
          ),
          'exe\n',
          'utf8'
        );
        return {
          processId: 4200,
          sessionReceiptPath: surfacePaths.published.surfacePaths.surfaceSessionReceiptPath,
          readyReceiptPath: surfacePaths.published.surfacePaths.surfaceReadyReceiptPath,
          heartbeatPath: surfacePaths.published.surfacePaths.surfaceHeartbeatPath,
          failureReceiptPath: surfacePaths.published.surfacePaths.surfaceFailureReceiptPath,
          launchBoundaryReceiptPath: surfacePaths.published.surfacePaths.surfaceLaunchBoundaryReceiptPath,
          publishedBinaryManifestPath:
            surfacePaths.published.surfacePaths.surfacePublishedBinaryManifestPath,
          launchMode: 'published-win-x64-single-file-exe',
          binaryBoundaryClass: 'authoritative-public'
        };
      },
      assertLiveProgressSurfaceHealthyImpl: () => ({
        readyReceipt: { readyAtUtc: '2026-04-12T11:00:04.000Z' },
        heartbeatReceipt: { lastSeenAliveAtUtc: '2026-04-12T11:00:05.000Z' }
      }),
      stopWindowsProcessImpl: (processId: number) => ({
        attempted: true,
        processId,
        status: 'stopped'
      })
    });

    expect(receipt).toMatchObject({
      schemaVersion: 'mprr-real-vm-live-progress-surface-proof-receipt-v1',
      proofId: 'mprr-live-progress-proof-20260412-110000z',
      proofStatus: 'authoritative',
      gatePromotionStatus: 'allow-downstream-promotion',
      blockedLaunchClassification: {
        status: 'authoritative',
        reason: 'retained-blocked-launch-classified-honestly',
        attemptId: 'vihs-blocked-attempt'
      },
      publishedHealthyLaunch: {
        status: 'authoritative',
        reason: 'published-live-progress-launch-satisfied-ready-and-liveness-contract'
      }
    });
    expect(fs.existsSync(options.outputPath)).toBe(true);
  });

  it('blocks the proof when the published launch does not satisfy the ready and liveness contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-proof-blocked-'));
    const fixtureProfile = buildFixtureProfile(tempRoot);
    const options = resolveEffectiveOptions(
      {
        helpRequested: false,
        json: false,
        fixtureProfilePath: fixtureProfile.profilePath,
        proofId: 'mprr-live-progress-proof-blocked',
        outputDirectory: null,
        outputPath: null
      },
      {
        now: new Date('2026-04-12T11:05:00.000Z'),
        loadFixtureProfileImpl: () => fixtureProfile
      }
    );
    writeJson(
      path.join(
        fixtureProfile.artifactRoots.vmReviewCaptureRoot,
        'guest-kickoff-attempts',
        'blocked-attempt',
        'live-progress-surface',
        'vm-live-progress-surface-launch-boundary.json'
      ),
      {
        schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
        status: 'failed',
        failedAtUtc: '2026-04-12T10:05:21.000Z',
        failureClass: 'windows-application-control-blocked',
        launchMode: 'repo-local-debug-dll-via-dotnet',
        binaryBoundaryClass: 'diagnostic-only'
      }
    );
    writeJson(
      path.join(
        fixtureProfile.artifactRoots.vmReviewCaptureRoot,
        'guest-kickoff-attempts',
        'blocked-attempt',
        'live-progress-surface',
        'vm-live-progress-surface-failure.json'
      ),
      {
        schemaVersion: 'vm-live-progress-surface-failure-v1',
        attemptId: 'vihs-blocked-attempt',
        failedAtUtc: '2026-04-12T10:05:21.000Z',
        failureClass: 'windows-application-control-blocked',
        launchMode: 'repo-local-debug-dll-via-dotnet',
        binaryBoundaryClass: 'diagnostic-only',
        launchBoundaryReceiptPath: path.join(
          fixtureProfile.artifactRoots.vmReviewCaptureRoot,
          'guest-kickoff-attempts',
          'blocked-attempt',
          'live-progress-surface',
          'vm-live-progress-surface-launch-boundary.json'
        ),
        windowsEventEvidence: {
          collectionStatus: 'collected'
        }
      }
    );

    const receipt = runReviewCaptureRealVmLiveProgressSurfaceProof(options, {
      now: new Date('2026-04-12T11:05:00.000Z'),
      startVmAttemptLiveProgressSurfaceImpl: () => {
        writeJson(options.paths.published.surfacePaths.surfaceLaunchBoundaryReceiptPath, {
          schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
          status: 'failed',
          failureClass: 'surface-ready-timeout',
          launchMode: 'published-win-x64-single-file-exe',
          binaryBoundaryClass: 'authoritative-public'
        });
        writeJson(options.paths.published.surfacePaths.surfaceFailureReceiptPath, {
          schemaVersion: 'vm-live-progress-surface-failure-v1',
          failureClass: 'surface-ready-timeout',
          launchMode: 'published-win-x64-single-file-exe',
          binaryBoundaryClass: 'authoritative-public'
        });
        throw new Error('live-progress-surface-failed-closed: surface-ready-timeout');
      },
      assertLiveProgressSurfaceHealthyImpl: () => {
        throw new Error('live-progress-surface-failed-closed: surface-ready-timeout');
      }
    });

    expect(receipt).toMatchObject({
      proofStatus: 'blocked',
      gatePromotionStatus: 'block-downstream-promotion',
      blockedLaunchClassification: {
        status: 'authoritative'
      },
      publishedHealthyLaunch: {
        status: 'blocked'
      }
    });
  });
});
