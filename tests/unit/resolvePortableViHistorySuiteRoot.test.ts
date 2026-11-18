import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { afterEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const resolver = require('../../scripts/resolvePortableViHistorySuiteRoot.js') as {
  deriveWindowsPathFromWslMountPath: (linuxPath: string) => string | null;
  deriveWslPathFromWindowsPath: (windowsPath: string, spawnSyncImpl?: unknown) => string | null;
  resolveViHistorySuiteRoots: (options?: Record<string, unknown>) => {
    root: string;
    windowsRoot: string | null;
  };
  requireViHistorySuiteWindowsRoot: (...segments: string[]) => string;
  resolveViHistorySuiteRoot: (...segments: string[]) => string;
  resolveViHistorySuiteWindowsRoot: (...segments: string[]) => string | null;
};

const platforms: NodeJS.Platform[] = ['linux', 'win32', 'darwin'];

describe('resolvePortableViHistorySuiteRoot', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');

  afterEach(() => {
    vi.unstubAllEnvs();
    if (originalPlatform) {
      Object.defineProperty(process, 'platform', originalPlatform);
    }
  });

  function stubPlatform(value: NodeJS.Platform): void {
    Object.defineProperty(process, 'platform', { value, configurable: true });
  }

  it.each(platforms)('defaults to an os.tmpdir root with no drive letter on %s', (platform) => {
    stubPlatform(platform);
    vi.stubEnv('MPRR_VHS_ROOT', '');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteRoot()).toBe(path.join(os.tmpdir(), 'vi-history-suite'));
    expect(resolver.resolveViHistorySuiteRoot('vm-review-capture', 'attempts')).toBe(
      path.join(os.tmpdir(), 'vi-history-suite', 'vm-review-capture', 'attempts')
    );
  });

  it.each(platforms)('honours the MPRR_VHS_ROOT override on %s', (platform) => {
    stubPlatform(platform);
    vi.stubEnv('MPRR_VHS_ROOT', ' /srv/vhs ');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteRoot('vm-autoinstall-seeds')).toBe(
      path.join('/srv/vhs', 'vm-autoinstall-seeds')
    );
  });

  it('derives the Windows-side root from a /mnt/<drive> root', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteWindowsRoot()).toBe('D:\\VI History Suite');
    expect(resolver.resolveViHistorySuiteWindowsRoot('review-capture-stopwatch-surface')).toBe(
      'D:\\VI History Suite\\review-capture-stopwatch-surface'
    );
    expect(resolver.deriveWindowsPathFromWslMountPath('/mnt/c')).toBe('C:\\');
    expect(resolver.deriveWindowsPathFromWslMountPath('/tmp/vi-history-suite')).toBeNull();
    expect(resolver.deriveWslPathFromWindowsPath('D:\\VI History Suite\\')).toBe('/mnt/d/VI History Suite');
    expect(resolver.deriveWslPathFromWindowsPath('c:')).toBe('/mnt/c');
  });

  it('derives the host root from MPRR_VHS_WINDOWS_ROOT when it is the only one set', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', 'F:\\VHS');

    expect(resolver.resolveViHistorySuiteRoot('review-capture-stopwatch-surface')).toBe(
      '/mnt/f/VHS/review-capture-stopwatch-surface'
    );
    expect(resolver.resolveViHistorySuiteWindowsRoot('review-capture-stopwatch-surface')).toBe(
      'F:\\VHS\\review-capture-stopwatch-surface'
    );
  });

  it('uses wslpath -u for a Windows root that is not a drive path, and fails closed without it', () => {
    const env = { MPRR_VHS_WINDOWS_ROOT: '\\\\server\\share\\vhs' };
    const wslpath = (status: number, stdout: string) => () => ({ status, stdout, stderr: '' });

    expect(
      resolver.resolveViHistorySuiteRoots({
        env,
        platform: 'linux',
        spawnSyncImpl: wslpath(0, '/mnt/wsl/share/vhs\n')
      })
    ).toEqual({ root: '/mnt/wsl/share/vhs', windowsRoot: '\\\\server\\share\\vhs' });
    expect(() =>
      resolver.resolveViHistorySuiteRoots({ env, platform: 'linux', spawnSyncImpl: wslpath(1, '') })
    ).toThrow(
      'MPRR_VHS_WINDOWS_ROOT (\\\\server\\share\\vhs) has no WSL form. Set MPRR_VHS_ROOT alone to a /mnt/<drive>/... path instead.'
    );
  });

  it('accepts both variables when they name the same directory', () => {
    expect(
      resolver.resolveViHistorySuiteRoots({
        env: { MPRR_VHS_ROOT: '/mnt/f/VHS/', MPRR_VHS_WINDOWS_ROOT: 'f:\\VHS\\' },
        platform: 'linux'
      })
    ).toEqual({ root: '/mnt/f/VHS/', windowsRoot: 'f:\\VHS\\' });
    expect(
      resolver.resolveViHistorySuiteRoots({
        env: { MPRR_VHS_ROOT: 'F:\\VHS', MPRR_VHS_WINDOWS_ROOT: 'f:\\vhs\\' },
        platform: 'win32'
      }).root
    ).toBe('F:\\VHS');
  });

  it('fails closed when both variables are set and disagree', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', 'F:\\VHS');
    const message =
      'MPRR_VHS_ROOT (/mnt/d/VI History Suite) and MPRR_VHS_WINDOWS_ROOT (F:\\VHS) name different directories. Set only MPRR_VHS_ROOT; mprr derives the Windows form from it.';

    expect(() => resolver.resolveViHistorySuiteRoot()).toThrow(message);
    expect(() => resolver.resolveViHistorySuiteWindowsRoot()).toThrow(message);
    expect(() =>
      resolver.resolveViHistorySuiteRoots({
        env: { MPRR_VHS_ROOT: '/srv/vhs', MPRR_VHS_WINDOWS_ROOT: 'D:\\vhs' },
        platform: 'linux'
      })
    ).toThrow('name different directories');
  });

  it('reuses a Windows drive root as the Windows-side root', () => {
    vi.stubEnv('MPRR_VHS_ROOT', 'C:\\Users\\runner\\AppData\\Local\\Temp\\vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteWindowsRoot()).toBe(
      'C:\\Users\\runner\\AppData\\Local\\Temp\\vi-history-suite'
    );
  });

  it('returns null, and the require variant fails closed, when the root has no Windows form', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/var/lib/vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteWindowsRoot()).toBeNull();
    expect(() => resolver.requireViHistorySuiteWindowsRoot()).toThrow(
      'The VI History Suite root /var/lib/vi-history-suite has no Windows form. Set MPRR_VHS_ROOT to a /mnt/<drive>/... path; mprr derives the Windows form from it.'
    );
  });

  it('gives the WSL readers and the launched Windows surfaces one root when only MPRR_VHS_WINDOWS_ROOT is set', () => {
    const env: NodeJS.ProcessEnv = { ...process.env, MPRR_VHS_WINDOWS_ROOT: 'F:\\VHS' };
    delete env.MPRR_VHS_ROOT;
    const probe = [
      "const live = require('./scripts/vmLiveSelfTestState.js');",
      "const stopwatch = require('./scripts/startReviewCaptureWindowsHostStopwatchSurface.js');",
      "const calibration = require('./scripts/startReviewCaptureWindowsHostCalibrationSurface.js');",
      "const { requireViHistorySuiteWindowsRoot } = require('./scripts/resolvePortableViHistorySuiteRoot.js');",
      'console.log(JSON.stringify({',
      '  readerStopwatch: live.defaultStopwatchMetadataPath,',
      '  readerCalibration: live.defaultCalibrationMetadataPath,',
      '  launcherStopwatch: stopwatch.defaultSurfaceMetadataPath,',
      '  launcherCalibration: calibration.defaultSurfaceMetadataPath,',
      '  windowsRoot: requireViHistorySuiteWindowsRoot()',
      '}));'
    ].join('\n');

    const result = spawnSync('node', ['-e', probe], {
      cwd: path.resolve(__dirname, '..', '..'),
      encoding: 'utf8',
      env,
      shell: false
    });

    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      readerStopwatch: '/mnt/f/VHS/review-capture-stopwatch-surface/surface-metadata.json',
      readerCalibration: '/mnt/f/VHS/review-capture-calibration-surface/surface-metadata.json',
      launcherStopwatch: '/mnt/f/VHS/review-capture-stopwatch-surface/surface-metadata.json',
      launcherCalibration: '/mnt/f/VHS/review-capture-calibration-surface/surface-metadata.json',
      windowsRoot: 'F:\\VHS'
    });
  });
});
