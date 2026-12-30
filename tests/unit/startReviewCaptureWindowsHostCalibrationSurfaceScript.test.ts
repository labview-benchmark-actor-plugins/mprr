import { afterEach, describe, expect, it, vi } from 'vitest';

import * as path from 'node:path';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'startReviewCaptureWindowsHostCalibrationSurface.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  assemblyPath: string;
  defaultSurfaceMetadataPath: string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (path: string) => boolean
  ) => string;
  startReviewCaptureWindowsHostCalibrationSurface: (deps?: {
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

describe('startReviewCaptureWindowsHostCalibrationSurface script', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails closed before building when the VI History Suite root has no Windows form', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/var/lib/vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');
    const buildSurfaceExecutableImpl = vi.fn(() => '/tmp/ReviewCaptureCalibrationSurface.dll');

    expect(() =>
      script.startReviewCaptureWindowsHostCalibrationSurface({ buildSurfaceExecutableImpl })
    ).toThrow(
      'The VI History Suite root /var/lib/vi-history-suite has no Windows form.'
    );
    expect(buildSurfaceExecutableImpl).not.toHaveBeenCalled();
  });

  it('builds the governed calibration surface assembly and verifies the retained dll exists', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi.fn(() => true);

    const result = script.buildSurfaceExecutable(spawnImpl, existsImpl);

    expect(result).toBe(script.assemblyPath);
    expect(spawnImpl).toHaveBeenCalledWith(
      'dotnet',
      ['build', expect.stringContaining('ReviewCaptureCalibrationSurface.csproj'), '-nologo'],
      expect.objectContaining({ shell: false })
    );
    expect(existsImpl).toHaveBeenCalledWith(script.assemblyPath);
  });

  it('launches the built calibration surface through Windows dotnet with Start-Process', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', 'F:\\VI History Suite');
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
      buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureCalibrationSurface.dll',
      resetSurfaceMetadataFileImpl,
      toWindowsPathImpl: () => 'C:\\tmp\\ReviewCaptureCalibrationSurface.dll',
      spawnImpl,
      stdout
    });

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        expect.stringMatching(
          /^\$env:MPRR_VHS_WINDOWS_ROOT = 'F:\\VI History Suite'; .*Start-Process -FilePath 'dotnet'/
        )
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
      '[review-capture-calibration-surface] launched on the Windows primary monitor pid=4242.\n'
    );
  });

  it('fails closed before building when MPRR_VHS_ROOT and MPRR_VHS_WINDOWS_ROOT disagree', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', 'F:\\VI History Suite');
    const buildSurfaceExecutableImpl = vi.fn(() => '/tmp/ReviewCaptureCalibrationSurface.dll');

    expect(() =>
      script.startReviewCaptureWindowsHostCalibrationSurface({ buildSurfaceExecutableImpl })
    ).toThrow('name different directories');
    expect(buildSurfaceExecutableImpl).not.toHaveBeenCalled();
  });
});
