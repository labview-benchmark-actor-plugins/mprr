#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const repoRoot = path.resolve(__dirname, '..');
const defaultSharedContractPath = path.join(repoRoot, 'contracts', 'mprr-shared-contract.v1.json');
const defaultBindingsPath = path.join(repoRoot, 'contracts', 'mprr-shared-contract.bindings.json');
const expectedSchemaVersion = 'mprr-shared-contract-v1';
const expectedBindingsSchemaVersion = 'mprr-shared-contract-bindings-v1';
const fieldTypeBytes = Object.freeze({ u8: 1, u16: 2, u32: 4, u64: 8 });
const requirementIdPattern = /^MPRR-REQ-\d{3}$/;
const canonicalIdPattern = /^mprr\/[a-z0-9-]+@\d+$/;
const numericTokenPattern = /(?<![\w.])\d[\d_]*(?:\.\d+)?(?![\w.])/g;
const closingAfterNumber = /^\s*(?:[;,)\]}]|&&|\|\|)/;
// No minus: the number extractor reads -5.0 as 5, so a sign flip must not satisfy a binding.
const operatorBeforeNumber = /[A-Za-z_][\s\S]*[=<>*\/+:(,]\s*$/;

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

// The published contract carries values only; verification bindings stay in the private bindings file.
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
  for (const privateKey of ['boundTo', 'requirementText']) {
    if (privateKey in constant) {
      fail(`constants.${name}.${privateKey} belongs in the bindings file, not in the published contract.`);
    }
  }
}

function validateBinding(name, binding) {
  if (!binding || typeof binding !== 'object' || Array.isArray(binding)) {
    fail(`bindings for ${name} must be one object.`);
  }
  const unexpected = Object.keys(binding).filter((key) => key !== 'requirementText' && key !== 'boundTo');
  if (unexpected.length > 0) {
    fail(`bindings for ${name} may carry only requirementText and boundTo, not ${unexpected.join(', ')}.`);
  }
  if (binding.requirementText !== undefined) {
    requireString(binding.requirementText, `bindings for ${name}: requirementText`);
  }
  if ((binding.boundTo ?? []).length === 0 && binding.requirementText === undefined) {
    fail(`constants.${name} must be bound to an implementation source, to requirement wording, or to both.`);
  }
  for (const [index, sourceBinding] of (binding.boundTo ?? []).entries()) {
    requireString(sourceBinding?.path, `constants.${name}.boundTo[${index}].path`);
    requireString(sourceBinding?.pattern, `constants.${name}.boundTo[${index}].pattern`);
    if (path.isAbsolute(sourceBinding.path) || sourceBinding.path.split(/[\\/]/).includes('..')) {
      fail(`constants.${name}.boundTo[${index}].path must stay inside the repository.`);
    }
    // The pattern must enclose its number between an identifier-and-operator prefix and a closing token, so a
    // source edit that extends the number on either side (145_000, 5.05, 45_000 * 2) no longer matches it.
    const matches = [...sourceBinding.pattern.matchAll(numericTokenPattern)];
    if (matches.length !== 1
      || !operatorBeforeNumber.test(sourceBinding.pattern.slice(0, matches[0].index))
      || !closingAfterNumber.test(sourceBinding.pattern.slice(matches[0].index + matches[0][0].length))) {
      fail(`constants.${name}.boundTo[${index}].pattern must carry exactly one number, preceded by an identifier and an operator and followed by ; , ) } ] && or ||.`);
    }
  }
}

// Every published constant has exactly one bindings entry, and every bindings entry names a published constant.
function validateSharedContractBindings(payload, contract) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    fail('bindings root must be one JSON object.');
  }
  if (payload.schemaVersion !== expectedBindingsSchemaVersion) {
    fail(`bindings schemaVersion must be ${expectedBindingsSchemaVersion}, got ${payload.schemaVersion ?? 'unknown'}.`);
  }
  const published = Object.keys(contract.constants ?? {});
  const bound = Object.keys(payload.constants ?? {});
  const unbound = published.filter((name) => !bound.includes(name));
  const unknown = bound.filter((name) => !published.includes(name));
  if (unbound.length > 0) {
    fail(`constants without bindings: ${unbound.join(', ')}.`);
  }
  if (unknown.length > 0) {
    fail(`bindings for constants the contract does not publish: ${unknown.join(', ')}.`);
  }
  for (const name of published) {
    validateBinding(name, payload.constants[name]);
  }
  return payload;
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
  if (milestoneKeys.length === 0 || milestoneKeys.some((key) => !Number.isInteger(key) || key < 0 || key > 255)) {
    fail(`${label} milestoneIds must be one non-empty map keyed by integers in 0..255.`);
  }
  const [reservedStart, reservedEnd] = contract.reservedMilestoneIdRange ?? [];
  if (reservedStart !== Math.max(...milestoneKeys) + 1 || reservedEnd !== 255) {
    fail(`${label} reservedMilestoneIdRange must start right after the pinned milestone IDs and end at 255.`);
  }
}

