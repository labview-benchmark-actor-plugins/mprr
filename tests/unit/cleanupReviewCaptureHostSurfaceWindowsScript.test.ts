import { describe, expect, it, vi } from 'vitest';

import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(
  path.resolve(
    __dirname,
    '..',
    '..',
    'scripts',
    'cleanupReviewCaptureHostSurfaceWindows.js'
  )
) as {
  buildCleanupCommand: (titlePrefixes?: string[]) => string;
  cleanupReviewCaptureHostSurfaceWindows: (deps?: {
    spawnImpl?: typeof vi.fn;
    titlePrefixes?: string[];
  }) => {
    schemaVersion: string;
    cleanedAtUtc: string;
    titlePrefixes: string[];
    killed: Array<{ processName: string; processId: number; title: string }>;
  };
};

describe('cleanupReviewCaptureHostSurfaceWindows script', () => {
  it('targets the governed host-side surface title prefixes', () => {
    const command = script.buildCleanupCommand();

    expect(command).toContain("'MPRR Live Progress'");
    expect(command).toContain("'MPRR Operator Control'");
    expect(command).toContain("'VIHS Review Capture Stopwatch'");
    expect(command).toContain("'MPRR Self-Test Surface'");
    expect(command).toContain('Stop-Process -Id $proc.Id -Force -ErrorAction Stop;');
  });

  it('runs the cleanup command through PowerShell and parses the retained receipt', () => {
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        schemaVersion: 'review-capture-host-surface-cleanup-v1',
        cleanedAtUtc: '2026-04-13T06:31:00.000Z',
        titlePrefixes: ['MPRR Live Progress'],
        killed: [
          {
            processName: 'ReviewCaptureLiveProgressSurface',
            processId: 1234,
            title: 'MPRR Live Progress · attempt'
          }
        ]
      }),
      stderr: ''
    }));

    const receipt = script.cleanupReviewCaptureHostSurfaceWindows({
      spawnImpl,
      titlePrefixes: ['MPRR Live Progress']
    });

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      ['-NoProfile', '-Command', expect.stringContaining("'MPRR Live Progress'")],
      expect.objectContaining({ cwd: '/mnt/c', encoding: 'utf8', shell: false })
    );
    expect(receipt).toEqual({
      schemaVersion: 'review-capture-host-surface-cleanup-v1',
      cleanedAtUtc: '2026-04-13T06:31:00.000Z',
      titlePrefixes: ['MPRR Live Progress'],
      killed: [
        {
          processName: 'ReviewCaptureLiveProgressSurface',
          processId: 1234,
          title: 'MPRR Live Progress · attempt'
        }
      ]
    });
  });
});
