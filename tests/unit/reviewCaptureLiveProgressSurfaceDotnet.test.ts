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
  'review-capture-live-progress-surface',
  'ReviewCaptureLiveProgressSurface.csproj'
);
const assemblyPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-live-progress-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureLiveProgressSurface.dll'
);
const launcherPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'startVmAttemptLiveProgressSurface.js'
);

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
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

describe('ReviewCaptureLiveProgressSurface dotnet project', () => {
  it('builds the governed WinForms progress surface', () => {
    const result = spawnSync('dotnet', ['build', projectPath, '-nologo'], {
      cwd: path.dirname(projectPath),
      encoding: 'utf8',
      shell: false
    });

    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(fs.existsSync(assemblyPath)).toBe(true);
  });

  it('keeps heartbeating while the retained progress state stays unchanged', async () => {
    const tempRoot = path.join(
      resolveWslWindowsTempDirectory(),
      `mprr-live-progress-heartbeat-${Date.now()}`
    );
    const statePath = path.join(tempRoot, 'vm-live-progress-state.json');
    const surfaceRoot = path.join(tempRoot, 'live-progress-surface');
    const readyReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-ready.json');
    const heartbeatPath = path.join(surfaceRoot, 'vm-live-progress-surface-heartbeat.json');
    const crashReceiptPath = path.join(surfaceRoot, 'vm-live-progress-surface-crash.json');

    fs.rmSync(tempRoot, { recursive: true, force: true });
    fs.mkdirSync(tempRoot, { recursive: true });
    fs.writeFileSync(
      statePath,
      `${JSON.stringify(
        {
          schemaVersion: 'vm-live-progress-state-v1',
          attemptId: 'mprr-live-progress-heartbeat',
          laneId: 'virtualbox-vm-guest-kickoff',
          procedureLabel: 'VI History Suite VirtualBox VM guest zero-lineage kickoff lane',
          windowTitle: 'MPRR Live Progress · mprr-live-progress-heartbeat',
          overallStatus: 'running',
          summary: 'Bootstrap shell is still running.',
          updatedAt: '2026-04-13T00:42:57.803Z',
          currentPhase: {
            id: 'kickoff',
            label: 'Kickoff',
            status: 'running',
            detail: 'Creating the fresh VM shell through governed VirtualBox bootstrap.',
            progressPercent: 5
          },
          operatorAction: {
            status: 'wait',
            message: 'Wait while kickoff continues.'
          },
          stages: [
            {
              id: 'bootstrap-shell',
              label: 'VM shell bootstrap',
              status: 'running',
              detail: 'Creating the fresh VM shell through governed VirtualBox bootstrap.',
              progressPercent: 5,
              startedAt: '2026-04-13T00:42:57.647Z',
              lastAdvancedAt: '2026-04-13T00:42:57.803Z',
              deadlineAt: '2026-04-13T00:45:57.647Z',
              stalledAfterMilliseconds: null,
              failureClass: null
            }
          ],
          events: [
            {
              capturedAt: '2026-04-13T00:42:57.803Z',
              level: 'info',
              message: 'Zero-lineage startup watchdog is supervising bootstrap-shell completion.'
            }
          ]
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const launch = spawnSync(
      'node',
      [
        launcherPath,
        '--attempt-id',
        'mprr-live-progress-heartbeat',
        '--state-path',
        statePath,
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

      const firstHeartbeat = JSON.parse(fs.readFileSync(heartbeatPath, 'utf8'));
      await sleep(1500);
      const secondHeartbeat = JSON.parse(fs.readFileSync(heartbeatPath, 'utf8'));

      expect(Date.parse(secondHeartbeat.lastSeenAliveAtUtc)).toBeGreaterThan(
        Date.parse(firstHeartbeat.lastSeenAliveAtUtc)
      );
      expect(secondHeartbeat.currentPhaseId).toBe('kickoff');
      expect(fs.existsSync(crashReceiptPath)).toBe(false);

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
  }, 20000);
});
