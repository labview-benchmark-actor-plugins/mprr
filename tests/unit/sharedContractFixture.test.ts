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
    reservedMilestoneIdRange: number[];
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

    const noMilestones = freshCopy();
    delete (binaryRecord(noMilestones) as Record<string, unknown>).milestoneIds;
    expect(() => sharedContract.validateSharedContract(noMilestones)).toThrow(/milestoneIds must be one non-empty map/);

    const milestoneGap = freshCopy();
    binaryRecord(milestoneGap).reservedMilestoneIdRange = [10, 255];
    expect(() => sharedContract.validateSharedContract(milestoneGap)).toThrow(/start right after/);

    const unbound = freshCopy();
    unbound.constants.blocksPerHorizon = { value: 4, unit: 'logical time blocks', requirement: 'MPRR-REQ-106' } as never;
    expect(() => sharedContract.validateSharedContract(unbound)).toThrow(/must be bound/);

    const nullableOutside = freshCopy();
    const launch = nullableOutside.contracts.find((entry) => entry.kind === 'json-record')!;
    (launch.nullableFrameFields as string[]).push('counters');
    expect(() => sharedContract.validateSharedContract(nullableOutside)).toThrow(/nullableFrameFields must be a subset/);

    const unclosed = freshCopy();
    unclosed.constants.defaultRingCapacityBytes.boundTo![1].pattern = 'configuredCapacityBytes: 58_000';
    expect(() => sharedContract.validateSharedContract(unclosed)).toThrow(/followed by/);

    const unprefixed = freshCopy();
    unprefixed.constants.defaultBlockDurationMilliseconds.boundTo![0].pattern = '45_000;';
    expect(() => sharedContract.validateSharedContract(unprefixed)).toThrow(/preceded by an identifier and an operator/);

    const signFlip = freshCopy();
    const fiveSite = signFlip.constants.nonAuthoritativeBoundaryVariationPercent.boundTo![0];
    fiveSite.pattern = fiveSite.pattern.replace('<= 5.0', '<= -5.0');
    expect(() => sharedContract.validateSharedContract(signFlip)).toThrow(/preceded by an identifier and an operator/);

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
    expect(mismatches.join('\n')).toContain('does not carry exactly the value 46000');

    // A pattern or wording edited to a number that merely contains the old value must still be reported.
    const substringDrift = freshCopy();
    const fiveBinding = substringDrift.constants.nonAuthoritativeBoundaryVariationPercent.boundTo![0];
    fiveBinding.pattern = fiveBinding.pattern.replace('<= 5.0', '<= 15.0');
    (substringDrift.constants.normalLoadBoundaryVariationPercent as Record<string, unknown>).requirementText =
      'no greater than `10 percent`';
    substringDrift.constants.timingTicksPerMillisecond.boundTo![1].pattern = 'const timingTicksPerMillisecond = 100000;';
    const substringMismatches = sharedContract.checkSharedContractBindings(
      sharedContract.validateSharedContract(substringDrift)
    ).join('\n');
    expect(substringMismatches).toContain('nonAuthoritativeBoundaryVariationPercent: the bound pattern');
    expect(substringMismatches).toContain('normalLoadBoundaryVariationPercent: requirementText does not state exactly the value 1');
    expect(substringMismatches).toContain('timingTicksPerMillisecond: the bound pattern in scripts/vmLiveStopwatchTimingValidation.js');

    // Source edits that extend a bound number must break the binding.
    const extendedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shared-contract-src-'));
    try {
      const contract = sharedContract.loadSharedContract();
      const extensions: Array<[string, string, string]> = [
        ['tools/review-capture-windows-zero-copy-ring/Program.cs', '<= 5.0\n', '<= 5.05\n'],
        ['scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js', ': 45_000\n', ': 45_000 * 2\n'],
        ['scripts/runReviewCaptureWindowsZeroCopyShortRing.js', ': 58_000,', ': 58_000_000,']
      ];
      const boundPaths = new Set(
        Object.values(contract.constants).flatMap((constant) => (constant.boundTo ?? []).map((binding) => binding.path))
      );
      for (const relativePath of [...boundPaths, 'docs/requirements/srs.md', 'docs/requirements/rtm.csv']) {
        const target = path.join(extendedRoot, relativePath);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        let text = fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
        for (const [extendedPath, from, to] of extensions) {
          if (extendedPath === relativePath) {
            expect(text.includes(from)).toBe(true);
            text = text.replace(from, to);
          }
        }
        fs.writeFileSync(target, text);
      }
      const extended = sharedContract.checkSharedContractBindings(contract, extendedRoot).join('\n');
      expect(extended).toContain('nonAuthoritativeBoundaryVariationPercent: tools/review-capture-windows-zero-copy-ring/Program.cs contains the bound pattern 0 times');
      expect(extended).toContain('defaultBlockDurationMilliseconds: scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js contains the bound pattern 0 times');
      expect(extended).toContain('defaultRingCapacityBytes: scripts/runReviewCaptureWindowsZeroCopyShortRing.js contains the bound pattern 0 times');
    } finally {
      fs.rmSync(extendedRoot, { recursive: true, force: true });
    }

    // "milliseconds" is not "seconds": 45 milliseconds must not satisfy 45000.
    const millisecondWording = freshCopy();
    (millisecondWording.constants.defaultBlockDurationMilliseconds as Record<string, unknown>).requirementText =
      '`45 milliseconds`';
    expect(sharedContract.checkSharedContractBindings(
      sharedContract.validateSharedContract(millisecondWording)
    ).join('\n')).toContain('defaultBlockDurationMilliseconds: requirementText does not state exactly the value 45000');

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
      // Keep only the requirement-wording bindings; this temporary root holds no implementation sources.
      const withoutSources = freshCopy();
      for (const [name, constant] of Object.entries(withoutSources.constants)) {
        if ((constant as Record<string, unknown>).requirementText === undefined) {
          delete withoutSources.constants[name];
        } else {
          delete constant.boundTo;
        }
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
