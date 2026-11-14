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
  'runReviewCaptureDualPacketTransportContract.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSchema: string;
  expectedManifestContractSchema: string;
  expectedCorrelationContractSchema: string;
  expectedResponsibilityContractSchema: string;
};

describe('runReviewCaptureDualPacketTransportContract script', () => {
  it('retains the governed raw dual-packet artifact contract', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-dual-packet-contract-'));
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
      packetSchemaDecision: {
        currentFrozenTransportSchemaId: '1.0',
        successorPacketSchemaId: '2.0',
        governingAdrs: ['ADR-0021', 'ADR-0022', 'ADR-0023']
      },
      plannedRuntimeArtifacts: {
        shortPacketStreamPath: 'short.tdms',
        longPacketStreamPath: 'long.tdms',
        manifestPath: 'dual-packet-manifest.json',
        correlationReceiptPath: 'dual-packet-correlation-receipt.json'
      },
      primaryAnalysisSurface: 'short-packet',
      requiredProofArtifacts: [
        'short.tdms',
        'long.tdms',
        'dual-packet-manifest.json',
        'dual-packet-correlation-receipt.json'
      ]
    });

    const manifestContract = JSON.parse(
      fs.readFileSync(payload.manifestContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const correlationContract = JSON.parse(
      fs.readFileSync(payload.correlationContractPath, 'utf8').replace(/^\uFEFF/, '')
    );
    const responsibilitiesContract = JSON.parse(
      fs.readFileSync(payload.responsibilitiesPath, 'utf8').replace(/^\uFEFF/, '')
    );

    expect(manifestContract).toMatchObject({
      schemaVersion: script.expectedManifestContractSchema,
      runtimeFileName: 'dual-packet-manifest.json',
      transportSchemaDecision: {
        currentFrozenTransportSchemaId: '1.0',
        successorPacketSchemaId: '2.0',
        packetStructureAdr: 'ADR-0022'
      }
    });
    expect(manifestContract.requiredManifestFields).toContain('runId');
    expect(manifestContract.requiredManifestFields).toContain('timingAuthorityId');
    expect(manifestContract.requiredStreamArtifactFields).toContain('streamId');
    expect(manifestContract.requiredStreamArtifactFields).toContain('packetKindsRetained');

    expect(correlationContract).toMatchObject({
      schemaVersion: script.expectedCorrelationContractSchema,
      runtimeFileName: 'dual-packet-correlation-receipt.json'
    });
    expect(correlationContract.manifestScopedKeys).toEqual(
      expect.arrayContaining(['runId', 'attemptId', 'timingAuthorityId', 'triggerSessionId'])
    );
    expect(correlationContract.packetScopedKeys).toEqual(
      expect.arrayContaining([
        'streamId',
        'writerLocalSequence',
        'timingTicks64',
        'frameId',
        'payloadDescriptorId'
      ])
    );
    expect(correlationContract.requiredHandshakeKeys).toContain('triggerIssuedTick');
    expect(correlationContract.requiredPerFrameFields).toContain('shortFrameStartPacketSequence');
    expect(correlationContract.requiredPerFrameFields).toContain('longPayloadPacketSequences');
    expect(correlationContract.requiredPerFrameFields).toContain('shortFrameEndPacketSequence');

    expect(responsibilitiesContract).toMatchObject({
      schemaVersion: script.expectedResponsibilityContractSchema,
      shortPacketStream: {
        streamId: 'short-packet',
        runtimeFileName: 'short.tdms',
        role: 'primary-analysis-surface'
      },
      longPacketStream: {
        streamId: 'long-packet',
        runtimeFileName: 'long.tdms',
        role: 'payload-surface'
      }
    });
    expect(responsibilitiesContract.shortPacketStream.packetKinds).toEqual(
      expect.arrayContaining([
        'frame-start',
        'frame-end',
        'cursor-sample',
        'click',
        'keyboard',
        'operator-annotation',
        'ungoverned-trigger',
        'governed-trigger'
      ])
    );
    expect(responsibilitiesContract.longPacketStream.packetKinds).toEqual(
      expect.arrayContaining(['frame-payload', 'frame-payload-chunk'])
    );
  });
});
