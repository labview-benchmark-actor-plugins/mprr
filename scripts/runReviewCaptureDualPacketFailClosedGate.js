#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const liveCapture = require('./runReviewCaptureSelfTestDualPacketLiveCapture.js');
const operatorControl = require('./runReviewCaptureDualPacketOperatorControlContract.js');
const timingAuthority = require('./runReviewCaptureDualPacketTimingAuthorityContract.js');
const triggerHandshake = require('./runReviewCaptureDualPacketTriggerHandshakeContract.js');
const optimizationTelemetry = require('./runReviewCaptureDualPacketOptimizationTelemetry.js');
const postSealConsolidation = require('./runReviewCaptureDualPacketPostSealConsolidation.js');

const expectedReceiptSchema = 'mprr-dual-packet-fail-closed-gate-receipt-v1';
const expectedLiveCaptureReceiptSchema = 'mprr-self-test-dual-packet-live-capture-v1';
const expectedConsolidationReceiptSchema = 'mprr-dual-packet-consolidation-receipt-v1';
const expectedVerificationReceiptSchema = 'mprr-dual-packet-verification-receipt-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultGateOutputRoot = resolvePortableSelfTestSurfaceRoot('dual-packet-fail-closed-gate');
const defaultMaxAgeHours = 24;

const requiredProofIds = [
  'short-packet-stream',
  'long-packet-stream',
  'shared-manifest',
  'control-session-receipt',
  'timing-authority-receipt',
  'trigger-handshake-receipt',
  'per-stream-buffering-receipt',
  'consolidation-receipt',
  'verification-receipt'
];

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureDualPacketFailClosedGate.js [--live-capture-root <path>] [--operator-control-root <path>] [--timing-authority-root <path>] [--trigger-handshake-root <path>] [--buffering-evidence-root <path>] [--consolidation-root <path>] [--output-path <path>] [--max-age-hours <n>] [--json] [--help]',
    '',
    'Fail closed when the governed dual-packet proof set is missing, stale, or non-authoritative.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    liveCaptureRoot: liveCapture.defaultOutputRoot,
    operatorControlRoot: operatorControl.defaultOutputRoot,
    timingAuthorityRoot: timingAuthority.defaultOutputRoot,
    triggerHandshakeRoot: triggerHandshake.defaultOutputRoot,
    bufferingEvidenceRoot: optimizationTelemetry.defaultOutputRoot,
    consolidationRoot: postSealConsolidation.defaultOutputRoot,
    outputPath: null,
    maxAgeHours: defaultMaxAgeHours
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
    if (current === '--live-capture-root') {
      parsed.liveCaptureRoot = path.resolve(requireValue('--live-capture-root'));
      continue;
    }
    if (current === '--operator-control-root') {
      parsed.operatorControlRoot = path.resolve(requireValue('--operator-control-root'));
      continue;
    }
    if (current === '--timing-authority-root') {
      parsed.timingAuthorityRoot = path.resolve(requireValue('--timing-authority-root'));
      continue;
    }
    if (current === '--trigger-handshake-root') {
      parsed.triggerHandshakeRoot = path.resolve(requireValue('--trigger-handshake-root'));
      continue;
    }
    if (current === '--buffering-evidence-root') {
      parsed.bufferingEvidenceRoot = path.resolve(requireValue('--buffering-evidence-root'));
      continue;
    }
    if (current === '--consolidation-root') {
      parsed.consolidationRoot = path.resolve(requireValue('--consolidation-root'));
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue('--output-path'));
      continue;
    }
    if (current === '--max-age-hours') {
      const parsedHours = Number(requireValue('--max-age-hours'));
      if (!Number.isFinite(parsedHours) || parsedHours <= 0) {
        throw new Error(`Unsupported --max-age-hours value: ${parsedHours}.\n\n${getUsage()}`);
      }
      parsed.maxAgeHours = parsedHours;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveOutputPath(parsed) {
  if (parsed.outputPath) {
    return parsed.outputPath;
  }

  return path.join(defaultGateOutputRoot, `dual-packet-fail-closed-gate-${timestampForPath()}.json`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function tryReadJson(filePath) {
  try {
    return {
      ok: true,
      value: readJson(filePath)
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function findCandidateFiles(rootDirectory, fileName) {
  if (!rootDirectory || !fs.existsSync(rootDirectory)) {
    return [];
  }

  const matches = [];
  const stack = [rootDirectory];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) {
      continue;
    }

    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolutePath);
        continue;
      }
      if (entry.isFile() && entry.name === fileName) {
        matches.push(absolutePath);
      }
    }
  }

  return matches;
}

function selectLatestFile(rootDirectory, fileName) {
  const candidates = findCandidateFiles(rootDirectory, fileName)
    .map((candidatePath) => ({
      path: candidatePath,
      modifiedAtMs: fs.statSync(candidatePath).mtimeMs
    }))
    .sort((left, right) => right.modifiedAtMs - left.modifiedAtMs);

  return candidates[0]?.path ?? null;
}

function parseGeneratedAtMilliseconds(value) {
  const parsed = Date.parse(String(value ?? ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveAgeState(generatedAtUtc, maxAgeHours) {
  const generatedAtMs = parseGeneratedAtMilliseconds(generatedAtUtc);
  const maxAgeMilliseconds = maxAgeHours * 60 * 60 * 1000;
  if (generatedAtMs === null) {
    return {
      stale: false,
      evidenceAgeMilliseconds: null,
      maximumAllowedAgeMilliseconds: maxAgeMilliseconds
    };
  }

  const evidenceAgeMilliseconds = Date.now() - generatedAtMs;
  return {
    stale: evidenceAgeMilliseconds > maxAgeMilliseconds,
    evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds: maxAgeMilliseconds
  };
}

function buildProofResult({
  proofId,
  status,
  blockingReason = null,
  evidencePath = null,
  sourceReceiptPath = null,
  generatedAtUtc = null,
  evidenceAgeMilliseconds = null,
  maximumAllowedAgeMilliseconds = null,
  details = {}
}) {
  return {
    proofId,
    status,
    blockingReason,
    evidencePath,
    sourceReceiptPath,
    generatedAtUtc,
    evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds,
    ...details
  };
}

function evaluateArtifactFromReceipt({
  proofId,
  receiptPath,
  expectedSchema,
  expectedAuthority,
  authorityFieldName,
  evidencePath,
  missingReason,
  staleReason,
  nonAuthoritativeReason
}, maxAgeHours) {
  if (!receiptPath) {
    return buildProofResult({
      proofId,
      status: 'missing',
      blockingReason: missingReason
    });
  }

  const receipt = readJson(receiptPath);
  const age = resolveAgeState(receipt.generatedAtUtc ?? null, maxAgeHours);
  const authorityValue = receipt[authorityFieldName];
  const schemaMatches = receipt.schemaVersion === expectedSchema;
  const evidenceExists = evidencePath ? fs.existsSync(evidencePath) : true;
  let status = 'authoritative';
  let blockingReason = null;

  if (!evidenceExists) {
    status = 'missing';
    blockingReason = missingReason;
  } else if (age.stale) {
    status = 'stale';
    blockingReason = staleReason;
  } else if (!schemaMatches || authorityValue !== expectedAuthority) {
    status = 'non-authoritative';
    blockingReason = nonAuthoritativeReason;
  }

  return buildProofResult({
    proofId,
    status,
    blockingReason,
    evidencePath,
    sourceReceiptPath: receiptPath,
    generatedAtUtc: receipt.generatedAtUtc ?? null,
    evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds
  });
}

function evaluateLiveCaptureProofSet(options) {
  const receiptPath = selectLatestFile(options.liveCaptureRoot, 'dual-packet-live-capture-receipt.json');
  if (!receiptPath) {
    return [
      buildProofResult({
        proofId: 'short-packet-stream',
        status: 'missing',
        blockingReason: 'missing-short-packet-stream'
      }),
      buildProofResult({
        proofId: 'long-packet-stream',
        status: 'missing',
        blockingReason: 'missing-long-packet-stream'
      }),
      buildProofResult({
        proofId: 'shared-manifest',
        status: 'missing',
        blockingReason: 'missing-shared-manifest'
      })
    ];
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return [
      buildProofResult({
        proofId: 'short-packet-stream',
        status: 'non-authoritative',
        blockingReason: 'non-authoritative-short-packet-stream',
        sourceReceiptPath: receiptPath,
        details: { parseError: parsed.error }
      }),
      buildProofResult({
        proofId: 'long-packet-stream',
        status: 'non-authoritative',
        blockingReason: 'non-authoritative-long-packet-stream',
        sourceReceiptPath: receiptPath,
        details: { parseError: parsed.error }
      }),
      buildProofResult({
        proofId: 'shared-manifest',
        status: 'non-authoritative',
        blockingReason: 'non-authoritative-shared-manifest',
        sourceReceiptPath: receiptPath,
        details: { parseError: parsed.error }
      })
    ];
  }
  const receipt = parsed.value;
  const age = resolveAgeState(receipt.generatedAtUtc ?? null, options.maxAgeHours);
  const outputDirectory = path.dirname(receiptPath);
  const schemaMatches = receipt.schemaVersion === expectedLiveCaptureReceiptSchema;
  const authoritative = receipt.authoritativeOutcome === 'authoritative';

  function evaluateFileProof(proofId, fileName, missingReason, staleReason, nonAuthoritativeReason) {
    const evidencePath = path.join(outputDirectory, fileName);
    const evidenceExists = fs.existsSync(evidencePath);
    let status = 'authoritative';
    let blockingReason = null;

    if (!evidenceExists) {
      status = 'missing';
      blockingReason = missingReason;
    } else if (age.stale) {
      status = 'stale';
      blockingReason = staleReason;
    } else if (!schemaMatches || !authoritative) {
      status = 'non-authoritative';
      blockingReason = nonAuthoritativeReason;
    }

    return buildProofResult({
      proofId,
      status,
      blockingReason,
      evidencePath,
      sourceReceiptPath: receiptPath,
      generatedAtUtc: receipt.generatedAtUtc ?? null,
      evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
      maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds
    });
  }

  return [
    evaluateFileProof(
      'short-packet-stream',
      'short.tdms',
      'missing-short-packet-stream',
      'stale-short-packet-stream',
      'non-authoritative-short-packet-stream'
    ),
    evaluateFileProof(
      'long-packet-stream',
      'long.tdms',
      'missing-long-packet-stream',
      'stale-long-packet-stream',
      'non-authoritative-long-packet-stream'
    ),
    evaluateFileProof(
      'shared-manifest',
      'dual-packet-manifest.json',
      'missing-shared-manifest',
      'stale-shared-manifest',
      'non-authoritative-shared-manifest'
    )
  ];
}

function evaluateOperatorControlProof(options) {
  const receiptPath = selectLatestFile(
    options.operatorControlRoot,
    'dual-packet-operator-control-contract-receipt.json'
  );
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'control-session-receipt',
      status: 'missing',
      blockingReason: 'missing-control-session-receipt'
    });
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return buildProofResult({
      proofId: 'control-session-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-control-session-receipt',
      sourceReceiptPath: receiptPath,
      details: { parseError: parsed.error }
    });
  }
  const receipt = parsed.value;
  return evaluateArtifactFromReceipt(
    {
      proofId: 'control-session-receipt',
      receiptPath,
      expectedSchema: operatorControl.expectedReceiptSchema,
      expectedAuthority: 'authoritative',
      authorityFieldName: 'authoritativeOutcome',
      evidencePath: receipt.sessionContractPath ?? null,
      missingReason: 'missing-control-session-receipt',
      staleReason: 'stale-control-session-receipt',
      nonAuthoritativeReason: 'non-authoritative-control-session-receipt'
    },
    options.maxAgeHours
  );
}

function evaluateTimingAuthorityProof(options) {
  const receiptPath = selectLatestFile(
    options.timingAuthorityRoot,
    'dual-packet-timing-authority-contract-receipt.json'
  );
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'timing-authority-receipt',
      status: 'missing',
      blockingReason: 'missing-timing-authority-receipt'
    });
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return buildProofResult({
      proofId: 'timing-authority-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-timing-authority-receipt',
      sourceReceiptPath: receiptPath,
      details: { parseError: parsed.error }
    });
  }
  const receipt = parsed.value;
  return evaluateArtifactFromReceipt(
    {
      proofId: 'timing-authority-receipt',
      receiptPath,
      expectedSchema: timingAuthority.expectedReceiptSchema,
      expectedAuthority: 'authoritative',
      authorityFieldName: 'authoritativeOutcome',
      evidencePath: receipt.heartbeatContractPath ?? receipt.interfaceContractPath ?? null,
      missingReason: 'missing-timing-authority-receipt',
      staleReason: 'stale-timing-authority-receipt',
      nonAuthoritativeReason: 'non-authoritative-timing-authority-receipt'
    },
    options.maxAgeHours
  );
}