function validateJsonRecord(contract) {
  const label = `contract ${contract.id}`;
  requireString(contract.schemaField, `${label} schemaField`);
  const required = requireStringArray(contract.requiredRecordFields, `${label} requiredRecordFields`);
  if (!required.includes(contract.schemaField)) {
    fail(`${label} requiredRecordFields must include the schema field ${contract.schemaField}.`);
  }
  // Required means the key is always present; nullable lists the required keys whose value may be null.
  const requireSubset = (subset, superset, subsetLabel, supersetLabel) => {
    const outside = (subset ?? []).filter((field) => !superset.includes(field));
    if (outside.length > 0) {
      fail(`${label} ${subsetLabel} must be a subset of ${supersetLabel}: ${outside.join(', ')}.`);
    }
  };
  requireSubset(contract.nullableRecordFields, required, 'nullableRecordFields', 'requiredRecordFields');
  if (contract.optionalRecordFields !== undefined) {
    requireStringArray(contract.optionalRecordFields, `${label} optionalRecordFields`);
  }
  if (contract.kind === 'json-record') {
    const frameFields = requireStringArray(contract.requiredFrameFields, `${label} requiredFrameFields`);
    requireSubset(contract.nullableFrameFields, frameFields, 'nullableFrameFields', 'requiredFrameFields');
    if (!Number.isInteger(contract.shortPacketBytes) || contract.shortPacketBytes <= 0) {
      fail(`${label} shortPacketBytes must be one positive integer.`);
    }
  } else if (contract.kind === 'jsonl-record') {
    const allowed = contract.allowedMilestones ?? {};
    const keys = Object.keys(allowed).map(Number);
    if (keys.length === 0 || keys.some((k) => !Number.isInteger(k) || k < 1 || k > 255)) {
      fail(`${label} allowedMilestones must be one non-empty map keyed by integers in 1..255.`);
    }
    Object.entries(allowed).forEach(([k, v]) => requireString(v, `${label} allowedMilestones[${k}]`));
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
    } else if (contract.kind === 'json-record' || contract.kind === 'jsonl-record' || contract.kind === 'json-schema') {
      validateJsonRecord(contract);
    } else {
      fail(`contract ${contract.id} has unsupported kind ${contract.kind}.`);
    }
  }
  return payload;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(path.resolve(filePath), 'utf8').replace(/^\uFEFF/, ''));
}

function loadSharedContractBindings(contract, bindingsPath = defaultBindingsPath) {
  return validateSharedContractBindings(readJson(bindingsPath), contract);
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

const numberWords = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

function numericTokens(text) {
  return (text.match(numericTokenPattern) ?? []).map((token) => Number(token.replace(/_/g, '')));
}

// The one number a bound source pattern carries, or null when it carries none or several.
function sourceValue(pattern) {
  const tokens = numericTokens(pattern);
  return tokens.length === 1 ? tokens[0] : null;
}

// The one number requirement wording states, in the constant's unit. Prose states millisecond constants in
// seconds and small counts as words; number words count only when the wording has no digits.
function requirementValue(constant) {
  const tokens = numericTokens(constant.requirementText);
  if (tokens.length === 1) {
    return constant.unit === 'milliseconds' && /\bseconds?\b/.test(constant.requirementText)
      ? tokens[0] * 1000
      : tokens[0];
  }
  if (tokens.length > 1) {
    return null;
  }
  const words = numberWords.filter((word) => new RegExp(`\\b${word}\\b`, 'i').test(constant.requirementText));
  return words.length === 1 ? numberWords.indexOf(words[0]) : null;
}

function findRequirementRow(text, requirementId) {
  return text.split(/\r?\n/).find((line) =>
    line.startsWith(`${requirementId},`) || line.startsWith(`| ${requirementId} |`)
  ) ?? null;
}

// Every disagreement between the fixture, the implementation sources, and the requirement text.
function checkSharedContractBindings(contract, bindings, root = repoRoot) {
  validateSharedContract(contract);
  validateSharedContractBindings(bindings, contract);
  const mismatches = [];
  const requirementSources = ['docs/requirements/srs.md', 'docs/requirements/rtm.csv'].map((relativePath) => ({
    relativePath,
    text: fs.readFileSync(path.join(root, relativePath), 'utf8')
  }));

  for (const [name, published] of Object.entries(contract.constants)) {
    // Published keys last: a binding can never replace the value it is checked against.
    const constant = { ...bindings.constants[name], ...published };
    for (const binding of constant.boundTo ?? []) {
      const sourcePath = path.join(root, binding.path);
      if (!fs.existsSync(sourcePath)) {
        mismatches.push(`${name}: ${binding.path} does not exist.`);
        continue;
      }
      const sourceText = fs.readFileSync(sourcePath, 'utf8').replace(/\r\n/g, '\n');
      const occurrences = sourceText.split(binding.pattern).length - 1;
      if (occurrences !== 1) {
        mismatches.push(`${name}: ${binding.path} contains the bound pattern ${occurrences} times, expected 1.`);
      }
      if (sourceValue(binding.pattern) !== constant.value) {
        mismatches.push(`${name}: the bound pattern in ${binding.path} does not carry exactly the value ${constant.value}.`);
      }
    }
    if (constant.requirementText !== undefined) {
      if (requirementValue(constant) !== constant.value) {
        mismatches.push(`${name}: requirementText does not state exactly the value ${constant.value}.`);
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
    const bindings = loadSharedContractBindings(contract, process.argv[3] ?? defaultBindingsPath);
    const mismatches = checkSharedContractBindings(contract, bindings);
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
  defaultBindingsPath,
  defaultSharedContractPath,
  expectedBindingsSchemaVersion,
  expectedSchemaVersion,
  loadSharedContract,
  loadSharedContractBindings,
  resolveContractId,
  validateSharedContract,
  validateSharedContractBindings
};
