import { describe, expect, it, vi } from 'vitest';

import * as path from 'node:path';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'startReviewCaptureWindowsHostStopwatchSurface.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  assemblyPath: string;
  buildLaunchCommand: (windowsAssemblyPath: string) => string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (path: string) => boolean
  ) => string;
  main: (deps?: {
    buildSurfaceExecutableImpl?: () => string;
    toWindowsPathImpl?: (linuxPath: string) => string;
    spawnImpl?: typeof vi.fn;
    stdout?: { write: (text: string) => void };
  }) => void;
};

describe('startReviewCaptureWindowsHostStopwatchSurface script', () => {
  it('stops an older governed stopwatch window before launching a fresh one', () => {
    expect(script.buildLaunchCommand('C:\\tmp\\ReviewCaptureStopwatchSurface.dll')).toBe(
      "$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'VIHS Review Capture Stopwatch' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; Start-Process -FilePath 'dotnet' -ArgumentList @('C:\\tmp\\ReviewCaptureStopwatchSurface.dll')"
    );
  });

  it('builds the governed stopwatch surface assembly and verifies the retained dll exists', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi.fn(() => true);

    const result = script.buildSurfaceExecutable(spawnImpl, existsImpl);

    expect(result).toBe(script.assemblyPath);
    expect(spawnImpl).toHaveBeenCalledWith(
      'dotnet',
      ['build', expect.stringContaining('ReviewCaptureStopwatchSurface.csproj'), '-nologo'],
      expect.objectContaining({ shell: false })
    );
    expect(existsImpl).toHaveBeenCalledWith(script.assemblyPath);
  });

  it('launches the built assembly through Windows dotnet with Start-Process', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const stdout = { write: vi.fn() };

    script.main({
      buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureStopwatchSurface.dll',
      toWindowsPathImpl: () => 'C:\\tmp\\ReviewCaptureStopwatchSurface.dll',
      spawnImpl,
      stdout
    });

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'VIHS Review Capture Stopwatch' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; Start-Process -FilePath 'dotnet' -ArgumentList @('C:\\tmp\\ReviewCaptureStopwatchSurface.dll')"
      ],
      expect.objectContaining({ cwd: '/mnt/c', shell: false })
    );
    expect(stdout.write).toHaveBeenCalledWith(
      '[review-capture-stopwatch-surface] launched on the Windows primary monitor.\n'
    );
  });
});
