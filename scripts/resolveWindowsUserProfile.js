'use strict';

const { spawnSync } = require('node:child_process');

let cachedWslResolution = null;

function readNonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function describeSpawnFailure(result) {
  if (result?.error) {
    return result.error.message;
  }

  const stderr = String(result?.stderr ?? '').trim();
  if (stderr) {
    return stderr;
  }

  return result?.status === 0 ? 'empty output' : `exit status ${result?.status ?? 'unknown'}`;
}

function resolveWindowsUserProfileFromWsl(spawnSyncImpl) {
  const windowsProfile = spawnSyncImpl('powershell.exe', ['-NoProfile', '-Command', '$env:USERPROFILE'], {
    encoding: 'utf8',
    shell: false
  });
  const windowsProfilePath = String(windowsProfile?.stdout ?? '').trim();
  if (windowsProfile?.error || windowsProfile?.status !== 0 || !windowsProfilePath) {
    return {
      profilePath: null,
      failure: `powershell.exe could not report $env:USERPROFILE (${describeSpawnFailure(windowsProfile)})`
    };
  }

  const wslProfile = spawnSyncImpl('wslpath', ['-u', windowsProfilePath], {
    encoding: 'utf8',
    shell: false
  });
  const wslProfilePath = String(wslProfile?.stdout ?? '').trim();
  if (wslProfile?.error || wslProfile?.status !== 0 || !wslProfilePath) {
    return {
      profilePath: null,
      failure: `wslpath -u could not translate ${windowsProfilePath} (${describeSpawnFailure(wslProfile)})`
    };
  }

  return { profilePath: wslProfilePath, failure: null };
}

/**
 * Resolve the current Windows user's profile directory, at run time, as a path on the host
 * running mprr. No user name or mount point is baked in.
 *
 *   - On Windows: %USERPROFILE%.
 *   - Elsewhere (WSL): `powershell.exe -NoProfile -Command $env:USERPROFILE`, translated with
 *     `wslpath -u`. The result is cached for the process unless spawnSyncImpl is injected.
 *
 * Returns { profilePath, failure }. On a host without a Windows user (for example plain
 * Linux, where powershell.exe is missing) profilePath is null and failure says why, so a
 * caller that needs the profile can fail closed with that reason.
 */
function resolveWindowsUserProfile(options = {}) {
  const platform = options.platform ?? process.platform;
  if (platform === 'win32') {
    const profilePath = readNonEmpty((options.env ?? process.env).USERPROFILE);
    return profilePath
      ? { profilePath, failure: null }
      : { profilePath: null, failure: 'USERPROFILE is not set' };
  }

  if (options.spawnSyncImpl) {
    return resolveWindowsUserProfileFromWsl(options.spawnSyncImpl);
  }

  cachedWslResolution = cachedWslResolution ?? resolveWindowsUserProfileFromWsl(spawnSync);
  return cachedWslResolution;
}

module.exports = {
  resolveWindowsUserProfile
};
