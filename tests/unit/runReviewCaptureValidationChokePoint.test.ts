import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureValidationChokePoint.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  buildDockerArgs: (options: {
    command: 'build' | 'validate' | 'probe';
    image: string;
    json?: boolean;
    suite?: string;
    manifest?: string;
    calibrationMetadata?: string;
    calibrationImage?: string;
  }, deps?: {
    translateHostPathImpl?: (hostPath: string) => string;
  }) => string[];
  getUsage: () => string;
  parseArgs: (argv: string[]) => {
    helpRequested: boolean;
    command?: 'build' | 'validate' | 'probe';
    image: string;
    json: boolean;
    suite?: string;
    manifest?: string;
    calibrationMetadata?: string;
    calibrationImage?: string;
  };
  resolveDockerCommand: (
    env?: Record<string, string | undefined>,
    platform?: string
  ) => string;
  resolveDockerExtraArgs: (
    env?: Record<string, string | undefined>,
    platform?: string
  ) => string[];
  resolveMountedInputs: (inputPaths: string[]) => Array<{
    hostDir: string;
    hostPath: string;
    containerMountPath: string;
    containerPath: string;
  }>;
  translatePathForDocker: (
    hostPath: string,
    env?: Record<string, string | undefined>,
    platform?: string,
    spawnImpl?: typeof vi.fn
  ) => string;
  runReviewCaptureValidationChokePoint: (
    options: {
      command: 'build' | 'validate' | 'probe';
      image: string;
      json?: boolean;
      suite?: string;
      manifest?: string;
      calibrationMetadata?: string;
      calibrationImage?: string;
    },
    deps?: {
      spawnImpl?: typeof vi.fn;
    }
  ) => unknown;
  probeValidationChokePointRuntime: (
    options?: {
      image?: string;
    },
    deps?: {
      spawnImpl?: typeof vi.fn;
      resolveDockerCommandImpl?: () => string;
      resolveDockerExtraArgsImpl?: () => string[];
    }
  ) => unknown;
};

const fixtureSuite = path.resolve(
  __dirname,
  '..',
  'fixtures',
  'reviewCaptureValidator',
  'suite-1fps.json'
);
const scratchDirectory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'vihs-review-capture-validator-wrapper-')
);
const calibrationMetadataDirectory = path.join(scratchDirectory, 'metadata');
const calibrationImageDirectory = path.join(scratchDirectory, 'images');
fs.mkdirSync(calibrationMetadataDirectory, { recursive: true });
fs.mkdirSync(calibrationImageDirectory, { recursive: true });
const fixtureCalibrationMetadata = path.join(
  calibrationMetadataDirectory,
  'calibration-surface-metadata.json'
);
const fixtureCalibrationImage = path.join(calibrationImageDirectory, 'calibration-surface.png');
fs.writeFileSync(fixtureCalibrationMetadata, '{}\n');
fs.writeFileSync(fixtureCalibrationImage, '');

