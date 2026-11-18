import { spawnSync } from 'node:child_process';

/**
 * Resolve the current Windows account's temp directory as a WSL path, at run time.
 *
 * Throws on a host without WSL (no powershell.exe or wslpath), so a test that needs a
 * real Windows-visible directory keeps failing there instead of guessing a profile.
 */
export function resolveWslWindowsTempDirectory(): string {
  const windowsTemp = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-Command', '[IO.Path]::GetTempPath()'],
    { encoding: 'utf8', shell: false }
  );
  const windowsTempPath = String(windowsTemp.stdout ?? '').trim();
  if (windowsTemp.error || windowsTemp.status !== 0 || !windowsTempPath) {
    throw new Error(
      `powershell.exe could not report the Windows temp directory: ${
        windowsTemp.error?.message ?? (String(windowsTemp.stderr ?? '').trim() || 'empty output')
      }`
    );
  }

  const wslTemp = spawnSync('wslpath', ['-u', windowsTempPath], { encoding: 'utf8', shell: false });
  const wslTempPath = String(wslTemp.stdout ?? '').trim();
  if (wslTemp.error || wslTemp.status !== 0 || !wslTempPath) {
    throw new Error(
      `wslpath -u could not translate ${windowsTempPath}: ${
        wslTemp.error?.message ?? (String(wslTemp.stderr ?? '').trim() || 'empty output')
      }`
    );
  }

  return wslTempPath;
}
