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
  'runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpus.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSetSchema: string;
  defaultPlaybackCorpusId: string;
  defaultPlaybackCorpusRoot: string;
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureWindowsZeroCopyPacketHarnessPlaybackCorpus script', () => {
  it(
    'retains governed short and long packet source artifacts from the prerecorded playback corpus',
    { timeout: 30000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-playback-'));
      const outputDirectory = path.join(tempRoot, 'playback-output');

      const result = spawnSync(
        'node',
        [scriptPath, '--output-dir', outputDirectory, '--attempt-id', 'mprr-zero-copy-playback-smoke', '--json'],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        schemaVersion: script.expectedReceiptSetSchema,
        attemptId: 'mprr-zero-copy-playback-smoke',
        outputDirectory,
        payloadCorpusId: script.defaultPlaybackCorpusId,
        payloadSourceMode: 'prerecorded-playback',
        authoritativeOutcome: 'authoritative'
      });

      const scenarioResults = payload.scenarioResults as Array<Record<string, unknown>>;
      expect(scenarioResults).toHaveLength(4);
      for (const scenario of scenarioResults) {
        expect(scenario).toMatchObject({
          authoritativeOutcome: 'authoritative',
          payloadCorpusId: script.defaultPlaybackCorpusId,
          payloadSourceMode: 'prerecorded-playback'
        });
        expect(Number(scenario.verifiedPlaybackFileCount)).toBeGreaterThan(0);
        expect(String(scenario.corpusManifestPath)).toContain(
          path.join(script.defaultPlaybackCorpusId, 'corpus-manifest.json').replace(/\\/g, path.sep)
        );

        const scenarioOutputDirectory = String(scenario.outputDirectory);
        const manifestPath = path.join(scenarioOutputDirectory, 'packet-harness-manifest.json');
        const manifest = readJson(manifestPath);
        expect(manifest).toMatchObject({
          scenarioId: String(scenario.scenarioId),
          payloadCorpusId: script.defaultPlaybackCorpusId,
          payloadSourceMode: 'prerecorded-playback',
          playbackCorpus: {
            corpusId: script.defaultPlaybackCorpusId,
            verifiedScenarioId: String(scenario.scenarioId)
          }
        });

        const playbackCorpus = manifest.playbackCorpus as Record<string, unknown>;
        expect(String(playbackCorpus.manifestPath)).toContain(
          path.join(script.defaultPlaybackCorpusId, 'corpus-manifest.json').replace(/\\/g, path.sep)
        );
        expect(String(playbackCorpus.manifestSha256)).toHaveLength(64);
        expect(Array.isArray(playbackCorpus.verifiedFiles)).toBe(true);
        expect((playbackCorpus.verifiedFiles as Array<unknown>).length).toBeGreaterThan(0);
      }
    }
  );

  it(
    'fails closed when the referenced prerecorded corpus is missing',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-playback-missing-'));
      const missingCorpusRoot = path.join(tempRoot, 'missing-corpora');

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--scenario',
          'warmup-current-plus-next',
          '--payload-corpus-root',
          missingCorpusRoot,
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain('Missing prerecorded playback corpus directory');
    }
  );

  it(
    'fails closed when one prerecorded corpus payload drifts from the retained hash',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-playback-drift-'));
      const copiedCorpusRoot = path.join(tempRoot, 'copied-corpora');
      fs.cpSync(script.defaultPlaybackCorpusRoot, copiedCorpusRoot, { recursive: true });

      const driftedPayloadPath = path.join(
        copiedCorpusRoot,
        script.defaultPlaybackCorpusId,
        'payloads',
        'warmup-02.txt'
      );
      fs.appendFileSync(driftedPayloadPath, 'drifted\n', 'utf8');

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--scenario',
          'warmup-current-plus-next',
          '--payload-corpus-root',
          copiedCorpusRoot,
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          shell: false
        }
      );

      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("payload 'payloads/warmup-02.txt'");
      expect(result.stderr).toContain('do not match retained bytes');
    }
  );
});
