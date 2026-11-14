import { describe, expect, it, vi } from 'vitest';

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/startVmAttemptLiveProgressSurface.js') as {
  assertLiveProgressSurfaceHealthy: (
    session: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
  assemblyPath: string;
  buildLaunchCommand: (
    windowsBinaryPath: string,
    windowsStatePath: string,
    windowsSessionReceiptPath: string,
    windowsReadyReceiptPath: string,
    windowsHeartbeatPath: string,
    windowsCrashReceiptPath: string,
    windowTitle: string,
    launchMode?: string
  ) => string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (candidatePath: string) => boolean
  ) => string;
  publishSurfaceExecutable: (
    publishRootDirectory: string,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
  parseArgs: (argv: string[]) => Record<string, unknown>;
  startVmAttemptLiveProgressSurface: (
    options: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

function buildReadySurfaceSession(tempRoot: string, options: Record<string, unknown> = {}) {
  const attemptId = String(options.attemptId ?? 'vihs-live-progress-health');
  const processId = Number(options.processId ?? 4242);
  const surfaceRoot = path.join(tempRoot, 'live-progress-surface');
  const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
  const sessionReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-session.json');
  const readyReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-ready.json');
  const heartbeatPath = path.join(surfaceRoot, 'vm-live-progress-surface-heartbeat.json');
  const crashReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-crash.json');
  const failureReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-failure.json');
  const launchBoundaryReceiptPath = path.join(
    surfaceRoot,
    'vm-live-progress-surface-launch-boundary.json'
  );
  const readyAtUtc = String(options.readyAtUtc ?? '2026-04-13T00:30:29.562Z');
  const heartbeatAtUtc = String(options.heartbeatAtUtc ?? readyAtUtc);
  fs.mkdirSync(surfaceRoot, { recursive: true });
  fs.writeFileSync(
    statePath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-state-v1',
        attemptId
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  fs.writeFileSync(
    sessionReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-session-v1',
        attemptId,
        launchedAt: readyAtUtc,
        status: 'ready',
        processId,
        statePath,
        sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath,
        failureReceiptPath,
        launchBoundaryReceiptPath,
        launchMode: 'published-win-x64-single-file-exe',
        binaryBoundaryClass: 'authoritative-public',
        linuxBinaryPath: '/tmp/published-binary/git-0123456789ab-clean/ReviewCaptureLiveProgressSurface.exe',
        windowsBinaryPath:
          'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe',
        publishedBinaryDirectory: '/tmp/published-binary/git-0123456789ab-clean',
        publishedBinaryManifestPath:
          '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json',
        windowsPublishedBinaryDirectory: 'C:\\tmp\\published-binary\\git-0123456789ab-clean',
        windowsPublishedBinaryManifestPath:
          'C:\\tmp\\published-binary\\vm-live-progress-surface-published-binary-manifest.json',
        versionIdentity: 'git-0123456789ab-clean',
        sourceRevision: '0123456789abcdef0123456789abcdef01234567',
        sourceTreeState: 'clean',
        runtimeIdentifier: 'win-x64'
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  fs.writeFileSync(
    readyReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-ready-v1',
        readyAtUtc,
        lastSeenAliveAtUtc: readyAtUtc,
        processId,
        statePath
      },
      null,
      2
    )}\n`,
    'utf8'
  );
  if (options.includeHeartbeat !== false) {
    fs.writeFileSync(
      heartbeatPath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-live-progress-surface-heartbeat-v1',
          lastSeenAliveAtUtc: heartbeatAtUtc,
          processId,
          statePath,
          overallStatus: options.overallStatus ?? 'running',
          currentPhaseId: options.currentPhaseId ?? 'kickoff',
          surfacePhase: options.surfacePhase ?? 'ready'
        },
        null,
        2
      )}\n`,
      'utf8'
    );
  }
  fs.writeFileSync(
    launchBoundaryReceiptPath,
    `${JSON.stringify(
      {
        schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
        attemptId,
        launchedAtUtc: readyAtUtc,
        processId,
        status: 'ready',
        statePath,
        sessionReceiptPath,
        readyReceiptPath,
        heartbeatPath,
        crashReceiptPath,
        failureReceiptPath
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  return {
    attemptId,
    processId,
    statePath,
    sessionReceiptPath,
    readyReceiptPath,
    heartbeatPath,
    crashReceiptPath,
    failureReceiptPath,
    launchBoundaryReceiptPath,
    launchMode: 'published-win-x64-single-file-exe',
    binaryBoundaryClass: 'authoritative-public',
    linuxBinaryPath: '/tmp/published-binary/git-0123456789ab-clean/ReviewCaptureLiveProgressSurface.exe',
    windowsBinaryPath:
      'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe',
    publishedBinaryDirectory: '/tmp/published-binary/git-0123456789ab-clean',
    publishedBinaryManifestPath:
      '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json',
    windowsPublishedBinaryDirectory: 'C:\\tmp\\published-binary\\git-0123456789ab-clean',
    windowsPublishedBinaryManifestPath:
      'C:\\tmp\\published-binary\\vm-live-progress-surface-published-binary-manifest.json',
    versionIdentity: 'git-0123456789ab-clean',
    sourceRevision: '0123456789abcdef0123456789abcdef01234567',
    sourceTreeState: 'clean',
    runtimeIdentifier: 'win-x64',
    launchedAt: String(options.launchedAt ?? readyAtUtc)
  };
}

describe('startVmAttemptLiveProgressSurface script', () => {
  it('builds the governed live progress surface assembly and verifies the retained dll exists', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi.fn(() => true);

    const result = script.buildSurfaceExecutable(spawnImpl, existsImpl);

    expect(result).toBe(script.assemblyPath);
    expect(spawnImpl).toHaveBeenCalledWith(
      'dotnet',
      ['build', expect.stringContaining('ReviewCaptureLiveProgressSurface.csproj'), '-nologo'],
      expect.objectContaining({ shell: false })
    );
    expect(existsImpl).toHaveBeenCalledWith(script.assemblyPath);
  });

  it('publishes one authoritative single-file live progress surface bundle with one provenance manifest', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-publish-'));
    const publishRoot = path.join(tempRoot, 'published-binary');
    const spawnImpl = vi.fn((command: string, args: string[]) => {
      if (command === 'git' && args[0] === 'rev-parse') {
        return {
          status: 0,
          stdout: '0123456789abcdef0123456789abcdef01234567\n',
          stderr: ''
        };
      }
      if (command === 'git' && args[0] === 'status') {
        return {
          status: 0,
          stdout: '',
          stderr: ''
        };
      }
      if (command === 'dotnet' && args[0] === 'publish') {
        const outputIndex = args.indexOf('-o');
        const outputDirectory = args[outputIndex + 1];
        fs.mkdirSync(outputDirectory, { recursive: true });
        fs.writeFileSync(
          path.join(outputDirectory, 'ReviewCaptureLiveProgressSurface.exe'),
          'published-exe',
          'utf8'
        );
        fs.writeFileSync(
          path.join(outputDirectory, 'ReviewCaptureLiveProgressSurface.pdb'),
          'published-pdb',
          'utf8'
        );
        return {
          status: 0,
          stdout: '',
          stderr: ''
        };
      }

      throw new Error(`Unexpected command: ${command} ${args.join(' ')}`);
    });

    const result = script.publishSurfaceExecutable(publishRoot, {
      spawnImpl,
      nowImpl: () => new Date('2026-04-12T18:00:00.000Z')
    });

    expect(result).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-published-binary-manifest-v1',
      binaryBoundaryClass: 'authoritative-public',
      launchMode: 'published-win-x64-single-file-exe',
      sourceRevision: '0123456789abcdef0123456789abcdef01234567',
      sourceTreeState: 'clean',
      versionIdentity: 'git-0123456789ab-clean',
      runtimeIdentifier: 'win-x64'
    });
    expect(result.executablePath).toBe(
      path.join(publishRoot, 'git-0123456789ab-clean', 'ReviewCaptureLiveProgressSurface.exe')
    );
    expect(result.publishedFiles).toEqual([
      expect.objectContaining({
        fileName: 'ReviewCaptureLiveProgressSurface.exe',
        bytes: 'published-exe'.length
      }),
      expect.objectContaining({
        fileName: 'ReviewCaptureLiveProgressSurface.pdb',
        bytes: 'published-pdb'.length
      })
    ]);
    expect(spawnImpl).toHaveBeenCalledWith(
      'dotnet',
      expect.arrayContaining([
        'publish',
        expect.stringContaining('ReviewCaptureLiveProgressSurface.csproj'),
        '-c',
        'Release',
        '-r',
        'win-x64',
        '--self-contained',
        'false',
        '-p:PublishSingleFile=true'
      ]),
      expect.objectContaining({ shell: false })
    );
    expect(JSON.parse(fs.readFileSync(result.publishedBinaryManifestPath as string, 'utf8'))).toMatchObject({
      versionIdentity: 'git-0123456789ab-clean',
      executablePath: result.executablePath
    });
  });

  it('launches the published live progress surface through the authoritative Windows apphost and retains one session receipt', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-surface-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
    const sessionReceiptPath = path.join(
      tempRoot,
      'live-progress-surface',
      'vm-live-progress-surface-session.json'
    );
    const readyReceiptPath = path.join(
      tempRoot,
      'live-progress-surface',
      'vm-live-progress-surface-ready.json'
    );
    const heartbeatPath = path.join(
      tempRoot,
      'live-progress-surface',
      'vm-live-progress-surface-heartbeat.json'
    );
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        processId: 4242,
        statePath: 'C:\\tmp\\vm-live-progress-state.json',
        windowTitle: 'MPRR Live Progress · attempt',
        targetMonitorPolicy: 'secondary-monitor-then-primary'
      }),
      stderr: ''
    }));

    const result = script.startVmAttemptLiveProgressSurface(
      {
        attemptId: 'vihs-live-progress-smoke',
        statePath,
        sessionReceiptPath
      },
      {
        publishSurfaceExecutableImpl: () => ({
          schemaVersion: 'vm-live-progress-surface-published-binary-manifest-v1',
          publishedBinaryDirectory: '/tmp/published-binary/git-0123456789ab-clean',
          publishedBinaryManifestPath:
            '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json',
          executablePath:
            '/tmp/published-binary/git-0123456789ab-clean/ReviewCaptureLiveProgressSurface.exe',
          versionIdentity: 'git-0123456789ab-clean',
          sourceRevision: '0123456789abcdef0123456789abcdef01234567',
          sourceTreeState: 'clean',
          runtimeIdentifier: 'win-x64'
        }),
        translateLinuxPathToWindowsImpl: (linuxPath: string) => {
          if (
            linuxPath
            === '/tmp/published-binary/git-0123456789ab-clean/ReviewCaptureLiveProgressSurface.exe'
          ) {
            return 'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe';
          }
          if (linuxPath === '/tmp/published-binary/git-0123456789ab-clean') {
            return 'C:\\tmp\\published-binary\\git-0123456789ab-clean';
          }
          if (
            linuxPath === '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json'
          ) {
            return 'C:\\tmp\\published-binary\\vm-live-progress-surface-published-binary-manifest.json';
          }
          return `C:\\tmp\\${path.basename(linuxPath)}`;
        },
        spawnImpl,
        readJsonIfExistsImpl: (candidatePath: string) => {
          if (candidatePath === readyReceiptPath) {
            const payload = {
              schemaVersion: 'vm-live-progress-surface-ready-v1',
              readyAtUtc: '2026-04-12T17:20:00.000Z',
              lastSeenAliveAtUtc: '2026-04-12T17:20:00.000Z'
            };
            fs.mkdirSync(path.dirname(readyReceiptPath), { recursive: true });
            fs.writeFileSync(readyReceiptPath, JSON.stringify(payload, null, 2), 'utf8');
            return payload;
          }
          if (!fs.existsSync(candidatePath)) {
            return null;
          }
          return JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
        }
      }
    );

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        expect.stringContaining(
          "$startInfo.FileName = 'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe';"
        )
      ],
      expect.objectContaining({ cwd: '/mnt/c', shell: false })
    );
    expect(result).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-session-v1',
      attemptId: 'vihs-live-progress-smoke',
      processId: 4242,
      statePath,
      sessionReceiptPath,
      launchMode: 'published-win-x64-single-file-exe',
      binaryBoundaryClass: 'authoritative-public',
      versionIdentity: 'git-0123456789ab-clean'
    });
    expect(JSON.parse(fs.readFileSync(statePath, 'utf8'))).toMatchObject({
      attemptId: 'vihs-live-progress-smoke',
      schemaVersion: 'vm-live-progress-state-v1'
    });
    expect(JSON.parse(fs.readFileSync(sessionReceiptPath, 'utf8'))).toMatchObject({
      status: 'ready',
      processId: 4242,
      targetMonitorPolicy: 'secondary-monitor-then-primary',
      readyReceiptPath,
      heartbeatPath,
      launchMode: 'published-win-x64-single-file-exe',
      binaryBoundaryClass: 'authoritative-public',
      publishedBinaryManifestPath:
        '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json'
    });
    expect(JSON.parse(fs.readFileSync(readyReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-ready-v1'
    });
  });

  it('fails closed and retains one failure receipt when Windows blocks the surface before ready', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-surface-blocked-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
    const failureReceiptPath = path.join(
      tempRoot,
      'live-progress-surface',
      'vm-live-progress-surface-failure.json'
    );
    const launchBoundaryReceiptPath = path.join(
      tempRoot,
      'live-progress-surface',
      'vm-live-progress-surface-launch-boundary.json'
    );

    expect(() =>
      script.startVmAttemptLiveProgressSurface(
        {
          attemptId: 'vihs-live-progress-blocked',
          statePath,
          launchBoundaryMode: 'diagnostic'
        },
        {
          buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureLiveProgressSurface.dll',
          translateLinuxPathToWindowsImpl: (linuxPath: string) => {
            if (linuxPath === '/tmp/ReviewCaptureLiveProgressSurface.dll') {
              return 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll';
            }
            return 'C:\\tmp\\vm-live-progress-state.json';
          },
          spawnImpl: vi.fn(() => ({
            status: 0,
            stdout: JSON.stringify({
              processId: 5252,
              statePath: 'C:\\tmp\\vm-live-progress-state.json',
              windowTitle: 'MPRR Live Progress · attempt',
              targetMonitorPolicy: 'secondary-monitor-then-primary'
            }),
            stderr: ''
          })),
          isWindowsProcessAliveImpl: () => false,
          collectWindowsEventEvidenceImpl: () => ({
            collectionStatus: 'collected',
            codeIntegrityEvents: [
              {
                Id: 3033,
                Message:
                  'Code Integrity determined that a process attempted to load a file that did not meet the security requirements.'
              }
            ],
            applicationEvents: [
              {
                Id: 1026,
                Message:
                  'Application Control policy has blocked this file. FileLoadException ReviewCaptureLiveProgressSurface.dll'
              }
            ]
          }),
          pollIntervalMs: 1,
          readyTimeoutMs: 5
        }
      )
    ).toThrow('live-progress-surface-failed-closed: windows-application-control-blocked');

    expect(JSON.parse(fs.readFileSync(failureReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-failure-v1',
      failureClass: 'windows-application-control-blocked',
      processId: 5252,
      launchMode: 'repo-local-debug-dll-via-dotnet',
      binaryBoundaryClass: 'diagnostic-only'
    });
    expect(JSON.parse(fs.readFileSync(launchBoundaryReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
      status: 'failed',
      failureClass: 'windows-application-control-blocked'
    });
  });

  it('accepts one ready receipt that appears before the deadline even when the final sleep crosses it', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-progress-surface-boundary-'));
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
    const readyReceiptPath = path.join(
      tempRoot,
      'live-progress-surface',
      'vm-live-progress-surface-ready.json'
    );
    const baseMs = Date.parse('2026-04-12T17:20:00.000Z');
    let currentMs = baseMs;
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => currentMs);

    try {
      const result = script.startVmAttemptLiveProgressSurface(
        {
          attemptId: 'vihs-live-progress-boundary',
          statePath
        },
        {
          publishSurfaceExecutableImpl: () => ({
            schemaVersion: 'vm-live-progress-surface-published-binary-manifest-v1',
            publishedBinaryDirectory: '/tmp/published-binary/git-0123456789ab-clean',
            publishedBinaryManifestPath:
              '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json',
            executablePath:
              '/tmp/published-binary/git-0123456789ab-clean/ReviewCaptureLiveProgressSurface.exe',
            versionIdentity: 'git-0123456789ab-clean',
            sourceRevision: '0123456789abcdef0123456789abcdef01234567',
            sourceTreeState: 'clean',
            runtimeIdentifier: 'win-x64'
          }),
          translateLinuxPathToWindowsImpl: (linuxPath: string) => {
            if (
              linuxPath
              === '/tmp/published-binary/git-0123456789ab-clean/ReviewCaptureLiveProgressSurface.exe'
            ) {
              return 'C:\\tmp\\published-binary\\git-0123456789ab-clean\\ReviewCaptureLiveProgressSurface.exe';
            }
            if (linuxPath === '/tmp/published-binary/git-0123456789ab-clean') {
              return 'C:\\tmp\\published-binary\\git-0123456789ab-clean';
            }
            if (
              linuxPath === '/tmp/published-binary/vm-live-progress-surface-published-binary-manifest.json'
            ) {
              return 'C:\\tmp\\published-binary\\vm-live-progress-surface-published-binary-manifest.json';
            }
            return `C:\\tmp\\${path.basename(linuxPath)}`;
          },
          spawnImpl: vi.fn(() => ({
            status: 0,
            stdout: JSON.stringify({
              processId: 4343,
              statePath: 'C:\\tmp\\vm-live-progress-state.json',
              windowTitle: 'MPRR Live Progress · attempt',
              targetMonitorPolicy: 'secondary-monitor-then-primary'
            }),
            stderr: ''
          })),
          isWindowsProcessAliveImpl: () => true,
          readJsonIfExistsImpl: (candidatePath: string) => {
            if (candidatePath === readyReceiptPath && currentMs >= baseMs + 4900) {
              const payload = {
                schemaVersion: 'vm-live-progress-surface-ready-v1',
                readyAtUtc: '2026-04-12T17:20:04.900Z',
                lastSeenAliveAtUtc: '2026-04-12T17:20:04.900Z'
              };
              fs.mkdirSync(path.dirname(readyReceiptPath), { recursive: true });
              fs.writeFileSync(readyReceiptPath, JSON.stringify(payload, null, 2), 'utf8');
              return payload;
            }
            if (!fs.existsSync(candidatePath)) {
              return null;
            }
            return JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
          },
          sleepImpl: () => {
            currentMs = baseMs + 6000;
          },
          pollIntervalMs: 200,
          readyTimeoutMs: 5000
        }
      );

      expect(result).toMatchObject({
        processId: 4343,
        launchMode: 'published-win-x64-single-file-exe'
      });
      expect(JSON.parse(fs.readFileSync(readyReceiptPath, 'utf8'))).toMatchObject({
        schemaVersion: 'vm-live-progress-surface-ready-v1'
      });
    } finally {
      dateNowSpy.mockRestore();
    }
  });

  it('retains one failure receipt when the post-ready heartbeat is missing', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-live-progress-surface-heartbeat-missing-')
    );
    const session = buildReadySurfaceSession(tempRoot, {
      attemptId: 'vihs-live-progress-heartbeat-missing',
      includeHeartbeat: false
    });

    expect(() =>
      script.assertLiveProgressSurfaceHealthy(session, {
        nowImpl: () => new Date('2026-04-13T00:31:00.000Z'),
        isWindowsProcessAliveImpl: () => true
      })
    ).toThrow('live-progress-surface-failed-closed: surface-heartbeat-missing');

    expect(JSON.parse(fs.readFileSync(session.failureReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-failure-v1',
      failureClass: 'surface-heartbeat-missing',
      processId: 4242,
      surfacePhase: 'post-ready'
    });
    expect(JSON.parse(fs.readFileSync(session.sessionReceiptPath, 'utf8'))).toMatchObject({
      status: 'failed'
    });
    expect(JSON.parse(fs.readFileSync(session.launchBoundaryReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
      status: 'failed',
      failureClass: 'surface-heartbeat-missing'
    });
  });

  it('retains one failure receipt when the post-ready heartbeat goes stale but the surface process is still alive', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-live-progress-surface-heartbeat-stale-')
    );
    const session = buildReadySurfaceSession(tempRoot, {
      attemptId: 'vihs-live-progress-heartbeat-stale',
      heartbeatAtUtc: '2026-04-13T00:30:00.000Z'
    });

    expect(() =>
      script.assertLiveProgressSurfaceHealthy(session, {
        nowImpl: () => new Date('2026-04-13T00:31:00.000Z'),
        heartbeatFreshnessMs: 5000,
        isWindowsProcessAliveImpl: () => true
      })
    ).toThrow('live-progress-surface-failed-closed: surface-heartbeat-stale');

    expect(JSON.parse(fs.readFileSync(session.failureReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-failure-v1',
      failureClass: 'surface-heartbeat-stale',
      processId: 4242,
      surfacePhase: 'post-ready'
    });
    expect(JSON.parse(fs.readFileSync(session.sessionReceiptPath, 'utf8'))).toMatchObject({
      status: 'failed'
    });
  });

  it('prefers dead-process evidence over stale-heartbeat classification after readiness', () => {
    const tempRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'mprr-live-progress-surface-dead-process-')
    );
    const session = buildReadySurfaceSession(tempRoot, {
      attemptId: 'vihs-live-progress-dead-process',
      heartbeatAtUtc: '2026-04-13T00:30:00.000Z'
    });

    expect(() =>
      script.assertLiveProgressSurfaceHealthy(session, {
        nowImpl: () => new Date('2026-04-13T00:31:00.000Z'),
        heartbeatFreshnessMs: 5000,
        isWindowsProcessAliveImpl: () => false,
        collectWindowsEventEvidenceImpl: () => ({
          collectionStatus: 'collected',
          codeIntegrityEvents: [],
          applicationEvents: []
        })
      })
    ).toThrow('live-progress-surface-failed-closed: surface-process-exited-after-ready');

    expect(JSON.parse(fs.readFileSync(session.failureReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-failure-v1',
      failureClass: 'surface-process-exited-after-ready',
      processId: 4242,
      surfacePhase: 'post-ready'
    });
    expect(JSON.parse(fs.readFileSync(session.sessionReceiptPath, 'utf8'))).toMatchObject({
      status: 'crashed'
    });
    expect(JSON.parse(fs.readFileSync(session.launchBoundaryReceiptPath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-launch-boundary-v1',
      status: 'failed',
      failureClass: 'surface-process-exited-after-ready'
    });
  });
});
