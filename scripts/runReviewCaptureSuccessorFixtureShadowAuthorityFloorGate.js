#!/usr/bin/env node

const path = require('node:path');

const {
  defaultSuccessorFixtureShadowAuthorityFloorProfilePath,
  loadSuccessorFixtureShadowAuthorityFloorProfile
} = require('./loadSuccessorFixtureShadowAuthorityFloorProfile.js');
const {
  defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
  loadSuccessorFixtureShadowAgentFeedbackReaderProfile
} = require('./loadSuccessorFixtureShadowAgentFeedbackReaderProfile.js');
const {
  defaultSuccessorFixtureShadowSegmentEmissionProfilePath
} = require('./runReviewCaptureSuccessorFixtureShadowSegmentEmission.js');
const {
  buildProofReceipt: buildSuccessorFixtureShadowAgentFeedbackReaderProof
} = require('./runReviewCaptureSuccessorFixtureShadowAgentFeedbackReader.js');

const expectedSuccessorFixtureShadowAuthorityFloorGateReceiptSchema =
  'mprr-successor-fixture-shadow-authority-floor-gate-receipt-v1';

function readJson(filePath) {
  return JSON.parse(require('node:fs').readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function writeJson(filePath, value) {
  const fs = require('node:fs');
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorFixtureShadowAuthorityFloorGate.js [--profile-path <path>] [--agent-feedback-profile-path <path>] [--segment-emission-profile-path <path>] [--attempt-root <path>] [--output-root <path>] [--attempt-id <id>] [--json] [--help]',
    '',
    'Retain one governed authority-floor classification for successor shadow adoption on the real VM ready-from-zero lane.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorFixtureShadowAuthorityFloorProfilePath,
    agentFeedbackProfilePath: defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
    segmentEmissionProfilePath: defaultSuccessorFixtureShadowSegmentEmissionProfilePath,
    attemptRoot: null,
    outputRoot: null,
    attemptId: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }

      index += 1;
      return candidate;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
      continue;
    }
    if (current === '--agent-feedback-profile-path') {
      parsed.agentFeedbackProfilePath = path.resolve(
        requireValue('--agent-feedback-profile-path')
      );
      continue;
    }
    if (current === '--segment-emission-profile-path') {
      parsed.segmentEmissionProfilePath = path.resolve(
        requireValue('--segment-emission-profile-path')
      );
      continue;
    }
    if (current === '--attempt-root') {
      parsed.attemptRoot = path.resolve(requireValue('--attempt-root'));
      continue;
    }
    if (current === '--output-root') {
      parsed.outputRoot = path.resolve(requireValue('--output-root'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveAttemptId(options, profile, date = new Date()) {
  if (options.attemptId) {
    return options.attemptId;
  }

  return `${profile.outputContract.attemptIdPrefix}-${timestampForPath(date)}`;
}

function resolveOutputDirectory(options, profile, shadowReceipt, agentFeedbackReceipt, attemptId) {
  if (agentFeedbackReceipt?.shadowDirectory) {
    return agentFeedbackReceipt.shadowDirectory;
  }
  if (shadowReceipt?.shadowDirectory) {
    return shadowReceipt.shadowDirectory;
  }
  if (options.attemptRoot) {
    return path.resolve(options.attemptRoot);
  }

  return path.join(path.resolve(options.outputRoot ?? profile.outputContract.outputRoot), attemptId);
}

function classifyShadowOutcome(profile, shadowReceipt, agentFeedbackReceipt) {
  if (!shadowReceipt) {
    return {
      shadowOutcomeStatus: profile.shadowOutcomeRetention.disabledStatus,
      shadowOutcomeReasons: ['successor-shadow-disabled'],
      advisoryShadowFeedbackAvailable: false
    };
  }

  if (shadowReceipt.authoritativeOutcome !== 'authoritative') {
    return {
      shadowOutcomeStatus: profile.shadowOutcomeRetention.emissionNonAuthoritativeStatus,
      shadowOutcomeReasons: ['successor-shadow-emission-non-authoritative'],
      advisoryShadowFeedbackAvailable: false
    };
  }

  if (!agentFeedbackReceipt) {
    return {
      shadowOutcomeStatus: profile.shadowOutcomeRetention.feedbackMissingStatus,
      shadowOutcomeReasons: ['successor-shadow-agent-feedback-missing'],
      advisoryShadowFeedbackAvailable: false
    };
  }

  if (agentFeedbackReceipt.authoritativeOutcome !== 'authoritative') {
    return {
      shadowOutcomeStatus: profile.shadowOutcomeRetention.feedbackNonAuthoritativeStatus,
      shadowOutcomeReasons: ['successor-shadow-agent-feedback-non-authoritative'],
      advisoryShadowFeedbackAvailable: false
    };
  }

  return {
    shadowOutcomeStatus: profile.shadowOutcomeRetention.advisoryAvailableStatus,
    shadowOutcomeReasons: [],
    advisoryShadowFeedbackAvailable: true
  };
}

function buildSuccessorFixtureShadowAuthorityFloorGateReceipt(options = {}, deps = {}) {
  const loadProfileImpl =
    deps.loadSuccessorFixtureShadowAuthorityFloorProfileImpl
    ?? loadSuccessorFixtureShadowAuthorityFloorProfile;
  const profile = loadProfileImpl(
    options.profilePath ?? defaultSuccessorFixtureShadowAuthorityFloorProfilePath
  );
  const attemptId = resolveAttemptId(options, profile);
  const shadowReceipt = options.shadowReceipt ?? null;
  const agentFeedbackReceipt = options.agentFeedbackReceipt ?? null;
  const outputDirectory = resolveOutputDirectory(
    options,
    profile,
    shadowReceipt,
    agentFeedbackReceipt,
    attemptId
  );
  const classification = classifyShadowOutcome(profile, shadowReceipt, agentFeedbackReceipt);
  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );

  writeJson(retainedProfilePath, profile);

  const receipt = {
    schemaVersion: expectedSuccessorFixtureShadowAuthorityFloorGateReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    attemptId,
    attemptRoot: shadowReceipt?.attemptRoot ?? agentFeedbackReceipt?.attemptRoot ?? outputDirectory,
    outputDirectory,
    governingRequirements: ['MPRR-REQ-170'],
    governingAdrs: ['ADR-0043'],
    authoritativeAttemptClassification:
      profile.authorityFloor.authoritativeAttemptClassification,
    requiredAuthoritativeSurfaces: profile.authorityFloor.requiredAuthoritativeSurfaces,
    shadowPromotionAllowed: profile.authorityFloor.shadowPromotionAllowed,
    shadowOutcomeRetainedExplicitly: true,
    shadowOutcomeStatus: classification.shadowOutcomeStatus,
    shadowOutcomeReasons: classification.shadowOutcomeReasons,
    advisoryShadowFeedbackAvailable: classification.advisoryShadowFeedbackAvailable,
    retainedProfilePath,
    shadowReceipts: {
      shadowReceiptPath: shadowReceipt?.receiptPath ?? null,
      agentFeedbackReceiptPath: agentFeedbackReceipt?.receiptPath ?? null
    },
    shadowFeedbackClassification:
      agentFeedbackReceipt?.feedbackClassification?.classification ?? null
  };

  writeJson(receiptPath, receipt);
  return {
    ...receipt,
    receiptPath
  };
}

function runSuccessorFixtureShadowAuthorityFloorGate(options = {}, deps = {}) {
  let shadowReceipt = options.shadowReceipt ?? null;
  let agentFeedbackReceipt = options.agentFeedbackReceipt ?? null;
  if (!shadowReceipt && !agentFeedbackReceipt) {
    const loadAgentFeedbackProfileImpl =
      deps.loadSuccessorFixtureShadowAgentFeedbackReaderProfileImpl
      ?? loadSuccessorFixtureShadowAgentFeedbackReaderProfile;
    const agentFeedbackProfile = loadAgentFeedbackProfileImpl(
      options.agentFeedbackProfilePath
      ?? defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath
    );
    const attemptId = resolveAttemptId(options, agentFeedbackProfile);
    const attemptRoot = options.attemptRoot
      ? path.resolve(options.attemptRoot)
      : path.join(
          path.resolve(options.outputRoot ?? agentFeedbackProfile.outputContract.outputRoot),
          attemptId
        );
    const buildAgentFeedbackProofImpl =
      deps.buildSuccessorFixtureShadowAgentFeedbackReaderProofImpl
      ?? buildSuccessorFixtureShadowAgentFeedbackReaderProof;
    agentFeedbackReceipt = buildAgentFeedbackProofImpl(
      {
        attemptId,
        attemptRoot,
        profilePath:
          options.agentFeedbackProfilePath
          ?? defaultSuccessorFixtureShadowAgentFeedbackReaderProfilePath,
        segmentEmissionProfilePath:
          options.segmentEmissionProfilePath
          ?? defaultSuccessorFixtureShadowSegmentEmissionProfilePath
      },
      deps
    );
    shadowReceipt = {
      ...readJson(agentFeedbackReceipt.shadowSegmentEmissionReceiptPath),
      receiptPath: agentFeedbackReceipt.shadowSegmentEmissionReceiptPath
    };
  } else if (!shadowReceipt && agentFeedbackReceipt?.shadowSegmentEmissionReceiptPath) {
    shadowReceipt = {
      ...readJson(agentFeedbackReceipt.shadowSegmentEmissionReceiptPath),
      receiptPath: agentFeedbackReceipt.shadowSegmentEmissionReceiptPath
    };
  }

  return buildSuccessorFixtureShadowAuthorityFloorGateReceipt(
    {
      ...options,
      shadowReceipt,
      agentFeedbackReceipt,
      attemptId:
        options.attemptId
        ?? shadowReceipt?.attemptId
        ?? agentFeedbackReceipt?.attemptId
        ?? null
    },
    deps
  );
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorFixtureShadowAuthorityFloorGate(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor fixture shadow authority floor gate at ${receipt.outputDirectory}\n`
      );
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  buildSuccessorFixtureShadowAuthorityFloorGateReceipt,
  expectedSuccessorFixtureShadowAuthorityFloorGateReceiptSchema,
  getUsage,
  parseArgs,
  runSuccessorFixtureShadowAuthorityFloorGate
};
