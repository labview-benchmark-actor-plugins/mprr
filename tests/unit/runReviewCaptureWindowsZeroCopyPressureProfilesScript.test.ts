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
  'runReviewCaptureWindowsZeroCopyPressureProfiles.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedProfileReceiptSchema: string;
  expectedReceiptSetSchema: string;
};

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

function writeSelfTestInputs(root: string) {
  const surfaceMetadataPath = path.join(root, 'surface-metadata.json');
  const groundTruthLedgerPath = path.join(root, 'ground-truth-ledger.json');

  writeJson(surfaceMetadataPath, {
    schemaVersion: 'mprr-self-test-surface-v1',
    surfaceId: 'mprr-windows-primary-monitor-self-test'
  });
  writeJson(groundTruthLedgerPath, {
    schemaVersion: 'mprr-self-test-ground-truth-ledger-v1'
  });

  return { surfaceMetadataPath, groundTruthLedgerPath };
}

function killStaleZeroCopyProcesses() {
  const command = [
    "$procs = Get-CimInstance Win32_Process | Where-Object {",
    "  ($_.CommandLine -like '*ReviewCaptureWindowsZeroCopyRing*') -or",
    "  ($_.CommandLine -like '*runReviewCaptureWindowsZeroCopyShortRing.js*')",
    "}",
    'foreach ($proc in $procs) {',
    '  try { Stop-Process -Id $proc.ProcessId -Force -ErrorAction Stop } catch {}',
    '}'
  ].join('\n');

  spawnSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );
}

describe('runReviewCaptureWindowsZeroCopyPressureProfiles script', () => {
  it(
    'retains authoritative overflow, reclaim-pressure, live-long-pressure, and crash-recovery profile evidence',
    { timeout: 30000 },
    () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-pressure-'));
    const { surfaceMetadataPath, groundTruthLedgerPath } = writeSelfTestInputs(tempRoot);
    const outputDirectory = path.join(tempRoot, 'pressure-output');

    killStaleZeroCopyProcesses();

    const result = spawnSync(
      'node',
      [
        scriptPath,
        '--surface-metadata-path',
        surfaceMetadataPath,
        '--ground-truth-ledger-path',
        groundTruthLedgerPath,
        '--output-dir',
        outputDirectory,
        '--attempt-id',
        'mprr-windows-zero-copy-pressure-smoke',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    killStaleZeroCopyProcesses();

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSetSchema,
      attemptId: 'mprr-windows-zero-copy-pressure-smoke',
      outputDirectory,
      authoritativeOutcome: 'authoritative',
      profilesExecuted: ['overflow-pressure', 'reclaim-pressure', 'live-long-pressure', 'crash-recovery']
    });

    const profileResults = payload.profileResults as Array<Record<string, unknown>>;
    expect(profileResults).toHaveLength(4);
    const byName = new Map(profileResults.map((profile) => [String(profile.profileName), profile]));

    expect(byName.get('overflow-pressure')).toMatchObject({
      schemaVersion: script.expectedProfileReceiptSchema,
      profileClass: 'admission-control',
      runAuthorityStatus: 'blocked-before-capture',
      profileOutcome: 'authoritative',
      profileExpectationSatisfied: true,
      blockingReason: 'admission-control-blocked'
    });

    expect(byName.get('reclaim-pressure')).toMatchObject({
      schemaVersion: script.expectedProfileReceiptSchema,
      profileClass: 'runtime-reclaim-pressure',
      runAuthorityStatus: 'non-authoritative',
      profileOutcome: 'authoritative',
      profileExpectationSatisfied: true,
      blockingReason: null
    });

    expect(byName.get('crash-recovery')).toMatchObject({
      schemaVersion: script.expectedProfileReceiptSchema,
      profileClass: 'recovery-classification',
      runAuthorityStatus: 'non-authoritative',
      profileOutcome: 'authoritative',
      profileExpectationSatisfied: true,
      blockingReason: null
    });

    expect(byName.get('live-long-pressure')).toMatchObject({
      schemaVersion: script.expectedProfileReceiptSchema,
      profileClass: 'runtime-live-long-pressure',
      runAuthorityStatus: 'non-authoritative',
      profileOutcome: 'authoritative',
      profileExpectationSatisfied: true,
      blockingReason: null
    });

    const receiptPath = path.join(outputDirectory, 'windows-zero-copy-pressure-receipt-set.json');
    expect(fs.existsSync(receiptPath)).toBe(true);

    const reclaimProfile = byName.get('reclaim-pressure');
    const reclaimPressureClassificationPath = path.join(
      outputDirectory,
      String(reclaimProfile?.pressureClassificationPath)
    );
    const reclaimPressureClassification = readJson(reclaimPressureClassificationPath);
    expect(reclaimPressureClassification).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-pressure-classification-v1',
      ReclaimPressureObserved: true,
      ProducerBlockedUnderPressure: true,
      ShortPacketContinuityStatus: 'protected-via-producer-wait',
      LongPacketPressureDisposition: 'deferred-before-short-overwrite',
      RecommendedRunAuthorityStatus: 'non-authoritative'
    });

    const liveLongProfile = byName.get('live-long-pressure');
    const liveLongPressureClassificationPath = path.join(
      outputDirectory,
      String(liveLongProfile?.pressureClassificationPath)
    );
    const liveLongPressureClassification = readJson(liveLongPressureClassificationPath);
    expect(liveLongPressureClassification).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-pressure-classification-v1',
      ReclaimPressureObserved: true,
      ProducerBlockedUnderPressure: true,
      ShortPacketContinuityStatus: 'protected-via-producer-wait',
      LongPacketLagObserved: true,
      LongPacketPressureDisposition: 'incomplete-before-short-overwrite',
      PinnedShortOverwritePrevented: true,
      RecommendedRunAuthorityStatus: 'non-authoritative'
    });
    expect(
      Array.isArray(liveLongPressureClassification.LongPacketIncompleteBlockIds)
        ? liveLongPressureClassification.LongPacketIncompleteBlockIds.length
        : 0
    ).toBeGreaterThan(0);
    expect(
      Array.isArray(liveLongPressureClassification.LongPacketLiveBlockPaths)
        ? liveLongPressureClassification.LongPacketLiveBlockPaths.length
        : 0
    ).toBeGreaterThan(0);

    const crashProfile = byName.get('crash-recovery');
    const crashRecoveryClassificationPath = path.join(
      outputDirectory,
      String(crashProfile?.recoveryClassificationPath)
    );
    const crashRecoveryClassification = readJson(crashRecoveryClassificationPath);
    expect(crashRecoveryClassification).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-recovery-classification-v1',
      AuthoritativeOutcome: 'authoritative',
      CompleteArtifactCount: 2,
      IncompleteArtifactCount: 1,
      OrphanedArtifactCount: 1
    });
    }
  );
});
