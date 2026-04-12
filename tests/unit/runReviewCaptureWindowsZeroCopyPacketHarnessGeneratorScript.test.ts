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
  'runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSetSchema: string;
  governedScenarioIds: string[];
};

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureWindowsZeroCopyPacketHarnessGenerator script', () => {
  it(
    'retains governed short and long packet source artifacts for all generator scenarios',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-generator-'));
      const outputDirectory = path.join(tempRoot, 'generator-output');

      const result = spawnSync(
        'node',
        [scriptPath, '--output-dir', outputDirectory, '--attempt-id', 'mprr-zero-copy-generator-smoke', '--json'],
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
        attemptId: 'mprr-zero-copy-generator-smoke',
        outputDirectory,
        authoritativeOutcome: 'authoritative',
        governedScenarioIds: script.governedScenarioIds
      });

      const scenarioResults = payload.scenarioResults as Array<Record<string, unknown>>;
      expect(scenarioResults).toHaveLength(4);

      const byScenario = new Map(
        scenarioResults.map((scenario) => [String(scenario.scenarioId), scenario])
      );
      for (const scenarioId of script.governedScenarioIds) {
        const scenario = byScenario.get(scenarioId);
        expect(scenario).toBeTruthy();
        expect(scenario).toMatchObject({
          authoritativeOutcome: 'authoritative',
          shortPacketSourcePath: 'source-short.tdms',
          longPacketSourcePath: 'source-long.tdms',
          schedulePath: 'packet-harness-schedule.json',
          manifestPath: 'packet-harness-manifest.json',
          payloadCorpusId: 'generated-synthetic-v1',
          payloadSourceMode: 'generated-synthetic',
          verifiedPlaybackFileCount: 0,
          rateProfileId: 'steady'
        });

        const scenarioOutputDirectory = String(scenario?.outputDirectory);
        const shortPath = path.join(scenarioOutputDirectory, 'source-short.tdms');
        const longPath = path.join(scenarioOutputDirectory, 'source-long.tdms');
        const schedulePath = path.join(scenarioOutputDirectory, 'packet-harness-schedule.json');
        const manifestPath = path.join(scenarioOutputDirectory, 'packet-harness-manifest.json');

        expect(fs.existsSync(shortPath)).toBe(true);
        expect(fs.existsSync(longPath)).toBe(true);
        expect(fs.existsSync(schedulePath)).toBe(true);
        expect(fs.existsSync(manifestPath)).toBe(true);
        expect(fs.statSync(shortPath).size).toBeGreaterThan(0);
        expect(fs.statSync(longPath).size).toBeGreaterThan(0);

        const schedule = readJson(schedulePath);
        const manifest = readJson(manifestPath);
        expect(schedule).toMatchObject({
          schemaVersion: 'mprr-windows-zero-copy-packet-harness-schedule-v1',
          scenarioId,
          blockDurationMilliseconds: 45000,
          sourceArtifactHints: {
            shortPacketSourcePath: 'source-short.tdms',
            longPacketSourcePath: 'source-long.tdms'
          },
          governingRequirement: 'MPRR-REQ-116',
          governingAdr: 'ADR-0032'
        });
        expect(manifest).toMatchObject({
          schemaVersion: 'mprr-windows-zero-copy-packet-harness-manifest-v1',
          scenarioId,
          payloadCorpusId: 'generated-synthetic-v1',
          rateProfileId: 'steady',
          payloadSourceMode: 'generated-synthetic',
          playbackCorpus: null,
          plannedArtifacts: {
            shortPacketSourcePath: 'source-short.tdms',
            longPacketSourcePath: 'source-long.tdms',
            schedulePath: 'packet-harness-schedule.json'
          }
        });
        expect(Number(manifest.expectedShortPacketCount)).toBeGreaterThan(Number(manifest.expectedLongPacketCount));
        expect(Array.isArray(schedule.packetPlacementPlan)).toBe(true);
        expect((schedule.packetPlacementPlan as Array<unknown>).length).toBeGreaterThan(0);
      }

      const boundarySchedule = readJson(
        path.join(outputDirectory, 'boundary-crossing-current-plus-next', 'packet-harness-schedule.json')
      );
      const boundaryTriggers = boundarySchedule.triggerPlacements as Array<Record<string, unknown>>;
      expect(boundaryTriggers).toHaveLength(1);
      expect(Number(boundaryTriggers[0].relativeMilliseconds)).toBeGreaterThan(7 * 45_000 + 44_000);

      const warmupSchedule = readJson(
        path.join(outputDirectory, 'warmup-current-plus-next', 'packet-harness-schedule.json')
      );
      const logicalBlockIds = new Set(
        (warmupSchedule.packetPlacementPlan as Array<Record<string, unknown>>).map((entry) =>
          Number(entry.logicalBlockId)
        )
      );
      expect([...logicalBlockIds].sort((left, right) => left - right)).toEqual([0, 1]);
    }
  );
});
