import { describe, expect, it } from 'vitest';

import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { resolveWslWindowsTempDirectory } from './wslWindowsTempDirectory';

const projectPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-vm-operator-control-surface',
  'ReviewCaptureVmOperatorControlSurface.csproj'
);
const assemblyPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-vm-operator-control-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureVmOperatorControlSurface.dll'
);
const launcherPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'startVmAttemptOperatorControlSurface.js'
);

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function toWindowsPath(candidatePath: string): string {
  if (candidatePath.startsWith('/mnt/')) {
    const driveLetter = candidatePath.slice('/mnt/'.length, '/mnt/'.length + 1).toUpperCase();
    const remainder = candidatePath.slice('/mnt/x/'.length).replace(/\//g, '\\');
    return `${driveLetter}:\\${remainder}`;
  }

  return candidatePath.replace(/\//g, '\\');
}

async function waitForFile(filePath: string, timeoutMs = 10000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(filePath)) {
      return;
    }

    await sleep(100);
  }

  throw new Error(`Timed out waiting for ${filePath}`);
}

describe('ReviewCaptureVmOperatorControlSurface dotnet project', () => {
  it('builds the governed WinForms VM operator-control surface', () => {
    const result = spawnSync('dotnet', ['build', projectPath, '-nologo'], {
      cwd: path.dirname(projectPath),
      encoding: 'utf8',
      shell: false
    });

    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(fs.existsSync(assemblyPath)).toBe(true);
  });

  it('stays alive when the shared state file is briefly locked by another process after ready', async () => {
    const tempRoot = path.join(
      resolveWslWindowsTempDirectory(),
      `mprr-opctl-shared-read-${Date.now()}`
    );
    const statePath = path.join(tempRoot, 'operator-control', 'vm-operator-control-state.json');
    const startRequestPath = path.join(tempRoot, 'operator-control', 'requests', 'start-request.json');
    const stopRequestPath = path.join(tempRoot, 'operator-control', 'requests', 'stop-request.json');
    const abortRequestPath = path.join(tempRoot, 'operator-control', 'requests', 'abort-request.json');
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

    fs.rmSync(tempRoot, { recursive: true, force: true });

    const launch = spawnSync(
      'node',
      [
        launcherPath,
        '--attempt-id',
        'mprr-opctl-shared-read',
        '--state-path',
        statePath,
        '--start-request-path',
        startRequestPath,
        '--stop-request-path',
        stopRequestPath,
        '--abort-request-path',
        abortRequestPath,
        '--json'
      ],
      {
        cwd: path.dirname(launcherPath),
        encoding: 'utf8',
        shell: false
      }
    );

    expect(launch.status, launch.stderr || launch.stdout).toBe(0);
    const receipt = JSON.parse(launch.stdout);
    const processId = Number(receipt.processId);

    try {
      await waitForFile(readyReceiptPath);
      await waitForFile(heartbeatPath);

      const lockResult = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          [
            `$path = '${toWindowsPath(statePath).replace(/'/g, "''")}';`,
            "$stream = [System.IO.File]::Open($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None);",
            'Start-Sleep -Milliseconds 1250;',
            '$stream.Dispose();'
          ].join(' ')
        ],
        {
          encoding: 'utf8',
          shell: false
        }
      );

      expect(lockResult.status, lockResult.stderr || lockResult.stdout).toBe(0);
      await sleep(1000);

      expect(fs.existsSync(crashReceiptPath)).toBe(false);
      expect(fs.existsSync(heartbeatPath)).toBe(true);

      const heartbeat = JSON.parse(fs.readFileSync(heartbeatPath, 'utf8'));
      expect(heartbeat.surfacePhase).toBe('ready');

      const processProbe = spawnSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-Command',
          `$p = Get-Process -Id ${processId} -ErrorAction SilentlyContinue; if ($null -eq $p) { 'missing' } else { 'alive' }`
        ],
        {
          encoding: 'utf8',
          shell: false
        }
      );

      expect(processProbe.status, processProbe.stderr || processProbe.stdout).toBe(0);
      expect(processProbe.stdout.trim()).toBe('alive');
    } finally {
      spawnSync(
        'powershell.exe',
        ['-NoProfile', '-Command', `Stop-Process -Id ${processId} -Force -ErrorAction SilentlyContinue`],
        {
          encoding: 'utf8',
          shell: false
        }
      );
    }
  }, 15000);
});
