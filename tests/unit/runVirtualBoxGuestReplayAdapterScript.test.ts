import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runSyntheticVmReplayProof } = require('../../scripts/runSyntheticVmReplayProof.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { runVirtualBoxVmReplayBridge } = require('../../scripts/runVirtualBoxVmReplayBridge.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runVirtualBoxGuestReplayAdapter
} = require('../../scripts/runVirtualBoxGuestReplayAdapter.js');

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

function readJsonl(filePath: string) {
  return fs
    .readFileSync(filePath, 'utf8')
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function buildBridgeFixture() {
  const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-fixture-'));
  const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-proof-'));
  const bridgeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-bridge-'));
  const sharedFolderRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-shared-'));

  runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);
  const proofReceipt = runSyntheticVmReplayProof({
    fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
    outputDir: proofDirectory,
    vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
    vmName: 'fixture-vm'
  });

  const bridgeReceipt = runVirtualBoxVmReplayBridge(
    {
      syntheticProofReceiptPath: proofReceipt.files.receiptPath,
      outputDir: bridgeDirectory,
      sharedFolderRoot
    },
    {
      now: new Date('2026-04-10T18:30:00.000Z'),
      resolveVBoxManageCommandImpl: () => 'VBoxManage.exe',
      runVBoxManageImpl: () => ({
        status: 0,
        stdout: 'SharedFolderNameMachineMapping1="shared"\nSharedFolderPathMachineMapping1="D:\\vm\\shared"',
        stderr: ''
      })
    }
  );

  return {
    bridgeEnvelopePath: bridgeReceipt.files.stagedEnvelopePath,
    bridgeActionLedgerPath: bridgeReceipt.files.stagedActionLedgerPath
  };
}

describe('runVirtualBoxGuestReplayAdapter script', () => {
  it('parses the governed guest adapter arguments and resolves output defaults', () => {
    const parsed = parseArgs([
      '--bridge-envelope',
      '/tmp/bridge/virtualbox-vm-replay-bridge-envelope.json',
      '--output-dir',
      '/tmp/guest-run',
      '--mode',
      'execute',
      '--tool-command',
      'xdotool',
      '--json'
    ]);

    const options = resolveEffectiveOptions(
      parsed,
      {
        target: {
          vmName: 'fixture-vm'
        }
      },
      {
        now: new Date('2026-04-10T18:30:00.000Z')
      }
    );

    expect(options.bridgeEnvelopePath).toBe('/tmp/bridge/virtualbox-vm-replay-bridge-envelope.json');
    expect(options.outputDir).toBe('/tmp/guest-run');
    expect(options.mode).toBe('execute');
    expect(options.toolCommand).toBe('xdotool');
  });

  it('retains a dry-run guest dispatch ledger from the staged replay bridge artifacts', { timeout: 20000 }, () => {
    const adapterDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-dry-run-'));
    const fixture = buildBridgeFixture();

    const receipt = runVirtualBoxGuestReplayAdapter({
      bridgeEnvelopePath: fixture.bridgeEnvelopePath,
      outputDir: adapterDirectory,
      mode: 'dry-run'
    });

    expect(receipt).toMatchObject({
      schemaVersion: 'virtualbox-guest-replay-adapter-v1',
      bridgeKind: 'virtualbox-shared-folder-guest-adapter',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm',
      mode: 'dry-run',
      actionCount: 8,
      execution: {
        mode: 'dry-run',
        toolCommand: 'xdotool',
        actualInputInjected: false,
        markerOnlyActionCount: 5,
        executedActuationCount: 0,
        actionsByDispatchKind: {
          'guest-pointer-move': 1,
          'guest-pointer-click': 1,
          'guest-keyboard-input': 1,
          'guest-annotation-marker': 1,
          'guest-ungoverned-trigger-marker': 1,
          'guest-governed-trigger-marker': 1,
          'guest-frame-image-reference': 1,
          'guest-frame-end-reference': 1
        }
      }
    });

    const dispatchLedger = readJsonl(receipt.files.dispatchLedgerPath);
    expect(dispatchLedger[0]).toMatchObject({
      dispatchKind: 'guest-pointer-move',
      command: 'xdotool',
      args: ['mousemove', '--sync', '608', '344'],
      executed: false
    });
    expect(dispatchLedger[1]).toMatchObject({
      dispatchKind: 'guest-pointer-click',
      args: ['mousemove', '--sync', '608', '344', 'click', '--repeat', '1', '--delay', '0', '2']
    });
    expect(dispatchLedger[2]).toMatchObject({
      dispatchKind: 'guest-keyboard-input',
      args: ['type', '--delay', '0', '--clearmodifiers', 'A']
    });
    expect(dispatchLedger[7]).toMatchObject({
      dispatchKind: 'guest-frame-end-reference',
      markerOnly: true,
      executed: false
    });
  });

  it('executes actuation commands through the guest tool boundary when explicitly armed', { timeout: 20000 }, () => {
    const adapterDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-exec-'));
    const fixture = buildBridgeFixture();
    const calls: Array<{ command: string; args: string[] }> = [];

    const receipt = runVirtualBoxGuestReplayAdapter(
      {
        bridgeEnvelopePath: fixture.bridgeEnvelopePath,
        outputDir: adapterDirectory,
        mode: 'execute'
      },
      {
        spawnSyncImpl: (command: string, args: string[]) => {
          calls.push({ command, args });
          if (args.length === 1 && args[0] === '--version') {
            return { status: 0, stdout: 'xdotool version 3.20211022.1', stderr: '' };
          }
          return { status: 0, stdout: '', stderr: '' };
        }
      }
    );

    expect(receipt.execution.actualInputInjected).toBe(true);
    expect(receipt.execution.executedActuationCount).toBe(3);
    expect(calls[0]).toEqual({
      command: 'xdotool',
      args: ['--version']
    });
    expect(calls[1]).toEqual({
      command: 'xdotool',
      args: ['mousemove', '--sync', '608', '344']
    });
    expect(calls[2]).toEqual({
      command: 'xdotool',
      args: ['mousemove', '--sync', '608', '344', 'click', '--repeat', '1', '--delay', '0', '2']
    });
    expect(calls[3]).toEqual({
      command: 'xdotool',
      args: ['type', '--delay', '0', '--clearmodifiers', 'A']
    });
  });

  it('fails closed when the staged bridge action ledger drifts after the envelope was retained', { timeout: 20000 }, () => {
    const adapterDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-guest-drift-'));
    const fixture = buildBridgeFixture();
    const actions = readJsonl(fixture.bridgeActionLedgerPath);
    actions[0].packetSequence = 99;
    fs.writeFileSync(
      fixture.bridgeActionLedgerPath,
      `${actions.map((entry) => JSON.stringify(entry)).join('\n')}\n`,
      'utf8'
    );

    expect(() =>
      runVirtualBoxGuestReplayAdapter({
        bridgeEnvelopePath: fixture.bridgeEnvelopePath,
        outputDir: adapterDirectory,
        mode: 'dry-run'
      })
    ).toThrow('action ledger digest mismatch');
  });
});
