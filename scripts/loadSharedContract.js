#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSharedContractPath = path.join(repoRoot, 'contracts', 'mprr-shared-contract.v1.json');
const expectedSchemaVersion = 'mprr-shared-contract-v1';
const fieldTypeBytes = Object.freeze({ u8: 1, u16: 2, u32: 4, u64: 8 });
const requirementIdPattern = /^MPRR-REQ-\d{3}$/;
const canonicalIdPattern = /^mprr\/[a-z0-9-]+@\d+$/;

function fail(message) {
  throw new Error(`Shared contract: ${message}`);
}

function requireString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    fail(`${label} must be one non-empty string.`);
  }
  return value;
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    fail(`${label} must be one non-empty string array.`);
  }
  value.forEach((entry, index) => requireString(entry, `${label}[${index}]`));
  if (new Set(value).size !== value.length) {
    fail(`${label} must not repeat entries.`);
  }
  return value;
}

function validateConstant(name, constant) {
  if (!constant || typeof constant !== 'object' || Array.isArray(constant)) {
    fail(`constants.${name} must be one object.`);
  }
  if (typeof constant.value !== 'number' || !Number.isFinite(constant.value)) {
    fail(`constants.${name}.value must be one finite number.`);
  }
  requireString(constant.unit, `constants.${name}.unit`);
  if (!requirementIdPattern.test(constant.requirement ?? '')) {
    fail(`constants.${name}.requirement must be one MPRR-REQ-### identifier.`);
  }
  if (constant.requirementText !== undefined) {
    requireString(constant.requirementText, `constants.${name}.requirementText`);
  }
  for (const [index, binding] of (constant.boundTo ?? []).entries()) {
    requireString(binding?.path, `constants.${name}.boundTo[${index}].path`);
    requireString(binding?.pattern, `constants.${name}.boundTo[${index}].pattern`);
    if (path.isAbsolute(binding.path) || binding.path.split(/[\\/]/).includes('..')) {
      fail(`constants.${name}.boundTo[${index}].path must stay inside the repository.`);
    }
  }
}

function validateBinaryRecord(contract) {
  const label = `contract ${contract.id}`;
  if (contract.byteOrder !== 'little-endian') {
    fail(`${label} must declare byteOrder little-endian.`);
  }
  if (!Number.isInteger(contract.recordBytes) || contract.recordBytes <= 0) {
    fail(`${label} recordBytes must be one positive integer.`);
  }
  if (!Array.isArray(contract.fields) || contract.fields.length === 0) {
    fail(`${label} fields must be one non-empty array.`);
  }
  let nextOffset = 0;
  const names = new Set();
  for (const field of contract.fields) {
    requireString(field?.name, `${label} field name`);
    if (names.has(field.name)) {
      fail(`${label} repeats field ${field.name}.`);
    }
    names.add(field.name);
    const size = fieldTypeBytes[field.type];
    if (!size) {
      fail(`${label} field ${field.name} has unsupported type ${field.type}.`);
    }
    if (field.offset !== nextOffset) {
      fail(`${label} field ${field.name} starts at ${field.offset}, expected ${nextOffset} (fields must be contiguous).`);
    }
    nextOffset += size;
  }
  if (nextOffset !== contract.recordBytes) {
    fail(`${label} fields cover ${nextOffset} bytes, recordBytes is ${contract.recordBytes}.`);
  }
  const versionField = contract.versionField ?? {};
  const declared = contract.fields.find((field) => field.name === versionField.name);
  if (!declared || declared.type !== 'u8') {
    fail(`${label} versionField must name one u8 field.`);
  }
  if (!Number.isInteger(versionField.value) || versionField.value < 1 || versionField.value > 255) {
    fail(`${label} versionField.value must be one integer in 1..255.`);
  }
  if (versionField.onOtherValue !== 'fail-closed') {
    fail(`${label} readers must fail closed on any other version.`);
  }
  const milestoneKeys = Object.keys(contract.milestoneIds ?? {}).map(Number);
  if (milestoneKeys.some((key) => !Number.isInteger(key) || key < 0 || key > 255)) {
    fail(`${label} milestoneIds keys must be integers in 0..255.`);
  }
  const [reservedStart, reservedEnd] = contract.reservedMilestoneIdRange ?? [];
  if (!(reservedStart > Math.max(...milestoneKeys) && reservedEnd === 255)) {
    fail(`${label} reservedMilestoneIdRange must start after the pinned milestone IDs and end at 255.`);
  }
}

function validateJsonRecord(contract) {
  const label = `contract ${contract.id}`;
  requireString(contract.schemaField, `${label} schemaField`);
  const required = requireStringArray(contract.requiredRecordFields, `${label} requiredRecordFields`);
  if (!required.includes(contract.schemaField)) {
    fail(`${label} requiredRecordFields must include the schema field ${contract.schemaField}.`);
  }
  if (contract.kind === 'json-record') {
    requireStringArray(contract.requiredFrameFields, `${label} requiredFrameFields`);
    if (!Number.isInteger(contract.shortPacketBytes) || contract.shortPacketBytes <= 0) {
      fail(`${label} shortPacketBytes must be one positive integer.`);
    }
  }
}

