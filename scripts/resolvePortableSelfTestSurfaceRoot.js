'use strict';

const os = require('node:os');
const path = require('node:path');

const selfTestSurfaceRootEnvKey = 'MPRR_SELF_TEST_SURFACE_ROOT';
const selfTestSurfaceTempDirectoryName = 'mprr-self-test-surface';

/**
 * Resolve the portable root shared by every review-capture self-test surface.
 *
 * Resolution order, on every platform:
 *   1. MPRR_SELF_TEST_SURFACE_ROOT environment override.
 *   2. os.tmpdir()/mprr-self-test-surface.
 *
 * No drive letter or mount point is baked in.
 */
function resolvePortableSelfTestSurfaceBaseRoot() {
  const override = process.env[selfTestSurfaceRootEnvKey];
  if (typeof override === 'string' && override.trim().length > 0) {
    return override.trim();
  }

  return path.join(os.tmpdir(), selfTestSurfaceTempDirectoryName);
}

/**
 * Resolve the default output root (or a file beneath it) for one self-test surface leaf.
 *
 * `leaf` names the surface directory, for example "dual-packet-live-capture". A legacy
 * slash-separated root is still accepted and reduced to its last segment. Optional
 * `segments` name a path beneath the leaf, for example
 * resolvePortableSelfTestSurfaceRoot('dual-packet-live-inputs', 'surface-metadata.json').
 */
function resolvePortableSelfTestSurfaceRoot(leaf, ...segments) {
  const leafName = String(leaf).split('/').filter(Boolean).pop();
  if (!leafName) {
    throw new Error('resolvePortableSelfTestSurfaceRoot requires one non-empty surface leaf.');
  }

  return path.join(resolvePortableSelfTestSurfaceBaseRoot(), leafName, ...segments);
}

module.exports = {
  resolvePortableSelfTestSurfaceBaseRoot,
  resolvePortableSelfTestSurfaceRoot,
  selfTestSurfaceRootEnvKey
};
