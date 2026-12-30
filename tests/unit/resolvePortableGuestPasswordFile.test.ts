import { afterEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { resolveWindowsUserProfile } = require('../../scripts/resolveWindowsUserProfile.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  requireGuestPasswordFile,
  resolveGuestPasswordFile
} = require('../../scripts/resolvePortableGuestPasswordFile.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { expandPortableRootPlaceholder } = require('../../scripts/expandPortableRootPlaceholder.js');

function wslHostSpawn(windowsProfile: string, wslProfile: string) {
  return vi.fn((command: string, args: string[]) => {
    if (command === 'powershell.exe') {
      expect(args).toEqual(['-NoProfile', '-Command', '$env:USERPROFILE']);
      return { status: 0, stdout: `${windowsProfile}\r\n`, stderr: '' };
    }
    if (command === 'wslpath') {
      expect(args).toEqual(['-u', windowsProfile]);
      return { status: 0, stdout: `${wslProfile}\n`, stderr: '' };
    }
    throw new Error(`unexpected command ${command}`);
  });
}

const missingPowershellSpawn = () => ({
  status: null,
  stdout: '',
  stderr: '',
  error: new Error('spawnSync powershell.exe ENOENT')
});

describe('resolveWindowsUserProfile', () => {
  it('derives the current Windows user profile under WSL through powershell.exe and wslpath -u', () => {
    const spawnSyncImpl = wslHostSpawn('C:\\Users\\runner', '/mnt/c/Users/runner');

    expect(resolveWindowsUserProfile({ platform: 'linux', spawnSyncImpl })).toEqual({
      profilePath: '/mnt/c/Users/runner',
      failure: null
    });
    expect(spawnSyncImpl).toHaveBeenCalledTimes(2);
  });

  it('uses USERPROFILE on Windows', () => {
    expect(
      resolveWindowsUserProfile({ platform: 'win32', env: { USERPROFILE: 'C:\\Users\\runner' } })
    ).toEqual({ profilePath: 'C:\\Users\\runner', failure: null });
  });

  it('reports why the profile cannot be derived without powershell.exe or wslpath', () => {
    expect(
      resolveWindowsUserProfile({ platform: 'linux', spawnSyncImpl: missingPowershellSpawn })
    ).toEqual({
      profilePath: null,
      failure: 'powershell.exe could not report $env:USERPROFILE (spawnSync powershell.exe ENOENT)'
    });

    const wslpathFails = vi.fn((command: string) =>
      command === 'powershell.exe'
        ? { status: 0, stdout: 'C:\\Users\\runner\r\n', stderr: '' }
        : { status: 1, stdout: '', stderr: 'wslpath: not a WSL host' }
    );
    expect(resolveWindowsUserProfile({ platform: 'linux', spawnSyncImpl: wslpathFails })).toEqual({
      profilePath: null,
      failure: 'wslpath -u could not translate C:\\Users\\runner (wslpath: not a WSL host)'
    });
  });
});

describe('resolvePortableGuestPasswordFile', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('prefers MPRR_GUEST_PASSWORD_FILE over the Windows user profile', () => {
    const resolveWindowsUserProfileImpl = vi.fn();

    expect(
      resolveGuestPasswordFile({
        env: { MPRR_GUEST_PASSWORD_FILE: '/srv/secrets/guest-password.txt' },
        resolveWindowsUserProfileImpl
      })
    ).toBe('/srv/secrets/guest-password.txt');
    expect(resolveWindowsUserProfileImpl).not.toHaveBeenCalled();
  });

  it('defaults to the governed file under the current Windows user profile', () => {
    expect(
      resolveGuestPasswordFile({
        env: {},
        platform: 'linux',
        spawnSyncImpl: wslHostSpawn('C:\\Users\\runner', '/mnt/c/Users/runner')
      })
    ).toBe('/mnt/c/Users/runner/.codex/.sandbox-secrets/vihs-linux-vm-rebuild-password.txt');
    expect(
      resolveGuestPasswordFile({ env: { USERPROFILE: 'C:\\Users\\runner' }, platform: 'win32' })
    ).toBe('C:\\Users\\runner\\.codex\\.sandbox-secrets\\vihs-linux-vm-rebuild-password.txt');
  });

  it('resolves to null without an override or a Windows user profile, and requireGuestPasswordFile fails closed', () => {
    const options = { env: {}, platform: 'linux', spawnSyncImpl: missingPowershellSpawn };

    expect(resolveGuestPasswordFile(options)).toBeNull();
    expect(() => requireGuestPasswordFile(null, options)).toThrow(
      'No guest password file: pass --guest-password-file or set MPRR_GUEST_PASSWORD_FILE. ' +
        "mprr could not derive it from the current Windows user's profile " +
        '(powershell.exe could not report $env:USERPROFILE (spawnSync powershell.exe ENOENT)).'
    );
    expect(requireGuestPasswordFile(' /srv/secrets/guest-password.txt ', options)).toBe(
      '/srv/secrets/guest-password.txt'
    );
  });

  it('expands the ${MPRR_GUEST_PASSWORD_FILE} profile placeholder to its environment override', () => {
    vi.stubEnv('MPRR_GUEST_PASSWORD_FILE', '/srv/secrets/guest-password.txt');

    expect(
      expandPortableRootPlaceholder('${MPRR_GUEST_PASSWORD_FILE}', 'defaults.guestPasswordFile')
    ).toBe('/srv/secrets/guest-password.txt');
  });
});
