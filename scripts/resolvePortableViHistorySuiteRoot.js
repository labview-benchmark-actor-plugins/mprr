'use strict';

const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const viHistorySuiteRootEnvKey = 'MPRR_VHS_ROOT';
const viHistorySuiteWindowsRootEnvKey = 'MPRR_VHS_WINDOWS_ROOT';
const viHistorySuiteTempDirectoryName = 'vi-history-suite';

function readNonEmptyEnv(env, key) {
  const value = env[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function isWindowsDrivePath(value) {
  return /^[A-Za-z]:(?:[\\/]|$)/.test(String(value));
}

function isSameWindowsPath(left, right) {
  const normalize = (value) => path.win32.normalize(String(value)).replace(/\\+$/, '').toLowerCase();
  return normalize(left) === normalize(right);
}

function isSamePosixPath(left, right) {
  const normalize = (value) => path.posix.normalize(String(value)).replace(/\/+$/, '');
  return Boolean(left) && Boolean(right) && normalize(left) === normalize(right);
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
 * Translate one Windows path to its WSL form: <D>:\x becomes /mnt/<d>/x, and any other
 * path goes through `wslpath -u`. Returns null when neither works.
 */
function deriveWslPathFromWindowsPath(windowsPath, spawnSyncImpl = spawnSync) {
  const match = /^([A-Za-z]):(?:[\\/](.*))?$/.exec(String(windowsPath));
  if (match) {
    const tail = (match[2] ?? '').split(/[\\/]/).filter(Boolean).join('/');
    return `/mnt/${match[1].toLowerCase()}${tail ? `/${tail}` : ''}`;
  }

  const result = spawnSyncImpl('wslpath', ['-u', String(windowsPath)], { encoding: 'utf8', shell: false });
  const translated = String(result?.stdout ?? '').trim();
  return !result?.error && result?.status === 0 && translated ? translated : null;
}

/**
 * Resolve the VI History Suite root once, so the WSL readers and the Windows writers agree.
 *
 * The host root is the single source of truth:
 *   1. MPRR_VHS_ROOT when set.
 *   2. Else the host form of MPRR_VHS_WINDOWS_ROOT (/mnt/<d>/x from <D>:\x, or wslpath -u).
 *   3. Else os.tmpdir()/vi-history-suite.
 * The Windows root is the Windows form of that same root, or null when it has none.
 * When both variables are set they must name the same directory; otherwise this throws.
 */
function resolveViHistorySuiteRoots(options = {}) {
  const env = options.env ?? process.env;
  const onWindowsHost = (options.platform ?? process.platform) === 'win32';
  const spawnSyncImpl = options.spawnSyncImpl ?? spawnSync;
  const hostRootEnv = readNonEmptyEnv(env, viHistorySuiteRootEnvKey);
  const windowsRootEnv = readNonEmptyEnv(env, viHistorySuiteWindowsRootEnvKey);

  let root = hostRootEnv;
  if (windowsRootEnv) {
    const hostFormOfWindowsRoot = onWindowsHost
      ? windowsRootEnv
      : deriveWslPathFromWindowsPath(windowsRootEnv, spawnSyncImpl);
    if (!hostFormOfWindowsRoot) {
      throw new Error(
        `${viHistorySuiteWindowsRootEnvKey} (${windowsRootEnv}) has no WSL form. ` +
          `Set ${viHistorySuiteRootEnvKey} alone to a /mnt/<drive>/... path instead.`
      );
    }
    if (hostRootEnv) {
      const agrees = onWindowsHost
        ? isSameWindowsPath(hostRootEnv, windowsRootEnv)
        : isSamePosixPath(hostRootEnv, hostFormOfWindowsRoot);
      if (!agrees) {
        throw new Error(
          `${viHistorySuiteRootEnvKey} (${hostRootEnv}) and ${viHistorySuiteWindowsRootEnvKey} ` +
            `(${windowsRootEnv}) name different directories. Set only ${viHistorySuiteRootEnvKey}; ` +
            'mprr derives the Windows form from it.'
        );
      }
    }
    root = root ?? hostFormOfWindowsRoot;
  }

  root = root ?? path.join(os.tmpdir(), viHistorySuiteTempDirectoryName);
  let windowsRoot = null;
  if (windowsRootEnv) {
    windowsRoot = path.win32.normalize(windowsRootEnv);
  } else if (isWindowsDrivePath(root)) {
    windowsRoot = path.win32.normalize(root);
  } else {
    windowsRoot = deriveWindowsPathFromWslMountPath(root);
  }

  return { root, windowsRoot };
}

/**
 * Resolve the VI History Suite artifact root (or a path beneath it) on the host running mprr.
 * No drive letter or mount point is baked in; see resolveViHistorySuiteRoots.
 */
function resolveViHistorySuiteRoot(...segments) {
  return path.join(resolveViHistorySuiteRoots().root, ...segments);
}

/**
 * Resolve the Windows form of the same VI History Suite root (or a path beneath it).
 * Returns null when the root has no Windows form, so a caller that needs it can fail closed.
 */
function resolveViHistorySuiteWindowsRoot(...segments) {
  const { windowsRoot } = resolveViHistorySuiteRoots();
  return windowsRoot ? path.win32.join(windowsRoot, ...segments) : null;
}

/**
 * Like resolveViHistorySuiteWindowsRoot, but throws when the root has no Windows form.
 */
function requireViHistorySuiteWindowsRoot(...segments) {
  const windowsRoot = resolveViHistorySuiteWindowsRoot(...segments);
  if (!windowsRoot) {
    throw new Error(
      `The VI History Suite root ${resolveViHistorySuiteRoot()} has no Windows form. ` +
        `Set ${viHistorySuiteRootEnvKey} to a /mnt/<drive>/... path; mprr derives the Windows form from it.`
    );
  }

  return windowsRoot;
}

module.exports = {
  deriveWindowsPathFromWslMountPath,
  deriveWslPathFromWindowsPath,
  requireViHistorySuiteWindowsRoot,
  resolveViHistorySuiteRoot,
  resolveViHistorySuiteRoots,
  resolveViHistorySuiteWindowsRoot,
  viHistorySuiteRootEnvKey,
  viHistorySuiteWindowsRootEnvKey
};
