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
        spawnImpl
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
      processId: 4242,
      targetMonitorPolicy: 'secondary-monitor-then-primary'
    });
  });
});
