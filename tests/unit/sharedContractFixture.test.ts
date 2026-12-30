import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..', '..');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const sharedContract = require(path.join(repoRoot, 'scripts', 'loadSharedContract.js')) as {
  checkSharedContractBindings: (contract: SharedContract, bindings: Bindings, root?: string) => string[];
  defaultBindingsPath: string;
  defaultSharedContractPath: string;
  loadSharedContract: (contractPath?: string) => SharedContract;
  loadSharedContractBindings: (contract: SharedContract, bindingsPath?: string) => Bindings;
  resolveContractId: (contract: SharedContract, identifier: string) => string | null;
  validateSharedContract: (payload: unknown) => SharedContract;
  validateSharedContractBindings: (payload: unknown, contract: SharedContract) => Bindings;
};

type SharedContract = {
  contractRevision: number;
  constants: Record<string, Record<string, unknown> & { value: number }>;
  contracts: Array<Record<string, unknown> & { id: string; aliases: string[] }>;
};

type Bindings = {
  constants: Record<string, { requirementText?: string; boundTo?: Array<{ path: string; pattern: string }> }>;
};

function freshCopy(): SharedContract {
  return JSON.parse(fs.readFileSync(sharedContract.defaultSharedContractPath, 'utf8')) as SharedContract;
}

function freshBindings(): Bindings {
  return JSON.parse(fs.readFileSync(sharedContract.defaultBindingsPath, 'utf8')) as Bindings;
}

