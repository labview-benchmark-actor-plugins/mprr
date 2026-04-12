import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildVmLiveSelfTestPaths,
  evaluateVmLiveSelfTestGate,
  writeJson
} = require('../../scripts/vmLiveSelfTestState.js');

function writeCompletedSurfaceReceipts(paths: Record<string, string>) {
  writeJson(paths.liveFiducialReceiptPath, {
    receiptStatus: 'completed',
    completedAtUtc: '2026-04-11T10:00:02.000Z'
  });
  writeJson(paths.liveStopwatchReceiptPath, {
    receiptStatus: 'completed',
    completedAtUtc: '2026-04-11T10:00:14.000Z'
  });
  writeJson(paths.liveSelfTestGateReceiptPath, {
    gateStatus: 'pending-live-attempt-proof',
    preKickoffSequence: []
  });
}

function writeTimingEvidenceFiles(paths: Record<string, string>) {
  const timingDirectory = path.join(
    path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
    '..'
  );
  fs.mkdirSync(path.resolve(timingDirectory), { recursive: true });
  const timingEvidenceDirectory = path.dirname(paths.liveStopwatchTimingValidationReceiptPath);
  fs.mkdirSync(timingEvidenceDirectory, { recursive: true });
  fs.writeFileSync(
    path.join(timingEvidenceDirectory, 'image-derived-stopwatch-progression.json'),
    '{}\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(timingEvidenceDirectory, 'short-packet-timing-evidence.json'),
    '{}\n',
    'utf8'
  );
  fs.writeFileSync(
    path.join(timingEvidenceDirectory, 'long-packet-timing-evidence.json'),
    '{}\n',
    'utf8'
  );
}

function writeTimingValidationReceipt(
  paths: Record<string, string>,
  overrides: Record<string, unknown>
) {
  writeJson(paths.liveStopwatchTimingValidationReceiptPath, {
    receiptStatus: 'authoritative',
    observedWindowMilliseconds: 12000,
    visibilityWindowSeconds: {
      minimumVisibleSeconds: 10,
      targetVisibleSeconds: 12,
      maximumVisibleSeconds: 15
    },
    validationOutcome: {
      authorityStatus: 'authoritative'
    },
    evidencePaths: {
      imageDerivedStopwatchProgressionPath: path.join(
        path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
        'image-derived-stopwatch-progression.json'
      ),
      shortPacketTimingEvidencePath: path.join(
        path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
        'short-packet-timing-evidence.json'
      ),
      longPacketTimingEvidencePath: path.join(
        path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
        'long-packet-timing-evidence.json'
      )
    },
    ...overrides
  });
}

describe('runVirtualBoxVmGuestReadyFromZero stopwatch timing budget gate', () => {
  it('fails closed when the observed stopwatch window is shorter than ten seconds', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-stopwatch-budget-short-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);
    writeCompletedSurfaceReceipts(paths);
    writeTimingEvidenceFiles(paths);
    writeTimingValidationReceipt(paths, {
      observedWindowMilliseconds: 9000
    });

    const gateReceipt = evaluateVmLiveSelfTestGate(paths, {
      startAcceptedAtUtc: '2026-04-11T10:00:01.000Z'
    });

    expect(gateReceipt.gateStatus).toBe('blocked');
    expect(gateReceipt.blockingReasons).toContain(
      'live-stopwatch-visible-window-shorter-than-minimum'
    );
  });

  it('fails closed when the observed stopwatch window exceeds the fifteen-second budget', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-stopwatch-budget-over-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);
    writeCompletedSurfaceReceipts(paths);
    writeTimingEvidenceFiles(paths);
    writeTimingValidationReceipt(paths, {
      observedWindowMilliseconds: 16000
    });

    const gateReceipt = evaluateVmLiveSelfTestGate(paths, {
      startAcceptedAtUtc: '2026-04-11T10:00:01.000Z'
    });

    expect(gateReceipt.gateStatus).toBe('blocked');
    expect(gateReceipt.blockingReasons).toContain(
      'live-stopwatch-visible-window-exceeded-maximum'
    );
  });

  it('fails closed when the timing-validation outcome is non-authoritative or missing evidence', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-stopwatch-budget-missing-'));
    const paths = buildVmLiveSelfTestPaths(tempRoot);
    writeCompletedSurfaceReceipts(paths);
    writeTimingValidationReceipt(paths, {
      receiptStatus: 'blocked',
      validationOutcome: {
        authorityStatus: 'blocked'
      },
      evidencePaths: {
        imageDerivedStopwatchProgressionPath: path.join(
          path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
          'missing-image.json'
        ),
        shortPacketTimingEvidencePath: path.join(
          path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
          'missing-short.json'
        ),
        longPacketTimingEvidencePath: path.join(
          path.dirname(paths.liveStopwatchTimingValidationReceiptPath),
          'missing-long.json'
        )
      }
    });

    const gateReceipt = evaluateVmLiveSelfTestGate(paths, {
      startAcceptedAtUtc: '2026-04-11T10:00:01.000Z'
    });

    expect(gateReceipt.gateStatus).toBe('blocked');
    expect(gateReceipt.blockingReasons).toContain(
      'live-stopwatch-timing-validation-not-authoritative'
    );
    expect(gateReceipt.blockingReasons).toContain(
      'imageDerivedStopwatchProgressionPath-missing'
    );
    expect(gateReceipt.blockingReasons).toContain(
      'shortPacketTimingEvidencePath-missing'
    );
    expect(gateReceipt.blockingReasons).toContain(
      'longPacketTimingEvidencePath-missing'
    );
  });
});
