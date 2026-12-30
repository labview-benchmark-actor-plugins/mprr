#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const expectedReceiptSetSchema =
  'mprr-windows-zero-copy-packet-harness-real-e-storage-receipt-set-v1';
const expectedProfileReceiptSchema =
  'mprr-windows-zero-copy-packet-harness-real-e-storage-profile-receipt-v1';
const storagePressureRootEnvKey = 'MPRR_STORAGE_PRESSURE_ROOT';
const fillDirectoryName = 'fill';
const defaultTargetFreeBytes = 100 * 1_000 * 1_000 * 1_000;
const defaultBenchmarkRateBytesPerSecond = 150 * 1_000 * 1_000;
const defaultBenchmarkDurationMilliseconds = 10_000;
const defaultChunkBytes = 8 * 1024 * 1024;
const defaultFullHeadroomBytes = 256 * 1024 * 1024;
const storageProfiles = {
  'real-E-near-full': {
    profileName: 'real-E-near-full',
    profileClass: 'storage-pressure-near-full'
  },
  'real-E-full': {
    profileName: 'real-E-full',
    profileClass: 'storage-pressure-full'
  }
};
const supportedProfiles = Object.keys(storageProfiles);

// The drills write reserve files until the volume is nearly or completely full, so the
// root has no default: the operator names it with --storage-root or MPRR_STORAGE_PRESSURE_ROOT.
function resolveConfiguredStorageRoot() {
  const value = process.env[storagePressureRootEnvKey];
  return typeof value === 'string' && value.trim().length > 0 ? path.resolve(value.trim()) : null;
}

function statNearestExistingPath(targetPath, statSyncImpl) {
  let candidate = path.resolve(targetPath);
  for (;;) {
    try {
      return { existingPath: candidate, stat: statSyncImpl(candidate) };
    } catch (error) {
      const parent = path.dirname(candidate);
      if (!error || error.code !== 'ENOENT' || parent === candidate) {
        throw error;
      }
      candidate = parent;
    }
  }
}

/**
 * Fail closed unless the storage root was named explicitly and cannot fill the temp volume.
 *
 * A root on the same filesystem as os.tmpdir() is refused for a real drill. A
 * --writable-byte-budget run writes at most its budget, so it may use that filesystem only
 * when the budget plus the full-drill headroom fits in the filesystem's free space.
 */
function assertStoragePressureRoot(storageRoot, options = {}, deps = {}) {
  if (typeof storageRoot !== 'string' || storageRoot.trim().length === 0) {
    throw new Error(
      `The real-E storage-pressure drills fill their storage root's volume, so the root has no default. ` +
        `Name a dedicated root with --storage-root <path> or ${storagePressureRootEnvKey}.`
    );
  }

  const statSyncImpl = deps.statSyncImpl ?? fs.statSync;
  const tempDirectory = deps.tempDirectory ?? os.tmpdir();
  const root = statNearestExistingPath(storageRoot, statSyncImpl);
  if (root.stat.dev !== statSyncImpl(tempDirectory).dev) {
    return storageRoot;
  }

  const writableByteBudget = options.writableByteBudget ?? null;
  const headroomBytes = options.fullHeadroomBytes ?? defaultFullHeadroomBytes;
  if (writableByteBudget != null) {
    const stat = (deps.statfsSyncImpl ?? fs.statfsSync)(root.existingPath, { bigint: true });
    if (writableByteBudget + headroomBytes <= Number(stat.bavail * stat.bsize)) {
      return storageRoot;
    }
  }

  throw new Error(
    `Refusing storage root ${storageRoot}: it is on the same filesystem as the temp directory ` +
      `${tempDirectory}, which the drill would fill. Name a root on a dedicated volume.`
  );
}

function classifyStorageExhaustionError(error) {
  if (!error || typeof error !== 'object') {
    return null;
  }

  const code = typeof error.code === 'string' ? error.code : null;
  if (code === 'ENOSPC' || code === 'EIO') {
    return code;
  }

  return null;
}

