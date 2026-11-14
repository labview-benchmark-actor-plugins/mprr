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
  runWindowsHostPrimaryMonitorReplayAttempt
} = require('../../scripts/runWindowsHostPrimaryMonitorReplayAttempt.js');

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

function writeStubSetupProfile(outputPath: string) {
  const payload = {
    schemaVersion: 'review-capture-setup-profile-v1',
    outputPath,
    hostPlatform: 'windows-host-with-wsl-controller',
    storageVolumes: [{ driveLetter: 'E', roles: ['fixtureArtifactRoot'] }]
  };
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

describe('runWindowsHostPrimaryMonitorReplayAttempt script', () => {
  it('parses governed attempt arguments and resolves one attempt-scoped output directory', () => {
    const parsed = parseArgs([
      '--attempt-id',
      'attempt-123',
      '--fixture-manifest',
      '/tmp/fixture/fixture-manifest.json',
      '--output-root',
      '/tmp/attempts',
      '--mode',
      'execute',
      '--countdown-seconds',
      '7',
      '--stop-file',
      '/tmp/attempts/stop.flag',
      '--primary-monitor-bounds-json',
      '{"x":0,"y":0,"width":1280,"height":800}',
      '--source-monitor-bounds-json',
      '{"x":0,"y":0,"width":1280,"height":800}',
      '--target-monitor-index',
      '1',
      '--vm-profile',
      'ubuntu-24.04-lts-desktop-amd64',
      '--vm-name',
      'fixture-vm',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-10T23:15:00.000Z')
    });

    expect(options.attemptId).toBe('attempt-123');
    expect(options.fixtureManifestPath).toBe('/tmp/fixture/fixture-manifest.json');
    expect(options.outputRoot).toBe('/tmp/attempts');
    expect(options.outputDirectory).toContain('/tmp/attempts/attempt-123/host-replay-attempt-20260410-231500z');
    expect(options.mode).toBe('execute');
    expect(options.countdownSeconds).toBe(7);
    expect(options.stopFilePath).toBe('/tmp/attempts/stop.flag');
    expect(options.sourceMonitorBoundsJson).toBe('{"x":0,"y":0,"width":1280,"height":800}');
    expect(options.targetMonitorIndex).toBe(1);
    expect(options.vmProfile).toBe('ubuntu-24.04-lts-desktop-amd64');
    expect(options.vmName).toBe('fixture-vm');
  });

  it('derives the default attempt output root from the governed fixture profile when none is supplied', () => {
    const parsed = parseArgs([
      '--attempt-id',
      'attempt-123',
      '--fixture-manifest',
      '/tmp/fixture/fixture-manifest.json',
      '--fixture-profile',
      '/tmp/vihs-fixture-profile.json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-10T23:15:00.000Z'),
      loadFixtureProfileImpl: () => ({
        profilePath: '/tmp/vihs-fixture-profile.json',
        replay: {
          windowsHostReplayAttemptRoot: '/tmp/vihs-attempts'
        }
      })
    });

    expect(options.fixtureProfilePath).toBe('/tmp/vihs-fixture-profile.json');
    expect(options.outputRoot).toBe('/tmp/vihs-attempts');
    expect(options.outputDirectory).toContain(
      '/tmp/vihs-attempts/attempt-123/host-replay-attempt-20260410-231500z'
    );
  });

  it('retains one dry-run attempt receipt with setup-profile, proof lineage, and controller linkage', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-fixture-'));
    const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-out-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const receipt = runWindowsHostPrimaryMonitorReplayAttempt(
      {
        attemptId: 'attempt-123',
        fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
        outputRoot,
        mode: 'dry-run',
        primaryMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}'
      },
      {
        captureWindowsHostSetupProfileImpl: ({ outputPath }: { outputPath: string }) => writeStubSetupProfile(outputPath)
      }
    );

    expect(receipt).toMatchObject({
      schemaVersion: 'windows-host-primary-monitor-replay-attempt-v1',
      attemptId: 'attempt-123',
      mode: 'dry-run',
      sourceSelection: 'fixture-manifest',
      source: {
        generatedSyntheticProof: true,
        fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json')
      },
      replay: {
        actionCount: 8
      },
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
        sinkId: 'windows-host-primary-monitor-actuator',
        actualInputInjected: false,
        executedActuationCount: 0
      }
    });

    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
    expect(fs.existsSync(receipt.files.setupProfilePath)).toBe(true);
    expect(fs.existsSync(receipt.files.syntheticProofReceiptPath)).toBe(true);
    expect(fs.existsSync(receipt.files.controllerReceiptPath)).toBe(true);
    expect(fs.existsSync(receipt.files.actuatorReceiptPath)).toBe(true);
    expect(receipt.files.stopFilePath).toContain(path.join(receipt.outputDirectory, 'stop-request.json'));
  });

  it('retains one dry-run attempt receipt for one explicit non-primary target monitor', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-targeted-fixture-'));
    const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-targeted-out-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const receipt = runWindowsHostPrimaryMonitorReplayAttempt(
      {
        attemptId: 'attempt-targeted',
        fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
        outputRoot,
        mode: 'dry-run',
        sourceMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}',
        targetMonitorIndex: 1
      },
      {
        captureWindowsHostSetupProfileImpl: ({ outputPath }: { outputPath: string }) => writeStubSetupProfile(outputPath),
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

    expect(receipt).toMatchObject({
      attemptId: 'attempt-targeted',
      mode: 'dry-run',
      delivery: {
        targetController: 'windows-host-monitor-actuator-dry-run',
        targetSurfaceId: 'windows-host-monitor',
        targetMonitorBounds: {
          x: 1280,
          y: 0,
          width: 1280,
          height: 800
        },
        targetMonitorIndex: 1,
        targetMonitorIsPrimary: false,
        actualInputInjected: false
      },
      safetyGate: {
        mode: 'dry-run-only',
        primaryMonitorOnly: false,
        singleMonitorTargetOnly: true,
        actualInputInjected: false
      }
    });
  });

  it('uses one retained synthetic proof receipt directly without regenerating proof artifacts', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-proof-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-proof-out-'));
    const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-proof-attempt-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    let controllerCallCount = 0;
    const receipt = runWindowsHostPrimaryMonitorReplayAttempt(
      {
        attemptId: 'attempt-456',
        syntheticProofReceiptPath: proofReceipt.files.receiptPath,
        outputRoot,
        mode: 'dry-run'
      },
      {
        captureWindowsHostSetupProfileImpl: ({ outputPath }: { outputPath: string }) => writeStubSetupProfile(outputPath),
        runHostGovernedReplayControllerImpl: (options: Record<string, unknown>) => {
          controllerCallCount += 1;
          const controllerOutputDirectory = String(options.outputDir);
          const actuatorReceiptPath = path.join(controllerOutputDirectory, 'sink-artifacts', 'actuator', 'windows-host-primary-monitor-replay-actuator-receipt.json');
          fs.mkdirSync(path.dirname(actuatorReceiptPath), { recursive: true });
          fs.writeFileSync(
            actuatorReceiptPath,
            `${JSON.stringify({
              schemaVersion: 'windows-host-primary-monitor-replay-actuator-v1',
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
            }, null, 2)}\n`,
            'utf8'
          );

          const controllerReceiptPath = path.join(controllerOutputDirectory, 'host-governed-replay-controller-receipt.json');
          const controllerReceipt = {
            schemaVersion: 'host-governed-replay-controller-v1',
            controllerKind: 'host-governed-replay-controller',
            sinkId: 'windows-host-primary-monitor-actuator',
            actionCount: 8,
            firstPacketSequence: 1,
            lastPacketSequence: 8,
            firstLogicalReplayTimestamp: 0,
            lastLogicalReplayTimestamp: 7,
            files: {
              receiptPath: controllerReceiptPath,
              sinkReceiptPath: actuatorReceiptPath
            },
            delivery: {
              targetController: 'windows-host-primary-monitor-actuator-dry-run',
              replayCoordinateSpace: 'source-primary-monitor',
              targetSurfaceId: 'windows-host-primary-monitor',
              actualInputInjected: false
            },
            actionsByKind: {
              'pointer-move': 1,
              'pointer-click': 1,
              'keyboard-input': 1
            },
            actionsByDispatchKind: {
              'host-pointer-move': 1,
              'host-pointer-click': 1,
              'host-keyboard-input': 1
            }
          };
          fs.mkdirSync(path.dirname(controllerReceiptPath), { recursive: true });
          fs.writeFileSync(controllerReceiptPath, `${JSON.stringify(controllerReceipt, null, 2)}\n`, 'utf8');
          return controllerReceipt;
        },
        runSyntheticVmReplayProofImpl: () => {
          throw new Error('synthetic proof regeneration should not be called');
        }
      }
    );

    expect(controllerCallCount).toBe(1);
    expect(receipt.source.generatedSyntheticProof).toBe(false);
    expect(receipt.source.syntheticProofReceiptPath).toBe(proofReceipt.files.receiptPath);
  });

  it('fails closed before execute mode starts when the stop file already exists', () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-stop-fixture-'));
    const outputRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-host-attempt-stop-out-'));
    const stopFilePath = path.join(outputRoot, 'existing-stop.flag');
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);
    fs.writeFileSync(stopFilePath, '{}\n', 'utf8');

    expect(() =>
      runWindowsHostPrimaryMonitorReplayAttempt(
        {
          attemptId: 'attempt-stop',
          fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
          outputRoot,
          mode: 'execute',
          countdownSeconds: 3,
          stopFilePath,
          primaryMonitorBoundsJson: '{"x":0,"y":0,"width":1280,"height":800}'
        },
        {
          captureWindowsHostSetupProfileImpl: ({ outputPath }: { outputPath: string }) => writeStubSetupProfile(outputPath)
        }
      )
    ).toThrow('requires a non-existent stop file path before execute mode starts');
  });
});
