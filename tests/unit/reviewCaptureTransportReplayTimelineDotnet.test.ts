import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const writerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-writer',
  'ReviewCaptureTransportWriter.csproj'
);

const readerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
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

function runReaderReplayPlan(args: string[]) {
  return spawnSync('dotnet', ['run', '--project', readerProject, '--', ...args, '--replay-plan', '--json'], {
    encoding: 'utf8',
    shell: false
  });
}

describe('ReviewCaptureTransportReader replay timeline surface', () => {
  it('projects one deterministic replay timeline from a single-segment packet catalog fixture', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-transport-replay-single-'));
    const writerSummary = runWriterFixture(outputDirectory, ['--fixture-id', 'packet-catalog-v1']);
    const segmentPath = path.join(outputDirectory, writerSummary.segmentPath);

    const result = runReaderReplayPlan(['--segment', segmentPath]);

    expect(result.status, result.stderr).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.fixtureManifestValidation).toBeUndefined();
    expect(payload.replayPlan).toMatchObject({
      transportSchemaId: '1.0',
      logicalTimelineKind: 'segment-stitched-monotonic',
      logicalTimelineSeamTick: 1,
      segmentCount: 1,
      packetCount: 8,
      firstPacketSequence: 1,
      lastPacketSequence: 8
    });
    expect(payload.replayPlan.timeline.map((entry: { kind: string }) => entry.kind)).toEqual([
      'cursor-sample',
      'click',
      'keyboard',
      'operator-annotation',
      'ungoverned-trigger',
      'governed-trigger',
      'frame-image',
      'frame-end'
    ]);
    expect(payload.replayPlan.timeline.map((entry: { logicalReplayTimestamp: number }) => entry.logicalReplayTimestamp)).toEqual([
      1000,
      2000,
      3000,
      4000,
      5000,
      6000,
      7000,
      8000
    ]);
    expect(payload.replayPlan.cursorPath).toMatchObject([
      {
        packetSequence: 1,
        sourceCursorX: 640,
        sourceCursorY: 360,
        mappedVmClientX: 608,
        mappedVmClientY: 344,
        pointerStatusFlags: 1
      }
    ]);
    expect(payload.replayPlan.clicks).toMatchObject([
      {
        packetSequence: 2,
        buttonId: 2,
        transitionId: 1,
        clickOrdinalWithinFrame: 1
      }
    ]);
    expect(payload.replayPlan.keyboardPath).toMatchObject([
      {
        packetSequence: 3,
        keyTransitionId: 1,
        keyboardDeviceClass: 1,
        keyCode: 65,
        unicodeScalar: 65
      }
    ]);
    expect(payload.replayPlan.operatorAnnotations).toMatchObject([
      {
        packetSequence: 4,
        kind: 'operator-annotation',
        text: 'packet-catalog-v1-operator-note'
      }
    ]);
    expect(payload.replayPlan.ungovernedTriggers).toMatchObject([
      {
        packetSequence: 5,
        kind: 'ungoverned-trigger',
        text: 'packet-catalog-v1-ungoverned-trigger'
      }
    ]);
    expect(payload.replayPlan.governedTriggers).toMatchObject([
      {
        packetSequence: 6,
        kind: 'governed-trigger',
        text: 'packet-catalog-v1-governed-trigger'
      }
    ]);
    expect(payload.replayPlan.frameReferences).toMatchObject([
      {
        packetSequence: 7,
        kind: 'frame-image',
        frameImage: {
          widthPixels: 320,
          heightPixels: 240,
          imageFormatCode: 1,
          payloadEncodingCode: 0,
          payloadBodyByteCount: 4
        }
      },
      {
        packetSequence: 8,
        kind: 'frame-end',
        frameEnd: {
          frameFlags: 5,
          clickFlags: 2,
          keyFlags: 5,
          latestSourceCursorX: 640,
          latestSourceCursorY: 360,
          latestMappedVmClientX: 608,
          latestMappedVmClientY: 344,
          latestKeyCode: 65,
          latestUnicodeScalar: 65
        }
      }
    ]);
  });

  it('stitches a rollover fixture into one manifest-validated replay timeline without wall-clock continuity guesses', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-transport-replay-rollover-'));
    const writerSummary = runWriterFixture(outputDirectory, ['--fixture-kind', 'rollover-boundary']);
    const fixtureManifestPath = path.join(outputDirectory, writerSummary.fixtureManifestPath);

    const result = runReaderReplayPlan(['--fixture-manifest', fixtureManifestPath]);

    expect(result.status, result.stderr).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.fixtureManifestValidation).toMatchObject({
      passed: true,
      errors: []
    });
    expect(payload.replayPlan).toMatchObject({
      transportSchemaId: '1.0',
      segmentCount: 2,
      packetCount: 4,
      firstPacketSequence: 1,
      lastPacketSequence: 4
    });
    expect(payload.replayPlan.segments).toMatchObject([
      {
        segmentIndex: 0,
        logicalReplayBaseTimestamp: 0,
        firstPacketSequence: 1,
        lastPacketSequence: 2
      },
      {
        segmentIndex: 1,
        logicalReplayBaseTimestamp: 1001,
        firstPacketSequence: 3,
        lastPacketSequence: 4
      }
    ]);
    expect(payload.replayPlan.timeline.map((entry: { packetSequence: number }) => entry.packetSequence)).toEqual([1, 2, 3, 4]);
    expect(payload.replayPlan.timeline.map((entry: { logicalReplayTimestamp: number }) => entry.logicalReplayTimestamp)).toEqual([
      1000,
      2000,
      2001,
      3001
    ]);
    expect(payload.replayPlan.frameReferences).toHaveLength(4);
    expect(payload.replayPlan.frameReferences[2]).toMatchObject({
      packetSequence: 3,
      segmentIndex: 1,
      kind: 'frame-image',
      frameImage: {
        payloadBodyByteCount: 128
      }
    });
  });

  it('fails closed when a manifest-driven replay plan reaches a damaged segment', () => {
    const outputDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-transport-replay-seal-'));
    const writerSummary = runWriterFixture(outputDirectory, ['--fixture-kind', 'segment-seal-resilience']);
    const fixtureManifestPath = path.join(outputDirectory, writerSummary.fixtureManifestPath);

    const result = runReaderReplayPlan(['--fixture-manifest', fixtureManifestPath]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('missing-footer:');
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      fixtureManifestPath,
      authoritativeOutcome: 'non-authoritative',
      corruptionClass: 'missing-footer'
    });
  });
});
