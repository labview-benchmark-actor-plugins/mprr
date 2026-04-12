#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const {
  defaultViHistorySuiteFixtureProfilePath,
  loadFixtureProfile
} = require('./loadFixtureProfile.js');
const {
  assemblyPath,
  assertLiveProgressSurfaceHealthy,
  classifyFailureFromEvidence,
  collectWindowsEventEvidence,
  startVmAttemptLiveProgressSurface
} = require('./startVmAttemptLiveProgressSurface.js');
const {
  buildVmLiveProgressPaths,
  readJsonIfExists,
  writeJson
} = require('./vmLiveProgressState.js');

const proofReceiptSchemaVersion = 'mprr-real-vm-live-progress-surface-proof-receipt-v1';
const defaultProofDirectoryName = 'live-progress-surface-proofs';
const defaultProofReceiptFileName = 'real-vm-live-progress-surface-proof.json';

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureRealVmLiveProgressSurfaceProof.js [--fixture-profile <path>] [--proof-id <id>] [--output-dir <path>] [--output-path <path>] [--json] [--help]',
    '',
    'Retain one governed proof receipt for the real VM live progress boundary that proves retained blocked-launch classification and a healthy published authoritative launch path.'
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value || value.startsWith('--')) {
    throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
  }

  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    fixtureProfilePath: defaultViHistorySuiteFixtureProfilePath,
    proofId: null,
    outputDirectory: null,
    outputPath: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--fixture-profile') {
      parsed.fixtureProfilePath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--proof-id') {
      parsed.proofId = requireValue(current, argv[index + 1]);
      index += 1;
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }
    if (current === '--output-path') {
      parsed.outputPath = path.resolve(requireValue(current, argv[index + 1]));
      index += 1;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function sanitizePathSegment(value) {
  return String(value ?? 'real-vm-live-progress-surface-proof')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'real-vm-live-progress-surface-proof';
}

function formatUtcPathTimestamp(now) {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'z')
    .replace('T', '-');
}

function pathExists(filePath, deps = {}) {
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  return Boolean(filePath) && existsSyncImpl(filePath);
}

function summarizeEvidenceFile(filePath, deps = {}) {
  return {
    path: filePath ?? null,
    exists: pathExists(filePath, deps)
  };
}

function buildRealVmLiveProgressSurfaceProofPaths(outputDirectory) {
  const resolvedOutputDirectory = path.resolve(outputDirectory);
  const diagnosticDirectory = path.join(resolvedOutputDirectory, 'diagnostic-launch');
  const publishedDirectory = path.join(resolvedOutputDirectory, 'published-launch');
  return {
    outputDirectory: resolvedOutputDirectory,
    diagnostic: {
      directory: diagnosticDirectory,
      statePath: path.join(diagnosticDirectory, 'vm-live-progress-state.json'),
      surfacePaths: buildVmLiveProgressPaths(diagnosticDirectory)
    },
    published: {
      directory: publishedDirectory,
      statePath: path.join(publishedDirectory, 'vm-live-progress-state.json'),
      surfacePaths: buildVmLiveProgressPaths(publishedDirectory)
    },
    proofReceiptPath: path.join(resolvedOutputDirectory, defaultProofReceiptFileName)
  };
}

function resolveEffectiveOptions(parsed, deps = {}) {
  const fixtureProfile = (deps.loadFixtureProfileImpl ?? loadFixtureProfile)(
    parsed.fixtureProfilePath ?? defaultViHistorySuiteFixtureProfilePath,
    deps
  );
  const now = deps.now ?? new Date();
  const proofId = parsed.proofId
    ? sanitizePathSegment(parsed.proofId)
    : `mprr-real-vm-live-progress-surface-proof-${formatUtcPathTimestamp(now)}`;
  const outputDirectory =
    parsed.outputDirectory
    ?? path.join(
      fixtureProfile.artifactRoots.vmReviewCaptureRoot,
      defaultProofDirectoryName,
      proofId
    );
  const paths = buildRealVmLiveProgressSurfaceProofPaths(outputDirectory);

  return {
    helpRequested: parsed.helpRequested,
    json: parsed.json,
    fixtureProfile,
    proofId,
    outputDirectory: paths.outputDirectory,
    outputPath: parsed.outputPath ?? paths.proofReceiptPath,
    paths
  };
}

