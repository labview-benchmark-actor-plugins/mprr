'use strict';

const path = require('node:path');

const { resolveWindowsUserProfile } = require('./resolveWindowsUserProfile.js');

const guestPasswordFileEnvKey = 'MPRR_GUEST_PASSWORD_FILE';
const guestPasswordFileProfileSegments = [
  '.codex',
  '.sandbox-secrets',
  'vihs-linux-vm-rebuild-password.txt'
];

function readNonEmptyEnv(env, key) {
  const value = env[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Resolve the governed guest password file on the host running mprr:
 *   1. MPRR_GUEST_PASSWORD_FILE when set.
 *   2. Else .codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt under the current
 *      Windows user's profile, derived at run time (see resolveWindowsUserProfile.js).
 *   3. Else null, so a caller that needs it fails closed through requireGuestPasswordFile.
 * No user name or mount point is baked in.
 */
function resolveGuestPasswordFile(options = {}) {
  const override = readNonEmptyEnv(options.env ?? process.env, guestPasswordFileEnvKey);
  if (override) {
    return override;
  }

  const resolveWindowsUserProfileImpl =
    options.resolveWindowsUserProfileImpl ?? resolveWindowsUserProfile;
  const { profilePath } = resolveWindowsUserProfileImpl(options);
  if (!profilePath) {
    return null;
  }

  const pathApi = (options.platform ?? process.platform) === 'win32' ? path.win32 : path.posix;
  return pathApi.join(profilePath, ...guestPasswordFileProfileSegments);
}

/**
 * Return `value` when it names a guest password file; otherwise throw one fail-closed error
 * that says how to supply it and why mprr could not derive it.
 */
function requireGuestPasswordFile(value, options = {}) {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }

  const resolveWindowsUserProfileImpl =
    options.resolveWindowsUserProfileImpl ?? resolveWindowsUserProfile;
  const { failure } = resolveWindowsUserProfileImpl(options);
  throw new Error(
    `No guest password file: pass --guest-password-file or set ${guestPasswordFileEnvKey}. ` +
      `mprr could not derive it from the current Windows user's profile` +
      `${failure ? ` (${failure})` : ''}.`
  );
}

module.exports = {
  guestPasswordFileEnvKey,
  guestPasswordFileProfileSegments,
  requireGuestPasswordFile,
  resolveGuestPasswordFile
};
