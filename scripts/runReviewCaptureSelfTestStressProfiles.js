#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const recorderProject = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-recorder',
  'ReviewCaptureTransportRecorder.csproj'
);
const writerProject = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-writer',
  'ReviewCaptureTransportWriter.csproj'
);
const readerProject = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
);
const recorderAssembly = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-recorder',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureTransportRecorder.dll'
);
const writerAssembly = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-writer',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureTransportWriter.dll'
);
const readerAssembly = path.join(
  repoRoot,
  'tools',
  'review-capture-transport-reader',
  'bin',
  'Debug',
  'net8.0',
  'ReviewCaptureTransportReader.dll'
);
const conformanceModulePath = path.join(repoRoot, 'scripts', 'runReviewCaptureSelfTestTransportConformance.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const conformance = require(conformanceModulePath);

const expectedReceiptSchema = 'mprr-self-test-stress-profile-receipt-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultStressProfileRoot = resolvePortableSelfTestSurfaceRoot('stress-profiles');
const supportedProfiles = ['short-run', 'burst', 'soak', 'resource-pressure'];
const defaultScreenBounds = { x: 0, y: 0, width: 1280, height: 800 };
const profileDefinitions = {
  'short-run': {
    profileClass: 'transport-conformance',
    targetFps: 12,
    capturedFrameCount: 48,
    timingSamples: [100, 120, 150],
    operatorEvents: [
      {
        kind: 'cursor-sample',
        relativeMilliseconds: 100,
        sourceCursorX: 640,
        sourceCursorY: 360,
        pointerStatusFlags: 1
      },
      {
        kind: 'click',
        relativeMilliseconds: 120,
        sourceCursorX: 640,
        sourceCursorY: 360,
        buttonId: 1,
        transitionId: 1,
        modifierFlags: 0
      },
      {
        kind: 'keyboard',
        relativeMilliseconds: 150,
        keyTransitionId: 1,
        keyboardDeviceClass: 1,
        modifierFlags: 0,
        keyCode: 65,
        unicodeScalar: 97
      }
    ],
    expectedOutcome: 'authoritative'
  },
  burst: {
    profileClass: 'transport-conformance',
    targetFps: 24,
    capturedFrameCount: 96,
    timingSamples: [20, 30, 40, 50],
    operatorEvents: [
      {
        kind: 'cursor-sample',
        relativeMilliseconds: 20,
        sourceCursorX: 620,
        sourceCursorY: 340,
        pointerStatusFlags: 1
      },
      {
        kind: 'click',
        relativeMilliseconds: 21,
        sourceCursorX: 620,
        sourceCursorY: 340,
        buttonId: 1,
        transitionId: 1,
        modifierFlags: 0
      },
      {
        kind: 'keyboard',
        relativeMilliseconds: 22,
        keyTransitionId: 1,
        keyboardDeviceClass: 1,
        modifierFlags: 0,
        keyCode: 65,
        unicodeScalar: 97
      },
      {
        kind: 'cursor-sample',
        relativeMilliseconds: 30,
        sourceCursorX: 900,
        sourceCursorY: 520,
        pointerStatusFlags: 1
      },
      {
        kind: 'click',
        relativeMilliseconds: 31,
        sourceCursorX: 900,
        sourceCursorY: 520,
        buttonId: 1,
        transitionId: 1,
        modifierFlags: 0
      },
      {
        kind: 'keyboard',
        relativeMilliseconds: 32,
        keyTransitionId: 1,
        keyboardDeviceClass: 1,
        modifierFlags: 0,
        keyCode: 66,
        unicodeScalar: 98
      }
    ],
    expectedOutcome: 'authoritative'
  },
  soak: {
    profileClass: 'writer-reliability',
    fixtureId: 'mprr-self-test-soak-v1',
    writerArgs: [
      '--frame-count',
      '24',
      '--frame-image-bytes',
      '32768',
      '--target-fps',
      '6',
      '--max-ram-mib',
      '2',
      '--target-tail-frames',
      '6',
      '--min-tail-frames',
      '4',
      '--sink-spill-lag-ms',
      '250'
    ],
    expectedRunAuthorityStatus: 'authoritative',
    expectedPacketCount: 48,
    minimumBacklogEventCount: 0,
    minimumOverflowEventCount: 0
  },
  'resource-pressure': {
    profileClass: 'writer-reliability',
    fixtureId: 'mprr-self-test-resource-pressure-v1',
    writerArgs: [
      '--frame-count',
      '6',
      '--frame-image-bytes',
      '65536',
      '--target-fps',
      '8',
      '--max-ram-mib',
      '0.15',
      '--target-tail-frames',
      '3',
      '--min-tail-frames',
      '3',
      '--sink-spill-lag-ms',
      '400'
    ],
    expectedRunAuthorityStatus: 'non-authoritative',
    expectedPacketCount: 12,
    minimumBacklogEventCount: 1,
    minimumOverflowEventCount: 1
  }
};

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSelfTestStressProfiles.js [--profile <name>] [--output-dir <path>] [--json] [--help]',
    '',
    'Run governed short-run, burst, soak, and resource-pressure self-test profiles for the MPRR transport stack.',
    '',
    `Supported profiles: ${supportedProfiles.join(', ')}, all`
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    outputDirectory: null,
    profiles: []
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
    if (current === '--profile') {
      const profileName = requireValue('--profile');
      if (profileName === 'all') {
        parsed.profiles = [...supportedProfiles];
        continue;
      }
      if (!supportedProfiles.includes(profileName)) {
        throw new Error(`Unsupported profile: ${profileName}.\n\n${getUsage()}`);
      }
      if (!parsed.profiles.includes(profileName)) {
        parsed.profiles.push(profileName);
      }
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (!parsed.profiles.length) {
    parsed.profiles = [...supportedProfiles];
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDirectory) {
    return parsed.outputDirectory;
  }

  return path.join(defaultStressProfileRoot, `self-test-stress-${timestampForPath()}`);
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function formatStopwatchText(relativeMilliseconds) {
  const centiseconds = Math.round(Number(relativeMilliseconds) / 10);
  const totalSeconds = Math.floor(centiseconds / 100);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const centisecondsPart = centiseconds % 100;
  return [
    String(hours).padStart(2, '0'),
    String(minutes).padStart(2, '0'),
    String(seconds).padStart(2, '0')
  ].join(':') + `.${String(centisecondsPart).padStart(2, '0')}`;
}

function kindToExpectedTransportKind(kind) {
  if (kind === 'cursor-sample' || kind === 'click' || kind === 'keyboard') {
    return kind;
  }
  throw new Error(`Unsupported operator event kind for self-test profile generation: ${kind}.`);
}

function createConformanceInputs(profileName, profileDirectory, definition) {
  const attemptId = `mprr-self-test-${profileName}`;
  const groundTruthLedgerPath = path.join(profileDirectory, 'ground-truth-ledger.json');
  const surfaceMetadataPath = path.join(profileDirectory, 'surface-metadata.json');
  const imageDerivedTimingPath = path.join(profileDirectory, 'image-derived-timing.json');
  const eventLogPath = path.join(profileDirectory, 'operator-events.jsonl');
  const transportOutputDirectory = path.join(profileDirectory, 'transport-output');

  const expectedTransportEvents = [
    {
      comparisonId: 'capture-start',
      expectedKind: 'governed-trigger',
      expectedRelativeMilliseconds: 0,
      expectedTextContains: 'capture-start'
    },
    ...definition.operatorEvents.map((event, index) => ({
      comparisonId: `${event.kind}-${index + 1}`,
      expectedKind: kindToExpectedTransportKind(event.kind),
      expectedRelativeMilliseconds: Number(event.relativeMilliseconds) + 1
    })),
    {
      comparisonId: 'capture-stop',
      expectedKind: 'governed-trigger',
      expectedRelativeMilliseconds:
        Number(definition.operatorEvents.at(-1)?.relativeMilliseconds ?? 0) + 2,
      expectedTextContains: 'capture-stop'
    }
  ];

  writeJson(groundTruthLedgerPath, {
    schemaVersion: conformance.expectedGroundTruthSchema,
    surfaceId: 'mprr-windows-primary-monitor-self-test',
    profileId: profileName,
    timingAuthority: {
      clockId: 'mprr-monotonic-centiseconds',
      source: 'monotonic-stopwatch-centiseconds',
      unit: 'centisecond',
      displayFormat: 'hh:mm:ss.cc',
      periodicEventId: 'stopwatch-tick',
      tickIntervalMilliseconds: 10
    },
    binaryStripEncoding: {
      encodingId: 'mprr-binary-strip-v1',
      checksumAlgorithm: 'xor-byte-checksum'
    }
  });

  writeJson(surfaceMetadataPath, {
    schemaVersion: conformance.expectedMetadataSchema,
    surfaceId: 'mprr-windows-primary-monitor-self-test',
    groundTruthLedgerPath,
    screenBounds: defaultScreenBounds
  });

  writeJson(imageDerivedTimingPath, {
    schemaVersion: conformance.expectedImageDerivedTimingSchema,
    timingSamples: definition.timingSamples.map((relativeMilliseconds, index) => ({
      sampleId: `${profileName}-sample-${index + 1}`,
      observedRelativeMilliseconds: Number(relativeMilliseconds),
      observedCentiseconds: Math.round(Number(relativeMilliseconds) / 10),
      observedText: formatStopwatchText(relativeMilliseconds)
    })),
    expectedTransportEvents
  });

  fs.mkdirSync(path.dirname(eventLogPath), { recursive: true });
  fs.writeFileSync(
    eventLogPath,
    definition.operatorEvents
      .map((event) =>
        JSON.stringify({
          schemaVersion: 'windows-host-operator-event-v1',
          ...event
        })
      )
      .join('\n') + '\n',
    'utf8'
  );

  return {
    attemptId,
    eventLogPath,
    groundTruthLedgerPath,
    surfaceMetadataPath,
    imageDerivedTimingPath,
    transportOutputDirectory
  };
}

function createSetupProfile(profileDirectory) {
  const setupProfilePath = path.join(profileDirectory, 'setup-profile.json');
  writeJson(setupProfilePath, {
    schemaVersion: 'review-capture-setup-profile-v1',
    capturedAtUtc: '2026-04-10T09:45:00.000Z',
    hostPlatform: 'windows-host-with-wsl-controller',
    storageVolumes: [{ driveLetter: 'E' }]
  });
  return setupProfilePath;
}

function runCommand(command, args, cwd, description) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(`${description} failed: ${stderr || stdout || 'unknown error'}`);
  }

  return result;
}

