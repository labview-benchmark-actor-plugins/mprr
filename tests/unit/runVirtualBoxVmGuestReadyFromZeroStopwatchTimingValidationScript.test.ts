import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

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
  retainVmLiveStopwatchTimingValidation
} = require('../../scripts/vmLiveStopwatchTimingValidation.js');

describe('runVirtualBoxVmGuestReadyFromZero stopwatch timing validation', () => {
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
});
