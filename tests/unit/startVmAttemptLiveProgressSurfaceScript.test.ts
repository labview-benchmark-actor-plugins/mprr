import { describe, expect, it, vi } from 'vitest';

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/startVmAttemptLiveProgressSurface.js') as {
  assemblyPath: string;
  buildLaunchCommand: (
    windowsAssemblyPath: string,
    windowsStatePath: string,
    windowsSessionReceiptPath: string,
    windowsReadyReceiptPath: string,
    windowsHeartbeatPath: string,
    windowsCrashReceiptPath: string,
    windowTitle: string
  ) => string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (candidatePath: string) => boolean
  ) => string;
  parseArgs: (argv: string[]) => Record<string, unknown>;
  startVmAttemptLiveProgressSurface: (
    options: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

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

  it('launches the built live progress surface through Windows dotnet and retains one session receipt', () => {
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
        buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureLiveProgressSurface.dll',
        translateLinuxPathToWindowsImpl: (linuxPath: string) => {
          if (linuxPath === '/tmp/ReviewCaptureLiveProgressSurface.dll') {
            return 'C:\\tmp\\ReviewCaptureLiveProgressSurface.dll';
          }
          return 'C:\\tmp\\vm-live-progress-state.json';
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
        expect.stringContaining("Start-Process -FilePath 'dotnet'")
      ],
      expect.objectContaining({ cwd: '/mnt/c', shell: false })
    );
    expect(result).toMatchObject({
      schemaVersion: 'vm-live-progress-surface-session-v1',
      attemptId: 'vihs-live-progress-smoke',
      processId: 4242,
      statePath,
      sessionReceiptPath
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
      heartbeatPath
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
          statePath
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
});
