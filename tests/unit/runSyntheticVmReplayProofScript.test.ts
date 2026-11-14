import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  resolveEffectiveOptions,
  runSyntheticVmReplayProof
} = require('../../scripts/runSyntheticVmReplayProof.js');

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

describe('runSyntheticVmReplayProof script', () => {
  it('parses the governed proof arguments and resolves the governed VM profile', () => {
    const parsed = parseArgs([
      '--fixture-manifest',
      '/tmp/fixture-manifest.json',
      '--output-dir',
      '/tmp/proof',
      '--vm-profile',
      'ubuntu-24.04-lts-desktop-amd64',
      '--vm-name',
      'fixture-vm',
      '--json'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-10T16:00:00.000Z')
    });

    expect(options.fixtureManifestPath).toBe('/tmp/fixture-manifest.json');
    expect(options.outputDir).toBe('/tmp/proof');
    expect(options.vmProfile).toBe('ubuntu-24.04-lts-desktop-amd64');
    expect(options.vmName).toBe('fixture-vm');
    expect(options.syntheticSinkId).toBe('virtualbox-vm-client-synthetic-proof-v1');
  });

  it('derives the default proof output root from the governed fixture profile when none is supplied', () => {
    const parsed = parseArgs([
      '--fixture-manifest',
      '/tmp/fixture-manifest.json',
      '--fixture-profile',
      '/tmp/vihs-fixture-profile.json',
      '--vm-name',
      'fixture-vm'
    ]);

    const options = resolveEffectiveOptions(parsed, {
      now: new Date('2026-04-10T16:00:00.000Z'),
      loadFixtureProfileImpl: () => ({
        profilePath: '/tmp/vihs-fixture-profile.json',
        replay: {
          syntheticProofRoot: '/tmp/vihs-replay-proofs'
        }
      })
    });

    expect(options.fixtureProfilePath).toBe('/tmp/vihs-fixture-profile.json');
    expect(options.outputDir).toBe('/tmp/vihs-replay-proofs/fixture-vm-20260410-160000z');
  });

  it('retains a synthetic VirtualBox-target action ledger from the packet catalog replay plan', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-synthetic-replay-packet-catalog-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-synthetic-replay-proof-'));
    runWriterFixture(fixtureDirectory, ['--fixture-id', 'packet-catalog-v1']);

    const receipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm'
    });

    expect(receipt).toMatchObject({
      schemaVersion: 'synthetic-vm-replay-proof-v1',
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm',
      transportSchemaId: '1.0',
      segmentCount: 1,
      packetCount: 8,
      actionCount: 8,
      firstPacketSequence: 1,
      lastPacketSequence: 8,
      firstLogicalReplayTimestamp: 1000,
      lastLogicalReplayTimestamp: 8000,
      replayViewCounts: {
        cursorPath: 1,
        clicks: 1,
        keyboardPath: 1,
        operatorAnnotations: 1,
        ungovernedTriggers: 1,
        governedTriggers: 1,
        frameReferences: 2
      },
      execution: {
        sinkId: 'virtualbox-vm-client-synthetic-proof-v1',
        targetController: 'virtualbox-vm-client',
        replayCoordinateSpace: 'mapped-vm-client-primary',
        executedActionCount: 8,
        monotonicPacketSequence: true,
        monotonicLogicalTimeline: true,
        actionsByKind: {
          'pointer-move': 1,
          'pointer-click': 1,
          'keyboard-input': 1,
          'annotation-marker': 1,
          'ungoverned-trigger-marker': 1,
          'governed-trigger-marker': 1,
          'frame-image-reference': 1,
          'frame-end-reference': 1
        }
      },
      fixtureManifestValidation: {
        passed: true,
        errors: []
      }
    });

    expect(fs.existsSync(receipt.files.actionLedgerPath)).toBe(true);
    expect(fs.existsSync(receipt.files.receiptPath)).toBe(true);
    const actions = readActionLedger(receipt.files.actionLedgerPath);
    expect(actions).toHaveLength(8);
    expect(actions[0]).toMatchObject({
      actionOrdinal: 1,
      actionKind: 'pointer-move',
      packetSequence: 1,
      logicalReplayTimestamp: 1000,
      vmProfileId: 'ubuntu-24.04-lts-desktop-amd64',
      vmName: 'fixture-vm',
      mappedVmClientX: 608,
      mappedVmClientY: 344
    });
    expect(actions[1]).toMatchObject({
      actionKind: 'pointer-click',
      packetSequence: 2,
      buttonId: 2,
      transitionId: 1,
      clickOrdinalWithinFrame: 1
    });
    expect(actions[2]).toMatchObject({
      actionKind: 'keyboard-input',
      packetSequence: 3,
      keyCode: 65,
      unicodeScalar: 65
    });
    expect(actions[5]).toMatchObject({
      actionKind: 'governed-trigger-marker',
      packetSequence: 6,
      text: 'packet-catalog-v1-governed-trigger'
    });
    expect(actions[7]).toMatchObject({
      actionKind: 'frame-end-reference',
      packetSequence: 8,
      latestMappedVmClientX: 608,
      latestMappedVmClientY: 344
    });

    // Portable cross-plane digest is output-dir/location independent: it normalizes each action's
    // absolute segmentPath to its basename before hashing, so identical inputs replayed from a
    // different absolute location produce the SAME portableActionDigestSha256 (whereas the raw
    // actionDigestSha256 embeds the absolute segmentPath and can differ across machines).
    expect(receipt.portableActionDigestSha256).toMatch(/^[0-9a-f]{64}$/);
    const portableDigestFromSegmentDir = (segmentDir: string) => {
      const normalized = actions.map((action) =>
        typeof action.segmentPath === 'string'
          ? {
              ...action,
              segmentPath: path.posix.basename(
                `${segmentDir}/${path.posix.basename(action.segmentPath.replace(/\\/g, '/'))}`
              )
            }
          : action
      );
      return crypto
        .createHash('sha256')
        .update(`${normalized.map((entry) => JSON.stringify(entry)).join('\n')}\n`)
        .digest('hex');
    };
    // Recomputing from the retained ledger reproduces the receipt value, and relocating the fixture
    // to a completely different absolute directory (POSIX vs Windows) does NOT change it.
    expect(portableDigestFromSegmentDir('/home/plane-a/mprr/out')).toBe(receipt.portableActionDigestSha256);
    expect(portableDigestFromSegmentDir('C:\\plane-b\\mprr\\out')).toBe(receipt.portableActionDigestSha256);
  });

  it('stitches a rollover replay plan into a synthetic VM proof without wall-clock continuity guesses', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-synthetic-replay-rollover-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-synthetic-replay-rollover-proof-'));
    runWriterFixture(fixtureDirectory, ['--fixture-kind', 'rollover-boundary']);

    const receipt = runSyntheticVmReplayProof({
      fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
      outputDir: proofDirectory,
      vmProfile: 'ubuntu-24.04-lts-desktop-amd64'
    });

    expect(receipt.segmentCount).toBe(2);
    expect(receipt.packetCount).toBe(4);
    expect(receipt.actionCount).toBe(4);
    expect(receipt.firstLogicalReplayTimestamp).toBe(1000);
    expect(receipt.lastLogicalReplayTimestamp).toBe(3001);
    expect(receipt.execution.actionsByKind).toEqual({
      'frame-image-reference': 2,
      'frame-end-reference': 2
    });

    const actions = readActionLedger(receipt.files.actionLedgerPath);
    expect(actions.map((action) => action.packetSequence)).toEqual([1, 2, 3, 4]);
    expect(actions.map((action) => action.logicalReplayTimestamp)).toEqual([1000, 2000, 2001, 3001]);
    expect(actions[2]).toMatchObject({
      actionKind: 'frame-image-reference',
      segmentIndex: 1,
      frameIndex: 1
    });
  });

  it('fails closed when the replay-plan reader reaches a damaged segment', { timeout: 20000 }, () => {
    const fixtureDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-synthetic-replay-seal-'));
    const proofDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-synthetic-replay-seal-proof-'));
    runWriterFixture(fixtureDirectory, ['--fixture-kind', 'segment-seal-resilience']);

    expect(() =>
      runSyntheticVmReplayProof({
        fixtureManifestPath: path.join(fixtureDirectory, 'fixture-manifest.json'),
        outputDir: proofDirectory,
        vmProfile: 'ubuntu-24.04-lts-desktop-amd64'
      })
    ).toThrow('Synthetic VM replay proof could not project a replay plan: missing-footer:');
  });
});