function sleepMilliseconds(milliseconds) {
  if (milliseconds <= 0) {
    return;
  }

  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
}

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js [--output-dir <path>] [--attempt-id <id>] [--profile <name>] [--storage-root <path>] [--target-free-bytes <n>] [--benchmark-rate-bytes-per-second <n>] [--benchmark-duration-milliseconds <n>] [--chunk-bytes <n>] [--writable-byte-budget <n>] [--json] [--help]',
    '',
    'Retain governed real-E storage pressure receipts for near-full and full packet-harness drills.',
    '',
    `The storage root has no default: pass --storage-root <path> or set ${storagePressureRootEnvKey}.`,
    'A root on the os.tmpdir() filesystem is refused unless a --writable-byte-budget run fits in its free space.',
    '',
    `Supported profiles: ${supportedProfiles.join(', ')}, all`
  ].join('\n');
}

function parsePositiveInteger(value, flag) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${flag} must be an integer >= 0, got ${value}.`);
  }

  return parsed;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDirectory: null,
    attemptId: null,
    profiles: [],
    storageRoot: resolveConfiguredStorageRoot(),
    targetFreeBytes: defaultTargetFreeBytes,
    benchmarkRateBytesPerSecond: defaultBenchmarkRateBytesPerSecond,
    benchmarkDurationMilliseconds: defaultBenchmarkDurationMilliseconds,
    chunkBytes: defaultChunkBytes,
    fullHeadroomBytes: defaultFullHeadroomBytes,
    writableByteBudget: null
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
    if (current === '--output-dir') {
      parsed.outputDirectory = path.resolve(requireValue('--output-dir'));
      continue;
    }
    if (current === '--attempt-id') {
      parsed.attemptId = requireValue('--attempt-id');
      continue;
    }
    if (current === '--profile') {
      const profileName = requireValue('--profile');
      if (profileName === 'all') {
        parsed.profiles = [...supportedProfiles];
        continue;
      }

      if (!storageProfiles[profileName]) {
        throw new Error(`Unsupported profile: ${profileName}.\n\n${getUsage()}`);
      }

      if (!parsed.profiles.includes(profileName)) {
        parsed.profiles.push(profileName);
      }
      continue;
    }
    if (current === '--storage-root') {
      parsed.storageRoot = path.resolve(requireValue('--storage-root'));
      continue;
    }
    if (current === '--target-free-bytes') {
      parsed.targetFreeBytes = parsePositiveInteger(requireValue('--target-free-bytes'), '--target-free-bytes');
      continue;
    }
    if (current === '--benchmark-rate-bytes-per-second') {
      parsed.benchmarkRateBytesPerSecond = parsePositiveInteger(
        requireValue('--benchmark-rate-bytes-per-second'),
        '--benchmark-rate-bytes-per-second'
      );
      continue;
    }
    if (current === '--benchmark-duration-milliseconds') {
      parsed.benchmarkDurationMilliseconds = parsePositiveInteger(
        requireValue('--benchmark-duration-milliseconds'),
        '--benchmark-duration-milliseconds'
      );
      continue;
    }
    if (current === '--chunk-bytes') {
      parsed.chunkBytes = parsePositiveInteger(requireValue('--chunk-bytes'), '--chunk-bytes');
      continue;
    }
    if (current === '--full-headroom-bytes') {
      parsed.fullHeadroomBytes = parsePositiveInteger(
        requireValue('--full-headroom-bytes'),
        '--full-headroom-bytes'
      );
      continue;
    }
    if (current === '--writable-byte-budget') {
      parsed.writableByteBudget = parsePositiveInteger(
        requireValue('--writable-byte-budget'),
        '--writable-byte-budget'
      );
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.profiles.length === 0) {
    parsed.profiles = [...supportedProfiles];
  }

  if (parsed.chunkBytes <= 0) {
    throw new Error(`--chunk-bytes must be > 0.\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveAttemptId(parsed, date = new Date()) {
  if (parsed.attemptId) {
    return parsed.attemptId;
  }

  return `mprr-windows-zero-copy-packet-harness-real-e-storage-${timestampForPath(date)}`;
}

function resolveOutputDirectory(parsed, attemptId) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  if (!parsed.storageRoot) {
    throw new Error(`No storage root: pass --storage-root <path> or set ${storagePressureRootEnvKey}.`);
  }

  return path.join(parsed.storageRoot, attemptId);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function statFreeBytes(targetPath, writableByteBudget, state) {
  if (writableByteBudget != null) {
    return Math.max(0, writableByteBudget - state.simulatedBytesWritten);
  }

  const stat = fs.statfsSync(targetPath, { bigint: true });
  return Number(stat.bavail * stat.bsize);
}

