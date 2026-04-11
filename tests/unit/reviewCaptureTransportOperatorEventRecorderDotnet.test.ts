import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const recorderProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-recorder',
  'ReviewCaptureTransportRecorder.csproj'
);

const readerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
);

describe('ReviewCaptureTransportRecorder dotnet project', () => {
  it('packages one retained operator-event log into replay-ready TDMS transport', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-event-transport-'));
    const rawEventLogPath = path.join(tempRoot, 'operator-events.jsonl');
    fs.writeFileSync(
      rawEventLogPath,
      [
        JSON.stringify({
          schemaVersion: 'windows-host-operator-event-v1',
          kind: 'cursor-sample',
          relativeMilliseconds: 100,
          sourceCursorX: 640,
          sourceCursorY: 360,
          pointerStatusFlags: 1
        }),
        JSON.stringify({
          schemaVersion: 'windows-host-operator-event-v1',
          kind: 'click',
          relativeMilliseconds: 120,
          sourceCursorX: 640,
          sourceCursorY: 360,
          buttonId: 1,
          transitionId: 1,
          modifierFlags: 0
        }),
        JSON.stringify({
          schemaVersion: 'windows-host-operator-event-v1',
          kind: 'keyboard',
          relativeMilliseconds: 150,
          keyTransitionId: 1,
          keyboardDeviceClass: 1,
          modifierFlags: 0,
          keyCode: 65,
          unicodeScalar: 97
        })
      ].join('\n') + '\n',
      'utf8'
    );

    const outputDirectory = path.join(tempRoot, 'transport-output');
    fs.mkdirSync(outputDirectory, { recursive: true });
    const recorderResult = spawnSync(
      'dotnet',
      [
        'run',
        '--project',
        recorderProject,
        '--',
        '--event-log-path',
        rawEventLogPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'vihs-operator-smoke',
        '--target-fps',
        '12',
        '--captured-frame-count',
        '48',
        '--source-monitor-bounds-json',
        '{"x":0,"y":0,"width":1280,"height":800}'
      ],
      {
        cwd: outputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(recorderResult.status, recorderResult.stderr || recorderResult.stdout).toBe(0);
    const summary = JSON.parse(recorderResult.stdout);
    expect(summary.packetCount).toBe(5);
    expect(summary.cursorSampleCount).toBe(1);
    expect(summary.clickCount).toBe(1);
    expect(summary.keyboardCount).toBe(1);
    expect(summary.governedTriggerCount).toBe(2);

    const fixtureManifestPath = path.join(outputDirectory, summary.fixtureManifestPath);
    expect(fs.existsSync(fixtureManifestPath)).toBe(true);

    const replayResult = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--fixture-manifest', fixtureManifestPath, '--replay-plan', '--json'],
      {
        encoding: 'utf8',
        shell: false
      }
    );

    expect(replayResult.status, replayResult.stderr || replayResult.stdout).toBe(0);
    const payload = JSON.parse(replayResult.stdout);
    expect(payload.fixtureManifestValidation).toMatchObject({
      passed: true,
      errors: []
    });
    expect(payload.replayPlan.timeline.map((entry: { kind: string }) => entry.kind)).toEqual([
      'governed-trigger',
      'cursor-sample',
      'click',
      'keyboard',
      'governed-trigger'
    ]);
    expect(payload.replayPlan.governedTriggers).toMatchObject([
      {
        packetSequence: 1,
        text: 'vihs-operator-smoke-capture-start'
      },
      {
        packetSequence: 5,
        text: 'vihs-operator-smoke-capture-stop'
      }
    ]);
    expect(payload.replayPlan.cursorPath).toMatchObject([
      {
        packetSequence: 2,
        sourceCursorX: 640,
        sourceCursorY: 360,
        mappedVmClientX: 640,
        mappedVmClientY: 360
      }
    ]);
    expect(payload.replayPlan.clicks).toMatchObject([
      {
        packetSequence: 3,
        buttonId: 1,
        transitionId: 1,
        clickOrdinalWithinFrame: 1
      }
    ]);
    expect(payload.replayPlan.keyboardPath).toMatchObject([
      {
        packetSequence: 4,
        keyCode: 65,
        unicodeScalar: 97
      }
    ]);
  });
});