function stopWindowsProcess(processId, spawnImpl = spawnSync) {
  if (!Number.isInteger(processId) || processId <= 0) {
    return {
      attempted: false,
      status: 'missing-process-id',
      processId: processId ?? null
    };
  }

  const result = spawnImpl(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `if (Get-Process -Id ${processId} -ErrorAction SilentlyContinue) { Stop-Process -Id ${processId} -Force; 'stopped' } else { 'missing' }`
    ],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );
  return {
    attempted: true,
    processId,
    status:
      (result.status ?? 1) === 0
        ? String(result.stdout ?? '').trim() || 'stopped'
        : 'command-failed',
    stderr: String(result.stderr ?? '').trim(),
    stdout: String(result.stdout ?? '').trim()
  };
}

function summarizeLaunchBoundary(boundaryReceipt, deps = {}) {
  return {
    status: boundaryReceipt?.status ?? null,
    failureClass: boundaryReceipt?.failureClass ?? null,
    launchMode: boundaryReceipt?.launchMode ?? null,
    binaryBoundaryClass: boundaryReceipt?.binaryBoundaryClass ?? null,
    linuxBinaryPath: boundaryReceipt?.linuxBinaryPath ?? null,
    windowsBinaryPath: boundaryReceipt?.windowsBinaryPath ?? null,
    versionIdentity: boundaryReceipt?.versionIdentity ?? null,
    publishedBinaryManifestPath: boundaryReceipt?.publishedBinaryManifestPath ?? null,
    evidence: {
      launchBoundaryReceipt: summarizeEvidenceFile(
        boundaryReceipt?.launchBoundaryReceiptPath ?? null,
        deps
      )
    }
  };
}

function summarizeFailureReceipt(failureReceipt, deps = {}) {
  return {
    failureClass: failureReceipt?.failureClass ?? null,
    message: failureReceipt?.message ?? null,
    launchMode: failureReceipt?.launchMode ?? null,
    binaryBoundaryClass: failureReceipt?.binaryBoundaryClass ?? null,
    windowsBinaryPath: failureReceipt?.windowsBinaryPath ?? null,
    versionIdentity: failureReceipt?.versionIdentity ?? null,
    windowsEventEvidenceStatus: failureReceipt?.windowsEventEvidence?.collectionStatus ?? null,
    evidence: {
      failureReceipt: summarizeEvidenceFile(failureReceipt?.failureReceiptPath ?? null, deps),
      crashReceipt: summarizeEvidenceFile(failureReceipt?.crashReceiptPath ?? null, deps)
    }
  };
}

