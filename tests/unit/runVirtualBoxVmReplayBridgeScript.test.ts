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
  runVirtualBoxVmReplayBridge
} = require('../../scripts/runVirtualBoxVmReplayBridge.js');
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

describe('runVirtualBoxVmReplayBridge script', () => {
  it('parses the governed bridge arguments and resolves the shared-folder inbox boundary', () => {
    const parsed = parseArgs([
      '--synthetic-proof-receipt',
      '/tmp/proof/receipt.json',
      '--output-dir',
      '/tmp/bridge',
      '--shared-folder-root',
      '/tmp/shared',
      '--vm-profile',
      'ubuntu-24.04-lts-desktop-amd64',
      '--vm-name',
      'fixture-vm',
      '--json'
    ]);

    const options = resolveEffectiveOptions(
      parsed,
      {
        vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
        vmName: 'fixture-vm'
      },
      {
        now: new Date('2026-04-10T17:10:00.000Z')
      }
    );

    expect(options.syntheticProofReceiptPath).toBe('/tmp/proof/receipt.json');
    expect(options.outputDir).toBe('/tmp/bridge');
    expect(options.sharedFolderRoot).toBe('/tmp/shared');
    expect(options.vmProfile).toBe('ubuntu-24.04-lts-desktop-amd64');
    expect(options.vmName).toBe('fixture-vm');
    expect(options.bridgeSinkId).toBe('virtualbox-shared-folder-replay-bridge-v1');
    expect(options.sharedFolderInboxRelativePath).toBe('mprr-replay-bridge/inbox/fixture-vm-20260410-171000z');
  });

  it('stages a governed VirtualBox shared-folder replay bridge from the synthetic proof ledger', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-proof-'));
    const bridgeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-output-'));
    const sharedFolderRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-shared-'));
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
        now: new Date('2026-04-10T17:20:00.000Z')
      }
    );

    expect(bridgeReceipt).toMatchObject({
      schemaVersion: 'virtualbox-vm-replay-bridge-v1',
      bridgeKind: 'virtualbox-shared-folder-guest-adapter',
      bridgeSinkId: 'virtualbox-shared-folder-replay-bridge-v1',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm',
      transportSchemaId: '1.0',
      segmentCount: 1,
      actionCount: 8,
      firstPacketSequence: 1,
      lastPacketSequence: 8,
      firstLogicalReplayTimestamp: 1000,
      lastLogicalReplayTimestamp: 8000,
      delivery: {
        targetController: 'virtualbox-shared-folder-guest-adapter',
        governedSharedFolderWindowsPath: expectedSharedFolderWindowsPath,
        sharedFolderRoot,
        sharedFolderInboxRelativePath: 'mprr-replay-bridge/inbox/fixture-vm-20260410-172000z',
        stagedActionCount: 8,
        stagedMarkerCount: 5
      },
      actionsByKind: {
        'pointer-move': 1,
        'pointer-click': 1,
        'keyboard-input': 1,
        'annotation-marker': 1,
        'ungoverned-trigger-marker': 1,
        'governed-trigger-marker': 1,
        'frame-image-reference': 1,
        'frame-end-reference': 1
      },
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
    });

    expect(fs.existsSync(bridgeReceipt.files.actionLedgerPath)).toBe(true);
    expect(fs.existsSync(bridgeReceipt.files.envelopePath)).toBe(true);
    expect(fs.existsSync(bridgeReceipt.files.receiptPath)).toBe(true);
    expect(fs.existsSync(bridgeReceipt.files.stagedActionLedgerPath)).toBe(true);
    expect(fs.existsSync(bridgeReceipt.files.stagedEnvelopePath)).toBe(true);

    const stagedActions = readActionLedger(bridgeReceipt.files.stagedActionLedgerPath);
    expect(stagedActions).toHaveLength(8);
    expect(stagedActions[0]).toMatchObject({
      actionOrdinal: 1,
      bridgeOrdinal: 1,
      actionKind: 'pointer-move',
      bridgeDispatchKind: 'guest-pointer-move',
      packetSequence: 1,
      mappedVmClientX: 608,
      mappedVmClientY: 344,
      sharedFolderInboxRelativePath: 'mprr-replay-bridge/inbox/fixture-vm-20260410-172000z'
    });
    expect(stagedActions[2]).toMatchObject({
      actionKind: 'keyboard-input',
      bridgeDispatchKind: 'guest-keyboard-input',
      keyCode: 65,
      unicodeScalar: 65
    });
    expect(stagedActions[5]).toMatchObject({
      actionKind: 'governed-trigger-marker',
      bridgeDispatchKind: 'guest-governed-trigger-marker',
      text: 'packet-catalog-v1-governed-trigger'
    });

    const stagedEnvelope = JSON.parse(fs.readFileSync(bridgeReceipt.files.stagedEnvelopePath, 'utf8'));
    expect(stagedEnvelope).toMatchObject({
      schemaVersion: 'virtualbox-vm-replay-bridge-envelope-v1',
      bridgeKind: 'virtualbox-shared-folder-guest-adapter',
      target: {
        vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
        vmName: 'fixture-vm',
        sharedFolderName: 'shared',
        governedSharedFolderWindowsPath: expectedSharedFolderWindowsPath,
        sharedFolderRoot,
        sharedFolderInboxPath: path.join(sharedFolderRoot, 'mprr-replay-bridge', 'inbox', 'fixture-vm-20260410-172000z'),
        sharedFolderInboxRelativePath: 'mprr-replay-bridge/inbox/fixture-vm-20260410-172000z',
        replayCoordinateSpace: 'mapped-vm-client-primary'
      },
      actionCount: 8
    });
  });

  it('fails closed when the synthetic proof ledger has drifted after the proof receipt was retained', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-drift-fixture-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-drift-proof-'));
    const bridgeDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-drift-output-'));
    const sharedFolderRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vbox-bridge-drift-shared-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const proofReceipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    const mutatedActionLedger = readActionLedger(proofReceipt.files.actionLedgerPath);
    mutatedActionLedger[0].packetSequence = 99;
    fs.writeFileSync(
      proofReceipt.files.actionLedgerPath,
      `${mutatedActionLedger.map((entry) => JSON.stringify(entry)).join('\n')}\n`,
      'utf8'
    );

    expect(() =>
      runVirtualBoxVmReplayBridge({
        syntheticProofReceiptPath: proofReceipt.files.receiptPath,
        outputDir: bridgeDirectory,
        sharedFolderRoot
      })
    ).toThrow('VirtualBox replay bridge action ledger digest mismatch');
  });
});
