import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { expandPortableRootPlaceholder } = require('../../scripts/expandPortableRootPlaceholder.js') as {
  expandPortableRootPlaceholder: (value: unknown, label: string) => unknown;
};

describe('expandPortableRootPlaceholder', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns values without a placeholder unchanged', () => {
    expect(expandPortableRootPlaceholder('/srv/explicit/root', 'label')).toBe('/srv/explicit/root');
    expect(expandPortableRootPlaceholder(undefined, 'label')).toBeUndefined();
  });

  it('expands the self-test surface and VI History Suite placeholders to their temp defaults', () => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '');
    vi.stubEnv('MPRR_VHS_ROOT', '');

    expect(
      expandPortableRootPlaceholder('${MPRR_SELF_TEST_SURFACE_ROOT}/stress-profiles', 'label')
    ).toBe(path.join(os.tmpdir(), 'mprr-self-test-surface', 'stress-profiles'));
    expect(
      expandPortableRootPlaceholder('${MPRR_VHS_ROOT}/vm-review-capture/attempts', 'label')
    ).toBe(path.join(os.tmpdir(), 'vi-history-suite', 'vm-review-capture', 'attempts'));
    expect(expandPortableRootPlaceholder('${MPRR_VHS_ROOT}', 'label')).toBe(
      path.join(os.tmpdir(), 'vi-history-suite')
    );
  });

  it('expands the placeholders to their environment overrides', () => {
    vi.stubEnv('MPRR_SELF_TEST_SURFACE_ROOT', '/srv/surface');
    vi.stubEnv('MPRR_VHS_ROOT', '/mnt/d/VI History Suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(
      expandPortableRootPlaceholder('${MPRR_SELF_TEST_SURFACE_ROOT}/dual-packet-live-capture', 'label')
    ).toBe(path.join('/srv/surface', 'dual-packet-live-capture'));
    expect(expandPortableRootPlaceholder('${MPRR_VHS_ROOT}/vm-review-capture', 'label')).toBe(
      path.join('/mnt/d/VI History Suite', 'vm-review-capture')
    );
    expect(expandPortableRootPlaceholder('${MPRR_VHS_WINDOWS_ROOT}', 'label')).toBe(
      'D:\\VI History Suite'
    );
  });

  it('expands an underivable Windows-side root to null', () => {
    vi.stubEnv('MPRR_VHS_ROOT', '/var/lib/vi-history-suite');
    vi.stubEnv('MPRR_VHS_WINDOWS_ROOT', '');

    expect(expandPortableRootPlaceholder('${MPRR_VHS_WINDOWS_ROOT}', 'label')).toBeNull();
  });

  it.each([
    '${HOME}/vi-history-suite',
    '/srv/${MPRR_VHS_ROOT}',
    '${MPRR_VHS_ROOT}/${MPRR_SELF_TEST_SURFACE_ROOT}',
    '${MPRR_VHS_ROOT}extra'
  ])('fails closed on the unsupported placeholder %s', (value) => {
    expect(() => expandPortableRootPlaceholder(value, 'outputContract.outputRoot')).toThrow(
      `outputContract.outputRoot uses an unsupported root placeholder: ${value}.`
    );
  });
});