function writeBytesWithOptionalRateLimit(filePath, requestedBytes, context) {
  if (requestedBytes <= 0) {
    return {
      bytesWritten: 0,
      encounteredEnospc: false,
      elapsedMilliseconds: 0,
      firstFailedWriteStage: null
    };
  }

  const fsOps = context.fsOps ?? fs;
  fsOps.mkdirSync(path.dirname(filePath), { recursive: true });
  const fileDescriptor = fsOps.openSync(filePath, 'w');
  const buffer = Buffer.alloc(Math.min(context.chunkBytes, requestedBytes), 0x5a);
  let bytesWritten = 0;
  const startedAt = process.hrtime.bigint();
  let encounteredEnospc = false;
  let firstFailedWriteStage = null;
  let failureErrorCode = null;

  try {
    while (bytesWritten < requestedBytes) {
      const remainingBytes = requestedBytes - bytesWritten;
      const currentWriteBytes = Math.min(buffer.length, remainingBytes);
      if (context.writableByteBudget != null) {
        const remainingBudgetBytes = context.writableByteBudget - context.state.simulatedBytesWritten;
        if (remainingBudgetBytes <= 0) {
          encounteredEnospc = true;
          firstFailedWriteStage = context.stageName;
          break;
        }
        if (currentWriteBytes > remainingBudgetBytes) {
          encounteredEnospc = true;
          firstFailedWriteStage = context.stageName;
          break;
        }
      }

      try {
        const writtenBytes = fsOps.writeSync(fileDescriptor, buffer, 0, currentWriteBytes);
        bytesWritten += writtenBytes;
        context.state.simulatedBytesWritten += writtenBytes;
      } catch (error) {
        const storageExhaustionErrorCode = classifyStorageExhaustionError(error);
        if (storageExhaustionErrorCode) {
          encounteredEnospc = true;
          firstFailedWriteStage = context.stageName;
          failureErrorCode = storageExhaustionErrorCode;
          break;
        }

        throw error;
      }

      if (context.targetRateBytesPerSecond > 0) {
        const elapsedMilliseconds = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
        const expectedElapsedMilliseconds =
          (bytesWritten / context.targetRateBytesPerSecond) * 1000;
        if (expectedElapsedMilliseconds > elapsedMilliseconds) {
          sleepMilliseconds(expectedElapsedMilliseconds - elapsedMilliseconds);
        }
      }
    }
  } finally {
    fsOps.closeSync(fileDescriptor);
  }

  const elapsedMilliseconds = Math.max(
    1,
    Number(process.hrtime.bigint() - startedAt) / 1_000_000
  );
  return {
    bytesWritten,
    encounteredEnospc,
    elapsedMilliseconds,
    firstFailedWriteStage,
    failureErrorCode
  };
}

// The fill files go beneath the storage root, on the volume whose free space the drill
// measures. outputDirectory only receives receipts and may be on any volume.
function prepareFillDirectory(parsed, attemptId, deps = {}) {
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const statSyncImpl = deps.statSyncImpl ?? fs.statSync;
  const fillDirectory = path.join(parsed.storageRoot, fillDirectoryName, attemptId);
  mkdirSyncImpl(fillDirectory, { recursive: true });
  if (statSyncImpl(fillDirectory).dev !== statSyncImpl(parsed.storageRoot).dev) {
    throw new Error(
      `Refusing fill directory ${fillDirectory}: it is not on the filesystem of storage root ${parsed.storageRoot}.`
    );
  }

  return fillDirectory;
}

