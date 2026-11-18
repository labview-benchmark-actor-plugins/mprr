import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runSyntheticVmReplayProof } = require('../../scripts/runSyntheticVmReplayProof.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runHostGovernedReplayController
} = require('../../scripts/runHostGovernedReplayController.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  GovernedProfiles,
  resolveSharedFolderWindowsPath
} = require('../../scripts/runInstalledRuntimeVirtualBoxVmBootstrap.js');
// The governed shared folder follows the drive of the first existing basefolder candidate.
const expectedSharedFolderWindowsPath = resolveSharedFolderWindowsPath(
  GovernedProfiles['ubuntu-24.04-lts-desktop-amd64']
);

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

describe('runHostGovernedReplayController script', () => {
  it('parses the governed controller arguments and resolves one sink-scoped output root', () => {
    const parsed = parseArgs([
      '--synthetic-proof-receipt',
      '/tmp/proof/receipt.json',
      '--sink',
      'windows-host-primary-monitor-plan',
      '--output-dir',
      '/tmp/controller',
      '--primary-monitor-bounds-json',
      '{"x":0,"y":0,"width":1280,"height":800}',
      '--source-monitor-bounds-json',
      '{"x":0,"y":0,"width":1280,"height":800}',
      '--target-monitor-index',
      '1',
      '--mode',
      'execute',
      '--countdown-seconds',
      '5',
      '--stop-file',
      '/tmp/stop.flag',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-10T18:10:00.000Z')
    });

    expect(options.syntheticProofReceiptPath).toBe('/tmp/proof/receipt.json');
    expect(options.sink).toBe('windows-host-primary-monitor-plan');
    expect(options.outputDir).toBe('/tmp/controller');
    expect(options.primaryMonitorBoundsJson).toBe('{"x":0,"y":0,"width":1280,"height":800}');
    expect(options.sourceMonitorBoundsJson).toBe('{"x":0,"y":0,"width":1280,"height":800}');
    expect(options.targetMonitorIndex).toBe(1);
    expect(options.mode).toBe('execute');
    expect(options.countdownSeconds).toBe(5);
    expect(options.stopFilePath).toBe('/tmp/stop.flag');
  });

  it('dispatches one retained synthetic proof into the VirtualBox shared-folder bridge sink', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-vbox-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-vbox-proof-'));
    const controllerOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-vbox-out-'));
    const sharedFolderRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-vbox-shared-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    const controllerReceipt = runHostGovernedReplayController({
      syntheticProofReceiptPath: proofReceipt.files.receiptPath,
      sink: 'virtualbox-shared-folder-bridge',
      outputDir: controllerOutputDirectory,
      sharedFolderRoot
    });

    expect(controllerReceipt).toMatchObject({
      schemaVersion: 'host-governed-replay-controller-v1',
      controllerKind: 'host-governed-replay-controller',
      sinkId: 'virtualbox-shared-folder-bridge',
      actionCount: 8,
      source: {
        sourceVmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
        sourceVmName: 'fixture-vm'
      },
      delivery: {
        targetController: 'virtualbox-shared-folder-guest-adapter',
        replayCoordinateSpace: 'mapped-vm-client-primary',
        governedSharedFolderWindowsPath: expectedSharedFolderWindowsPath,
        sharedFolderInboxRelativePath: expect.stringContaining('mprr-replay-bridge/inbox/fixture-vm-')
      },
      sinkReceiptSchemaVersion: 'virtualbox-vm-replay-bridge-v1'
    });

    expect(fs.existsSync(controllerReceipt.files.receiptPath)).toBe(true);
    expect(fs.existsSync(String(controllerReceipt.files.sinkReceiptPath))).toBe(true);
  });

  it('dispatches one retained synthetic proof into the Windows host primary-monitor planning sink', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-win-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-win-proof-'));
    const controllerOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-win-out-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    const controllerReceipt = runHostGovernedReplayController({
      syntheticProofReceiptPath: proofReceipt.files.receiptPath,
      sink: 'windows-host-primary-monitor-plan',
      outputDir: controllerOutputDirectory,
      primaryMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}'
    });

    expect(controllerReceipt).toMatchObject({
      sinkId: 'windows-host-primary-monitor-plan',
      actionCount: 8,
      source: {
        sourceVmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
        sourceVmName: 'fixture-vm'
      },
      delivery: {
        targetController: 'windows-host-primary-monitor-dry-run',
        targetSurfaceId: 'windows-host-primary-monitor',
        replayCoordinateSpace: 'source-primary-monitor',
        primaryMonitorBounds: {
          x: 0,
          y: 0,
          width: 1280,
          height: 800
        },
        actualInputInjected: false
      },
      sinkReceiptSchemaVersion: 'windows-host-primary-monitor-replay-plan-receipt-v1'
    });

    const sinkReceipt = JSON.parse(fs.readFileSync(String(controllerReceipt.files.sinkReceiptPath), 'utf8'));
    expect(sinkReceipt.safetyGate).toEqual({
      mode: 'dry-run-only',
      actualInputInjected: false,
      primaryMonitorOnly: true,
      singleMonitorTargetOnly: true
    });
    const actions = readActionLedger(sinkReceipt.files.actionLedgerPath);
    expect(actions[0]).toMatchObject({
      actionKind: 'pointer-move',
      dispatchKind: 'host-pointer-move',
      hostPrimaryMonitorX: 640,
      hostPrimaryMonitorY: 360,
      replayCoordinateSpace: 'source-primary-monitor'
    });
    expect(actions[1]).toMatchObject({
      actionKind: 'pointer-click',
      dispatchKind: 'host-pointer-click',
      hostPrimaryMonitorX: 640,
      hostPrimaryMonitorY: 360
    });
  });

  it('dispatches one retained synthetic proof into one explicit non-primary Windows host monitor using governed source-to-target mapping', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-targeted-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-targeted-proof-'));
    const controllerOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-targeted-out-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    const controllerReceipt = runHostGovernedReplayController(
      {
        syntheticProofReceiptPath: proofReceipt.files.receiptPath,
        sink: 'windows-host-primary-monitor-plan',
        outputDir: controllerOutputDirectory,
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

    expect(controllerReceipt).toMatchObject({
      sinkId: 'windows-host-primary-monitor-plan',
      delivery: {
        targetController: 'windows-host-monitor-dry-run',
        targetSurfaceId: 'windows-host-monitor',
        sourceMonitorBounds: {
          x: 0,
          y: 0,
          width: 1280,
          height: 800
        },
        targetMonitorBounds: {
          x: 1280,
          y: 0,
          width: 1280,
          height: 800
        },
        targetMonitorIndex: 1,
        targetMonitorIsPrimary: false,
        actualInputInjected: false
      }
    });

    const sinkReceipt = JSON.parse(fs.readFileSync(String(controllerReceipt.files.sinkReceiptPath), 'utf8'));
    expect(sinkReceipt.safetyGate).toEqual({
      mode: 'dry-run-only',
      actualInputInjected: false,
      primaryMonitorOnly: false,
      singleMonitorTargetOnly: true
    });
    const actions = readActionLedger(sinkReceipt.files.actionLedgerPath);
    expect(actions[0]).toMatchObject({
      actionKind: 'pointer-move',
      dispatchKind: 'host-pointer-move',
      hostTargetMonitorX: 1920,
      hostTargetMonitorY: 360,
      replayCoordinateSpace: 'source-primary-monitor'
    });
    expect(actions[1]).toMatchObject({
      actionKind: 'pointer-click',
      dispatchKind: 'host-pointer-click',
      hostTargetMonitorX: 1920,
      hostTargetMonitorY: 360
    });
  });

  it('fails closed when host-governed replay reaches source cursor coordinates outside the governed primary monitor bounds', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-oob-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-oob-proof-'));
    const controllerOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-oob-out-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    expect(() =>
      runHostGovernedReplayController({
        syntheticProofReceiptPath: proofReceipt.files.receiptPath,
        sink: 'windows-host-primary-monitor-plan',
        outputDir: controllerOutputDirectory,
        primaryMonitorBoundsJson: '{"x":0,"y":0,"width":320,"height":240}'
      })
    ).toThrow('inside the governed source monitor bounds');
  });

  it('dispatches one retained synthetic proof into the Windows host primary-monitor actuator sink in dry-run mode', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-actuator-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-actuator-proof-'));
    const controllerOutputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-controller-actuator-out-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    const controllerReceipt = runHostGovernedReplayController({
      syntheticProofReceiptPath: proofReceipt.files.receiptPath,
      sink: 'windows-host-primary-monitor-actuator',
      outputDir: controllerOutputDirectory,
      primaryMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}',
      mode: 'dry-run'
    });

    expect(controllerReceipt).toMatchObject({
      sinkId: 'windows-host-primary-monitor-actuator',
      actionCount: 8,
      delivery: {
        targetController: 'windows-host-primary-monitor-actuator-dry-run',
        targetSurfaceId: 'windows-host-primary-monitor',
        replayCoordinateSpace: 'source-primary-monitor',
        actualInputInjected: false
      },
      sinkReceiptSchemaVersion: 'windows-host-primary-monitor-replay-actuator-v1'
    });

    const sinkReceipt = JSON.parse(fs.readFileSync(String(controllerReceipt.files.sinkReceiptPath), 'utf8'));
    expect(sinkReceipt.safetyGate).toMatchObject({
      mode: 'dry-run-only',
      actualInputInjected: false,
      primaryMonitorOnly: true
    });
  });
});
