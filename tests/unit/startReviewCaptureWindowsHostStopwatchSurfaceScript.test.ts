import { afterEach, describe, expect, it, vi } from 'vitest';

import * as fs from 'node:fs';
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
  defaultSurfaceMetadataPath: string;
  buildLaunchCommand: (windowsAssemblyPath: string, windowsViHistorySuiteRoot: string) => string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (path: string) => boolean
  ) => string;
  resetSurfaceMetadataFile: (
    metadataPath?: string,
    deps?: {
      existsSyncImpl?: (candidate: string) => boolean;
      rmSyncImpl?: (candidate: string, options?: { force?: boolean }) => void;
    }
  ) => {
    metadataPath: string;
    existedBeforeLaunch: boolean;
    removedBeforeLaunch: boolean;
  };
  startReviewCaptureWindowsHostStopwatchSurface: (deps?: {
    buildSurfaceExecutableImpl?: () => string;
    resetSurfaceMetadataFileImpl?: () => {
      metadataPath: string;
      existedBeforeLaunch: boolean;
      removedBeforeLaunch: boolean;
    };
    toWindowsPathImpl?: (linuxPath: string) => string;
    spawnImpl?: typeof vi.fn;
  }) => {
    schemaVersion: string;
    launchedAtUtc: string;
    processId: number;
    metadataPath: string;
    metadataReset: {
      metadataPath: string;
      existedBeforeLaunch: boolean;
      removedBeforeLaunch: boolean;
    };
  };
  main: (deps?: {
    buildSurfaceExecutableImpl?: () => string;
    resetSurfaceMetadataFileImpl?: () => {
      metadataPath: string;
      existedBeforeLaunch: boolean;
      removedBeforeLaunch: boolean;
    };
    toWindowsPathImpl?: (linuxPath: string) => string;
    spawnImpl?: typeof vi.fn;
    stdout?: { write: (text: string) => void };
  }) => {
    processId: number;
  };
};

describe('startReviewCaptureWindowsHostStopwatchSurface script', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('writes stopwatch metadata only after a forced refresh on shown and resize', () => {
    const programSource = fs.readFileSync(
      path.resolve(
        __dirname,
        '..',
        '..',
        'tools',
        'review-capture-stopwatch-surface',
        'Program.cs'
      ),
      'utf8'
    );
    const shownBlock = programSource.match(/Shown \+= \(_, _\) =>\s*\{([\s\S]*?)\n\s*\};/);
    const resizeBlock = programSource.match(/Resize \+= \(_, _\) =>\s*\{([\s\S]*?)\n\s*\};/);

    expect(shownBlock?.[1]).toBeTruthy();
    expect(resizeBlock?.[1]).toBeTruthy();
    expect(shownBlock?.[1].indexOf('Refresh();')).toBeGreaterThan(-1);
    expect(shownBlock?.[1].indexOf('WriteSurfaceMetadata();')).toBeGreaterThan(
      shownBlock?.[1].indexOf('Refresh();') ?? -1
    );
    expect(resizeBlock?.[1].indexOf('Refresh();')).toBeGreaterThan(-1);
    expect(resizeBlock?.[1].indexOf('WriteSurfaceMetadata();')).toBeGreaterThan(
      resizeBlock?.[1].indexOf('Refresh();') ?? -1
    );
  });

  it('stops an older governed stopwatch window before launching a fresh one', () => {
    expect(
      script.buildLaunchCommand('C:\\tmp\\ReviewCaptureStopwatchSurface.dll', 'D:\\VI History Suite')
    ).toBe(
      `$env:MPRR_VHS_WINDOWS_ROOT = 'D:\\VI History Suite'; $existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'VIHS Review Capture Stopwatch' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; $process = Start-Process -FilePath 'dotnet' -ArgumentList @('C:\\tmp\\ReviewCaptureStopwatchSurface.dll') -PassThru; [pscustomobject]@{   processId = $process.Id;   metadataPath = '${script.defaultSurfaceMetadataPath}'; } | ConvertTo-Json -Compress`
    );
  });

  it('fails closed before building when the Windows-side VI History Suite root cannot be derived', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/var/lib/vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');
    const buildSurfaceExecutableImpl = vi.fn(() => '/tmp/ReviewCaptureStopwatchSurface.dll');

    expect(() =>
      script.startReviewCaptureWindowsHostStopwatchSurface({ buildSurfaceExecutableImpl })
    ).toThrow(
      'The Windows-side VI History Suite root cannot be derived from /var/lib/vi-history-suite.'
    );
    expect(buildSurfaceExecutableImpl).not.toHaveBeenCalled();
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

  it('launches the built assembly through Windows dotnet with Start-Process and retains one session payload', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({ processId: 4242, metadataPath: script.defaultSurfaceMetadataPath }),
      stderr: ''
    }));
    const resetSurfaceMetadataFileImpl = vi.fn(() => ({
      metadataPath: script.defaultSurfaceMetadataPath,
      existedBeforeLaunch: true,
      removedBeforeLaunch: true
    }));
    const stdout = { write: vi.fn() };

    const result = script.main({
      buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureStopwatchSurface.dll',
      resetSurfaceMetadataFileImpl,
      toWindowsPathImpl: () => 'C:\\tmp\\ReviewCaptureStopwatchSurface.dll',
      spawnImpl,
      stdout
    });

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `$env:MPRR_VHS_WINDOWS_ROOT = 'D:\\VI History Suite'; $existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'VIHS Review Capture Stopwatch' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; $process = Start-Process -FilePath 'dotnet' -ArgumentList @('C:\\tmp\\ReviewCaptureStopwatchSurface.dll') -PassThru; [pscustomobject]@{   processId = $process.Id;   metadataPath = '${script.defaultSurfaceMetadataPath}'; } | ConvertTo-Json -Compress`
      ],
      expect.objectContaining({ cwd: '/mnt/c', shell: false })
    );
    expect(resetSurfaceMetadataFileImpl).toHaveBeenCalledWith(
      script.defaultSurfaceMetadataPath,
      expect.any(Object)
    );
    expect(result.processId).toBe(4242);
    expect(result.metadataReset).toEqual({
      metadataPath: script.defaultSurfaceMetadataPath,
      existedBeforeLaunch: true,
      removedBeforeLaunch: true
    });
    expect(stdout.write).toHaveBeenCalledWith(
      '[review-capture-stopwatch-surface] launched on the Windows primary monitor.\n'
    );
  });
});
