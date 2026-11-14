import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..', '..');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharedContract = require(path.join(repoRoot, 'scripts', 'loadSharedContract.js')) as {
  checkSharedContractBindings: (contract: SharedContract, root?: string) => string[];
  defaultSharedContractPath: string;
  loadSharedContract: (contractPath?: string) => SharedContract;
  resolveContractId: (contract: SharedContract, identifier: string) => string | null;
  validateSharedContract: (payload: unknown) => SharedContract;
};

type SharedContract = {
  contractRevision: number;
  constants: Record<string, { value: number; boundTo?: Array<{ path: string; pattern: string }> }>;
  contracts: Array<Record<string, unknown> & { id: string; aliases: string[] }>;
};

function freshCopy(): SharedContract {
  return JSON.parse(fs.readFileSync(sharedContract.defaultSharedContractPath, 'utf8')) as SharedContract;
}

function binaryRecord(contract: SharedContract) {
  return contract.contracts.find((entry) => entry.kind === 'binary-record') as Record<string, unknown> & {
    fields: Array<{ name: string; offset: number; type: string }>;
    versionField: Record<string, unknown>;
    aliases: string[];
  };
}

describe('mprr shared contract fixture (TEST-UNIT-143)', () => {
  it('validates and agrees with the implementation constants and the requirement text', () => {
    const contract = sharedContract.loadSharedContract();
    expect(contract.contractRevision).toBeGreaterThanOrEqual(1);
    expect(sharedContract.checkSharedContractBindings(contract)).toEqual([]);
    expect(contract.constants.timingTicksPerMillisecond.value).toBe(10_000);
    expect(contract.constants.defaultBlockDurationMilliseconds.value).toBe(45_000);
    expect(contract.constants.admissionCapacitySafetyFactor.value).toBe(1.1);
  });

  it('keeps the downstream identifiers valid as aliases of the canonical identifiers', () => {
    const contract = sharedContract.loadSharedContract();
    expect(sharedContract.resolveContractId(contract, 'labview-benchmark-actor/capture-ring-packet@v1'))
      .toBe('mprr/capture-ring-packet@1');
    expect(sharedContract.resolveContractId(contract, 'labview-benchmark-actor/launch-capture@1'))
      .toBe('mprr/launch-capture@1');
    expect(sharedContract.resolveContractId(contract, 'labview-benchmark-actor/boot-benchmark-v1'))
      .toBe('mprr/boot-benchmark@1');
    expect(sharedContract.resolveContractId(contract, 'mprr/capture-ring-packet@1'))
      .toBe('mprr/capture-ring-packet@1');
    expect(sharedContract.resolveContractId(contract, 'labview-benchmark-actor/capture-ring-packet@v2')).toBeNull();
  });

  it('describes a contiguous 24-byte little-endian capture-ring packet that fails closed on other versions', () => {
    const packet = binaryRecord(sharedContract.loadSharedContract());
    expect(packet.recordBytes).toBe(24);
    expect(packet.fields.map((field) => [field.name, field.offset, field.type])).toEqual([
      ['timingTicks64', 0, 'u64'],
      ['frameIndex', 8, 'u32'],
      ['dhash64', 12, 'u64'],
      ['milestoneId', 20, 'u8'],
      ['flags', 21, 'u8'],
      ['packetVersion', 22, 'u8'],
      ['reserved', 23, 'u8']
    ]);
    expect(packet.versionField).toEqual({ name: 'packetVersion', value: 1, onOtherValue: 'fail-closed' });
  });

  it('rejects a broken layout, a repeated identifier, and a fail-open version rule', () => {
    const gap = freshCopy();
    binaryRecord(gap).fields[1].offset = 9;
    expect(() => sharedContract.validateSharedContract(gap)).toThrow(/must be contiguous/);

    const repeated = freshCopy();
    binaryRecord(repeated).aliases.push('labview-benchmark-actor/launch-capture@1');
    expect(() => sharedContract.validateSharedContract(repeated)).toThrow(/declared more than once/);

    const failOpen = freshCopy();
    binaryRecord(failOpen).versionField.onOtherValue = 'ignore';
    expect(() => sharedContract.validateSharedContract(failOpen)).toThrow(/fail closed/);

    const escaping = freshCopy();
    escaping.constants.defaultRingCapacityBytes.boundTo![0].path = '../outside.cs';
    expect(() => sharedContract.validateSharedContract(escaping)).toThrow(/inside the repository/);
  });

  it('reports drift between the fixture, the sources, and the requirement text', () => {
    const drifted = freshCopy();
    drifted.constants.defaultBlockDurationMilliseconds.value = 46_000;
    const mismatches = sharedContract.checkSharedContractBindings(
      sharedContract.validateSharedContract(drifted)
    );
    expect(mismatches.length).toBeGreaterThan(0);
    expect(mismatches.join('\n')).toContain('does not carry the value 46000');

    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shared-contract-'));
    try {
      for (const relativePath of ['docs/requirements/srs.md', 'docs/requirements/rtm.csv']) {
        const target = path.join(tempRoot, relativePath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(
          target,
          fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')
            .replace('with one `1.10` capacity safety factor over that horizon, ', '')
        );
      }
      const withoutSources = freshCopy();
      for (const constant of Object.values(withoutSources.constants)) {
        delete constant.boundTo;
      }
      const textDrift = sharedContract.checkSharedContractBindings(
        sharedContract.validateSharedContract(withoutSources),
        tempRoot
      );
      expect(textDrift).toEqual([
        'admissionCapacitySafetyFactor: MPRR-REQ-110 in docs/requirements/srs.md does not state `1.10` capacity safety factor.',
        'admissionCapacitySafetyFactor: MPRR-REQ-110 in docs/requirements/rtm.csv does not state `1.10` capacity safety factor.'
      ]);
    } finally {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });
});
