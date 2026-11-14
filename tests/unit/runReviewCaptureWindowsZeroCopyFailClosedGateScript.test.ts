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
  'runReviewCaptureWindowsZeroCopyFailClosedGate.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  requiredProofIds: string[];
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function seedAuthoritativeWindowsZeroCopyProofSet(tempRoot: string) {
  const proofRoot = path.join(tempRoot, 'windows-zero-copy-proof');
  const pressureRoot = path.join(tempRoot, 'windows-zero-copy-pressure');
  const generatedAtUtc = new Date().toISOString();

  const proofAttemptRoot = path.join(proofRoot, 'attempt-a');
  fs.mkdirSync(path.join(proofAttemptRoot, 'control'), { recursive: true });
  fs.mkdirSync(path.join(proofAttemptRoot, 'short-packet'), { recursive: true });
  const touch = (relativePath: string) => {
    const absolutePath = path.join(proofAttemptRoot, relativePath);
    fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
    fs.writeFileSync(absolutePath, 'ok', 'utf8');
    return relativePath;
  };

  writeJson(path.join(proofAttemptRoot, 'windows-zero-copy-short-ring-receipt.json'), {
    SchemaVersion: 'mprr-windows-zero-copy-short-ring-proof-v1',
    GeneratedAtUtc: generatedAtUtc,
    OutputDirectory: proofAttemptRoot,
    AuthoritativeOutcome: 'authoritative',
    BlockJournalPath: touch('control/block-journal.jsonl'),
    EventWindowJournalPath: touch('control/event-window-journal.jsonl'),
    PersistenceJournalPath: touch('control/persistence-journal.jsonl'),
    ActionLogPath: touch('control/action-log.jsonl'),
    PersistedRangeIndexPath: touch('control/persisted-range-index.json'),
    RecoveryClassificationPath: touch('control/recovery-classification.json'),
    SourceShortPacketPath: touch('short-packet/source-short.tdms'),
    DualPacketBridgeSummary: {
      AuthoritativeOutcome: 'authoritative',
      ManifestPath: touch('dual-packet-manifest.json'),
      CorrelationReceiptPath: touch('dual-packet-correlation-receipt.json'),
      ShortPacketPath: touch('short.tdms'),
      LongPacketPath: touch('long.tdms')
    }
  });

  const pressureAttemptRoot = path.join(pressureRoot, 'attempt-a');
  fs.mkdirSync(pressureAttemptRoot, { recursive: true });
  writeJson(path.join(pressureAttemptRoot, 'windows-zero-copy-pressure-receipt-set.json'), {
    schemaVersion: 'mprr-windows-zero-copy-pressure-receipt-set-v1',
    generatedAtUtc,
    authoritativeOutcome: 'authoritative',
    profileResults: [
      { profileName: 'overflow-pressure', profileOutcome: 'authoritative' },
      { profileName: 'reclaim-pressure', profileOutcome: 'authoritative' },
      { profileName: 'live-long-pressure', profileOutcome: 'authoritative' },
      { profileName: 'crash-recovery', profileOutcome: 'authoritative' }
    ]
  });

  return { proofRoot, pressureRoot };
}

describe('runReviewCaptureWindowsZeroCopyFailClosedGate script', () => {
  it('passes when the latest zero-copy proof and pressure receipts are recent and authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-gate-pass-'));
    const { proofRoot, pressureRoot } = seedAuthoritativeWindowsZeroCopyProofSet(tempRoot);
    const outputPath = path.join(tempRoot, 'gate', 'windows-zero-copy-fail-closed-gate.json');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--proof-root',
        proofRoot,
        '--pressure-root',
        pressureRoot,
        '--output-path',
        outputPath,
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
      schemaVersion: script.expectedReceiptSchema,
      gateStatus: 'authoritative',
      nextAdvisedAction: 'allow-downstream-promotion',
      blockingReasons: []
    });
    expect(payload.requiredProofIds).toEqual(script.requiredProofIds);
    expect(payload.requiredProofSet).toHaveLength(script.requiredProofIds.length);
    for (const proof of payload.requiredProofSet as Array<Record<string, unknown>>) {
      expect(proof.status).toBe('authoritative');
    }
    expect(fs.existsSync(outputPath)).toBe(true);
  });

  it('fails closed when one required pressure profile is non-authoritative', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-gate-fail-'));
    const { proofRoot, pressureRoot } = seedAuthoritativeWindowsZeroCopyProofSet(tempRoot);
    const pressureReceiptPath = path.join(
      pressureRoot,
      'attempt-a',
      'windows-zero-copy-pressure-receipt-set.json'
    );
    writeJson(pressureReceiptPath, {
      schemaVersion: 'mprr-windows-zero-copy-pressure-receipt-set-v1',
      generatedAtUtc: new Date().toISOString(),
      authoritativeOutcome: 'non-authoritative',
      profileResults: [
        { profileName: 'overflow-pressure', profileOutcome: 'authoritative' },
        { profileName: 'reclaim-pressure', profileOutcome: 'non-authoritative' },
        { profileName: 'live-long-pressure', profileOutcome: 'authoritative' },
        { profileName: 'crash-recovery', profileOutcome: 'authoritative' }
      ]
    });
    const outputPath = path.join(tempRoot, 'gate', 'windows-zero-copy-fail-closed-gate.json');

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--proof-root',
        proofRoot,
        '--pressure-root',
        pressureRoot,
        '--output-path',
        outputPath,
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
      schemaVersion: script.expectedReceiptSchema,
      gateStatus: 'blocked',
      nextAdvisedAction: 'rerun-windows-zero-copy-proof-and-pressure-profiles'
    });
    expect(payload.blockingReasons).toEqual([
      'non-authoritative-windows-zero-copy-pressure-evidence',
      'failed-windows-zero-copy-pressure-profiles'
    ]);
  });
});
