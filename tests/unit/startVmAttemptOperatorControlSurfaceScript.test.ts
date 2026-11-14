import { describe, expect, it, vi } from 'vitest';

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/startVmAttemptOperatorControlSurface.js') as {
  assemblyPath: string;
  buildLaunchCommand: (
    windowsAssemblyPath: string,
    windowsStatePath: string,
    windowsSessionReceiptPath: string,
    windowsReadyReceiptPath: string,
    windowsHeartbeatPath: string,
    windowsCrashReceiptPath: string,
    windowsStartRequestPath: string,
    windowsStopRequestPath: string,
    windowsAbortRequestPath: string,
    windowTitle: string,
    countdownSeconds: number
  ) => string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (candidatePath: string) => boolean
  ) => string;
  parseArgs: (argv: string[]) => Record<string, unknown>;
  startVmAttemptOperatorControlSurface: (
    options: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

describe('startVmAttemptOperatorControlSurface script', () => {
  it('builds the governed VM operator-control surface assembly and verifies the retained dll exists', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi.fn(() => true);

    const result = script.buildSurfaceExecutable(spawnImpl, existsImpl);

    expect(result).toBe(script.assemblyPath);
    expect(spawnImpl).toHaveBeenCalledWith(
      'dotnet',
      ['build', expect.stringContaining('ReviewCaptureVmOperatorControlSurface.csproj'), '-nologo'],
      expect.objectContaining({ shell: false })
    );
    expect(existsImpl).toHaveBeenCalledWith(script.assemblyPath);
  });

  it('launches the built operator-control surface and retains one session receipt plus state file', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-operator-surface-'));
    const statePath = path.join(tempRoot, 'operator-control', 'vm-operator-control-state.json');
    const startRequestPath = path.join(tempRoot, 'operator-control', 'requests', 'start-request.json');
    const stopRequestPath = path.join(tempRoot, 'operator-control', 'requests', 'stop-request.json');
    const abortRequestPath = path.join(tempRoot, 'operator-control', 'requests', 'abort-request.json');
    const sessionReceiptPath = path.join(
      tempRoot,
      'operator-control',
      'surface',
      'vm-operator-control-surface-session.json'
    );
    const readyReceiptPath = path.join(
      tempRoot,
      'operator-control',
      'surface',
      'vm-operator-control-surface-ready.json'
    );
    const heartbeatPath = path.join(
      tempRoot,
      'operator-control',
      'surface',
      'vm-operator-control-surface-heartbeat.json'
    );
    const crashReceiptPath = path.join(
      tempRoot,
      'operator-control',
      'surface',
      'vm-operator-control-surface-crash.json'
    );
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        processId: 5252,
        windowTitle: 'MPRR Operator Control · attempt',
        targetMonitorPolicy: 'primary-start-plus-secondary-stop'
      }),
      stderr: ''
    }));

    const result = script.startVmAttemptOperatorControlSurface(
      {
        attemptId: 'vihs-vm-operator-control-smoke',
        statePath,
        startRequestPath,
        stopRequestPath,
        abortRequestPath,
        sessionReceiptPath,
        countdownSeconds: 5
      },
      {
        buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureVmOperatorControlSurface.dll',
        translateLinuxPathToWindowsImpl: (linuxPath: string) => {
          if (linuxPath === '/tmp/ReviewCaptureVmOperatorControlSurface.dll') {
            return 'C:\\tmp\\ReviewCaptureVmOperatorControlSurface.dll';
          }
          return `C:\\${linuxPath.replace(/\//g, '\\').replace(/^\\+/, '')}`;
        },
        spawnImpl
      }
    );

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        expect.stringContaining('[System.Diagnostics.ProcessStartInfo]::new()')
      ],
      expect.objectContaining({ cwd: '/mnt/c', shell: false })
    );
    expect(result).toMatchObject({
      schemaVersion: 'vm-operator-control-surface-session-v1',
      attemptId: 'vihs-vm-operator-control-smoke',
      processId: 5252,
      status: 'launched-awaiting-ready',
      statePath,
      sessionReceiptPath,
      readyReceiptPath,
      heartbeatPath,
      crashReceiptPath,
      countdownSeconds: 5
    });
    expect(JSON.parse(fs.readFileSync(statePath, 'utf8'))).toMatchObject({
      schemaVersion: 'vm-operator-control-state-v1',
      attemptId: 'vihs-vm-operator-control-smoke',
      controlSessionState: 'armed',
      surfaceStatus: 'launching',
      operatorPromptEligible: false
    });
    expect(JSON.parse(fs.readFileSync(sessionReceiptPath, 'utf8'))).toMatchObject({
      processId: 5252,
      status: 'launched-awaiting-ready',
      targetMonitorPolicy: 'primary-start-plus-secondary-stop',
      readyReceiptPath,
      heartbeatPath,
      crashReceiptPath
    });
  });

  it('builds one PowerShell launch command that preserves spaced arguments through ProcessStartInfo.Arguments', () => {
    const command = script.buildLaunchCommand(
      'C:\\tmp\\ReviewCaptureVmOperatorControlSurface.dll',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\vm-operator-control-state.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\surface\\vm-operator-control-surface-session.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\surface\\vm-operator-control-surface-ready.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\surface\\vm-operator-control-surface-heartbeat.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\surface\\vm-operator-control-surface-crash.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\requests\\start-request.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\requests\\stop-request.json',
      'C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\requests\\abort-request.json',
      'MPRR Operator Control · attempt',
      5
    );

    expect(command).toContain('[System.Diagnostics.ProcessStartInfo]::new()');
    expect(command).toContain('$startInfo.Arguments =');
    expect(command).not.toContain('ArgumentList.Add');
    expect(command).toContain(
      'C:\\tmp\\ReviewCaptureVmOperatorControlSurface.dll --state-path C:\\Users\\sveld\\AppData\\Local\\Temp\\mprr\\operator-control\\vm-operator-control-state.json'
    );
    expect(command).toContain('--window-title "MPRR Operator Control · attempt"');
  });
});
