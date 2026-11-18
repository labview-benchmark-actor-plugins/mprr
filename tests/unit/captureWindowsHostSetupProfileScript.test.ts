import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'captureWindowsHostSetupProfile.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    outputPath: string | null;
    pathRolesJson: string | null;
  };
  normalizePathRoles: (
    roles: Record<string, string>,
    translateImpl: (value: string) => string
  ) => Record<string, string>;
  captureWindowsHostSetupProfile: (
    options: {
      outputPath: string;
      pathRoles?: Record<string, string>;
    },
    deps?: {
      spawnImpl?: (
        command: string,
        args: string[],
        options: Record<string, unknown>
      ) => { status?: number | null; stdout?: string; stderr?: string };
    }
  ) => Record<string, unknown>;
};

describe('captureWindowsHostSetupProfile', () => {
  it('parses output and path-role arguments', () => {
    const parsed = script.parseArgs([
      '--output-path',
      '/tmp/setup-profile.json',
      '--path-roles-json',
      '{"artifactRoot":"/mnt/d/VI History Suite"}',
      '--json'
    ]);

    expect(parsed.outputPath).toBe('/tmp/setup-profile.json');
    expect(parsed.pathRolesJson).toBe('{"artifactRoot":"/mnt/d/VI History Suite"}');
    expect(parsed.json).toBe(true);
  });

  it('normalizes linux path roles into windows paths', () => {
    const normalized = script.normalizePathRoles(
      {
        artifactRoot: '/mnt/d/VI History Suite/output',
        systemRoot: 'C:\\Windows'
      },
      (candidate) =>
        candidate === '/mnt/d/VI History Suite/output'
          ? 'D:\\VI History Suite\\output'
          : 'ignored'
    );

    expect(normalized).toEqual({
      artifactRoot: 'D:\\VI History Suite\\output',
      systemRoot: 'C:\\Windows'
    });
  });

  it('captures through wslpath plus powershell and returns one enriched setup profile', () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const payload = script.captureWindowsHostSetupProfile(
      {
        outputPath: '/tmp/setup-profile.json',
        pathRoles: {
          artifactRoot: '/mnt/d/VI History Suite/output'
        }
      },
      {
        spawnImpl: (command, args) => {
          calls.push({ command, args });
          if (command === 'wslpath') {
            return {
              status: 0,
              stdout:
                args[1]?.endsWith('captureWindowsHostSetupProfile.ps1')
                  ? 'C:\\Repo\\captureWindowsHostSetupProfile.ps1\n'
                  : args[1] === '/tmp/setup-profile.json'
                    ? 'C:\\Temp\\setup-profile.json\n'
                    : 'D:\\VI History Suite\\output\n',
              stderr: ''
            };
          }

          return {
            status: 0,
            stdout: JSON.stringify({
              schemaVersion: 'review-capture-setup-profile-v1',
              capturedAtUtc: '2026-04-10T09:00:00.000Z',
              hostPlatform: 'windows-host-with-wsl-controller',
              computerSystem: {
                name: 'LAPTOP',
                manufacturer: 'Test',
                model: 'Fixture'
              },
              storageVolumes: [
                {
                  driveLetter: 'E',
                  roles: ['artifactRoot'],
                  mediaType: 'SSD'
                }
              ]
            }),
            stderr: ''
          };
        }
      }
    ) as {
      outputPath: string;
      windowsOutputPath: string;
      hostPlatform: string;
      controllerRuntime: { platform: string };
      storageVolumes: Array<{ driveLetter: string; roles: string[]; mediaType: string }>;
    };

    expect(calls[0]).toEqual({
      command: 'wslpath',
      args: ['-w', expect.stringContaining('captureWindowsHostSetupProfile.ps1')]
    });
    expect(calls[1]).toEqual({
      command: 'wslpath',
      args: ['-w', '/tmp/setup-profile.json']
    });
    expect(calls[2]).toEqual({
      command: 'wslpath',
      args: ['-w', '/mnt/d/VI History Suite/output']
    });
    expect(calls[3]?.command).toBe('powershell.exe');
    expect(calls[3]?.args).toContain('-ExecutionPolicy');
    expect(calls[3]?.args).toContain('Bypass');
    expect(calls[3]?.args).toContain('-PathRolesJson');
    expect(payload.outputPath).toBe('/tmp/setup-profile.json');
    expect(payload.windowsOutputPath).toBe('C:\\Temp\\setup-profile.json');
    expect(payload.hostPlatform).toBe('windows-host-with-wsl-controller');
    expect(payload.controllerRuntime.platform).toBe(process.platform);
    expect(payload.storageVolumes[0]).toEqual({
      driveLetter: 'E',
      roles: ['artifactRoot'],
      mediaType: 'SSD'
    });
  });
});