describe('runReviewCaptureValidationChokePoint', () => {
  it('parses the validate CLI contract and exposes the new commands', () => {
    const probeParsed = script.parseArgs(['probe', '--json']);
    expect(probeParsed).toMatchObject({
      command: 'probe',
      json: true
    });
    const parsed = script.parseArgs(['validate', '--suite', fixtureSuite, '--json']);
    expect(parsed).toMatchObject({
      command: 'validate',
      json: true,
      suite: fixtureSuite
    });
    const calibrationParsed = script.parseArgs([
      'validate',
      '--calibration-metadata',
      fixtureCalibrationMetadata,
      '--calibration-image',
      fixtureCalibrationImage
    ]);
    expect(calibrationParsed).toMatchObject({
      command: 'validate',
      calibrationMetadata: fixtureCalibrationMetadata,
      calibrationImage: fixtureCalibrationImage
    });
    expect(script.getUsage()).toContain('build');
    expect(script.getUsage()).toContain('probe');
    expect(script.getUsage()).toContain('validate --suite <path>');
    expect(script.getUsage()).toContain('--calibration-metadata <path> --calibration-image <path>');
  });

  it('fails closed when validate does not receive exactly one input artifact', () => {
    expect(() => script.parseArgs(['validate'])).toThrow(
      'exactly one of --suite, --manifest, or --calibration-metadata/--calibration-image'
    );
    expect(() =>
      script.parseArgs(['validate', '--suite', fixtureSuite, '--manifest', fixtureSuite])
    ).toThrow('exactly one of --suite, --manifest, or --calibration-metadata/--calibration-image');
    expect(() =>
      script.parseArgs(['validate', '--calibration-metadata', fixtureCalibrationMetadata])
    ).toThrow('both --calibration-metadata and --calibration-image together');
  });

  it('resolves mounted input directories for the containerized choke point', () => {
    const resolved = script.resolveMountedInputs([fixtureSuite, fixtureCalibrationImage]);
    expect(resolved[0].hostPath).toBe(fixtureSuite);
    expect(resolved[0].hostDir).toBe(path.dirname(fixtureSuite));
    expect(resolved[0].containerPath).toBe('/input0/suite-1fps.json');
    expect(resolved[1].hostPath).toBe(fixtureCalibrationImage);
    expect(resolved[1].hostDir).toBe(path.dirname(fixtureCalibrationImage));
    expect(resolved[1].containerPath).toBe('/input1/calibration-surface.png');
  });

  it('prefers docker.exe inside WSL so the wrapper does not inherit a broken Linux docker client', () => {
    expect(
      script.resolveDockerCommand(
        {
          WSL_DISTRO_NAME: 'Ubuntu'
        },
        'linux'
      )
    ).toBe('docker.exe');
    expect(
      script.resolveDockerCommand(
        {
          VIHS_DOCKER_COMMAND: 'podman'
        },
        'linux'
      )
    ).toBe('podman');
    expect(
      script.resolveDockerExtraArgs(
        {
          WSL_DISTRO_NAME: 'Ubuntu'
        },
        'linux'
      )
    ).toEqual(['--context', 'desktop-linux']);
    expect(
      script.resolveDockerExtraArgs(
        {
          VIHS_DOCKER_CONTEXT: 'desktop-windows'
        },
        'linux'
      )
    ).toEqual(['--context', 'desktop-windows']);
  });

  it('builds the docker validate invocation against the mounted input path', () => {
    const args = script.buildDockerArgs({
      command: 'validate',
      image: 'vi-history-suite-review-capture-validator:local',
      json: true,
      suite: fixtureSuite
    }, {
      translateHostPathImpl: (hostPath: string) => hostPath
    });

    expect(args).toEqual([
      'run',
      '--rm',
      '--volume',
      `${path.dirname(fixtureSuite)}:/input0:ro`,
      'vi-history-suite-review-capture-validator:local',
      '--suite',
      '/input0/suite-1fps.json',
      '--json'
    ]);
  });

  it('builds the docker calibration invocation with all required bind mounts', () => {
    const args = script.buildDockerArgs({
      command: 'validate',
      image: 'vi-history-suite-review-capture-validator:local',
      json: true,
      calibrationMetadata: fixtureCalibrationMetadata,
      calibrationImage: fixtureCalibrationImage
    }, {
      translateHostPathImpl: (hostPath: string) => hostPath
    });

    expect(args).toEqual([
      'run',
      '--rm',
      '--volume',
      `${path.dirname(fixtureCalibrationMetadata)}:/input0:ro`,
      '--volume',
      `${path.dirname(fixtureCalibrationImage)}:/input1:ro`,
      'vi-history-suite-review-capture-validator:local',
      '--calibration-metadata',
      '/input0/calibration-surface-metadata.json',
      '--calibration-image',
      '/input1/calibration-surface.png',
      '--json'
    ]);
  });

  it('translates WSL bind-mount paths through wslpath when docker.exe is the active client', () => {
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: 'C:\\\\fixtures\\\\reviewCaptureValidator\n',
      stderr: ''
    }));

    expect(
      script.translatePathForDocker(
        '/home/sveld/code/standards/vi-history-suite.1.3.0.tranche/tests/fixtures/reviewCaptureValidator',
        {
          WSL_DISTRO_NAME: 'Ubuntu'
        },
        'linux',
        spawnImpl
      )
    ).toBe('C:\\\\fixtures\\\\reviewCaptureValidator');
  });

  it('parses JSON output from the validator when the docker invocation succeeds', () => {
    const spawnImpl = vi.fn(() => ({
      status: 0,
      stdout: JSON.stringify({
        suite: {
          suiteId: 'suite-1fps-baseline',
          governedRateSelection: [
            {
              surfaceId: 'windows-host-stopwatch-primary-monitor',
              highestPassingTargetFps: 1
            }
          ]
        }
      }),
      stderr: ''
    }));

    expect(
      script.runReviewCaptureValidationChokePoint(
        {
          command: 'validate',
          image: 'vi-history-suite-review-capture-validator:local',
          json: true,
          suite: fixtureSuite
        },
        { spawnImpl }
      )
    ).toMatchObject({
      suite: {
        suiteId: 'suite-1fps-baseline'
      }
    });
  });

  it('probes docker runtime plus validator image health before live VM capture uses the sink', () => {
    const spawnImpl = vi
      .fn()
      .mockReturnValueOnce({ status: 0, stdout: 'Client:\nServer:\n', stderr: '' })
      .mockReturnValueOnce({ status: 0, stdout: '[{}]', stderr: '' });

    expect(
      script.probeValidationChokePointRuntime(
        {
          image: 'vi-history-suite-review-capture-validator:local'
        },
        {
          spawnImpl,
          resolveDockerCommandImpl: () => 'docker.exe',
          resolveDockerExtraArgsImpl: () => ['--context', 'desktop-linux']
        }
      )
    ).toMatchObject({
      command: 'probe',
      image: 'vi-history-suite-review-capture-validator:local',
      dockerCommand: 'docker.exe',
      dockerExtraArgs: ['--context', 'desktop-linux'],
      serverReachable: true,
      imageAvailable: true
    });
    expect(spawnImpl).toHaveBeenNthCalledWith(
      1,
      'docker.exe',
      ['--context', 'desktop-linux', 'version'],
      expect.objectContaining({ shell: false })
    );
    expect(spawnImpl).toHaveBeenNthCalledWith(
      2,
      'docker.exe',
      ['--context', 'desktop-linux', 'image', 'inspect', 'vi-history-suite-review-capture-validator:local'],
      expect.objectContaining({ shell: false })
    );
  });
});
