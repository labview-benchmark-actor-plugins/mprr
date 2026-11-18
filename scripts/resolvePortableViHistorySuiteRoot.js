'use strict';

const os = require('node:os');
const path = require('node:path');

const viHistorySuiteRootEnvKey = 'MPRR_VHS_ROOT';
const viHistorySuiteWindowsRootEnvKey = 'MPRR_VHS_WINDOWS_ROOT';
const viHistorySuiteTempDirectoryName = 'vi-history-suite';

function readNonEmptyEnv(key) {
  const value = process.env[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

/**
 * Resolve the VI History Suite artifact root (or a path beneath it) on the host running mprr.
 *
 * Resolution order, on every platform:
 *   1. MPRR_VHS_ROOT environment override.
 *   2. os.tmpdir()/vi-history-suite.
 *
 * No drive letter or mount point is baked in.
 */
function resolveViHistorySuiteRoot(...segments) {
  const root =
    readNonEmptyEnv(viHistorySuiteRootEnvKey) ??
    path.join(os.tmpdir(), viHistorySuiteTempDirectoryName);
  return path.join(root, ...segments);
}

/**
 * Translate one WSL drive mount path (/mnt/<d>/x) to its Windows drive path (<D>:\x).
 * Returns null for any other path.
 */
function deriveWindowsPathFromWslMountPath(linuxPath) {
  const match = /^\/mnt\/([A-Za-z])(?:\/(.*))?$/.exec(String(linuxPath));
  if (!match) {
    return null;
  }

  const tail = (match[2] ?? '').split('/').filter(Boolean).join('\\');
  return `${match[1].toUpperCase()}:\\${tail}`;
}

/**
 * Resolve the Windows-side VI History Suite artifact root (or a path beneath it).
 *
 * Resolution order:
 *   1. MPRR_VHS_WINDOWS_ROOT environment override.
 *   2. The resolved VI History Suite root when it is already a Windows drive path.
 *   3. The resolved VI History Suite root translated from /mnt/<d>/x to <D>:\x.
 *
 * Returns null when no Windows-side root can be derived, so a caller that needs
 * it can fail closed.
 */
function resolveViHistorySuiteWindowsRoot(...segments) {
  let root = readNonEmptyEnv(viHistorySuiteWindowsRootEnvKey);
  if (!root) {
    const hostRoot = resolveViHistorySuiteRoot();
    root = /^[A-Za-z]:[\\/]/.test(hostRoot) ? hostRoot : deriveWindowsPathFromWslMountPath(hostRoot);
  }

  return root ? path.win32.join(root, ...segments) : null;
}

/**
 * Like resolveViHistorySuiteWindowsRoot, but throws when no Windows-side root can be derived.
 */
function requireViHistorySuiteWindowsRoot(...segments) {
  const root = resolveViHistorySuiteWindowsRoot(...segments);
  if (!root) {
    throw new Error(
      `The Windows-side VI History Suite root cannot be derived from ${resolveViHistorySuiteRoot()}. ` +
        `Set ${viHistorySuiteWindowsRootEnvKey}, or set ${viHistorySuiteRootEnvKey} to a /mnt/<drive>/... path.`
    );
  }

  return root;
}

module.exports = {
  deriveWindowsPathFromWslMountPath,
  requireViHistorySuiteWindowsRoot,
  resolveViHistorySuiteRoot,
  resolveViHistorySuiteWindowsRoot,
  viHistorySuiteRootEnvKey,
  viHistorySuiteWindowsRootEnvKey
};
