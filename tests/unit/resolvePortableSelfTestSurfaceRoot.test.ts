import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'resolvePortableSelfTestSurfaceRoot.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolvePortableSelfTestSurfaceRoot } = require(scriptPath) as {
  resolvePortableSelfTestSurfaceRoot: (bakedRoot: string) => string;
};

const bakedRoot =
  '/mnt/e/MPRR/review-capture-self-test-surface/successor-shadow-dashboard-windows-shell';
const leaf = 'successor-shadow-dashboard-windows-shell';
const envKey = 'MPRR_SELF_TEST_SURFACE_ROOT';

describe('resolvePortableSelfTestSurfaceRoot', () => {
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
  let originalEnv: string | undefined;

  beforeEach(() => {
    originalEnv = process.env[envKey];
    delete process.env[envKey];
  });

  afterEach(() => {
    if (originalPlatform) {
      Object.defineProperty(process, 'platform', originalPlatform);
    }
    if (originalEnv === undefined) {
      delete process.env[envKey];
    } else {
      process.env[envKey] = originalEnv;
    }
  });

  function stubPlatform(value: NodeJS.Platform): void {
    Object.defineProperty(process, 'platform', {
      value,
      configurable: true
    });
  }

  it('joins the baked leaf under an explicit environment override root', () => {
    stubPlatform('linux');
    const overrideRoot = path.join(os.tmpdir(), 'operator-chosen-surface-root');
    process.env[envKey] = overrideRoot;

    expect(resolvePortableSelfTestSurfaceRoot(bakedRoot)).toBe(
      path.join(overrideRoot, leaf)
    );
  });

  it('honours the environment override even on win32', () => {
    stubPlatform('win32');
    const overrideRoot = path.join(os.tmpdir(), 'operator-chosen-surface-root');
    process.env[envKey] = overrideRoot;

    expect(resolvePortableSelfTestSurfaceRoot(bakedRoot)).toBe(
      path.join(overrideRoot, leaf)
    );
  });

  it('redirects a POSIX-absolute baked root to an os.tmpdir scratch root on win32', () => {
    stubPlatform('win32');

    expect(resolvePortableSelfTestSurfaceRoot(bakedRoot)).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface', leaf)
    );
  });

  it('preserves the baked root unchanged on Linux/WSL', () => {
    stubPlatform('linux');

    expect(resolvePortableSelfTestSurfaceRoot(bakedRoot)).toBe(bakedRoot);
  });
});
