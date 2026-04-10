#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const repoRoot = path.resolve(path.dirname(fs.realpathSync.native(__filename)), '..');
const localValidationImage =
  process.env.VIHS_REVIEW_CAPTURE_VALIDATION_IMAGE ||
  'vi-history-suite-review-capture-validator:local';

function resolveDockerCommand(env = process.env, platform = process.platform) {
  if (env.VIHS_DOCKER_COMMAND) {
    return env.VIHS_DOCKER_COMMAND;
  }

  if (platform === 'linux' && env.WSL_DISTRO_NAME) {
    return 'docker.exe';
  }

  return 'docker';
}

function resolveDockerExtraArgs(env = process.env, platform = process.platform) {
  if (env.VIHS_DOCKER_CONTEXT) {
    return ['--context', env.VIHS_DOCKER_CONTEXT];
  }

  if (platform === 'linux' && env.WSL_DISTRO_NAME) {
    return ['--context', 'desktop-linux'];
  }

  return [];
}

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureValidationChokePoint.js <command> [options]',
    '',
    'Commands:',
    '  probe [--image <ref>] [--json]        Probe Docker Desktop plus the local validator image health.',
    '  build                                 Build the local review-capture validation image.',
    '  validate --suite <path> [--json]      Validate one benchmark suite through the containerized choke point.',
    '  validate --manifest <path> [--json]   Validate one benchmark run through the containerized choke point.',
    '  validate --calibration-metadata <path> --calibration-image <path> [--json]',
    '                                        Validate one calibration image through the same containerized choke point.',
    '',
    'Options:',
    `  --image <ref>                         Override the Docker image reference (default: ${localValidationImage}).`,
    '  --json                                Emit validator JSON when supported by the chosen command.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    command: undefined,
    image: localValidationImage,
    json: false,
    suite: undefined,
    manifest: undefined,
    calibrationMetadata: undefined,
    calibrationImage: undefined
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requirePathValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }
      index += 1;
      return path.resolve(candidate);
    };
    const requireRawValue = (flag) => {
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

    if (current === '--image') {
      parsed.image = requireRawValue('--image');
      continue;
    }

    if (current === '--suite') {
      parsed.suite = requirePathValue('--suite');
      continue;
    }

    if (current === '--manifest') {
      parsed.manifest = requirePathValue('--manifest');
      continue;
    }

    if (current === '--calibration-metadata') {
      parsed.calibrationMetadata = requirePathValue('--calibration-metadata');
      continue;
    }

    if (current === '--calibration-image') {
      parsed.calibrationImage = requirePathValue('--calibration-image');
      continue;
    }

    if (!current.startsWith('--') && parsed.command === undefined) {
      parsed.command = current;
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  if (parsed.helpRequested) {
    return parsed;
  }

  if (parsed.command !== 'probe' && parsed.command !== 'build' && parsed.command !== 'validate') {
    throw new Error(`Unsupported command: ${parsed.command ?? '<missing>'}\n\n${getUsage()}`);
  }

  if (parsed.command === 'probe') {
    if (parsed.suite || parsed.manifest || parsed.calibrationMetadata || parsed.calibrationImage) {
      throw new Error(`probe does not accept validation input flags.\n\n${getUsage()}`);
    }
    return parsed;
  }

  if (parsed.command === 'build') {
    if (
      parsed.suite ||
      parsed.manifest ||
      parsed.calibrationMetadata ||
      parsed.calibrationImage ||
      parsed.json
    ) {
      throw new Error(
        `build does not accept validation input flags or --json.\n\n${getUsage()}`
      );
    }
    return parsed;
  }

  const validationModes = [
    Boolean(parsed.suite),
    Boolean(parsed.manifest),
    Boolean(parsed.calibrationMetadata || parsed.calibrationImage)
  ].filter(Boolean).length;

  if (validationModes !== 1) {
    throw new Error(
      `validate requires exactly one of --suite, --manifest, or --calibration-metadata/--calibration-image.\n\n${getUsage()}`
    );
  }

  if (Boolean(parsed.calibrationMetadata) !== Boolean(parsed.calibrationImage)) {
    throw new Error(
      `validate requires both --calibration-metadata and --calibration-image together.\n\n${getUsage()}`
    );
  }

  return parsed;
}

function ensureFileExists(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Input file not found: ${filePath}`);
  }
}

function resolveMountedInputs(filePaths) {
  const mountedDirectories = new Map();

  return filePaths.map((filePath) => {
    const absoluteFile = path.resolve(filePath);
    ensureFileExists(absoluteFile);
    const hostDir = path.dirname(absoluteFile);
    const baseName = path.basename(absoluteFile);
    if (!mountedDirectories.has(hostDir)) {
      mountedDirectories.set(hostDir, `/input${mountedDirectories.size}`);
    }

    return {
      hostDir,
      hostPath: absoluteFile,
      containerMountPath: mountedDirectories.get(hostDir),
      containerPath: path.posix.join(mountedDirectories.get(hostDir), baseName)
    };
  });
}

function translatePathForDocker(
  hostPath,
  env = process.env,
  platform = process.platform,
  spawnImpl = spawnSync
) {
  if (resolveDockerCommand(env, platform) !== 'docker.exe') {
    return hostPath;
  }

  const result = spawnImpl('wslpath', ['-w', hostPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false
  });

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(`wslpath -w ${hostPath} failed: ${stderr || stdout || 'unknown error'}`);
  }

  return String(result.stdout ?? '').trim();
}

function buildDockerArgs(options, deps = {}) {
  if (options.command === 'build') {
    return [
      'build',
      '-t',
      options.image,
      '-f',
      path.join('docker', 'review-capture-validator', 'Dockerfile'),
      '.'
    ];
  }

  const mountedInputs = resolveMountedInputs(
    options.calibrationMetadata
      ? [options.calibrationMetadata, options.calibrationImage]
      : [options.suite ?? options.manifest]
  );
  const translateHostPathImpl = deps.translateHostPathImpl ?? ((hostPath) => hostPath);
  const validatorArgs = options.calibrationMetadata
    ? [
        '--calibration-metadata',
        mountedInputs[0].containerPath,
        '--calibration-image',
        mountedInputs[1].containerPath
      ]
    : options.suite
      ? ['--suite', mountedInputs[0].containerPath]
      : ['--manifest', mountedInputs[0].containerPath];

  if (options.json) {
    validatorArgs.push('--json');
  }

  const volumeArgs = Array.from(
    new Map(
      mountedInputs.map((input) => [
        input.hostDir,
        ['--volume', `${translateHostPathImpl(input.hostDir)}:${input.containerMountPath}:ro`]
      ])
    ).values()
  ).flat();

  return [
    'run',
    '--rm',
    ...volumeArgs,
    options.image,
    ...validatorArgs
  ];
}

function runDockerCommand(args, captureOutput = false, spawnImpl = spawnSync) {
  return spawnImpl(resolveDockerCommand(), [...resolveDockerExtraArgs(), ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false,
    stdio: captureOutput ? ['ignore', 'pipe', 'pipe'] : 'inherit'
  });
}

function probeValidationChokePointRuntime(options = {}, deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const dockerCommand =
    deps.resolveDockerCommandImpl ?? (() => resolveDockerCommand(process.env, process.platform));
  const dockerExtraArgs =
    deps.resolveDockerExtraArgsImpl ?? (() => resolveDockerExtraArgs(process.env, process.platform));
  const command = dockerCommand();
  const extraArgs = dockerExtraArgs();
  const versionResult = spawnImpl(command, [...extraArgs, 'version'], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  if ((versionResult.status ?? 1) !== 0) {
    const stderr = String(versionResult.stderr ?? '').trim();
    const stdout = String(versionResult.stdout ?? '').trim();
    throw new Error(
      `Containerized review-capture validation sink runtime is unavailable: ${stderr || stdout || 'docker version failed'}`
    );
  }

  const image = options.image ?? localValidationImage;
  const inspectResult = spawnImpl(command, [...extraArgs, 'image', 'inspect', image], {
    cwd: repoRoot,
    encoding: 'utf8',
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  if ((inspectResult.status ?? 1) !== 0) {
    const stderr = String(inspectResult.stderr ?? '').trim();
    const stdout = String(inspectResult.stdout ?? '').trim();
    throw new Error(
      `Containerized review-capture validation image ${image} is unavailable: ${stderr || stdout || 'docker image inspect failed'}`
    );
  }

  return {
    command: 'probe',
    image,
    dockerCommand: command,
    dockerExtraArgs: extraArgs,
    serverReachable: true,
    imageAvailable: true
  };
}

function runReviewCaptureValidationChokePoint(options, deps = {}) {
  if (options.command === 'probe') {
    return probeValidationChokePointRuntime(options, deps);
  }

  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const args = buildDockerArgs(options, {
    translateHostPathImpl:
      deps.translateHostPathImpl ??
      ((hostPath) => translatePathForDocker(hostPath, process.env, process.platform, spawnImpl))
  });
  const captureOutput = options.command === 'validate';
  const result = runDockerCommand(args, captureOutput, spawnImpl);

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(
      `docker ${args.join(' ')} failed: ${stderr || stdout || 'unknown error'}`
    );
  }

  if (options.command === 'build') {
    return {
      command: 'build',
      image: options.image
    };
  }

  const stdout = String(result.stdout ?? '').trim();
  if (options.json) {
    return JSON.parse(stdout);
  }

  return {
    command: 'validate',
    image: options.image,
    stdout
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const summary = runReviewCaptureValidationChokePoint(parsed, deps);
  if (parsed.command === 'probe') {
    if (parsed.json) {
      stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
      return;
    }

    stdout.write(
      `[review-capture-validation-choke-point] ${summary.dockerCommand} ${summary.dockerExtraArgs.join(' ')} image=${summary.image} healthy.\n`
    );
    return;
  }

  if (parsed.command === 'build') {
    stdout.write(
      `[review-capture-validation-choke-point] Built ${summary.image} from docker/review-capture-validator/Dockerfile.\n`
    );
    return;
  }

  if (parsed.json) {
    stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return;
  }

  stdout.write(`${summary.stdout}\n`);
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
  buildDockerArgs,
  getUsage,
  parseArgs,
  probeValidationChokePointRuntime,
  resolveDockerCommand,
  resolveDockerExtraArgs,
  resolveMountedInputs,
  translatePathForDocker,
  runReviewCaptureValidationChokePoint
};
