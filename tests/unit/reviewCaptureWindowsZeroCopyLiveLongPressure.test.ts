import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const pressureProfilesScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsZeroCopyPressureProfiles.js'
);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('Windows zero-copy live long-packet pressure proof', () => {
  it(
    'classifies long-packet incompleteness before pinned short-packet overwrite and retains live long block artifacts',
    { timeout: 30000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-live-long-pressure-'));
      const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
      const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
      const outputDirectory = path.join(tempRoot, 'pressure-output');

      writeJson(surfaceMetadataPath, {
        schemaVersion: 'mprr-self-test-surface-v1',
        surfaceId: 'mprr-windows-primary-monitor-self-test'
      });
      writeJson(groundTruthLedgerPath, {
        schemaVersion: 'mprr-self-test-ground-truth-ledger-v1'
      });

      const result = spawnSync(
        'node',
        [
          pressureProfilesScriptPath,
          '--surface-metadata-path',
          surfaceMetadataPath,
          '--ground-truth-ledger-path',
          groundTruthLedgerPath,
          '--output-dir',
          outputDirectory,
          '--attempt-id',
          'mprr-live-long-pressure-proof',
          '--profile',
          'live-long-pressure',
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        authoritativeOutcome: 'authoritative',
        profilesExecuted: ['live-long-pressure']
      });

      const profileResult = (payload.profileResults as Array<Record<string, unknown>>)[0];
      expect(profileResult).toMatchObject({
        profileName: 'live-long-pressure',
        profileClass: 'runtime-live-long-pressure',
        runAuthorityStatus: 'non-authoritative',
        profileOutcome: 'authoritative'
      });

      const pressureClassificationPath = path.join(
        outputDirectory,
        String(profileResult.pressureClassificationPath)
      );
      const pressureClassification = readJson(pressureClassificationPath);
      expect(pressureClassification).toMatchObject({
        SchemaVersion: 'mprr-windows-zero-copy-pressure-classification-v1',
        ReclaimPressureObserved: true,
        ProducerBlockedUnderPressure: true,
        ShortPacketContinuityStatus: 'protected-via-producer-wait',
        LongPacketLagObserved: true,
        LongPacketPressureDisposition: 'incomplete-before-short-overwrite',
        PinnedShortOverwritePrevented: true,
        RecommendedRunAuthorityStatus: 'non-authoritative'
      });

      const longPacketIncompleteBlockIds = Array.isArray(
        pressureClassification.LongPacketIncompleteBlockIds
      )
        ? (pressureClassification.LongPacketIncompleteBlockIds as Array<unknown>)
        : [];
      expect(longPacketIncompleteBlockIds.length).toBeGreaterThan(0);

      const longPacketLiveBlockPaths = Array.isArray(pressureClassification.LongPacketLiveBlockPaths)
        ? (pressureClassification.LongPacketLiveBlockPaths as Array<unknown>).map((entry) =>
            path.join(String(profileResult.outputDirectory), String(entry))
          )
        : [];
      expect(longPacketLiveBlockPaths.length).toBeGreaterThan(0);
      for (const filePath of longPacketLiveBlockPaths) {
        expect(fs.existsSync(filePath)).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(0);
      }

      const pressureJournalPath = path.join(
        outputDirectory,
        'live-long-pressure',
        'control',
        'pressure-journal.jsonl'
      );
      expect(fs.existsSync(pressureJournalPath)).toBe(true);
      const pressureJournal = fs
        .readFileSync(pressureJournalPath, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(
        pressureJournal.some(
          (entry) =>
            entry.EntryKind === 'reclaim-pressure-observed' &&
            entry.LongPacketPressureDisposition === 'incomplete-before-short-overwrite'
        )
      ).toBe(true);
      expect(
        pressureJournal.some((entry) => entry.EntryKind === 'long-packet-persisted')
      ).toBe(true);
    }
  );
});