function evaluateTriggerHandshakeProof(options) {
  const receiptPath = selectLatestFile(
    options.triggerHandshakeRoot,
    'dual-packet-trigger-handshake-contract-receipt.json'
  );
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'trigger-handshake-receipt',
      status: 'missing',
      blockingReason: 'missing-trigger-handshake-receipt'
    });
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return buildProofResult({
      proofId: 'trigger-handshake-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-trigger-handshake-receipt',
      sourceReceiptPath: receiptPath,
      details: { parseError: parsed.error }
    });
  }
  const receipt = parsed.value;
  return evaluateArtifactFromReceipt(
    {
      proofId: 'trigger-handshake-receipt',
      receiptPath,
      expectedSchema: triggerHandshake.expectedReceiptSchema,
      expectedAuthority: 'authoritative',
      authorityFieldName: 'authoritativeOutcome',
      evidencePath: receipt.handshakeContractPath ?? null,
      missingReason: 'missing-trigger-handshake-receipt',
      staleReason: 'stale-trigger-handshake-receipt',
      nonAuthoritativeReason: 'non-authoritative-trigger-handshake-receipt'
    },
    options.maxAgeHours
  );
}

function evaluateBufferingProof(options) {
  const receiptPath = selectLatestFile(
    options.bufferingEvidenceRoot,
    'dual-packet-optimization-receipt-set.json'
  );
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'per-stream-buffering-receipt',
      status: 'missing',
      blockingReason: 'missing-per-stream-buffering-receipt'
    });
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return buildProofResult({
      proofId: 'per-stream-buffering-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-per-stream-buffering-receipt',
      sourceReceiptPath: receiptPath,
      details: { parseError: parsed.error }
    });
  }
  const receipt = parsed.value;
  const age = resolveAgeState(receipt.generatedAtUtc ?? null, options.maxAgeHours);
  const details = {
    preferredProfiles: Array.isArray(receipt.preferredVariants)
      ? receipt.preferredVariants
      : []
  };

  const contractReceiptPath = receipt.contractReceiptPath ?? null;
  if (!contractReceiptPath || !fs.existsSync(contractReceiptPath)) {
    return buildProofResult({
      proofId: 'per-stream-buffering-receipt',
      status: 'missing',
      blockingReason: 'missing-per-stream-buffering-receipt',
      evidencePath: receiptPath,
      sourceReceiptPath: receiptPath,
      generatedAtUtc: receipt.generatedAtUtc ?? null,
      evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
      maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
      details
    });
  }

  if (age.stale) {
    return buildProofResult({
      proofId: 'per-stream-buffering-receipt',
      status: 'stale',
      blockingReason: 'stale-per-stream-buffering-receipt',
      evidencePath: receiptPath,
      sourceReceiptPath: receiptPath,
      generatedAtUtc: receipt.generatedAtUtc ?? null,
      evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
      maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
      details
    });
  }

  if (
    receipt.schemaVersion !== optimizationTelemetry.expectedReceiptSetSchema
    || receipt.authoritativeOutcome !== 'authoritative'
  ) {
    return buildProofResult({
      proofId: 'per-stream-buffering-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-per-stream-buffering-receipt',
      evidencePath: receiptPath,
      sourceReceiptPath: receiptPath,
      generatedAtUtc: receipt.generatedAtUtc ?? null,
      evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
      maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
      details
    });
  }

  const preferredVariantsByProfile = new Map(
    (Array.isArray(receipt.preferredVariants) ? receipt.preferredVariants : []).map((entry) => [
      String(entry.profileName),
      String(entry.preferredVariant)
    ])
  );
  const profileReceiptPaths = Array.isArray(receipt.profileReceiptPaths)
    ? receipt.profileReceiptPaths
    : [];
  for (const profileReceiptPath of profileReceiptPaths) {
    if (!fs.existsSync(profileReceiptPath)) {
      return buildProofResult({
        proofId: 'per-stream-buffering-receipt',
        status: 'missing',
        blockingReason: 'missing-per-stream-buffering-receipt',
        evidencePath: receiptPath,
        sourceReceiptPath: receiptPath,
        generatedAtUtc: receipt.generatedAtUtc ?? null,
        evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
        maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
        details
      });
    }

    const parsedProfile = tryReadJson(profileReceiptPath);
    if (!parsedProfile.ok) {
      return buildProofResult({
        proofId: 'per-stream-buffering-receipt',
        status: 'non-authoritative',
        blockingReason: 'non-authoritative-per-stream-buffering-receipt',
        evidencePath: receiptPath,
        sourceReceiptPath: profileReceiptPath,
        generatedAtUtc: receipt.generatedAtUtc ?? null,
        evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
        maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
        details: {
          ...details,
          parseError: parsedProfile.error
        }
      });
    }
    const profileReceipt = parsedProfile.value;
    if (
      profileReceipt.schemaVersion !== optimizationTelemetry.expectedProfileReceiptSchema
      || profileReceipt.profileOutcome !== 'authoritative'
    ) {
      return buildProofResult({
        proofId: 'per-stream-buffering-receipt',
        status: 'non-authoritative',
        blockingReason: 'non-authoritative-per-stream-buffering-receipt',
        evidencePath: receiptPath,
        sourceReceiptPath: receiptPath,
        generatedAtUtc: receipt.generatedAtUtc ?? null,
        evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
        maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
        details
      });
    }

    const preferredVariant = preferredVariantsByProfile.get(String(profileReceipt.profileName))
      ?? String(profileReceipt.preferredVariant ?? '');
    const chosenVariant = profileReceipt[preferredVariant];
    if (!chosenVariant) {
      return buildProofResult({
        proofId: 'per-stream-buffering-receipt',
        status: 'missing',
        blockingReason: 'missing-per-stream-buffering-receipt',
        evidencePath: receiptPath,
        sourceReceiptPath: receiptPath,
        generatedAtUtc: receipt.generatedAtUtc ?? null,
        evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
        maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
        details
      });
    }

    if (
      !fs.existsSync(chosenVariant.shortPacketTelemetryPath)
      || !fs.existsSync(chosenVariant.longPacketTelemetryPath)
    ) {
      return buildProofResult({
        proofId: 'per-stream-buffering-receipt',
        status: 'missing',
        blockingReason: 'missing-per-stream-buffering-receipt',
        evidencePath: receiptPath,
        sourceReceiptPath: receiptPath,
        generatedAtUtc: receipt.generatedAtUtc ?? null,
        evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
        maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
        details
      });
    }
  }

  return buildProofResult({
    proofId: 'per-stream-buffering-receipt',
    status: 'authoritative',
    evidencePath: receiptPath,
    sourceReceiptPath: receiptPath,
    generatedAtUtc: receipt.generatedAtUtc ?? null,
    evidenceAgeMilliseconds: age.evidenceAgeMilliseconds,
    maximumAllowedAgeMilliseconds: age.maximumAllowedAgeMilliseconds,
    details
  });
}

