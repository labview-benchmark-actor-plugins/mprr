import { describe, expect, it } from 'vitest';

import * as fs from 'node:fs';
import * as path from 'node:path';

const programPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-self-test-surface',
  'Program.cs'
);

describe('ReviewCaptureSelfTestSurface ground-truth ledger contract', () => {
  it('retains the governed ledger schema and timing/event authority in source', () => {
    const source = fs.readFileSync(programPath, 'utf8');

    expect(source).toContain('mprr-self-test-ground-truth-ledger-v1');
    expect(source).toContain('clockId = "mprr-monotonic-centiseconds"');
    expect(source).toContain('periodicEventId = "stopwatch-tick"');
    expect(source).toContain('tickIntervalMilliseconds = 10');
    expect(source).toContain('checksumAlgorithm = "xor-byte-checksum"');
    expect(source).toContain('click-target-alpha-press');
    expect(source).toContain('click-target-beta-press');
    expect(source).toContain('click-target-gamma-press');
    expect(source).toContain('trigger-start-fire');
    expect(source).toContain('trigger-mark-fire');
    expect(source).toContain('trigger-stop-fire');
    expect(source).toContain('close-surface');
    expect(source).toContain('transientHighlightDurationMilliseconds = 450');
    expect(source).toContain('statusTextTemplate = "{eventId} at {timeText}."');
  });
});