function runNearFullProfile(parsed, profile, attemptId, outputDirectory, deps = {}) {
  const state = { simulatedBytesWritten: 0 };
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const rmSyncImpl = deps.rmSyncImpl ?? fs.rmSync;
  const statFreeBytesImpl = deps.statFreeBytesImpl ?? statFreeBytes;
  const writeBytesWithOptionalRateLimitImpl =
    deps.writeBytesWithOptionalRateLimitImpl ?? writeBytesWithOptionalRateLimit;
  mkdirSyncImpl(parsed.storageRoot, { recursive: true });
  mkdirSyncImpl(outputDirectory, { recursive: true });
  const fillDirectory = prepareFillDirectory(parsed, attemptId, deps);

  const freeSpaceBeforeBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
  const benchmarkTargetBytes = Math.floor(
    (parsed.benchmarkRateBytesPerSecond * parsed.benchmarkDurationMilliseconds) / 1000
  );
  const reserveBytes = Math.max(
    0,
    freeSpaceBeforeBytes - parsed.targetFreeBytes - benchmarkTargetBytes
  );

  const reserveFilePath = path.join(fillDirectory, 'reserve.bin');
  const benchmarkFilePath = path.join(fillDirectory, 'near-full-benchmark.bin');
  let reserveWrite = {
    bytesWritten: 0,
    encounteredEnospc: false,
    elapsedMilliseconds: 0,
    firstFailedWriteStage: null,
    failureErrorCode: null
  };
  let benchmarkWrite = {
    bytesWritten: 0,
    encounteredEnospc: false,
    elapsedMilliseconds: 0,
    firstFailedWriteStage: null,
    failureErrorCode: null
  };
  let freeSpaceAfterReserveBytes = freeSpaceBeforeBytes;
  let freeSpaceAfterBenchmarkBytes = freeSpaceBeforeBytes;
  let freeSpaceAfterCleanupBytes = freeSpaceBeforeBytes;
  try {
    reserveWrite = writeBytesWithOptionalRateLimitImpl(reserveFilePath, reserveBytes, {
      chunkBytes: parsed.chunkBytes,
      writableByteBudget: parsed.writableByteBudget,
      targetRateBytesPerSecond: 0,
      stageName: 'reserve-file-write',
      state
    });

    freeSpaceAfterReserveBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
    benchmarkWrite = writeBytesWithOptionalRateLimitImpl(benchmarkFilePath, benchmarkTargetBytes, {
      chunkBytes: parsed.chunkBytes,
      writableByteBudget: parsed.writableByteBudget,
      targetRateBytesPerSecond: parsed.benchmarkRateBytesPerSecond,
      stageName: 'benchmark-write',
      state
    });
    freeSpaceAfterBenchmarkBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
  } finally {
    rmSyncImpl(benchmarkFilePath, { force: true });
    rmSyncImpl(reserveFilePath, { force: true });
    rmSyncImpl(fillDirectory, { recursive: true, force: true });
    const recoveryBytes = reserveWrite.bytesWritten + benchmarkWrite.bytesWritten;
    state.simulatedBytesWritten = Math.max(0, state.simulatedBytesWritten - recoveryBytes);
    freeSpaceAfterCleanupBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
  }

  const realizedWriteRateBytesPerSecond =
    benchmarkWrite.bytesWritten * 1000 / Math.max(1, benchmarkWrite.elapsedMilliseconds);
  const partialArtifactCount =
    (reserveWrite.bytesWritten > 0 ? 1 : 0) + (benchmarkWrite.bytesWritten > 0 ? 1 : 0);
  const recoveryOutcome =
    freeSpaceAfterCleanupBytes >= freeSpaceBeforeBytes ? 'recovered-space-restored' : 'recovery-drifted';

  return {
    schemaVersion: expectedProfileReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    profileName: profile.profileName,
    profileClass: profile.profileClass,
    attemptId,
    outputDirectory,
    storageRoot: parsed.storageRoot,
    fillDirectory,
    targetFreeBytes: parsed.targetFreeBytes,
    benchmarkRateBytesPerSecond: parsed.benchmarkRateBytesPerSecond,
    benchmarkDurationMilliseconds: parsed.benchmarkDurationMilliseconds,
    writableByteBudget: parsed.writableByteBudget,
    freeSpaceBeforeBytes,
    freeSpaceAfterReserveBytes,
    freeSpaceAfterBenchmarkBytes,
    freeSpaceAfterCleanupBytes,
    reserveBytesWritten: reserveWrite.bytesWritten,
    benchmarkBytesWritten: benchmarkWrite.bytesWritten,
    realizedWriteRateBytesPerSecond,
    firstFailedWriteStage:
      reserveWrite.firstFailedWriteStage ?? benchmarkWrite.firstFailedWriteStage,
    failureErrorCode: reserveWrite.failureErrorCode ?? benchmarkWrite.failureErrorCode,
    partialArtifactCount,
    recoveryOutcome,
    profileOutcome:
      reserveWrite.firstFailedWriteStage == null &&
      freeSpaceAfterBenchmarkBytes <= parsed.targetFreeBytes &&
      benchmarkWrite.bytesWritten > 0 &&
      !benchmarkWrite.encounteredEnospc &&
      recoveryOutcome === 'recovered-space-restored'
        ? 'authoritative'
        : 'non-authoritative'
  };
}