function evaluateConsolidationProof(options) {
  const receiptPath = selectLatestFile(
    options.consolidationRoot,
    'dual-packet-consolidation-receipt.json'
  );
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'consolidation-receipt',
      status: 'missing',
      blockingReason: 'missing-consolidation-receipt'
    });
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return buildProofResult({
      proofId: 'consolidation-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-consolidation-receipt',
      sourceReceiptPath: receiptPath,
      details: { parseError: parsed.error }
    });
  }
  const receipt = parsed.value;
  const artifactPath = receipt.consolidatedArtifactRelativePath
    ? path.join(path.dirname(receiptPath), receipt.consolidatedArtifactRelativePath)
    : null;
  return evaluateArtifactFromReceipt(
    {
      proofId: 'consolidation-receipt',
      receiptPath,
      expectedSchema: expectedConsolidationReceiptSchema,
      expectedAuthority: 'authoritative-merge',
      authorityFieldName: 'mergeAuthorityClass',
      evidencePath: artifactPath,
      missingReason: 'missing-consolidation-receipt',
      staleReason: 'stale-consolidation-receipt',
      nonAuthoritativeReason: 'non-authoritative-consolidation-receipt'
    },
    options.maxAgeHours
  );
}

function evaluateVerificationProof(options) {
  const receiptPath = selectLatestFile(
    options.consolidationRoot,
    'dual-packet-verification-receipt.json'
  );
  if (!receiptPath) {
    return buildProofResult({
      proofId: 'verification-receipt',
      status: 'missing',
      blockingReason: 'missing-verification-receipt'
    });
  }

  const parsed = tryReadJson(receiptPath);
  if (!parsed.ok) {
    return buildProofResult({
      proofId: 'verification-receipt',
      status: 'non-authoritative',
      blockingReason: 'non-authoritative-verification-receipt',
      sourceReceiptPath: receiptPath,
      details: { parseError: parsed.error }
    });
  }

  return evaluateArtifactFromReceipt(
    {
      proofId: 'verification-receipt',
      receiptPath,
      expectedSchema: expectedVerificationReceiptSchema,
      expectedAuthority: 'authoritative',
      authorityFieldName: 'verificationOutcome',
      evidencePath: receiptPath,
      missingReason: 'missing-verification-receipt',
      staleReason: 'stale-verification-receipt',
      nonAuthoritativeReason: 'non-authoritative-verification-receipt'
    },
    options.maxAgeHours
  );
}

