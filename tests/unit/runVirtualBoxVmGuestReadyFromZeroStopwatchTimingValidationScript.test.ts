import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildVmLiveSelfTestPaths,
  initializeVmLiveSelfTestContract,
  primeStopwatchTimingValidationContract,
  readJsonIfExists,
  writeJson
} = require('../../scripts/vmLiveSelfTestState.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  captureImageDerivedStopwatchProgression,
  retainVmLiveStopwatchTimingValidation
} = require('../../scripts/vmLiveStopwatchTimingValidation.js');

describe('runVirtualBoxVmGuestReadyFromZero stopwatch timing validation', () => {
  it('retries the first sample until the governed stopwatch strip becomes visible', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-stopwatch-retry-'));
    const captureTimes = [
      '2026-04-12T07:10:09.520Z',
      '2026-04-12T07:10:09.840Z',
      '2026-04-12T07:10:12.840Z',
      '2026-04-12T07:10:15.840Z',
      '2026-04-12T07:10:18.840Z',
      '2026-04-12T07:10:21.840Z'
    ];
    const extractedReadings = [
      new Error('Binary-strip sync bits were 11111111, expected 10100101.'),
      {
        observedMilliseconds: 330,
        observedCentiseconds: 33,
        normalizedValue: 'reading-330'
      },
      {
        observedMilliseconds: 3330,
        observedCentiseconds: 333,
        normalizedValue: 'reading-3330'
      },
      {
        observedMilliseconds: 6330,
        observedCentiseconds: 633,
        normalizedValue: 'reading-6330'
      },
      {
        observedMilliseconds: 9330,
        observedCentiseconds: 933,
        normalizedValue: 'reading-9330'
      },
      {
        observedMilliseconds: 12330,
        observedCentiseconds: 1233,
        normalizedValue: 'reading-12330'
      }
    ];
    const sleeps: number[] = [];
    let captureIndex = 0;
    let readingIndex = 0;
    let fakeNow = 0;

    const progression = captureImageDerivedStopwatchProgression(
      {
        attemptId: 'vihs-real-vm-stopwatch-first-sample-retry',
        outputDirectory: tempRoot,
        imageDerivedStopwatchProgressionPath: path.join(tempRoot, 'image-derived-stopwatch-progression.json'),
        stopwatchMetadata: {
          metadataPath: '/tmp/live-stopwatch-metadata.json',
          payload: {
            updatedAtUtc: '2026-04-12T07:10:09.505Z',
            screenBounds: { x: 0, y: 0, width: 1920, height: 1200 },
            stripRect: { x: 134, y: 84, width: 1652, height: 108 }
          }
        },
        targetMonitor: 'windows-primary-laptop-screen',
        timingWindowOpenedAtUtc: '2026-04-12T07:10:09.505Z'
      },
      {
        nowMsImpl: () => fakeNow,
        sleepImpl: (milliseconds: number) => {
          fakeNow += milliseconds;
          sleeps.push(milliseconds);
        },
        captureScreenshotImpl: vi.fn(() => ({
          sha256: `frame-sha-${captureIndex}`,
          capturedAtUtc: captureTimes[captureIndex++]
        })),
        preprocessStopwatchImageForBinaryStripImpl: vi.fn(() => {}),
        parsePortableGrayMapImpl: vi.fn(() => ({})),
        extractBinaryStripReadingFromPortableGrayMapImpl: vi.fn(() => {
          const nextReading = extractedReadings[readingIndex++];
          if (nextReading instanceof Error) {
            throw nextReading;
          }
          return nextReading;
        })
      }
    );

    expect(progression.samples).toHaveLength(5);
    expect(progression.samples[0]).toMatchObject({
      targetRelativeMilliseconds: 0,
      captureRelativeMilliseconds: 335,
      observedRelativeMilliseconds: 0,
      observedText: '00:00:00.33',
      captureAttempts: 2
    });
    expect(progression.observedWindowMilliseconds).toBe(12000);
    expect(captureIndex).toBe(6);
    expect(sleeps).toContain(250);
  });

  it('extends sampling to the fifteen-second budget when the observed stopwatch window is still short at twelve seconds', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-stopwatch-extended-'));
    const captureTimes = [
      '2026-04-12T07:10:10.128Z',
      '2026-04-12T07:10:13.427Z',
      '2026-04-12T07:10:14.002Z',
      '2026-04-12T07:10:16.411Z',
      '2026-04-12T07:10:19.731Z',
      '2026-04-12T07:10:22.505Z'
    ];
    const readings = [
      600,
      3920,
      4490,
      6900,
      10220,
      13000
    ];
    let captureIndex = 0;
    let readingIndex = 0;
    let fakeNow = 0;

    const progression = captureImageDerivedStopwatchProgression(
      {
        attemptId: 'vihs-real-vm-stopwatch-extended-window',
        outputDirectory: tempRoot,
        imageDerivedStopwatchProgressionPath: path.join(tempRoot, 'image-derived-stopwatch-progression.json'),
        stopwatchMetadata: {
          metadataPath: '/tmp/live-stopwatch-metadata.json',
          payload: {
            updatedAtUtc: '2026-04-12T07:10:09.505Z',
            screenBounds: { x: 0, y: 0, width: 1920, height: 1200 },
            stripRect: { x: 134, y: 84, width: 1652, height: 108 }
          }
        },
        targetMonitor: 'windows-primary-laptop-screen',
        timingWindowOpenedAtUtc: '2026-04-12T07:10:09.505Z'
      },
      {
        nowMsImpl: () => fakeNow,
        sleepImpl: (milliseconds: number) => {
          fakeNow += milliseconds;
        },
        captureScreenshotImpl: () => ({
          sha256: `frame-sha-${captureIndex}`,
          capturedAtUtc: captureTimes[captureIndex++]
        }),
        preprocessStopwatchImageForBinaryStripImpl: () => {},
        parsePortableGrayMapImpl: () => ({}),
        extractBinaryStripReadingFromPortableGrayMapImpl: () => {
          const observedMilliseconds = readings[readingIndex++];
          return {
            observedMilliseconds,
            observedCentiseconds: observedMilliseconds / 10,
            normalizedValue: `reading-${observedMilliseconds}`
          };
        }
      }
    );

    expect(progression.samplePlanMilliseconds).toEqual([
      0, 3000, 6000, 9000, 12000, 15000
    ]);
    expect(progression.observedWindowMilliseconds).toBe(12400);
    expect(progression.samples).toHaveLength(6);
    expect(progression.samples[5]).toMatchObject({
      targetRelativeMilliseconds: 15000,
      captureRelativeMilliseconds: 13000,
      observedRelativeMilliseconds: 12400
    });
  });

  it('retains one authoritative same-attempt timing-validation receipt before kickoff', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-stopwatch-validation-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);

    initializeVmLiveSelfTestContract(
      {
        attemptId: 'vihs-real-vm-stopwatch-authoritative',
        outputDirectory: tempRoot,
        paths,
        canonicalLiveTarget: 'windows-primary-laptop-screen'
      }
    );
    primeStopwatchTimingValidationContract(
      paths,
      {
        processId: 2222,
        launchedAtUtc: '2026-04-11T09:00:07.000Z'
      },
      {
        metadataPath: '/tmp/live-stopwatch-metadata.json',
        payload: {
          updatedAtUtc: '2026-04-11T09:00:07.250Z',
          screenBounds: { x: 0, y: 0, width: 1920, height: 1200 },
          stripRect: { x: 134, y: 84, width: 1652, height: 108 }
        }
      }
    );

    const receipt = retainVmLiveStopwatchTimingValidation(
      {
        attemptId: 'vihs-real-vm-stopwatch-authoritative',
        paths,
        stopwatchMetadata: {
          metadataPath: '/tmp/live-stopwatch-metadata.json',
          payload: {
            updatedAtUtc: '2026-04-11T09:00:07.250Z',
            screenBounds: { x: 0, y: 0, width: 1920, height: 1200 },
            stripRect: { x: 134, y: 84, width: 1652, height: 108 }
          }
        },
        targetMonitor: 'windows-primary-laptop-screen'
      },
      {
        captureImageDerivedStopwatchProgressionImpl: (options: Record<string, unknown>) => {
          const progression = {
            schemaVersion: 'mprr-real-vm-live-stopwatch-image-derived-progression-v1',
            attemptId: 'vihs-real-vm-stopwatch-authoritative',
            targetMonitor: 'windows-primary-laptop-screen',
            observedWindowMilliseconds: 12000,
            samples: [
              0, 3000, 6000, 9000, 12000
            ].map((relativeMilliseconds, index) => ({
              sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
              targetRelativeMilliseconds: relativeMilliseconds,
              captureRelativeMilliseconds: relativeMilliseconds + 20,
              observedDisplayMilliseconds: relativeMilliseconds + 40,
              observedRelativeMilliseconds: relativeMilliseconds,
              observedCentiseconds: relativeMilliseconds / 10,
              observedText:
                index === 0
                  ? '00:00:00.00'
                  : `00:00:${String(Math.floor(relativeMilliseconds / 1000)).padStart(2, '0')}.00`
            }))
          };
          writeJson(options.imageDerivedStopwatchProgressionPath as string, progression);
          return progression;
        },
        buildShortPacketTimingEvidenceImpl: (options: Record<string, unknown>) => {
          const evidence = {
            schemaVersion: 'mprr-real-vm-live-stopwatch-short-packet-timing-evidence-v1',
            frames: [
              0, 3000, 6000, 9000, 12000
            ].map((relativeMilliseconds, index) => ({
              sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
              frameId: 1000 + index,
              payloadDescriptorId: 2000 + index,
              relativeMilliseconds,
              frameStartTimingTicks64: 1000000 + (relativeMilliseconds * 10000),
              frameEndTimingTicks64: 1009000 + (relativeMilliseconds * 10000)
            }))
          };
          writeJson(options.shortPacketTimingEvidencePath as string, evidence);
          return evidence;
        },
        buildLongPacketTimingEvidenceImpl: (options: Record<string, unknown>) => {
          const evidence = {
            schemaVersion: 'mprr-real-vm-live-stopwatch-long-packet-timing-evidence-v1',
            frames: [
              0, 3000, 6000, 9000, 12000
            ].map((relativeMilliseconds, index) => ({
              sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
              frameId: 1000 + index,
              payloadDescriptorId: 2000 + index,
              relativeMilliseconds,
              framePayloadTimingTicks64: 1005000 + (relativeMilliseconds * 10000),
              orderingStatus: 'frame-start-before-payload-before-frame-end'
            }))
          };
          writeJson(options.longPacketTimingEvidencePath as string, evidence);
          return evidence;
        },
        buildPacketComparisonsImpl: () => ({
          shortPacketTimingComparison: {
            comparedSampleCount: 5,
            meanSkewMilliseconds: 0,
            maxAbsoluteSkewMilliseconds: 0,
            jitterStandardDeviationMilliseconds: 0,
            samples: []
          },
          longPacketTimingComparison: {
            comparedSampleCount: 5,
            meanSkewMilliseconds: 0,
            maxAbsoluteSkewMilliseconds: 0,
            jitterStandardDeviationMilliseconds: 0,
            orderedFrameCount: 5,
            samples: []
          },
          orderingInvalid: false
        })
      }
    );

    expect(receipt).toMatchObject({
      receiptStatus: 'authoritative',
      enforcementStatus: 'fail-closed-before-kickoff',
      observedWindowMilliseconds: 12000,
      observedSampleCount: 5,
      validationOutcome: {
        authorityStatus: 'authoritative',
        reason: 'authoritative-same-attempt-stopwatch-timing-validation-retained',
        orderingClassification: 'frame-start-before-payload-before-frame-end'
      },
      blockingReasons: []
    });

    expect(fs.existsSync(paths.liveStopwatchTimingValidationReceiptPath)).toBe(true);
    expect(
      fs.existsSync(
        path.join(paths.stopwatchTimingValidationDirectory, 'image-derived-stopwatch-progression.json')
      )
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(paths.stopwatchTimingValidationDirectory, 'short-packet-timing-evidence.json')
      )
    ).toBe(true);
    expect(
      fs.existsSync(
        path.join(paths.stopwatchTimingValidationDirectory, 'long-packet-timing-evidence.json')
      )
    ).toBe(true);

    const retainedReceipt = readJsonIfExists(paths.liveStopwatchTimingValidationReceiptPath);
    expect(retainedReceipt.validationOutcome.authorityStatus).toBe('authoritative');
  });

  it('uses the retained extended sample plan when building short and long packet timing evidence', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-real-vm-stopwatch-extended-plan-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);
    const observedSamplePlan = [0, 3000, 6000, 9000, 12000, 15000];
    const builtShortSamplePlans: number[][] = [];
    const builtLongSamplePlans: number[][] = [];

    initializeVmLiveSelfTestContract(
      {
        attemptId: 'vihs-real-vm-stopwatch-extended-plan',
        outputDirectory: tempRoot,
        paths,
        canonicalLiveTarget: 'windows-primary-laptop-screen'
      }
    );
    primeStopwatchTimingValidationContract(
      paths,
      {
        processId: 3333,
        launchedAtUtc: '2026-04-11T09:00:07.000Z'
      },
      {
        metadataPath: '/tmp/live-stopwatch-metadata.json',
        payload: {
          updatedAtUtc: '2026-04-11T09:00:07.250Z',
          screenBounds: { x: 0, y: 0, width: 1920, height: 1200 },
          stripRect: { x: 134, y: 84, width: 1652, height: 108 }
        }
      }
    );

    const receipt = retainVmLiveStopwatchTimingValidation(
      {
        attemptId: 'vihs-real-vm-stopwatch-extended-plan',
        paths,
        stopwatchMetadata: {
          metadataPath: '/tmp/live-stopwatch-metadata.json',
          payload: {
            updatedAtUtc: '2026-04-11T09:00:07.250Z',
            screenBounds: { x: 0, y: 0, width: 1920, height: 1200 },
            stripRect: { x: 134, y: 84, width: 1652, height: 108 }
          }
        },
        targetMonitor: 'windows-primary-laptop-screen'
      },
      {
        captureImageDerivedStopwatchProgressionImpl: (options: Record<string, unknown>) => {
          const progression = {
            schemaVersion: 'mprr-real-vm-live-stopwatch-image-derived-progression-v1',
            attemptId: 'vihs-real-vm-stopwatch-extended-plan',
            targetMonitor: 'windows-primary-laptop-screen',
            samplePlanMilliseconds: observedSamplePlan,
            observedWindowMilliseconds: 12340,
            samples: observedSamplePlan.map((relativeMilliseconds, index) => ({
              sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
              targetRelativeMilliseconds: relativeMilliseconds,
              captureRelativeMilliseconds: relativeMilliseconds,
              observedDisplayMilliseconds: relativeMilliseconds + 600,
              observedRelativeMilliseconds: index === 0 ? 0 : relativeMilliseconds - observedSamplePlan[0],
              observedCentiseconds: (relativeMilliseconds + 600) / 10,
              observedText: `00:00:${String(Math.floor((relativeMilliseconds + 600) / 1000)).padStart(2, '0')}.00`
            }))
          };
          writeJson(options.imageDerivedStopwatchProgressionPath as string, progression);
          return progression;
        },
        buildShortPacketTimingEvidenceImpl: (options: Record<string, unknown>) => {
          builtShortSamplePlans.push([...(options.samplePlanMilliseconds as number[])]);
          const evidence = {
            schemaVersion: 'mprr-real-vm-live-stopwatch-short-packet-timing-evidence-v1',
            frames: observedSamplePlan.map((relativeMilliseconds, index) => ({
              sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
              frameId: 1000 + index,
              payloadDescriptorId: 2000 + index,
              relativeMilliseconds,
              frameStartTimingTicks64: 1000000 + (relativeMilliseconds * 10000),
              frameEndTimingTicks64: 1009000 + (relativeMilliseconds * 10000)
            }))
          };
          writeJson(options.shortPacketTimingEvidencePath as string, evidence);
          return evidence;
        },
        buildLongPacketTimingEvidenceImpl: (options: Record<string, unknown>, shortEvidence: Record<string, unknown>) => {
          builtLongSamplePlans.push(
            ((shortEvidence.frames as Record<string, unknown>[]) ?? []).map(
              (frame) => frame.relativeMilliseconds as number
            )
          );
          const evidence = {
            schemaVersion: 'mprr-real-vm-live-stopwatch-long-packet-timing-evidence-v1',
            frames: observedSamplePlan.map((relativeMilliseconds, index) => ({
              sampleId: `stopwatch-sample-${String(index).padStart(4, '0')}`,
              frameId: 1000 + index,
              payloadDescriptorId: 2000 + index,
              relativeMilliseconds,
              framePayloadTimingTicks64: 1005000 + (relativeMilliseconds * 10000),
              orderingStatus: 'frame-start-before-payload-before-frame-end'
            }))
          };
          writeJson(options.longPacketTimingEvidencePath as string, evidence);
          return evidence;
        },
        buildPacketComparisonsImpl: () => ({
          shortPacketTimingComparison: {
            comparedSampleCount: observedSamplePlan.length,
            meanSkewMilliseconds: 0,
            maxAbsoluteSkewMilliseconds: 0,
            jitterStandardDeviationMilliseconds: 0,
            samples: []
          },
          longPacketTimingComparison: {
            comparedSampleCount: observedSamplePlan.length,
            meanSkewMilliseconds: 0,
            maxAbsoluteSkewMilliseconds: 0,
            jitterStandardDeviationMilliseconds: 0,
            orderedFrameCount: observedSamplePlan.length,
            samples: []
          },
          orderingInvalid: false
        })
      }
    );

    expect(receipt.receiptStatus).toBe('authoritative');
    expect(builtShortSamplePlans).toEqual([observedSamplePlan]);
    expect(builtLongSamplePlans).toEqual([observedSamplePlan]);
  });
});
