import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'captureWindowsPrimaryMonitorReferenceScreenshot.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    json: boolean;
    outputPath: string | null;
    receiptPath: string | null;
    screenBoundsJson: string | null;
  };
  captureWindowsPrimaryMonitorReferenceScreenshot: (
    options: {
      outputPath: string;
      receiptPath?: string;
      screenBoundsJson?: string;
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

describe('captureWindowsPrimaryMonitorReferenceScreenshot', () => {
  it('parses output and receipt arguments', () => {
    const parsed = script.parseArgs([
      '--output-path',
      '/tmp/example.png',
      '--receipt-path',
      '/tmp/example.json',
      '--screen-bounds-json',
      '{"x":1280,"y":0,"width":1280,"height":800}',
      '--json'
    ]);

    expect(parsed.outputPath).toBe('/tmp/example.png');
    expect(parsed.receiptPath).toBe('/tmp/example.json');
    expect(parsed.screenBoundsJson).toBe('{"x":1280,"y":0,"width":1280,"height":800}');
    expect(parsed.json).toBe(true);
  });

  it('captures through wslpath plus powershell and returns linux-path receipts', () => {
    const calls: Array<{ command: string; args: string[] }> = [];
    const payload = script.captureWindowsPrimaryMonitorReferenceScreenshot(
      {
        outputPath: '/tmp/example.png',
        receiptPath: '/tmp/example.json',
        screenBoundsJson: '{"x":1280,"y":0,"width":1280,"height":800}'
      },
      {
        spawnImpl: (command, args) => {
          calls.push({ command, args });
          if (command === 'wslpath') {
            return {
              status: 0,
              stdout:
                args[1]?.endsWith('captureWindowsPrimaryMonitorReferenceScreenshot.ps1')
                  ? 'C:\\Repo\\captureWindowsPrimaryMonitorReferenceScreenshot.ps1\n'
                  : args[1] === '/tmp/example.png'
                  ? 'C:\\Temp\\example.png\n'
                  : 'C:\\Temp\\example.json\n',
              stderr: ''
            };
          }

          return {
            status: 0,
            stdout: JSON.stringify({
              schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
              capturedAtUtc: '2026-04-10T06:00:00.000Z',
              outputPath: 'C:\\Temp\\example.png',
              sha256: 'c'.repeat(64),
              screenBounds: { x: 1280, y: 0, width: 1280, height: 800 },
              authority: 'independent-host-screenshot-explicit-monitor-bounds'
            }),
            stderr: ''
          };
        }
      }
    ) as {
      outputPath: string;
      receiptPath: string;
      windowsOutputPath: string;
      windowsReceiptPath: string;
      sha256: string;
    };

    expect(calls[0]).toEqual({
      command: 'wslpath',
      args: ['-w', expect.stringContaining('captureWindowsPrimaryMonitorReferenceScreenshot.ps1')]
    });
    expect(calls[1]).toEqual({
      command: 'wslpath',
      args: ['-w', '/tmp/example.png']
    });
    expect(calls[2]).toEqual({
      command: 'wslpath',
      args: ['-w', '/tmp/example.json']
    });
    expect(calls[3]?.command).toBe('powershell.exe');
    expect(calls[3]?.args).toContain('-ExecutionPolicy');
    expect(calls[3]?.args).toContain('Bypass');
    expect(calls[3]?.args).toEqual(
      expect.arrayContaining(['-ScreenBoundsJson', '{"x":1280,"y":0,"width":1280,"height":800}'])
    );
    expect(payload.outputPath).toBe('/tmp/example.png');
    expect(payload.receiptPath).toBe('/tmp/example.json');
    expect(payload.windowsOutputPath).toBe('C:\\Temp\\example.png');
    expect(payload.windowsReceiptPath).toBe('C:\\Temp\\example.json');
    expect(payload.screenBoundsJson).toBe('{"x":1280,"y":0,"width":1280,"height":800}');
    expect(payload.sha256).toBe('c'.repeat(64));
  });
});
