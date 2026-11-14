import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runSyntheticVmReplayProof } = require('../../scripts/runSyntheticVmReplayProof.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runWindowsHostPrimaryMonitorReplayPlan } = require('../../scripts/runWindowsHostPrimaryMonitorReplayPlan.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runWindowsHostPrimaryMonitorReplayActuator
} = require('../../scripts/runWindowsHostPrimaryMonitorReplayActuator.js');

const writerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-writer',
  'ReviewCaptureTransportWriter.csproj'
);

function runWriterFixture(outputDirectory: string, args: string[]) {
  const result = spawnSync('dotnet', ['run', '--project', writerProject, '--', '--output-dir', outputDirectory, ...args], {
    cwd: outputDirectory,
    encoding: 'utf8',
    shell: false
  });

  expect(result.status, result.stderr || result.stdout).toBe(0);
  return JSON.parse(result.stdout);
}

function readActionLedger(filePath: string) {
  return fs
    .readFileSync(filePath, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function createPlanFixture(
  planOptions: Record<string, unknown> = {},
  deps: Record<string, unknown> = {}
) {
  const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-fixture-'));
  const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-proof-'));
  const planDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-plan-'));
  runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

  const proofReceipt = runSyntheticVmReplayProof({
    fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
    outputDir: proofDirectory,
    vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: 'fixture-vm'
  });

  return runWindowsHostPrimaryMonitorReplayPlan({
    syntheticProofReceiptPath: proofReceipt.files.receiptPath,
    outputDir: planDirectory,
    primaryMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}',
    ...planOptions
  }, deps);
}

describe('runWindowsHostPrimaryMonitorReplayActuator script', () => {
  it('parses the governed actuator arguments and resolves one output root', () => {
    const parsed = parseArgs([
      '--plan-receipt',
      '/tmp/plan/receipt.json',
      '--output-dir',
      '/tmp/actuator',
      '--mode',
      'execute',
      '--countdown-seconds',
      '5',
      '--stop-file',
      '/tmp/stop.flag',
      '--json'
    ]);

    const options = resolveEffectiveOptions(
      parsed,
      {
        sourceVmName: 'fixture-vm',
        delivery: {
          primaryMonitorBounds: {
            x: 0,
            y: 0,
            width: 1280,
            height: 800
          }
        }
      },
      {
        now: new Date('2026-04-10T22:30:00.000Z')
      }
    );

    expect(options.planReceiptPath).toBe('/tmp/plan/receipt.json');
    expect(options.outputDir).toBe('/tmp/actuator');
    expect(options.mode).toBe('execute');
    expect(options.countdownSeconds).toBe(5);
    expect(options.stopFilePath).toBe('/tmp/stop.flag');
  });

  it('validates one retained Windows host replay plan in dry-run mode without injecting input', { timeout: 20000 }, () => {
    const planReceipt = createPlanFixture();
    const actuatorOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-dry-run-'));

    const receipt = runWindowsHostPrimaryMonitorReplayActuator({
      planReceiptPath: planReceipt.files.receiptPath,
      outputDir: actuatorOutputDirectory,
      mode: 'dry-run'
    });

    expect(receipt).toMatchObject({
      schemaVersion: 'windows-host-primary-monitor-replay-actuator-v1',
      mode: 'dry-run',
      plannedActionCount: 8,
      processedActionCount: 8,
      remainingActionCount: 0,
      delivery: {
        targetController: 'windows-host-primary-monitor-actuator-dry-run',
        targetSurfaceId: 'windows-host-primary-monitor',
        replayCoordinateSpace: 'source-primary-monitor',
        actualInputInjected: false
      },
      safetyGate: {
        mode: 'dry-run-only',
        actualInputInjected: false,
        primaryMonitorOnly: true
      },
      execution: {
        outcome: 'dry-run',
        executedActuationCount: 0,
        markerOnlyActionCount: 5
      }
    });

    const dispatchEntries = readActionLedger(receipt.files.dispatchLedgerPath);
    expect(dispatchEntries[0]).toMatchObject({
      actionKind: 'pointer-move',
      dispatchKind: 'host-pointer-move',
      executed: false
    });
    expect(dispatchEntries[2]).toMatchObject({
      actionKind: 'keyboard-input',
      dispatchKind: 'host-keyboard-input',
      executed: false
    });
  });

  it('executes one retained plan through governed countdown, stop-file, and safety-screenshot gates', { timeout: 20000 }, () => {
    const planReceipt = createPlanFixture();
    const actuatorOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-execute-'));
    const stopFilePath = path.join(actuatorOutputDirectory, 'stop.flag');
    const screenshotCalls: string[] = [];
    const powershellCalls: Array<{ command: string; args: string[] }> = [];

    const receipt = runWindowsHostPrimaryMonitorReplayActuator(
      {
        planReceiptPath: planReceipt.files.receiptPath,
        outputDir: actuatorOutputDirectory,
        mode: 'execute',
        countdownSeconds: 3,
        stopFilePath
      },
      {
        existsSyncImpl: (filePath: string) => fs.existsSync(filePath),
        sleepImpl: () => undefined,
        translateLinuxPathToWindowsImpl: () => 'C:\\Repo\\invokeWindowsHostPrimaryMonitorReplayAction.ps1',
        captureWindowsPrimaryMonitorReferenceScreenshotImpl: ({ outputPath, receiptPath }: { outputPath: string; receiptPath: string }) => {
          screenshotCalls.push(outputPath);
          return {
            schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
            outputPath,
            receiptPath,
            sha256: 'd'.repeat(64),
            screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
            authority: 'independent-host-screenshot-primary-monitor'
          };
        },
        spawnSyncImpl: (command: string, args: string[]) => {
          powershellCalls.push({ command, args });
          return {
            status: 0,
            stdout: JSON.stringify({
              schemaVersion: 'windows-host-primary-monitor-replay-action-result-v1',
              dispatchKind: args[args.indexOf('-DispatchKind') + 1],
              executed: true
            }),
            stderr: ''
          };
        }
      }
    );

    expect(receipt).toMatchObject({
      mode: 'execute',
      processedActionCount: 8,
      remainingActionCount: 0,
      delivery: {
        targetController: 'windows-host-primary-monitor-sendinput',
        actualInputInjected: true
      },
      safetyGate: {
        mode: 'countdown-stop-file-sendinput',
        countdownSeconds: 3,
        stopFilePath,
        stopFileObserved: false,
        actualInputInjected: true,
        preSafetyScreenshotReceiptPath: expect.stringContaining('pre-actuation-primary-monitor.png.json'),
        postSafetyScreenshotReceiptPath: expect.stringContaining('post-actuation-primary-monitor.png.json'),
        postSafetyScreenshotStatus: 'captured'
      },
      execution: {
        outcome: 'completed',
        executedActuationCount: 3,
        markerOnlyActionCount: 5
      }
    });

    expect(screenshotCalls).toHaveLength(2);
    expect(powershellCalls).toHaveLength(3);
    expect(powershellCalls[0]).toEqual({
      command: 'powershell.exe',
      args: expect.arrayContaining(['-DispatchKind', 'host-pointer-move', '-HostPrimaryMonitorX', '640', '-HostPrimaryMonitorY', '360'])
    });
    expect(powershellCalls[1]?.args).toEqual(
      expect.arrayContaining(['-DispatchKind', 'host-pointer-click', '-ButtonId', '2'])
    );
    expect(powershellCalls[2]?.args).toEqual(
      expect.arrayContaining(['-DispatchKind', 'host-keyboard-input', '-UnicodeScalar', '65'])
    );

    const dispatchEntries = readActionLedger(receipt.files.dispatchLedgerPath);
    expect(dispatchEntries[0]).toMatchObject({
      actionKind: 'pointer-move',
      executed: true
    });
    expect(dispatchEntries[3]).toMatchObject({
      actionKind: 'annotation-marker',
      executed: false
    });
  });

  it('executes one retained plan against one explicit non-primary target monitor and captures target-monitor safety evidence', { timeout: 20000 }, () => {
    const planReceipt = createPlanFixture(
      {
        sourceMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}',
        targetMonitorIndex: 1
      },
      {
        getWindowsDisplayTopologyImpl: () => [
          {
            monitorIndex: 0,
            deviceName: '\\\\.\\DISPLAY1',
            isPrimary: true,
            bounds: { x: 0, y: 0, width: 1280, height: 800 }
          },
          {
            monitorIndex: 1,
            deviceName: '\\\\.\\DISPLAY2',
            isPrimary: false,
            bounds: { x: 1280, y: 0, width: 1280, height: 800 }
          }
        ]
      }
    );
    const actuatorOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-targeted-'));
    const stopFilePath = path.join(actuatorOutputDirectory, 'stop.flag');
    const screenshotCalls: Array<{ outputPath: string; receiptPath: string; screenBoundsJson?: string }> = [];
    const powershellCalls: Array<{ command: string; args: string[] }> = [];

    const receipt = runWindowsHostPrimaryMonitorReplayActuator(
      {
        planReceiptPath: planReceipt.files.receiptPath,
        outputDir: actuatorOutputDirectory,
        mode: 'execute',
        countdownSeconds: 3,
        stopFilePath
      },
      {
        existsSyncImpl: (filePath: string) => fs.existsSync(filePath),
        sleepImpl: () => undefined,
        translateLinuxPathToWindowsImpl: () => 'C:\\Repo\\invokeWindowsHostPrimaryMonitorReplayAction.ps1',
        captureWindowsPrimaryMonitorReferenceScreenshotImpl: ({
          outputPath,
          receiptPath,
          screenBoundsJson
        }: {
          outputPath: string;
          receiptPath: string;
          screenBoundsJson?: string;
        }) => {
          screenshotCalls.push({ outputPath, receiptPath, screenBoundsJson });
          return {
            schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
            outputPath,
            receiptPath,
            sha256: 'f'.repeat(64),
            screenBounds: { x: 1280, y: 0, width: 1280, height: 800 },
            authority: 'independent-host-screenshot-explicit-monitor-bounds'
          };
        },
        spawnSyncImpl: (command: string, args: string[]) => {
          powershellCalls.push({ command, args });
          return {
            status: 0,
            stdout: JSON.stringify({
              schemaVersion: 'windows-host-primary-monitor-replay-action-result-v1',
              dispatchKind: args[args.indexOf('-DispatchKind') + 1],
              executed: true
            }),
            stderr: ''
          };
        }
      }
    );

    expect(receipt).toMatchObject({
      mode: 'execute',
      delivery: {
        targetController: 'windows-host-monitor-sendinput',
        targetSurfaceId: 'windows-host-monitor',
        targetMonitorBounds: {
          x: 1280,
          y: 0,
          width: 1280,
          height: 800
        },
        targetMonitorIndex: 1,
        targetMonitorIsPrimary: false,
        actualInputInjected: true
      },
      safetyGate: {
        mode: 'countdown-stop-file-sendinput',
        primaryMonitorOnly: false,
        singleMonitorTargetOnly: true,
        actualInputInjected: true,
        preSafetyScreenshotReceiptPath: expect.stringContaining('pre-actuation-monitor-1.png.json'),
        postSafetyScreenshotReceiptPath: expect.stringContaining('post-actuation-monitor-1.png.json')
      },
      execution: {
        outcome: 'completed',
        executedActuationCount: 3
      }
    });

    expect(screenshotCalls).toHaveLength(2);
    expect(screenshotCalls[0]?.screenBoundsJson).toBe('{"x":1280,"y":0,"width":1280,"height":800}');
    expect(powershellCalls).toHaveLength(3);
    expect(powershellCalls[0]).toEqual({
      command: 'powershell.exe',
      args: expect.arrayContaining(['-DispatchKind', 'host-pointer-move', '-HostPrimaryMonitorX', '1920', '-HostPrimaryMonitorY', '360'])
    });
  });

  it('stops before further actuation when the governed stop file appears mid-run', { timeout: 20000 }, () => {
    const planReceipt = createPlanFixture();
    const actuatorOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-stop-'));
    const stopFilePath = path.join(actuatorOutputDirectory, 'stop.flag');
    let stopChecks = 0;

    const receipt = runWindowsHostPrimaryMonitorReplayActuator(
      {
        planReceiptPath: planReceipt.files.receiptPath,
        outputDir: actuatorOutputDirectory,
        mode: 'execute',
        countdownSeconds: 3,
        stopFilePath
      },
      {
        existsSyncImpl: (filePath: string) => {
          if (filePath !== stopFilePath) {
            return fs.existsSync(filePath);
          }

          stopChecks += 1;
          return stopChecks >= 6;
        },
        sleepImpl: () => undefined,
        translateLinuxPathToWindowsImpl: () => 'C:\\Repo\\invokeWindowsHostPrimaryMonitorReplayAction.ps1',
        captureWindowsPrimaryMonitorReferenceScreenshotImpl: ({ outputPath, receiptPath }: { outputPath: string; receiptPath: string }) => ({
          schemaVersion: 'review-capture-authoritative-host-screenshot-v1',
          outputPath,
          receiptPath,
          sha256: 'e'.repeat(64),
          screenBounds: { x: 0, y: 0, width: 1280, height: 800 },
          authority: 'independent-host-screenshot-primary-monitor'
        }),
        spawnSyncImpl: () => ({
          status: 0,
          stdout: JSON.stringify({
            schemaVersion: 'windows-host-primary-monitor-replay-action-result-v1',
            dispatchKind: 'host-pointer-move',
            executed: true
          }),
          stderr: ''
        })
      }
    );

    expect(receipt).toMatchObject({
      mode: 'execute',
      processedActionCount: 1,
      remainingActionCount: 7,
      delivery: {
        actualInputInjected: true
      },
      safetyGate: {
        stopFileObserved: true,
        postSafetyScreenshotStatus: 'captured'
      },
      execution: {
        outcome: 'stopped-by-stop-file',
        executedActuationCount: 1
      }
    });
  });

  it('fails closed when the retained plan action ledger drifts after the plan receipt was written', { timeout: 20000 }, () => {
    const planReceipt = createPlanFixture();
    const actionLedgerPath = planReceipt.files.actionLedgerPath;
    const actions = readActionLedger(actionLedgerPath);
    actions[0].hostTargetMonitorX = 641;
    fs.writeFileSync(actionLedgerPath, `${actions.map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf8');

    expect(() =>
      runWindowsHostPrimaryMonitorReplayActuator({
        planReceiptPath: planReceipt.files.receiptPath,
        outputDir: fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-actuator-drift-')),
        mode: 'dry-run'
      })
    ).toThrow('action ledger digest mismatch');
  });
});