function translateLinuxDrivePathToWindows(linuxPath) {
  if (typeof linuxPath !== 'string' || !linuxPath.startsWith('/mnt/')) {
    return linuxPath ?? null;
  }

  const driveLetter = linuxPath.slice('/mnt/'.length, '/mnt/'.length + 1);
  const remainder = linuxPath.slice('/mnt/x'.length).replace(/\//g, '\\');
  return `${driveLetter.toUpperCase()}:${remainder}`;
}

function normalizeEventTimestamp(value) {
  if (typeof value !== 'string' || value.length === 0) {
    return null;
  }

  const wrappedMatch = /^\/Date\((\d+)\)\/$/.exec(value);
  if (wrappedMatch) {
    const wrappedMs = Number.parseInt(wrappedMatch[1], 10);
    return Number.isFinite(wrappedMs) ? new Date(wrappedMs).toISOString() : null;
  }

  const directMs = Date.parse(value);
  return Number.isFinite(directMs) ? new Date(directMs).toISOString() : null;
}

function collectRetainedBlockedLaunchEvidenceFromWindowsEvents(deps = {}) {
  const now = deps.now ?? new Date();
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const lookbackMs = deps.blockedLaunchEvidenceLookbackMs ?? 7 * 24 * 60 * 60 * 1000;
  const observedAfterUtc = new Date(now.getTime() - lookbackMs).toISOString();
  const windowsBinaryPath = translateLinuxDrivePathToWindows(assemblyPath);
  const windowsEventEvidence = collectWindowsEventEvidence(
    windowsBinaryPath,
    observedAfterUtc,
    spawnImpl
  );
  const failureClass = classifyFailureFromEvidence(windowsEventEvidence);
  if (failureClass !== 'windows-application-control-blocked') {
    return null;
  }

  const firstObservedAtUtc =
    normalizeEventTimestamp(
      windowsEventEvidence.codeIntegrityEvents?.[0]?.TimeCreated
      ?? windowsEventEvidence.applicationEvents?.[0]?.TimeCreated
    )
    ?? observedAfterUtc;
  return {
    failureReceipt: {
      attemptId: null,
      failureClass,
      message: 'Retained Windows event evidence classified the diagnostic debug-DLL launch as blocked by application-control policy.',
      launchMode: 'repo-local-debug-dll-via-dotnet',
      binaryBoundaryClass: 'diagnostic-only',
      windowsBinaryPath,
      windowsEventEvidence
    },
    failureReceiptPath: null,
    launchBoundaryReceipt: {
      status: 'failed',
      failureClass,
      launchMode: 'repo-local-debug-dll-via-dotnet',
      binaryBoundaryClass: 'diagnostic-only',
      windowsBinaryPath
    },
    launchBoundaryReceiptPath: null,
    observedAtUtc: firstObservedAtUtc,
    observedAtMs: Number.isFinite(Date.parse(String(firstObservedAtUtc)))
      ? Date.parse(String(firstObservedAtUtc))
      : Date.parse(observedAfterUtc)
  };
}

function collectRetainedBlockedLaunchCandidates(rootDirectory, deps = {}) {
  const readdirSyncImpl = deps.readdirSyncImpl ?? fs.readdirSync;
  const statSyncImpl = deps.statSyncImpl ?? fs.statSync;
  const readJsonIfExistsImpl = deps.readJsonIfExistsImpl ?? readJsonIfExists;
  const candidates = [];
  const pending = [path.resolve(rootDirectory)];

  while (pending.length > 0) {
    const current = pending.pop();
    let entries;
    try {
      entries = readdirSyncImpl(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const absolutePath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(absolutePath);
        continue;
      }
      if (!entry.isFile() || entry.name !== 'vm-live-progress-surface-failure.json') {
        continue;
      }

      const failureReceipt = readJsonIfExistsImpl(absolutePath, deps);
      if (failureReceipt?.failureClass !== 'windows-application-control-blocked') {
        continue;
      }

      const launchBoundaryReceiptPath = path.resolve(
        failureReceipt.launchBoundaryReceiptPath
          ?? path.join(path.dirname(absolutePath), 'vm-live-progress-surface-launch-boundary.json')
      );
      const launchBoundaryReceipt = readJsonIfExistsImpl(launchBoundaryReceiptPath, deps);
      if (!launchBoundaryReceipt || launchBoundaryReceipt.status !== 'failed') {
        continue;
      }

      const observedAtUtc =
        failureReceipt.failedAtUtc
        ?? launchBoundaryReceipt.failedAtUtc
        ?? failureReceipt.crashedAtUtc
        ?? null;
      const observedAtMs = Number.isFinite(Date.parse(String(observedAtUtc ?? '')))
        ? Date.parse(String(observedAtUtc))
        : statSyncImpl(absolutePath).mtimeMs;

      candidates.push({
        failureReceipt,
        failureReceiptPath: absolutePath,
        launchBoundaryReceipt,
        launchBoundaryReceiptPath,
        observedAtUtc,
        observedAtMs
      });
    }
  }

  candidates.sort((left, right) => right.observedAtMs - left.observedAtMs);
  return candidates;
}

function evaluateRetainedBlockedLaunchEvidence(vmReviewCaptureRoot, deps = {}) {
  if (!vmReviewCaptureRoot) {
    return {
      status: 'blocked',
      reason: 'blocked-launch-evidence-root-missing',
      evidenceRoot: null,
      launchBoundary: summarizeLaunchBoundary(null, deps),
      failure: summarizeFailureReceipt(null, deps)
    };
  }

  const [candidateFromReceipts] = collectRetainedBlockedLaunchCandidates(vmReviewCaptureRoot, deps);
  const candidate =
    candidateFromReceipts
    ?? collectRetainedBlockedLaunchEvidenceFromWindowsEvents(deps);
  if (!candidate) {
    return {
      status: 'blocked',
      reason: 'retained-blocked-launch-evidence-missing',
      evidenceRoot: vmReviewCaptureRoot,
      launchBoundary: summarizeLaunchBoundary(null, deps),
      failure: summarizeFailureReceipt(null, deps)
    };
  }

  return {
    status: 'authoritative',
    reason: 'retained-blocked-launch-classified-honestly',
    evidenceRoot: vmReviewCaptureRoot,
    failureReceiptPath: candidate.failureReceiptPath,
    launchBoundaryReceiptPath: candidate.launchBoundaryReceiptPath,
    observedAtUtc: candidate.observedAtUtc,
    attemptId: candidate.failureReceipt.attemptId ?? null,
    launchBoundary: summarizeLaunchBoundary(candidate.launchBoundaryReceipt, deps),
    failure: summarizeFailureReceipt(candidate.failureReceipt, deps)
  };
}

function evaluatePublishedHealthyLaunch(paths, proofId, deps = {}) {
  const startSurfaceImpl = deps.startVmAttemptLiveProgressSurfaceImpl ?? startVmAttemptLiveProgressSurface;
  const assertHealthyImpl = deps.assertLiveProgressSurfaceHealthyImpl ?? assertLiveProgressSurfaceHealthy;
  const readJsonIfExistsImpl = deps.readJsonIfExistsImpl ?? readJsonIfExists;
  const stopWindowsProcessImpl = deps.stopWindowsProcessImpl ?? stopWindowsProcess;

  let session = null;
  let healthError = null;
  try {
    session = startSurfaceImpl(
      {
        attemptId: `${proofId}-published`,
        statePath: paths.published.statePath,
        launchBoundaryMode: 'published',
        windowTitle: `MPRR Live Progress Proof Published · ${proofId}`
      },
      deps
    );
    assertHealthyImpl(session, deps);
  } catch (error) {
    healthError = error;
  }

  const sessionReceipt = readJsonIfExistsImpl(
    paths.published.surfacePaths.surfaceSessionReceiptPath,
    deps
  );
  const launchBoundaryReceipt = readJsonIfExistsImpl(
    paths.published.surfacePaths.surfaceLaunchBoundaryReceiptPath,
    deps
  );
  const readyReceipt = readJsonIfExistsImpl(
    paths.published.surfacePaths.surfaceReadyReceiptPath,
    deps
  );
  const heartbeatReceipt = readJsonIfExistsImpl(
    paths.published.surfacePaths.surfaceHeartbeatPath,
    deps
  );
  const failureReceipt = readJsonIfExistsImpl(
    paths.published.surfacePaths.surfaceFailureReceiptPath,
    deps
  );
  const manifest = readJsonIfExistsImpl(
    paths.published.surfacePaths.surfacePublishedBinaryManifestPath,
    deps
  );

  const sessionToStop = session ?? sessionReceipt;
  const stopResult = sessionToStop?.processId
    ? stopWindowsProcessImpl(sessionToStop.processId, deps.spawnImpl ?? spawnSync)
    : {
        attempted: false,
        status: 'not-started',
        processId: null
      };

  const healthy =
    !healthError
    && sessionReceipt?.launchMode === 'published-win-x64-single-file-exe'
    && sessionReceipt?.binaryBoundaryClass === 'authoritative-public'
    && launchBoundaryReceipt?.status === 'ready'
    && manifest?.launchMode === 'published-win-x64-single-file-exe'
    && manifest?.binaryBoundaryClass === 'authoritative-public'
    && typeof manifest?.versionIdentity === 'string'
    && manifest.versionIdentity.length > 0
    && typeof manifest?.sourceRevision === 'string'
    && manifest.sourceRevision.length > 0
    && manifest?.runtimeIdentifier === 'win-x64'
    && readyReceipt?.readyAtUtc
    && heartbeatReceipt?.lastSeenAliveAtUtc
    && !failureReceipt?.failureClass;

  return {
    status: healthy ? 'authoritative' : 'blocked',
    reason: healthy
      ? 'published-live-progress-launch-satisfied-ready-and-liveness-contract'
      : (
        healthError instanceof Error
          ? healthError.message
          : (failureReceipt?.failureClass ?? 'published-launch-not-authoritative')
      ),
    sessionReceiptPath: paths.published.surfacePaths.surfaceSessionReceiptPath,
    readyReceiptPath: paths.published.surfacePaths.surfaceReadyReceiptPath,
    heartbeatPath: paths.published.surfacePaths.surfaceHeartbeatPath,
    failureReceiptPath: paths.published.surfacePaths.surfaceFailureReceiptPath,
    launchBoundaryReceiptPath: paths.published.surfacePaths.surfaceLaunchBoundaryReceiptPath,
    publishedBinaryManifestPath: paths.published.surfacePaths.surfacePublishedBinaryManifestPath,
    launchBoundary: summarizeLaunchBoundary(launchBoundaryReceipt, deps),
    readyContract: {
      status: healthy ? 'authoritative' : 'blocked',
      readyAtUtc: readyReceipt?.readyAtUtc ?? null,
      heartbeatAtUtc: heartbeatReceipt?.lastSeenAliveAtUtc ?? null,
      processId: sessionReceipt?.processId ?? null
    },
    publishedManifest: {
      schemaVersion: manifest?.schemaVersion ?? null,
      versionIdentity: manifest?.versionIdentity ?? null,
      sourceRevision: manifest?.sourceRevision ?? null,
      sourceTreeState: manifest?.sourceTreeState ?? null,
      runtimeIdentifier: manifest?.runtimeIdentifier ?? null,
      executablePath: manifest?.executablePath ?? null,
      publishedFilesCount: Array.isArray(manifest?.publishedFiles) ? manifest.publishedFiles.length : 0,
      evidence: {
        manifest: summarizeEvidenceFile(paths.published.surfacePaths.surfacePublishedBinaryManifestPath, deps),
        executable: summarizeEvidenceFile(manifest?.executablePath ?? null, deps)
      }
    },
    failure: summarizeFailureReceipt(failureReceipt, deps),
    stopResult
  };
}

function runReviewCaptureRealVmLiveProgressSurfaceProof(options, deps = {}) {
  const now = deps.now ?? new Date();
  const blockedLaunchClassification = evaluateRetainedBlockedLaunchEvidence(
    options.fixtureProfile?.artifactRoots?.vmReviewCaptureRoot ?? options.outputDirectory,
    deps
  );
  const publishedHealthyLaunch = evaluatePublishedHealthyLaunch(options.paths, options.proofId, deps);
  const proofStatus =
    blockedLaunchClassification.status === 'authoritative'
    && publishedHealthyLaunch.status === 'authoritative'
      ? 'authoritative'
      : 'blocked';
  const gatePromotionStatus =
    proofStatus === 'authoritative'
      ? 'allow-downstream-promotion'
      : 'block-downstream-promotion';

  const receipt = {
    schemaVersion: proofReceiptSchemaVersion,
    retainedAtUtc: now.toISOString(),
    proofId: options.proofId,
    outputDirectory: options.outputDirectory,
    proofStatus,
    gatePromotionStatus,
    blockedLaunchClassification,
    publishedHealthyLaunch
  };
  writeJson(options.outputPath, receipt, deps);
  return receipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;
  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const options = resolveEffectiveOptions(parsed, deps);
  const receipt = runReviewCaptureRealVmLiveProgressSurfaceProof(options, deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[real-vm-live-progress-surface-proof] ${receipt.proofId} status=${receipt.proofStatus} output=${options.outputPath}\n`
  );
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
  buildRealVmLiveProgressSurfaceProofPaths,
  evaluateRetainedBlockedLaunchEvidence,
  evaluatePublishedHealthyLaunch,
  getUsage,
  main,
  parseArgs,
  resolveEffectiveOptions,
  runReviewCaptureRealVmLiveProgressSurfaceProof,
  stopWindowsProcess
};
