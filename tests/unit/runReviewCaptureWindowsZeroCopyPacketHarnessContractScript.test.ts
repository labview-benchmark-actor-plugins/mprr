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
  'runReviewCaptureWindowsZeroCopyPacketHarnessContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedManifestContractSchema: string;
  expectedScheduleContractSchema: string;
  expectedPayloadCorpusContractSchema: string;
  expectedRateProfileContractSchema: string;
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const storageProfilesScript = require(
  path.resolve(
    __dirname,
    '..',
    '..',
    'scripts',
    'runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js'
  )
) as { defaultOutputRoot: string };

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('runReviewCaptureWindowsZeroCopyPacketHarnessContract script', () => {
  it('retains the governed packet-harness manifest contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-harness-contract-'));
    const outputDirectory = path.join(tempRoot, 'contract');

    const result = spawnSync(
      'node',
      [scriptPath, '--output-dir', outputDirectory, '--json'],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr || result.stdout).toBe(0);
    const payload = JSON.parse(result.stdout) as Record<string, unknown>;
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      governingRequirements: ['MPRR-REQ-115'],
      governingAdrs: ['ADR-0031', 'ADR-0032'],
      plannedRuntimeArtifacts: {
        manifestPath: 'packet-harness-manifest.json',
        schedulePath: 'packet-harness-schedule.json',
        shortPacketSourcePath: 'source-short.tdms',
        longPacketSourcePath: 'source-long.tdms'
      },
      governedScenarioIds: [
        'warmup-current-plus-next',
        'steady-state-current-plus-next',
        'late-steady-state-current-plus-next',
        'boundary-crossing-current-plus-next'
      ],
      governedPayloadSourceModes: ['generated-synthetic', 'prerecorded-playback']
    });
    expect(payload.governedRateProfileIds).toEqual(
      expect.arrayContaining([
        'steady',
        'burst',
        'jittered',
        'boundary-crossing',
        'reclaim-pressure',
        'asymmetric-short-vs-long',
        'real-E-near-full',
        'real-E-full'
      ])
    );

    const manifestContract = readJson(String((payload.contractArtifacts as Record<string, unknown>).manifestContractPath));
    const scheduleContract = readJson(String((payload.contractArtifacts as Record<string, unknown>).scheduleContractPath));
    const payloadCorpusContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).payloadCorpusContractPath)
    );
    const rateProfileContract = readJson(
      String((payload.contractArtifacts as Record<string, unknown>).rateProfileContractPath)
    );

    expect(manifestContract).toMatchObject({
      schemaVersion: script.expectedManifestContractSchema,
      runtimeFileName: 'packet-harness-manifest.json',
      primaryAnalysisSurface: 'short-packet',
      plannedArtifacts: {
        shortPacketSourcePath: 'source-short.tdms',
        longPacketSourcePath: 'source-long.tdms',
        schedulePath: 'packet-harness-schedule.json'
      }
    });
    expect(manifestContract.requiredManifestFields).toEqual(
      expect.arrayContaining([
        'attemptId',
        'scenarioId',
        'scheduleId',
        'payloadCorpusId',
        'rateProfileId',
        'payloadSourceMode',
        'expectedShortPacketCount',
        'expectedLongPacketCount',
        'expectedShortPacketBytes',
        'expectedLongPacketBytes'
      ])
    );

    expect(scheduleContract).toMatchObject({
      schemaVersion: script.expectedScheduleContractSchema,
      runtimeFileName: 'packet-harness-schedule.json',
      timingBase: {
        clockClass: 'monotonic-high-resolution',
        retainedTickField: 'timingTicks64'
      }
    });
    expect(scheduleContract.governedScenarioIds).toEqual(
      expect.arrayContaining([
        'warmup-current-plus-next',
        'steady-state-current-plus-next',
        'late-steady-state-current-plus-next',
        'boundary-crossing-current-plus-next'
      ])
    );
    expect(scheduleContract.requiredPacketPlacementFields).toEqual(
      expect.arrayContaining([
        'streamId',
        'packetKind',
        'timingTicks64',
        'frameId',
        'payloadDescriptorId',
        'payloadBytes'
      ])
    );

    expect(payloadCorpusContract).toMatchObject({
      schemaVersion: script.expectedPayloadCorpusContractSchema,
      runtimeFileName: 'packet-harness-payload-corpus.json',
      payloadSourceModes: ['generated-synthetic', 'prerecorded-playback']
    });
    expect(payloadCorpusContract.requiredPrerecordedPlaybackFields).toEqual(
      expect.arrayContaining(['relativePath', 'sha256', 'byteLength'])
    );

    expect(rateProfileContract).toMatchObject({
      schemaVersion: script.expectedRateProfileContractSchema,
      runtimeFileName: 'packet-harness-rate-profile.json',
      storagePressureProfiles: {
        storageTargetRoot: storageProfilesScript.defaultOutputRoot,
        reserveFileStrategy: 'reclaimable-reserve-file',
        realENearFullRemainingFreeSpaceGb: 100,
        sustainedBenchmarkMegabytesPerSecond: 150
      }
    });
    expect(rateProfileContract.governedRateProfileIds).toEqual(
      expect.arrayContaining([
        'steady',
        'burst',
        'jittered',
        'boundary-crossing',
        'reclaim-pressure',
        'asymmetric-short-vs-long',
        'real-E-near-full',
        'real-E-full'
      ])
    );
  });
});