function runFullProfile(parsed, profile, attemptId, outputDirectory, deps = {}) {
  const state = { simulatedBytesWritten: 0 };
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const rmSyncImpl = deps.rmSyncImpl ?? fs.rmSync;
  const statFreeBytesImpl = deps.statFreeBytesImpl ?? statFreeBytes;
  const writeBytesWithOptionalRateLimitImpl =
    deps.writeBytesWithOptionalRateLimitImpl ?? writeBytesWithOptionalRateLimit;
  mkdirSyncImpl(parsed.storageRoot, { recursive: true });
  mkdirSyncImpl(outputDirectory, { recursive: true });
  const fillDirectory = prepareFillDirectory(parsed, attemptId, deps);

  const freeSpaceBeforeBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
  const reserveBytes = Math.max(0, freeSpaceBeforeBytes - parsed.fullHeadroomBytes);
  const reserveFilePath = path.join(fillDirectory, 'reserve.bin');
  const benchmarkFilePath = path.join(fillDirectory, 'full-benchmark.bin');
  let reserveWrite = {
    bytesWritten: 0,
    encounteredEnospc: false,
    elapsedMilliseconds: 0,
    firstFailedWriteStage: null,
    failureErrorCode: null
  };
  let benchmarkWrite = {
    bytesWritten: 0,
    encounteredEnospc: false,
    elapsedMilliseconds: 0,
    firstFailedWriteStage: null,
    failureErrorCode: null
  };
  let freeSpaceAfterReserveBytes = freeSpaceBeforeBytes;
  let freeSpaceAfterBenchmarkBytes = freeSpaceBeforeBytes;
  let freeSpaceAfterCleanupBytes = freeSpaceBeforeBytes;
  try {
    reserveWrite = writeBytesWithOptionalRateLimitImpl(reserveFilePath, reserveBytes, {
      chunkBytes: parsed.chunkBytes,
      writableByteBudget: parsed.writableByteBudget,
      targetRateBytesPerSecond: 0,
      stageName: 'reserve-file-write',
      state
    });

    freeSpaceAfterReserveBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
    benchmarkWrite = writeBytesWithOptionalRateLimitImpl(
      benchmarkFilePath,
      reserveBytes + parsed.fullHeadroomBytes + parsed.chunkBytes,
      {
        chunkBytes: parsed.chunkBytes,
        writableByteBudget: parsed.writableByteBudget,
        targetRateBytesPerSecond: parsed.benchmarkRateBytesPerSecond,
        stageName: 'benchmark-write',
        state
      }
    );
    freeSpaceAfterBenchmarkBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
  } finally {
    rmSyncImpl(benchmarkFilePath, { force: true });
    rmSyncImpl(reserveFilePath, { force: true });
    rmSyncImpl(fillDirectory, { recursive: true, force: true });
    const recoveryBytes = reserveWrite.bytesWritten + benchmarkWrite.bytesWritten;
    state.simulatedBytesWritten = Math.max(0, state.simulatedBytesWritten - recoveryBytes);
    freeSpaceAfterCleanupBytes = statFreeBytesImpl(parsed.storageRoot, parsed.writableByteBudget, state);
  }

  const realizedWriteRateBytesPerSecond =
    benchmarkWrite.bytesWritten * 1000 / Math.max(1, benchmarkWrite.elapsedMilliseconds);
  const partialArtifactCount =
    (reserveWrite.bytesWritten > 0 ? 1 : 0) + (benchmarkWrite.bytesWritten > 0 ? 1 : 0);
  const recoveryOutcome =
    freeSpaceAfterCleanupBytes >= freeSpaceBeforeBytes ? 'recovered-space-restored' : 'recovery-drifted';

  return {
    schemaVersion: expectedProfileReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    profileName: profile.profileName,
    profileClass: profile.profileClass,
    attemptId,
    outputDirectory,
    storageRoot: parsed.storageRoot,
    fillDirectory,
    targetFreeBytes: parsed.fullHeadroomBytes,
    benchmarkRateBytesPerSecond: parsed.benchmarkRateBytesPerSecond,
    benchmarkDurationMilliseconds: parsed.benchmarkDurationMilliseconds,
    writableByteBudget: parsed.writableByteBudget,
    freeSpaceBeforeBytes,
    freeSpaceAfterReserveBytes,
    freeSpaceAfterBenchmarkBytes,
    freeSpaceAfterCleanupBytes,
    reserveBytesWritten: reserveWrite.bytesWritten,
    benchmarkBytesWritten: benchmarkWrite.bytesWritten,
    realizedWriteRateBytesPerSecond,
    firstFailedWriteStage:
      reserveWrite.firstFailedWriteStage ??
      benchmarkWrite.firstFailedWriteStage ??
      'benchmark-write',
    failureErrorCode: reserveWrite.failureErrorCode ?? benchmarkWrite.failureErrorCode,
    partialArtifactCount,
    recoveryOutcome,
    profileOutcome:
      reserveWrite.firstFailedWriteStage == null &&
      (benchmarkWrite.encounteredEnospc || benchmarkWrite.firstFailedWriteStage === 'benchmark-write') &&
      recoveryOutcome === 'recovered-space-restored'
        ? 'authoritative'
        : 'non-authoritative'
  };
}