function buildDotnetProject(projectPath, assemblyPath, description) {
  runCommand('dotnet', ['build', projectPath, '-nologo'], repoRoot, `Build ${description}`);
  if (!fs.existsSync(assemblyPath)) {
    throw new Error(`${description} build did not retain ${assemblyPath}.`);
  }
}

function runReaderSummary(segmentPath, fixtureManifestPath) {
  const result = runCommand(
    'dotnet',
    [readerAssembly, '--segment', segmentPath, '--fixture-manifest', fixtureManifestPath, '--json'],
    repoRoot,
    'Transport reader'
  );
  return JSON.parse(String(result.stdout ?? '').trim());
}

function runConformanceProfile(profileName, profileDirectory, definition) {
  const inputs = createConformanceInputs(profileName, profileDirectory, definition);
  fs.mkdirSync(inputs.transportOutputDirectory, { recursive: true });

  const recorderResult = runCommand(
    'dotnet',
    [
      recorderAssembly,
      '--event-log-path',
      inputs.eventLogPath,
      '--output-dir',
      inputs.transportOutputDirectory,
      '--attempt-id',
      inputs.attemptId,
      '--target-fps',
      String(definition.targetFps),
      '--captured-frame-count',
      String(definition.capturedFrameCount),
      '--source-monitor-bounds-json',
      JSON.stringify(defaultScreenBounds)
    ],
    repoRoot,
    `Recorder ${profileName} profile`
  );
  const recorderSummary = JSON.parse(String(recorderResult.stdout ?? '').trim());
  const fixtureManifestPath = path.join(inputs.transportOutputDirectory, recorderSummary.fixtureManifestPath);
  const captureBusPath = path.join(inputs.transportOutputDirectory, recorderSummary.captureBusPath);
  const conformanceReceipt = conformance.runReviewCaptureSelfTestTransportConformance({
    groundTruthLedgerPath: inputs.groundTruthLedgerPath,
    surfaceMetadataPath: inputs.surfaceMetadataPath,
    imageDerivedTimingPath: inputs.imageDerivedTimingPath,
    fixtureManifestPath,
    captureBusPath,
    outputPath: path.join(profileDirectory, 'self-test-transport-conformance-receipt.json'),
    json: false
  });
  const conformanceReceiptPath = path.join(profileDirectory, 'self-test-transport-conformance-receipt.json');
  writeJson(conformanceReceiptPath, conformanceReceipt);
  return {
    profile: profileName,
    profileClass: definition.profileClass,
    profileExpectationSatisfied: conformanceReceipt.authoritativeOutcome === definition.expectedOutcome,
    expectedOutcome: definition.expectedOutcome,
    actualOutcome: conformanceReceipt.authoritativeOutcome,
    eventLogPath: inputs.eventLogPath,
    groundTruthLedgerPath: inputs.groundTruthLedgerPath,
    surfaceMetadataPath: inputs.surfaceMetadataPath,
    imageDerivedTimingPath: inputs.imageDerivedTimingPath,
    transportReceiptPath: path.join(inputs.transportOutputDirectory, 'operator-event-transport-receipt.json'),
    fixtureManifestPath,
    captureBusPath,
    conformanceReceiptPath,
    replayPlanPacketCount: conformanceReceipt.replayPlanPacketCount,
    comparedEventCount: conformanceReceipt.tdmsShortPacketTimingComparison.comparedEventCount,
    imageTimingMaxAbsoluteSkewMilliseconds:
      conformanceReceipt.imageTimingComparison.maxAbsoluteSkewMilliseconds,
    tdmsTimingMaxAbsoluteSkewMilliseconds:
      conformanceReceipt.tdmsShortPacketTimingComparison.maxAbsoluteSkewMilliseconds,
    readerProjectionMaxAbsoluteSkewMilliseconds:
      conformanceReceipt.readerProjectionComparison.maxAbsoluteSkewMilliseconds
  };
}

