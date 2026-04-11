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
  'runReviewCaptureDualPacketTimingAuthorityContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedInterfaceContractSchema: string;
  expectedHeartbeatContractSchema: string;
};

describe('runReviewCaptureDualPacketTimingAuthorityContract script', () => {
  it('retains the governed timing-authority interface and heartbeat contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-timing-'));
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
    const payload = JSON.parse(result.stdout);
    expect(payload).toMatchObject({
      schemaVersion: script.expectedReceiptSchema,
      authoritativeOutcome: 'authoritative',
      outputDirectory,
      implementedRequirements: ['MPRR-REQ-086', 'MPRR-REQ-100'],
      timingAuthoritySummary: {
        timingAuthorityId: 'dual-packet-timing-authority',
        accessMode: 'memory-mapped-shared-page',
        timingSourceKind: 'hardware-backed-high-resolution-monotonic-counter',
        lateReadThresholdMicroseconds: 250,
        writerConsumers: ['short-packet-writer', 'long-packet-writer']
      }
    });

    const interfaceContract = JSON.parse(
      fs.readFileSync(payload.interfaceContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const heartbeatContract = JSON.parse(
      fs.readFileSync(payload.heartbeatContractPath, 'utf8').replace(/^\uFEFF/, '')
    );

    expect(interfaceContract).toMatchObject({
      schemaVersion: script.expectedInterfaceContractSchema,
      runtimeFileName: 'timing-authority-interface.json',
      timingAuthorityId: 'dual-packet-timing-authority',
      timingSourceKind: 'hardware-backed-high-resolution-monotonic-counter',
      accessMode: 'memory-mapped-shared-page',
      tickBitWidth: 64,
      lateReadThresholdMicroseconds: 250
    });
    expect(interfaceContract.writerConsumers).toEqual(
      expect.arrayContaining(['short-packet-writer', 'long-packet-writer'])
    );
    expect(interfaceContract.faultClasses).toEqual(
      expect.arrayContaining([
        'timing-source-unavailable',
        'timing-read-late',
        'timing-non-monotonic'
      ])
    );

    expect(heartbeatContract).toMatchObject({
      schemaVersion: script.expectedHeartbeatContractSchema,
      runtimeFileName: 'timing-authority-heartbeat.json'
    });
    expect(heartbeatContract.requiredFields).toEqual(
      expect.arrayContaining([
        'timingAuthorityId',
        'timingSourceIdentity',
        'heartbeatIssuedAtUtc',
        'latestTick64',
        'monotonicityState',
        'accessMode',
        'lastObservedReadLatencyMicroseconds',
        'unavailableFaultObserved',
        'lateFaultObserved',
        'nonMonotonicFaultObserved'
      ])
    );
    expect(heartbeatContract.faultClasses).toEqual(
      expect.arrayContaining([
        'timing-source-unavailable',
        'timing-read-late',
        'timing-non-monotonic'
      ])
    );
  });
});
