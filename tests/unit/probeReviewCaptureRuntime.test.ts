import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'probeReviewCaptureRuntime.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  getUsage: () => string;
  parseArgs: (argv: string[]) => { helpRequested: boolean; json: boolean };
  probeReviewCaptureRuntime: (deps?: {
    env?: Record<string, string | undefined>;
    spawnImpl?: typeof vi.fn;
  }) => {
    linuxFfmpeg: { path: string; source: string };
    windowsFfmpeg: { path: string; source: string };
  };
  resolveLinuxFfmpeg: (
    env?: Record<string, string | undefined>,
    spawnImpl?: typeof vi.fn
  ) => { path: string; source: string };
  resolveWindowsFfmpeg: (
    env?: Record<string, string | undefined>,
    spawnImpl?: typeof vi.fn
  ) => { path: string; source: string };
};

describe('probeReviewCaptureRuntime', () => {
  it('parses the CLI contract', () => {
    expect(script.parseArgs(['--json'])).toEqual({
      helpRequested: false,
      json: true
    });
    expect(script.getUsage()).toContain('VIHS_WINDOWS_FFMPEG');
  });

  it('prefers environment overrides when they are present', () => {
    expect(
      script.resolveLinuxFfmpeg({
        VIHS_LINUX_FFMPEG: '/usr/bin/ffmpeg'
      })
    ).toEqual({
      path: '/usr/bin/ffmpeg',
      source: 'env'
    });

    expect(
      script.resolveWindowsFfmpeg({
        VIHS_WINDOWS_FFMPEG: 'C:\\tools\\ffmpeg\\bin\\ffmpeg.exe'
      })
    ).toEqual({
      path: 'C:\\tools\\ffmpeg\\bin\\ffmpeg.exe',
      source: 'env'
    });
  });

  it('falls back to PATH and winget package discovery', () => {
    const spawnImpl = vi.fn((command: string) => {
      if (command === 'bash') {
        return {
          status: 0,
          stdout: '/usr/bin/ffmpeg\n',
          stderr: ''
        };
      }

      if (command === 'where.exe') {
        return {
          status: 1,
          stdout: '',
          stderr: 'INFO: Could not find files'
        };
      }

      if (command === 'powershell.exe') {
        return {
          status: 0,
          stdout:
            'C:\\Users\\sveld\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1-essentials_build\\bin\\ffmpeg.exe\n',
          stderr: ''
        };
      }

      return {
        status: 1,
        stdout: '',
        stderr: 'unexpected command'
      };
    });

    expect(
      script.probeReviewCaptureRuntime({
        env: {},
        spawnImpl
      })
    ).toEqual({
      linuxFfmpeg: {
        path: '/usr/bin/ffmpeg',
        source: 'path'
      },
      windowsFfmpeg: {
        path:
          'C:\\Users\\sveld\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg.Essentials_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1-essentials_build\\bin\\ffmpeg.exe',
        source: 'winget-package'
      }
    });
  });
});
