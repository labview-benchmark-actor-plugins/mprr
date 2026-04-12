import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildVmLiveSelfTestPaths,
  defaultStopwatchTimingValidationWindowSeconds,
  initializeVmLiveSelfTestContract,
  primeStopwatchTimingValidationContract,
  readJsonIfExists
} = require('../../scripts/vmLiveSelfTestState.js');

describe('vmLiveSelfTestState stopwatch timing validation contract', () => {
  it('retains one pending timing-validation receipt with same-attempt evidence paths', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-self-test-state-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);

    initializeVmLiveSelfTestContract(
      {
        attemptId: 'vihs-stopwatch-contract',
        outputDirectory: tempRoot,
        paths,
        canonicalLiveTarget: 'windows-primary-laptop-screen'
      }
    );

    const receipt = readJsonIfExists(paths.liveStopwatchTimingValidationReceiptPath);

    expect(receipt).toMatchObject({
      schemaVersion: 'mprr-real-vm-live-stopwatch-timing-validation-receipt-v1',
      receiptStatus: 'pending-contract',
      targetMonitor: 'windows-primary-laptop-screen',
      governedCompletionPoint: 'authoritative-timing-validation-retained',
      enforcementStatus: 'contract-only-until-follow-on-gate',
      visibilityWindowSeconds: defaultStopwatchTimingValidationWindowSeconds,
      evidencePaths: {
        liveFiducialReceiptPath: paths.liveFiducialReceiptPath,
        liveStopwatchReceiptPath: paths.liveStopwatchReceiptPath,
        imageDerivedStopwatchProgressionPath: path.join(
          paths.stopwatchTimingValidationDirectory,
          'image-derived-stopwatch-progression.json'
        ),
        shortPacketTimingEvidencePath: path.join(
          paths.stopwatchTimingValidationDirectory,
          'short-packet-timing-evidence.json'
        ),
        longPacketTimingEvidencePath: path.join(
          paths.stopwatchTimingValidationDirectory,
          'long-packet-timing-evidence.json'
        )
      },
      validationOutcome: {
        authorityStatus: 'pending',
        reason: 'timing-validation-contract-retained'
      }
    });
  });

  it('primes the timing-validation receipt after the stopwatch surface completes', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-self-test-prime-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);

    initializeVmLiveSelfTestContract(
      {
        attemptId: 'vihs-stopwatch-prime',
        outputDirectory: tempRoot,
        paths
      }
    );

    primeStopwatchTimingValidationContract(
      paths,
      {
        processId: 2222,
        launchedAtUtc: '2026-04-11T08:00:07.000Z'
      },
      {
        metadataPath: '/tmp/live-stopwatch-metadata.json',
        payload: {
          updatedAtUtc: '2026-04-11T08:00:19.000Z'
        }
      }
    );

    const receipt = readJsonIfExists(paths.liveStopwatchTimingValidationReceiptPath);

    expect(receipt).toMatchObject({
      receiptStatus: 'pending-follow-on-validation',
      timingWindowOpenedAtUtc: '2026-04-11T08:00:19.000Z',
      timingWindowSource: {
        processId: 2222,
        launchedAtUtc: '2026-04-11T08:00:07.000Z',
        metadataPath: '/tmp/live-stopwatch-metadata.json',
        metadataUpdatedAtUtc: '2026-04-11T08:00:19.000Z'
      }
    });
  });
});