// Validated contract plus validated bindings, for the checker.
function validated(contract: SharedContract, bindings: Bindings): [SharedContract, Bindings] {
  const checkedContract = sharedContract.validateSharedContract(contract);
  return [checkedContract, sharedContract.validateSharedContractBindings(bindings, checkedContract)];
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
    const bindings = sharedContract.loadSharedContractBindings(contract);
    expect(sharedContract.checkSharedContractBindings(contract, bindings)).toEqual([]);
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

    const contract = sharedContract.loadSharedContract();
    const validateBindings = (bindings: Bindings) => sharedContract.validateSharedContractBindings(bindings, contract);

    const unbound = freshBindings();
    unbound.constants.blocksPerHorizon = {};
    expect(() => validateBindings(unbound)).toThrow(/must be bound/);

    const missing = freshBindings();
    delete missing.constants.blocksPerHorizon;
    expect(() => validateBindings(missing)).toThrow(/constants without bindings: blocksPerHorizon/);

    const unknown = freshBindings();
    unknown.constants.notPublished = { requirementText: 'three logical time blocks' };
    expect(() => validateBindings(unknown)).toThrow(/does not publish: notPublished/);

    // The published contract must never carry the private verification metadata.
    const leaking = freshCopy();
    leaking.constants.defaultRingCapacityBytes.boundTo = freshBindings().constants.defaultRingCapacityBytes.boundTo;
    expect(() => sharedContract.validateSharedContract(leaking)).toThrow(/belongs in the bindings file/);

    const nullableOutside = freshCopy();
    const launch = nullableOutside.contracts.find((entry) => entry.kind === 'json-record')!;
    (launch.nullableFrameFields as string[]).push('counters');
    expect(() => sharedContract.validateSharedContract(nullableOutside)).toThrow(/nullableFrameFields must be a subset/);

    const overriding = freshBindings();
    (overriding.constants.defaultBlockDurationMilliseconds as Record<string, unknown>).value = 45_000;
    expect(() => validateBindings(overriding)).toThrow(/may carry only requirementText and boundTo, not value/);

    // The exported checker validates its bindings itself, so a direct caller cannot skip the rules.
    const emptyBindings = { ...freshBindings(), constants: {} };
    expect(() => sharedContract.checkSharedContractBindings(contract, emptyBindings))
      .toThrow(/constants without bindings/);
    const unclosedDirect = freshBindings();
    unclosedDirect.constants.defaultRingCapacityBytes.boundTo![1].pattern = 'configuredCapacityBytes: 58_000';
    expect(() => sharedContract.checkSharedContractBindings(contract, unclosedDirect)).toThrow(/followed by/);

    const unvalidatedContract = freshCopy();
    unvalidatedContract.constants.defaultRingCapacityBytes.boundTo = [];
    expect(() => sharedContract.checkSharedContractBindings(unvalidatedContract, freshBindings()))
      .toThrow(/belongs in the bindings file/);

    const unclosed = freshBindings();
    unclosed.constants.defaultRingCapacityBytes.boundTo![1].pattern = 'configuredCapacityBytes: 58_000';
    expect(() => validateBindings(unclosed)).toThrow(/followed by/);

    const unprefixed = freshBindings();
    unprefixed.constants.defaultBlockDurationMilliseconds.boundTo![0].pattern = '45_000;';
    expect(() => validateBindings(unprefixed)).toThrow(/preceded by an identifier and an operator/);

    const signFlip = freshBindings();
    const fiveSite = signFlip.constants.nonAuthoritativeBoundaryVariationPercent.boundTo![0];
    fiveSite.pattern = fiveSite.pattern.replace('<= 5.0', '<= -5.0');
    expect(() => validateBindings(signFlip)).toThrow(/preceded by an identifier and an operator/);

    const escaping = freshBindings();
    escaping.constants.defaultRingCapacityBytes.boundTo![0].path = '../outside.cs';
    expect(() => validateBindings(escaping)).toThrow(/inside the repository/);
  });

  it('reports drift between the fixture, the sources, and the requirement text', () => {
    const drifted = freshCopy();
    drifted.constants.defaultBlockDurationMilliseconds.value = 46_000;
    const mismatches = sharedContract.checkSharedContractBindings(...validated(drifted, freshBindings()));
    expect(mismatches.length).toBeGreaterThan(0);
    expect(mismatches.join('\n')).toContain('does not carry exactly the value 46000');

    // A pattern or wording edited to a number that merely contains the old value must still be reported.
    const substringDrift = freshBindings();
    const fiveBinding = substringDrift.constants.nonAuthoritativeBoundaryVariationPercent.boundTo![0];
    fiveBinding.pattern = fiveBinding.pattern.replace('<= 5.0', '<= 15.0');
    substringDrift.constants.normalLoadBoundaryVariationPercent.requirementText = 'no greater than `10 percent`';
    substringDrift.constants.timingTicksPerMillisecond.boundTo![1].pattern = 'const timingTicksPerMillisecond = 100000;';
    const substringMismatches = sharedContract.checkSharedContractBindings(
      ...validated(freshCopy(), substringDrift)
    ).join('\n');
    expect(substringMismatches).toContain('nonAuthoritativeBoundaryVariationPercent: the bound pattern');
    expect(substringMismatches).toContain('normalLoadBoundaryVariationPercent: requirementText does not state exactly the value 1');
    expect(substringMismatches).toContain('timingTicksPerMillisecond: the bound pattern in scripts/vmLiveStopwatchTimingValidation.js');

    // Source edits that extend a bound number must break the binding.
    const extendedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-shared-contract-src-'));
    try {
      const contract = sharedContract.loadSharedContract();
      const bindings = sharedContract.loadSharedContractBindings(contract);
      const extensions: Array<[string, string, string]> = [
        ['tools/review-capture-windows-zero-copy-ring/Program.cs', '<= 5.0\n', '<= 5.05\n'],
        ['scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js', ': 45_000\n', ': 45_000 * 2\n'],
        ['scripts/runReviewCaptureWindowsZeroCopyShortRing.js', ': 58_000,', ': 58_000_000,']
      ];
      const boundPaths = new Set(
        Object.values(bindings.constants).flatMap((binding) => (binding.boundTo ?? []).map((source) => source.path))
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
      const extended = sharedContract.checkSharedContractBindings(contract, bindings, extendedRoot).join('\n');
      expect(extended).toContain('nonAuthoritativeBoundaryVariationPercent: tools/review-capture-windows-zero-copy-ring/Program.cs contains the bound pattern 0 times');
      expect(extended).toContain('defaultBlockDurationMilliseconds: scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js contains the bound pattern 0 times');
      expect(extended).toContain('defaultRingCapacityBytes: scripts/runReviewCaptureWindowsZeroCopyShortRing.js contains the bound pattern 0 times');
    } finally {
      fs.rmSync(extendedRoot, { recursive: true, force: true });
    }

    // "milliseconds" is not "seconds": 45 milliseconds must not satisfy 45000.
    const millisecondWording = freshBindings();
    millisecondWording.constants.defaultBlockDurationMilliseconds.requirementText = '`45 milliseconds`';
    expect(sharedContract.checkSharedContractBindings(
      ...validated(freshCopy(), millisecondWording)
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
      const wordingOnlyContract = freshCopy();
      const wordingOnlyBindings = freshBindings();
      for (const [name, binding] of Object.entries(wordingOnlyBindings.constants)) {
        if (binding.requirementText === undefined) {
          delete wordingOnlyContract.constants[name];
          delete wordingOnlyBindings.constants[name];
        } else {
          delete binding.boundTo;
        }
      }
      const textDrift = sharedContract.checkSharedContractBindings(
        ...validated(wordingOnlyContract, wordingOnlyBindings),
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
  it('validates mprr/operator-trigger@1 jsonl-record and rejects empty allowedMilestones', async () => {
    const mod = await import('../../scripts/loadSharedContract.js');
    const loader = (mod.default ?? mod) as {
      loadSharedContract: () => { contractRevision: number; contracts: Array<Record<string, unknown>> };
      resolveContractId: (c: unknown, id: string) => string | null;
      validateSharedContract: (c: unknown) => unknown;
    };
    const contract = loader.loadSharedContract();
    expect(contract.contractRevision).toBeGreaterThanOrEqual(2);
    expect(loader.resolveContractId(contract, 'mprr/operator-trigger@1')).toBe('mprr/operator-trigger@1');
    expect(loader.resolveContractId(contract, 'labview-benchmark-actor/operator-trigger@1')).toBe('mprr/operator-trigger@1');

    const broken = structuredClone(contract) as { contracts: Array<Record<string, unknown>> };
    const trig = broken.contracts.find((entry) => entry.id === 'mprr/operator-trigger@1')!;
    trig.allowedMilestones = {};
    expect(() => loader.validateSharedContract(broken)).toThrow(/allowedMilestones/);
  });
});