function runReliabilityProfile(profileName, profileDirectory, definition) {
  const setupProfilePath = createSetupProfile(profileDirectory);
  const transportOutputDirectory = path.join(profileDirectory, 'transport-output');
  fs.mkdirSync(transportOutputDirectory, { recursive: true });
  const writerResult = runCommand(
    'dotnet',
    [
      writerAssembly,
      '--output-dir',
      transportOutputDirectory,
      '--fixture-kind',
      'finite-resource-pressure',
      '--fixture-id',
      definition.fixtureId,
      '--setup-profile-path',
      setupProfilePath,
      ...definition.writerArgs
    ],
    repoRoot,
    `Writer ${profileName} profile`
  );
  const writerSummary = JSON.parse(String(writerResult.stdout ?? '').trim());
  const reliabilityReceiptPath = path.join(transportOutputDirectory, 'transport-writer-reliability-receipt.json');
  const reliabilityReceipt = JSON.parse(fs.readFileSync(reliabilityReceiptPath, 'utf8'));
  const fixtureManifestPath = path.join(transportOutputDirectory, 'fixture-manifest.json');
  const segmentPath = path.join(transportOutputDirectory, writerSummary.segmentPath);
  const readerSummary = runReaderSummary(segmentPath, fixtureManifestPath);

  const backlogEventCount = Number(reliabilityReceipt.backlogEventCount ?? 0);
  const overflowEventCount = Number(reliabilityReceipt.overflowEventCount ?? 0);
  const profileExpectationSatisfied =
    writerSummary.runAuthorityStatus === definition.expectedRunAuthorityStatus &&
    Number(writerSummary.packetCount ?? 0) === definition.expectedPacketCount &&
    backlogEventCount >= definition.minimumBacklogEventCount &&
    overflowEventCount >= definition.minimumOverflowEventCount &&
    readerSummary.authoritativeOutcome === 'authoritative' &&
    readerSummary.corruptionClass === 'none';

  return {
    profile: profileName,
    profileClass: definition.profileClass,
    profileExpectationSatisfied,
    expectedRunAuthorityStatus: definition.expectedRunAuthorityStatus,
    actualRunAuthorityStatus: writerSummary.runAuthorityStatus,
    packetCount: Number(writerSummary.packetCount ?? 0),
    segmentPath,
    fixtureManifestPath,
    reliabilityReceiptPath,
    readerAuthoritativeOutcome: readerSummary.authoritativeOutcome,
    readerCorruptionClass: readerSummary.corruptionClass,
    readerPacketCount: Number(readerSummary.packetCount ?? 0),
    backlogEventCount,
    overflowEventCount,
    maximumObservedPendingFrames: Number(reliabilityReceipt.maximumObservedPendingFrames ?? 0),
    maximumObservedPendingBytes: Number(reliabilityReceipt.maximumObservedPendingBytes ?? 0),
    memoryGrowthClassification: reliabilityReceipt.memoryGrowthClassification,
    tailFloorSatisfied: Boolean(reliabilityReceipt.tailFloorSatisfied)
  };
}