function validateSharedContract(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    fail('root must be one JSON object.');
  }
  if (payload.schemaVersion !== expectedSchemaVersion) {
    fail(`schemaVersion must be ${expectedSchemaVersion}, got ${payload.schemaVersion ?? 'unknown'}.`);
  }
  if (!Number.isInteger(payload.contractRevision) || payload.contractRevision < 1) {
    fail('contractRevision must be one positive integer.');
  }
  requireStringArray(payload.governingRequirements, 'governingRequirements');
  for (const [name, constant] of Object.entries(payload.constants ?? {})) {
    validateConstant(name, constant);
  }
  if (!Array.isArray(payload.contracts) || payload.contracts.length === 0) {
    fail('contracts must be one non-empty array.');
  }
  const seenIds = new Set();
  for (const contract of payload.contracts) {
    if (!canonicalIdPattern.test(contract?.id ?? '')) {
      fail(`contract id ${contract?.id ?? 'missing'} must match mprr/<name>@<major>.`);
    }
    for (const id of [contract.id, ...requireStringArray(contract.aliases, `contract ${contract.id} aliases`)]) {
      if (seenIds.has(id)) {
        fail(`identifier ${id} is declared more than once.`);
      }
      seenIds.add(id);
    }
    if (contract.kind === 'binary-record') {
      validateBinaryRecord(contract);
    } else if (contract.kind === 'json-record' || contract.kind === 'json-schema') {
      validateJsonRecord(contract);
    } else {
      fail(`contract ${contract.id} has unsupported kind ${contract.kind}.`);
    }
  }
  return payload;
}

function loadSharedContract(contractPath = defaultSharedContractPath) {
  const raw = fs.readFileSync(path.resolve(contractPath), 'utf8').replace(/^\uFEFF/, '');
  return validateSharedContract(JSON.parse(raw));
}

// Canonical ID for one canonical or alias identifier, or null when the identifier is unknown.
function resolveContractId(contract, identifier) {
  const match = contract.contracts.find(
    (entry) => entry.id === identifier || entry.aliases.includes(identifier)
  );
  return match ? match.id : null;
}

function renderValueSpellings(value) {
  if (Number.isInteger(value)) {
    const plain = String(value);
    return [plain, plain.replace(/\B(?=(\d{3})+(?!\d))/g, '_')];
  }
  return [value.toFixed(2), String(value)];
}

const numberWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

// Requirement prose states millisecond constants in seconds and small counts as words.
function renderRequirementSpellings(constant) {
  const spellings = renderValueSpellings(constant.value);
  if (constant.unit === 'milliseconds' && constant.value % 1000 === 0) {
    spellings.push(String(constant.value / 1000));
  }
  if (Number.isInteger(constant.value) && constant.value >= 0 && constant.value < numberWords.length) {
    spellings.push(numberWords[constant.value]);
  }
  return spellings;
}

function findRequirementRow(text, requirementId) {
  return text.split(/\r?\n/).find((line) =>
    line.startsWith(`${requirementId},`) || line.startsWith(`| ${requirementId} |`)
  ) ?? null;
}

// Every disagreement between the fixture, the implementation sources, and the requirement text.
function checkSharedContractBindings(contract, root = repoRoot) {
  const mismatches = [];
  const requirementSources = ['docs/requirements/srs.md', 'docs/requirements/rtm.csv'].map((relativePath) => ({
    relativePath,
    text: fs.readFileSync(path.join(root, relativePath), 'utf8')
  }));

  for (const [name, constant] of Object.entries(contract.constants)) {
    const spellings = renderValueSpellings(constant.value);
    for (const binding of constant.boundTo ?? []) {
      const sourcePath = path.join(root, binding.path);
      if (!fs.existsSync(sourcePath)) {
        mismatches.push(`${name}: ${binding.path} does not exist.`);
        continue;
      }
      const occurrences = fs.readFileSync(sourcePath, 'utf8').split(binding.pattern).length - 1;
      if (occurrences !== 1) {
        mismatches.push(`${name}: ${binding.path} contains the bound pattern ${occurrences} times, expected 1.`);
      }
      if (!spellings.some((spelling) => binding.pattern.includes(spelling))) {
        mismatches.push(`${name}: the bound pattern in ${binding.path} does not carry the value ${constant.value}.`);
      }
    }
    if (constant.requirementText !== undefined) {
      if (!renderRequirementSpellings(constant).some((spelling) => constant.requirementText.includes(spelling))) {
        mismatches.push(`${name}: requirementText does not carry the value ${constant.value}.`);
      }
      for (const source of requirementSources) {
        const row = findRequirementRow(source.text, constant.requirement);
        if (!row) {
          mismatches.push(`${name}: ${constant.requirement} is missing from ${source.relativePath}.`);
        } else if (!row.includes(constant.requirementText)) {
          mismatches.push(`${name}: ${constant.requirement} in ${source.relativePath} does not state ${constant.requirementText}.`);
        }
      }
    }
  }
  return mismatches;
}

if (require.main === module) {
  try {
    const contract = loadSharedContract(process.argv[2] ?? defaultSharedContractPath);
    const mismatches = checkSharedContractBindings(contract);
    if (mismatches.length > 0) {
      process.stderr.write(`${mismatches.join('\n')}\n`);
      process.exit(1);
    }
    process.stdout.write(`Shared contract revision ${contract.contractRevision} is consistent.\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

module.exports = {
  checkSharedContractBindings,
  defaultSharedContractPath,
  expectedSchemaVersion,
  loadSharedContract,
  resolveContractId,
  validateSharedContract
};
