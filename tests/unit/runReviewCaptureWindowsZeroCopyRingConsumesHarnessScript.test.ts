import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsZeroCopyShortRing.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

describe('runReviewCaptureWindowsZeroCopyRingConsumesHarness script', () => {
  it('provisions legacy compatibility harness inputs through the packet-harness generator boundary', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-harness-compat-'));
    const outputDirectory = path.join(tempRoot, 'short-ring-output');
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        scenarioResults: [
          {
            outputDirectory: path.join(outputDirectory, 'packet-harness-inputs'),
            manifestPath: 'packet-harness-manifest.json'
          }
        ]
      }),
      stderr: ''
    }));

    const result = script.preparePacketHarnessInputs(
      {
        packetHarnessManifestPath: null,
        inputProvisioningMode: 'legacy-compatibility',
        payloadSourceMode: 'generated-synthetic',
        payloadCorpusId: 'generated-synthetic-v1',
        payloadCorpusRoot: null,
        rateProfileId: 'steady',
        scenarioId: 'steady-state-current-plus-next',
        blockDurationMilliseconds: 120,
        packetCount: 15,
        packetSpacingMilliseconds: 40,
        packetPayloadBytes: 6144
      },
      'mprr-zero-copy-compat',
      outputDirectory,
      {
        spawnImpl
      }
    );

    expect(result).toEqual({
      packetHarnessManifestPath: path.join(
        outputDirectory,
        'packet-harness-inputs',
        'packet-harness-manifest.json'
      ),
      provisioningMode: 'legacy-compatibility'
    });

    const compatibilityPlanPath = path.join(
      outputDirectory,
      'packet-harness-inputs',
      'compatibility-plan.json'
    );
    expect(fs.existsSync(compatibilityPlanPath)).toBe(true);
    const compatibilityPlan = JSON.parse(fs.readFileSync(compatibilityPlanPath, 'utf8')) as Record<
      string,
      unknown
    >;
    expect(compatibilityPlan).toMatchObject({
      schemaVersion: 'mprr-windows-zero-copy-packet-harness-compatibility-plan-v1',
      scenarioId: 'steady-state-current-plus-next',
      triggerWindowClass: 'steady-state'
    });
    expect((compatibilityPlan.framePlacements as Array<unknown>).length).toBe(15);
    expect(spawnImpl).toHaveBeenCalledWith(
      'node',
      expect.arrayContaining([
        expect.stringContaining('runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js'),
        '--compatibility-plan-path',
        compatibilityPlanPath
      ]),
      expect.objectContaining({ shell: false })
    );
  });

  it('stages retained packet-harness inputs into the proof output root', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-harness-stage-'));
    const retainedRoot = path.join(tempRoot, 'retained-harness');
    const stagedRoot = path.join(tempRoot, 'staged-harness');
    const manifestPath = path.join(retainedRoot, 'packet-harness-manifest.json');
    const schedulePath = path.join(retainedRoot, 'packet-harness-schedule.json');
    const shortPath = path.join(retainedRoot, 'source-short.tdms');
    const longPath = path.join(retainedRoot, 'source-long.tdms');

    writeJson(manifestPath, {
      plannedArtifacts: {
        schedulePath: 'packet-harness-schedule.json',
        shortPacketSourcePath: 'source-short.tdms',
        longPacketSourcePath: 'source-long.tdms'
      }
    });
    writeJson(schedulePath, {
      schemaVersion: 'mprr-windows-zero-copy-packet-harness-schedule-v1'
    });
    fs.writeFileSync(shortPath, Buffer.from('short'));
    fs.writeFileSync(longPath, Buffer.from('long'));

    const result = script.preparePacketHarnessInputs(
      {
        packetHarnessManifestPath: manifestPath,
        inputProvisioningMode: 'generator-cli'
      },
      'mprr-zero-copy-stage',
      path.join(tempRoot, 'output')
    );

    expect(result).toEqual({
      packetHarnessManifestPath: path.join(
        tempRoot,
        'output',
        'packet-harness-inputs',
        'packet-harness-manifest.json'
      ),
      provisioningMode: 'retained-harness-inputs'
    });
    expect(fs.existsSync(path.join(tempRoot, 'output', 'packet-harness-inputs', 'packet-harness-schedule.json'))).toBe(true);
    expect(fs.readFileSync(path.join(tempRoot, 'output', 'packet-harness-inputs', 'source-short.tdms'))).toEqual(
      Buffer.from('short')
    );
    expect(fs.readFileSync(path.join(tempRoot, 'output', 'packet-harness-inputs', 'source-long.tdms'))).toEqual(
      Buffer.from('long')
    );
  });
});