function runStorageProfile(parsed, profileName, attemptId, outputDirectory, deps = {}) {
  const profile = storageProfiles[profileName];
  if (!profile) {
    throw new Error(`Unsupported storage profile: ${profileName}`);
  }

  assertStoragePressureRoot(parsed.storageRoot, parsed, deps);
  if (profileName === 'real-E-near-full') {
    return runNearFullProfile(parsed, profile, attemptId, outputDirectory, deps);
  }

  return runFullProfile(parsed, profile, attemptId, outputDirectory, deps);
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ? deps.parseArgsImpl(argv) : parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  assertStoragePressureRoot(parsed.storageRoot, parsed, deps);
  const attemptId = deps.resolveAttemptIdImpl
    ? deps.resolveAttemptIdImpl(parsed)
    : resolveAttemptId(parsed);
  const outputDirectory = deps.resolveOutputDirectoryImpl
    ? deps.resolveOutputDirectoryImpl(parsed, attemptId)
    : resolveOutputDirectory(parsed, attemptId);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const profileResults = parsed.profiles.map((profileName) =>
    (deps.runStorageProfileImpl ?? runStorageProfile)(
      parsed,
      profileName,
      `${attemptId}-${profileName}`,
      path.join(outputDirectory, profileName),
      deps
    )
  );

  const receiptSet = {
    schemaVersion: expectedReceiptSetSchema,
    generatedAtUtc: new Date().toISOString(),
    attemptId,
    outputDirectory,
    storageRoot: parsed.storageRoot,
    targetFreeBytes: parsed.targetFreeBytes,
    benchmarkRateBytesPerSecond: parsed.benchmarkRateBytesPerSecond,
    benchmarkDurationMilliseconds: parsed.benchmarkDurationMilliseconds,
    writableByteBudget: parsed.writableByteBudget,
    authoritativeOutcome: profileResults.every((profile) => profile.profileOutcome === 'authoritative')
      ? 'authoritative'
      : 'non-authoritative',
    profileResults,
    receiptSetPath: path.join(outputDirectory, 'windows-zero-copy-packet-harness-real-e-storage-receipt-set.json')
  };

  writeJson(receiptSet.receiptSetPath, receiptSet);
  (deps.stdout ?? process.stdout).write(
    `${JSON.stringify(receiptSet, null, parsed.json ? 2 : 0)}\n`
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
  expectedReceiptSetSchema,
  expectedProfileReceiptSchema,
  assertStoragePressureRoot,
  resolveConfiguredStorageRoot,
  storagePressureRootEnvKey,
  defaultTargetFreeBytes,
  defaultBenchmarkRateBytesPerSecond,
  supportedProfiles,
  parseArgs,
  resolveAttemptId,
  resolveOutputDirectory,
  writeBytesWithOptionalRateLimit,
  runStorageProfile,
  main
};
