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
const { resolvePortableSelfTestSurfaceBaseRoot, resolvePortableSelfTestSurfaceRoot } = require(
  scriptPath
) as {
  resolvePortableSelfTestSurfaceBaseRoot: () => string;
  resolvePortableSelfTestSurfaceRoot: (leaf: string, ...segments: string[]) => string;
};

const leaf = 'successor-shadow-dashboard-windows-shell';
const envKey = 'MPRR_SELF_TEST_SURFACE_ROOT';
const platforms: NodeJS.Platform[] = ['linux', 'win32', 'darwin'];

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

  it.each(platforms)('joins the leaf under an explicit environment override root on %s', (platform) => {
    stubPlatform(platform);
    const overrideRoot = path.join(os.tmpdir(), 'operator-chosen-surface-root');
    process.env[envKey] = `  ${overrideRoot}  `;

    expect(resolvePortableSelfTestSurfaceBaseRoot()).toBe(overrideRoot);
    expect(resolvePortableSelfTestSurfaceRoot(leaf)).toBe(path.join(overrideRoot, leaf));
  });

  it.each(platforms)('defaults to an os.tmpdir scratch root on %s', (platform) => {
    stubPlatform(platform);

    expect(resolvePortableSelfTestSurfaceBaseRoot()).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface')
    );
    expect(resolvePortableSelfTestSurfaceRoot(leaf)).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface', leaf)
    );
  });

  it('ignores a blank environment override', () => {
    process.env[envKey] = '   ';

    expect(resolvePortableSelfTestSurfaceRoot(leaf)).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface', leaf)
    );
  });

  it('names a file beneath the leaf', () => {
    expect(
      resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'surface-metadata.json')
    ).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface', 'dual-packet-live-inputs', 'surface-metadata.json')
    );
  });

  it('keeps accepting a legacy slash-separated root by reducing it to its last segment', () => {
    expect(resolvePortableSelfTestSurfaceRoot(`/legacy/review-capture-self-test-surface/${leaf}`)).toBe(
      path.join(os.tmpdir(), 'mprr-self-test-surface', leaf)
    );
  });

  it('rejects an empty leaf', () => {
    expect(() => resolvePortableSelfTestSurfaceRoot('')).toThrow(
      'resolvePortableSelfTestSurfaceRoot requires one non-empty surface leaf.'
    );
  });
});
