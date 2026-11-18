'use strict';

const path = require('node:path');

const {
  resolvePortableSelfTestSurfaceBaseRoot,
  selfTestSurfaceRootEnvKey
} = require('./resolvePortableSelfTestSurfaceRoot.js');
const {
  resolveViHistorySuiteRoot,
  resolveViHistorySuiteWindowsRoot,
  viHistorySuiteRootEnvKey,
  viHistorySuiteWindowsRootEnvKey
} = require('./resolvePortableViHistorySuiteRoot.js');
const {
  guestPasswordFileEnvKey,
  resolveGuestPasswordFile
} = require('./resolvePortableGuestPasswordFile.js');

const placeholderResolvers = {
  [selfTestSurfaceRootEnvKey]: { resolve: resolvePortableSelfTestSurfaceBaseRoot, pathApi: path },
  [viHistorySuiteRootEnvKey]: { resolve: () => resolveViHistorySuiteRoot(), pathApi: path },
  [viHistorySuiteWindowsRootEnvKey]: {
    resolve: () => resolveViHistorySuiteWindowsRoot(),
    pathApi: path.win32
  },
  [guestPasswordFileEnvKey]: { resolve: () => resolveGuestPasswordFile(), pathApi: path }
};

/**
 * Expand one leading portable root placeholder in a profile path value.
 *
 * Profiles name a root as "${MPRR_SELF_TEST_SURFACE_ROOT}", "${MPRR_VHS_ROOT}" or
 * "${MPRR_VHS_WINDOWS_ROOT}", optionally followed by "/"-separated segments. Each
 * placeholder resolves to its environment override or its temp-based default (see
 * resolvePortableSelfTestSurfaceRoot.js and resolvePortableViHistorySuiteRoot.js).
 * "${MPRR_GUEST_PASSWORD_FILE}" names the guest password file itself: its environment
 * override, else the file under the current Windows user's profile (see
 * resolvePortableGuestPasswordFile.js).
 *
 * A value without "${" is returned unchanged. An unknown or embedded placeholder throws.
 * A placeholder that cannot be derived on this host (MPRR_VHS_WINDOWS_ROOT without a Windows
 * form, MPRR_GUEST_PASSWORD_FILE without a Windows user profile) expands to null so the
 * caller's own validation fails closed.
 */
function expandPortableRootPlaceholder(value, label) {
  if (typeof value !== 'string' || !value.includes('${')) {
    return value;
  }

  const match = /^\$\{([A-Z0-9_]+)\}(?:[\\/](.*))?$/.exec(value.trim());
  const resolver = match ? placeholderResolvers[match[1]] : undefined;
  if (!resolver || (match[2] ?? '').includes('${')) {
    throw new Error(
      `${label} uses an unsupported root placeholder: ${value}. Supported leading placeholders: ${Object.keys(
        placeholderResolvers
      )
        .map((key) => `\${${key}}`)
        .join(', ')}.`
    );
  }

  const root = resolver.resolve();
  if (!root) {
    return null;
  }

  const segments = (match[2] ?? '').split(/[\\/]/).filter(Boolean);
  return resolver.pathApi.join(root, ...segments);
}

module.exports = {
  expandPortableRootPlaceholder
};
