import { describe, expect, it, vi } from 'vitest';

import * as path from 'node:path';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'startReviewCaptureSelfTestSurface.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  assemblyPath: string;
  buildLaunchCommand: (
    windowsAssemblyPath: string,
    windowsMetadataPath: string,
    windowsGroundTruthLedgerPath: string,
    windowTitle?: string
  ) => string;
  buildSurfaceExecutable: (
    spawnImpl?: typeof vi.fn,
    existsImpl?: (path: string) => boolean
  ) => string;
  defaultGroundTruthLedgerPath: string;
  defaultMetadataPath: string;
  defaultWindowTitle: string;
  main: (
    argv?: string[],
    deps?: {
      parseArgsImpl?: {
        helpRequested: boolean;
        metadataPath: string;
        groundTruthLedgerPath: string;
        windowTitle: string;
      };
      buildSurfaceExecutableImpl?: () => string;
      toWindowsPathImpl?: (linuxPath: string) => string;
      spawnImpl?: typeof vi.fn;
      stdout?: { write: (text: string) => void };
    }
  ) => void;
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    metadataPath: string;
    groundTruthLedgerPath: string;
    windowTitle: string;
  };
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolvePortableSelfTestSurfaceRoot } = require('../../scripts/resolvePortableSelfTestSurfaceRoot.js') as {
  resolvePortableSelfTestSurfaceRoot: (leaf: string, ...segments: string[]) => string;
};

describe('startReviewCaptureSelfTestSurface script', () => {
  it('defaults the metadata and ledger paths to the portable self-test surface root', () => {
    expect(script.defaultMetadataPath).toBe(resolvePortableSelfTestSurfaceRoot('surface-metadata.json'));
    expect(script.defaultGroundTruthLedgerPath).toBe(
      resolvePortableSelfTestSurfaceRoot('ground-truth-ledger.json')
    );
  });

  it('parses the governed defaults for metadata path and window title', () => {
    expect(script.parseArgs([])).toEqual({
      helpRequested: false,
      metadataPath: script.defaultMetadataPath,
      groundTruthLedgerPath: script.defaultGroundTruthLedgerPath,
      windowTitle: script.defaultWindowTitle
    });
  });

  it('stops an older self-test window before launching a fresh one', () => {
    expect(
      script.buildLaunchCommand(
        'C:\\tmp\\ReviewCaptureSelfTestSurface.dll',
        'D:\\MPRR\\review-capture-self-test-surface\\surface-metadata.json',
        'D:\\MPRR\\review-capture-self-test-surface\\ground-truth-ledger.json',
        'MPRR Self-Test Surface'
      )
    ).toBe(
      "$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'MPRR Self-Test Surface' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; Start-Process -FilePath 'dotnet' -ArgumentList @('C:\\tmp\\ReviewCaptureSelfTestSurface.dll','--metadata-path','D:\\MPRR\\review-capture-self-test-surface\\surface-metadata.json','--ground-truth-ledger-path','D:\\MPRR\\review-capture-self-test-surface\\ground-truth-ledger.json','--window-title','MPRR Self-Test Surface')"
    );
  });

  it('builds the governed self-test surface assembly and verifies the retained dll exists', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const existsImpl = vi.fn(() => true);

    const result = script.buildSurfaceExecutable(spawnImpl, existsImpl);

    expect(result).toBe(script.assemblyPath);
    expect(spawnImpl).toHaveBeenCalledWith(
      'dotnet',
      ['build', expect.stringContaining('ReviewCaptureSelfTestSurface.csproj'), '-nologo'],
      expect.objectContaining({ shell: false })
    );
    expect(existsImpl).toHaveBeenCalledWith(script.assemblyPath);
  });

  it('launches the built assembly through Windows dotnet with metadata path arguments', () => {
    const spawnImpl = vi.fn(() => ({ status: 0, stdout: '', stderr: '' }));
    const stdout = { write: vi.fn() };

    script.main([], {
      parseArgsImpl: {
        helpRequested: false,
        metadataPath: '/mnt/d/MPRR/review-capture-self-test-surface/surface-metadata.json',
        groundTruthLedgerPath: '/mnt/d/MPRR/review-capture-self-test-surface/ground-truth-ledger.json',
        windowTitle: 'MPRR Self-Test Surface'
      },
      buildSurfaceExecutableImpl: () => '/tmp/ReviewCaptureSelfTestSurface.dll',
      toWindowsPathImpl: (linuxPath) =>
        linuxPath === '/tmp/ReviewCaptureSelfTestSurface.dll'
          ? 'C:\\tmp\\ReviewCaptureSelfTestSurface.dll'
          : linuxPath === '/mnt/d/MPRR/review-capture-self-test-surface/surface-metadata.json'
            ? 'D:\\MPRR\\review-capture-self-test-surface\\surface-metadata.json'
            : 'D:\\MPRR\\review-capture-self-test-surface\\ground-truth-ledger.json',
      spawnImpl,
      stdout
    });

    expect(spawnImpl).toHaveBeenCalledWith(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        "$existing = Get-Process dotnet -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -eq 'MPRR Self-Test Surface' }; if ($existing) { $existing | Stop-Process -Force; Start-Sleep -Milliseconds 250 }; Start-Process -FilePath 'dotnet' -ArgumentList @('C:\\tmp\\ReviewCaptureSelfTestSurface.dll','--metadata-path','D:\\MPRR\\review-capture-self-test-surface\\surface-metadata.json','--ground-truth-ledger-path','D:\\MPRR\\review-capture-self-test-surface\\ground-truth-ledger.json','--window-title','MPRR Self-Test Surface')"
      ],
      expect.objectContaining({ cwd: '/mnt/c', shell: false })
    );
    expect(stdout.write).toHaveBeenCalledWith(
      '[mprr-self-test-surface] launched on the Windows primary monitor with metadata at /mnt/d/MPRR/review-capture-self-test-surface/surface-metadata.json and ground-truth ledger at /mnt/d/MPRR/review-capture-self-test-surface/ground-truth-ledger.json.\n'
    );
  });
});
