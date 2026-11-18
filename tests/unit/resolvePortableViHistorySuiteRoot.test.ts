import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const resolver = require('../../scripts/resolvePortableViHistorySuiteRoot.js') as {
  deriveWindowsPathFromWslMountPath: (linuxPath: string) => string | null;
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

    expect(resolver.resolveViHistorySuiteRoot()).toBe(path.join(os.tmpdir(), 'vi-history-suite'));
    expect(resolver.resolveViHistorySuiteRoot('vm-review-capture', 'attempts')).toBe(
      path.join(os.tmpdir(), 'vi-history-suite', 'vm-review-capture', 'attempts')
    );
  });

  it.each(platforms)('honours the MPRR_VHS_ROOT override on %s', (platform) => {
    stubPlatform(platform);
    vi.stubEnv('MPRR_VHS_ROOT', ' /srv/vhs ');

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
  });

  it('prefers MPRR_VHS_WINDOWS_ROOT over the derived Windows-side root', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', 'F:\\VHS');

    expect(resolver.resolveViHistorySuiteWindowsRoot('docker-diagnostics')).toBe(
      'F:\\VHS\\docker-diagnostics'
    );
  });

  it('reuses a Windows drive root as the Windows-side root', () => {
    vi.stubEnv('MPRR_VHS_ROOT', 'C:\\Users\\runner\\AppData\\Local\\Temp\\vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteWindowsRoot()).toBe(
      'C:\\Users\\runner\\AppData\\Local\\Temp\\vi-history-suite'
    );
  });

  it('returns null, and the require variant fails closed, when no Windows-side root can be derived', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/var/lib/vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(resolver.resolveViHistorySuiteWindowsRoot()).toBeNull();
    expect(() => resolver.requireViHistorySuiteWindowsRoot()).toThrow(
      'The Windows-side VI History Suite root cannot be derived from /var/lib/vi-history-suite. Set MPRR_VHS_WINDOWS_ROOT, or set MPRR_VHS_ROOT to a /mnt/<drive>/... path.'
    );
  });
});