function runDualPacketFailClosedGate(options) {
  const outputPath = resolveOutputPath(options);
  const requiredProofSet = [
    ...evaluateLiveCaptureProofSet(options),
    evaluateOperatorControlProof(options),
    evaluateTimingAuthorityProof(options),
    evaluateTriggerHandshakeProof(options),
    evaluateBufferingProof(options),
    evaluateConsolidationProof(options),
    evaluateVerificationProof(options)
  ];

  const blockingReasons = requiredProofSet
    .filter((proof) => proof.status !== 'authoritative')
    .map((proof) => proof.blockingReason)
    .filter((reason) => reason !== null);

  const gateStatus = blockingReasons.length === 0 ? 'authoritative' : 'blocked';
  const receipt = {
    schemaVersion: expectedReceiptSchema,
    evaluatedAtUtc: new Date().toISOString(),
    gateStatus,
    nextAdvisedAction:
      gateStatus === 'authoritative'
        ? 'allow-downstream-promotion'
        : 'refresh-dual-packet-proof-set',
    maxAgeHours: options.maxAgeHours,
    evaluatedEvidenceRoots: {
      liveCaptureRoot: options.liveCaptureRoot,
      operatorControlRoot: options.operatorControlRoot,
      timingAuthorityRoot: options.timingAuthorityRoot,
      triggerHandshakeRoot: options.triggerHandshakeRoot,
      bufferingEvidenceRoot: options.bufferingEvidenceRoot,
      consolidationRoot: options.consolidationRoot
    },
    requiredProofIds,
    requiredProofSet,
    blockingReasons
  };
  writeJson(outputPath, receipt);
  receipt.outputPath = outputPath;
  return receipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runDualPacketFailClosedGateImpl ?? runDualPacketFailClosedGate)(parsed);
  const output = JSON.stringify(receipt, null, parsed.json ? 2 : 0);
  (deps.stdout ?? process.stdout).write(`${output}\n`);

  if (receipt.gateStatus !== 'authoritative') {
    process.exitCode = 1;
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  defaultGateOutputRoot,
  defaultMaxAgeHours,
  expectedReceiptSchema,
  getUsage,
  main,
  parseArgs,
  requiredProofIds,
  resolveOutputPath,
  runDualPacketFailClosedGate,
  selectLatestFile
};