function runStressProfiles(options) {
  buildDotnetProject(recorderProject, recorderAssembly, 'transport recorder');
  buildDotnetProject(writerProject, writerAssembly, 'transport writer');
  buildDotnetProject(readerProject, readerAssembly, 'transport reader');

  const outputDirectory = resolveOutputDirectory(options);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const profileResults = [];
  for (const profileName of options.profiles) {
    const definition = profileDefinitions[profileName];
    const profileDirectory = path.join(outputDirectory, profileName);
    try {
      const result =
        definition.profileClass === 'transport-conformance'
          ? runConformanceProfile(profileName, profileDirectory, definition)
          : runReliabilityProfile(profileName, profileDirectory, definition);
      profileResults.push(result);
    } catch (error) {
      profileResults.push({
        profile: profileName,
        profileClass: definition.profileClass,
        profileExpectationSatisfied: false,
        failureClass: 'execution-failed',
        errorMessage: error instanceof Error ? error.message : String(error)
      });
    }
  }

  const authoritativeOutcome = profileResults.every((profile) => profile.profileExpectationSatisfied)
    ? 'authoritative'
    : 'non-authoritative';
  const receiptPath = path.join(outputDirectory, 'self-test-stress-profiles-receipt.json');
  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    outputDirectory,
    receiptPath,
    authoritativeOutcome,
    executedProfileCount: profileResults.length,
    profilesExecuted: options.profiles,
    profileResults
  };
  writeJson(receiptPath, receipt);
  return receipt;
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = deps.parseArgsImpl ?? parseArgs(argv);
  if (parsed.helpRequested) {
    (deps.stdout ?? process.stdout).write(`${getUsage()}\n`);
    return;
  }

  const receipt = (deps.runStressProfilesImpl ?? runStressProfiles)(parsed);
  if (parsed.json) {
    (deps.stdout ?? process.stdout).write(`${JSON.stringify(receipt, null, 2)}\n`);
  } else {
    (deps.stdout ?? process.stdout).write(
      `[mprr-self-test-stress-profiles] retained ${receipt.receiptPath} with outcome ${receipt.authoritativeOutcome}.\n`
    );
  }

  if (receipt.authoritativeOutcome !== 'authoritative') {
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
  conformanceModulePath,
  defaultStressProfileRoot,
  expectedReceiptSchema,
  formatStopwatchText,
  getUsage,
  main,
  parseArgs,
  profileDefinitions,
  resolveOutputDirectory,
  runStressProfiles,
  supportedProfiles
};
