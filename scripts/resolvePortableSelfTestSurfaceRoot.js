'use strict';

const os = require('node:os');
const path = require('node:path');

/**
 * Resolve a portable default output root for review-capture self-test surfaces.
 *
 * Several self-test scripts bake a WSL-style POSIX-absolute default root such as
 * "/mnt/e/MPRR/review-capture-self-test-surface/<leaf>". On a platform where a
 * leading "/" is not a usable absolute root (win32 resolves it drive-relative,
 * e.g. C:\mnt\e\...), a no-argument run would silently litter the current drive.
 * This derives a portable per-OS default while preserving the baked value on
 * Linux/WSL for back-compatibility.
 *
 * Resolution order:
 *   1. MPRR_SELF_TEST_SURFACE_ROOT environment override (baked leaf appended).
 *   2. An os.tmpdir()-based scratch root when the baked POSIX-absolute root is
 *      not usable on the current platform (win32).
 *   3. The baked root unchanged (Linux/WSL back-compatibility).
 */
function resolvePortableSelfTestSurfaceRoot(bakedRoot) {
  const leaf = bakedRoot.split('/').filter(Boolean).pop();

  const override = process.env.MPRR_SELF_TEST_SURFACE_ROOT;
  if (typeof override === 'string' && override.trim().length > 0) {
    return path.join(override.trim(), leaf);
  }

  if (process.platform === 'win32' && bakedRoot.startsWith('/')) {
    return path.join(os.tmpdir(), 'mprr-self-test-surface', leaf);
  }

  return bakedRoot;
}

module.exports = { resolvePortableSelfTestSurfaceRoot };
