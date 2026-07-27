import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureSelfTestTransportConformance.js'
);

const recorderProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-recorder',
  'ReviewCaptureTransportRecorder.csproj'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedGroundTruthSchema: string;
  expectedImageDerivedTimingSchema: string;
  expectedMetadataSchema: string;
  parseStopwatchTextToCentiseconds: (text: string) => number;
  runReviewCaptureSelfTestTransportConformance: (
    options: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => unknown;
};

describe('runReviewCaptureSelfTestTransportConformance script', () => {
  it('retains conformance metrics across image timing, TDMS slots, and reader projection', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-conformance-'));
    const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
    const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
    const imageDerivedTimingPath = path.join(tempRoot, 'image-derived-timing.json');
    const rawEventLogPath = path.join(tempRoot, 'operator-events.jsonl');
    const transportOutputDirectory = path.join(tempRoot, 'transport-output');
    const conformanceReceiptPath = path.join(tempRoot, 'self-test-transport-conformance-receipt.json');

    fs.writeFileSync(
      groundTruthLedgerPath,
      `${JSON.stringify({
        schemaVersion: script.expectedGroundTruthSchema,
        surfaceId: 'mprr-windows-primary-monitor-self-test',
        timingAuthority: {
          clockId: 'mprr-monotonic-centiseconds',
          source: 'monotonic-stopwatch-centiseconds',
          unit: 'centisecond',
          displayFormat: 'hh:mm:ss.cc',
          periodicEventId: 'stopwatch-tick',
          tickIntervalMilliseconds: 10
        },
        binaryStripEncoding: {
          encodingId: 'mprr-binary-strip-v1'
        }
      }, null, 2)}\n`,
      'utf8'
    );

    fs.writeFileSync(
      surfaceMetadataPath,
      `${JSON.stringify({
        schemaVersion: script.expectedMetadataSchema,
        surfaceId: 'mprr-windows-primary-monitor-self-test',
        groundTruthLedgerPath,
        screenBounds: { x: 0, y: 0, width: 1280, height: 800 }
      }, null, 2)}\n`,
      'utf8'
    );

    fs.writeFileSync(
      imageDerivedTimingPath,
      `${JSON.stringify({
        schemaVersion: script.expectedImageDerivedTimingSchema,
        timingSamples: [
          {
            sampleId: 'stopwatch-010',
            observedRelativeMilliseconds: 100,
            observedCentiseconds: 10,
            observedText: '00:00:00.10'
          },
          {
            sampleId: 'stopwatch-012',
            observedRelativeMilliseconds: 120,
            observedCentiseconds: 12,
            observedText: '00:00:00.12'
          },
          {
            sampleId: 'stopwatch-015',
            observedRelativeMilliseconds: 150,
            observedCentiseconds: 15,
            observedText: '00:00:00.15'
          }
        ],
        expectedTransportEvents: [
          {
            comparisonId: 'capture-start',
            expectedKind: 'governed-trigger',
            expectedRelativeMilliseconds: 0,
            expectedTextContains: 'capture-start'
          },
          {
            comparisonId: 'cursor-sample-1',
            expectedKind: 'cursor-sample',
            expectedRelativeMilliseconds: 101
          },
          {
            comparisonId: 'click-1',
            expectedKind: 'click',
            expectedRelativeMilliseconds: 121
          },
          {
            comparisonId: 'keyboard-1',
            expectedKind: 'keyboard',
            expectedRelativeMilliseconds: 151
          },
          {
            comparisonId: 'capture-stop',
            expectedKind: 'governed-trigger',
            expectedRelativeMilliseconds: 152,
            expectedTextContains: 'capture-stop'
          }
        ]
      }, null, 2)}\n`,
      'utf8'
    );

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

    fs.mkdirSync(transportOutputDirectory, { recursive: true });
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
        transportOutputDirectory,
        '--attempt-id',
        'self-test-conformance-smoke',
        '--target-fps',
        '12',
        '--captured-frame-count',
        '48',
        '--source-monitor-bounds-json',
        '{"x":0,"y":0,"width":1280,"height":800}'
      ],
      {
        cwd: transportOutputDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(recorderResult.status, recorderResult.stderr || recorderResult.stdout).toBe(0);
    const recorderSummary = JSON.parse(recorderResult.stdout);
    const fixtureManifestPath = path.join(transportOutputDirectory, recorderSummary.fixtureManifestPath);
    const captureBusPath = path.join(transportOutputDirectory, recorderSummary.captureBusPath);

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--ground-truth-ledger-path',
        groundTruthLedgerPath,
        '--surface-metadata-path',
        surfaceMetadataPath,
        '--image-derived-timing-path',
        imageDerivedTimingPath,
        '--fixture-manifest-path',
        fixtureManifestPath,
        '--capture-bus-path',
        captureBusPath,
        '--output-path',
        conformanceReceiptPath,
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      schemaVersion: 'mprr-self-test-transport-conformance-v1',
      authoritativeOutcome: 'authoritative',
      replayPlanPacketCount: 5,
      imageTimingComparison: {
        sampleCount: 3,
        meanSkewMilliseconds: 0,
        maxAbsoluteSkewMilliseconds: 0,
        jitterStandardDeviationMilliseconds: 0
      },
      tdmsShortPacketTimingComparison: {
        comparedEventCount: 5,
        meanSkewMilliseconds: 0,
        maxAbsoluteSkewMilliseconds: 0,
        jitterStandardDeviationMilliseconds: 0
      },
      readerProjectionComparison: {
        comparedEventCount: 5,
        meanSkewMilliseconds: 0,
        maxAbsoluteSkewMilliseconds: 0,
        jitterStandardDeviationMilliseconds: 0
      },
      missingComparisons: []
    });
    expect(fs.existsSync(conformanceReceiptPath)).toBe(true);
  });

  it('parses governed stopwatch text into centiseconds', () => {
    expect(script.parseStopwatchTextToCentiseconds('00:00:00.10')).toBe(10);
    expect(script.parseStopwatchTextToCentiseconds('00:01:02.34')).toBe(6234);
  });

  it('resolves a relative surfaceMetadata.groundTruthLedgerPath against the metadata directory (portable shared inputs)', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-self-test-relative-ledger-'));
    const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
    const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
    const imageDerivedTimingPath = path.join(tempRoot, 'image-derived-timing.json');

    fs.writeFileSync(
      groundTruthLedgerPath,
      `${JSON.stringify(
        {
          schemaVersion: script.expectedGroundTruthSchema,
          surfaceId: 'mprr-windows-primary-monitor-self-test',
          timingAuthority: {
            clockId: 'mprr-monotonic-centiseconds',
            source: 'monotonic-stopwatch-centiseconds',
            unit: 'centisecond',
            displayFormat: 'hh:mm:ss.cc',
            periodicEventId: 'stopwatch-tick',
            tickIntervalMilliseconds: 10
          },
          binaryStripEncoding: { encodingId: 'mprr-binary-strip-v1' }
        },
        null,
        2
      )}\n`,
      'utf8'
    );
    fs.writeFileSync(
      imageDerivedTimingPath,
      `${JSON.stringify(
        {
          schemaVersion: script.expectedImageDerivedTimingSchema,
          timingSamples: [],
          expectedTransportEvents: []
        },
        null,
        2
      )}\n`,
      'utf8'
    );

    const writeSurface = (ledgerReference: string) =>
      fs.writeFileSync(
        surfaceMetadataPath,
        `${JSON.stringify(
          {
            schemaVersion: script.expectedMetadataSchema,
            surfaceId: 'mprr-windows-primary-monitor-self-test',
            groundTruthLedgerPath: ledgerReference,
            screenBounds: { x: 0, y: 0, width: 1280, height: 800 }
          },
          null,
          2
        )}\n`,
        'utf8'
      );

    const invoke = () =>
      script.runReviewCaptureSelfTestTransportConformance({
        groundTruthLedgerPath,
        surfaceMetadataPath,
        imageDerivedTimingPath,
        fixtureManifestPath: path.join(tempRoot, 'does-not-exist-fixture-manifest.json'),
        captureBusPath: path.join(tempRoot, 'does-not-exist-capture-bus.jsonl')
      });

    // A relative reference in the SAME directory resolves to the ledger, so the guard passes; any
    // failure then comes only from the intentionally-absent downstream fixture/capture-bus files.
    writeSurface('ground-truth-ledger.json');
    expect(invoke).not.toThrow(/does not resolve to/);

    // A relative reference that resolves to a different file fails the guard closed.
    writeSurface('wrong-ledger-name.json');
    expect(invoke).toThrow(/does not resolve to/);
  });
});
