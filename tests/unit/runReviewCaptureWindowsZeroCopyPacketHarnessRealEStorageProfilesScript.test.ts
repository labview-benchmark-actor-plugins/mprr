import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { afterEach, describe, expect, it, vi } from 'vitest';

const scriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles.js'
);

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(scriptPath) as {
  expectedReceiptSetSchema: string;
  assertStoragePressureRoot: (
    storageRoot: string | null,
    options?: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => string;
  parseArgs: (argv: string[]) => Record<string, unknown>;
  writeBytesWithOptionalRateLimit: (
    filePath: string,
    requestedBytes: number,
    context: Record<string, unknown>
  ) => Record<string, unknown>;
  runStorageProfile: (
    parsed: Record<string, unknown>,
    profileName: string,
    attemptId: string,
    outputDirectory: string,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
};

function envWithoutStorageRoot(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.MPRR_STORAGE_PRESSURE_ROOT;
  return env;
}

// Device 2 for the storage root and everything beneath it; device 1 (the temp filesystem) elsewhere.
function statOnDedicatedVolume(storageRoot: string) {
  return (candidate: string) => ({
    dev: candidate === storageRoot || candidate.startsWith(`${storageRoot}${path.sep}`) ? 2 : 1
  });
}

function stubbedWrite() {
  return vi.fn((_filePath: string, requestedBytes: number) => ({
    bytesWritten: requestedBytes,
    encounteredEnospc: false,
    elapsedMilliseconds: 1,
    firstFailedWriteStage: null,
    failureErrorCode: null
  }));
}

describe('runReviewCaptureWindowsZeroCopyPacketHarnessRealEStorageProfiles script', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('has no default storage root and takes MPRR_STORAGE_PRESSURE_ROOT or --storage-root', () => {
    vi.stubEnv('MPRR_STORAGE_PRESSURE_ROOT', '');
    expect(script.parseArgs([]).storageRoot).toBeNull();

    vi.stubEnv('MPRR_STORAGE_PRESSURE_ROOT', '/srv/storage-drill');
    expect(script.parseArgs([]).storageRoot).toBe(path.resolve('/srv/storage-drill'));
    expect(script.parseArgs(['--storage-root', '/srv/other-drill']).storageRoot).toBe(
      path.resolve('/srv/other-drill')
    );
  });

  it('fails closed without writing when no storage root is named', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-no-root-'));
    const outputDirectory = path.join(tempRoot, 'storage-output');

    const result = spawnSync('node', [scriptPath, '--output-dir', outputDirectory, '--json'], {
      cwd: tempRoot,
      encoding: 'utf8',
      env: envWithoutStorageRoot(),
      shell: false
    });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(
      'Name a dedicated root with --storage-root <path> or MPRR_STORAGE_PRESSURE_ROOT.'
    );
    expect(fs.existsSync(outputDirectory)).toBe(false);
  });

  it('refuses a real drill whose storage root is on the temp filesystem', () => {
    const storageRoot = path.join(os.tmpdir(), 'mprr-storage-drill-not-created', 'root');

    expect(() => script.assertStoragePressureRoot(storageRoot, { writableByteBudget: null })).toThrow(
      `Refusing storage root ${storageRoot}: it is on the same filesystem as the temp directory`
    );
    expect(fs.existsSync(storageRoot)).toBe(false);
  });

  it('accepts a storage root on a different filesystem from the temp directory', () => {
    const storageRoot = '/srv/dedicated-volume/storage-drill';

    expect(
      script.assertStoragePressureRoot(
        storageRoot,
        { writableByteBudget: null },
        { statSyncImpl: statOnDedicatedVolume(storageRoot), tempDirectory: '/tmp' }
      )
    ).toBe(storageRoot);
  });

  it('lets a budgeted drill use the temp filesystem only when the budget fits in its free space', () => {
    const storageRoot = path.join(os.tmpdir(), 'mprr-storage-drill-budgeted');
    const statfsSyncImpl = (freeBytes: bigint) => () => ({ bavail: freeBytes, bsize: 1n });
    const options = { writableByteBudget: 10 * 1024 * 1024, fullHeadroomBytes: 256 * 1024 * 1024 };

    expect(
      script.assertStoragePressureRoot(storageRoot, options, {
        statfsSyncImpl: statfsSyncImpl(BigInt(1024 * 1024 * 1024))
      })
    ).toBe(storageRoot);
    expect(() =>
      script.assertStoragePressureRoot(storageRoot, options, {
        statfsSyncImpl: statfsSyncImpl(BigInt(200 * 1024 * 1024))
      })
    ).toThrow(`Refusing storage root ${storageRoot}`);
  });

  it.each(['real-E-near-full', 'real-E-full'])(
    'writes the %s fill files beneath a storage root on a different filesystem from the output directory',
    (profileName) => {
      const storageRoot = '/srv/dedicated-volume/storage-drill';
      const outputDirectory = path.join(os.tmpdir(), 'mprr-storage-drill-receipts-not-created', profileName);
      const attemptId = `mprr-storage-drill-${profileName}`;
      const writeBytesWithOptionalRateLimitImpl = stubbedWrite();
      const rmSyncImpl = vi.fn();

      const profile = script.runStorageProfile(
        {
          storageRoot,
          writableByteBudget: null,
          targetFreeBytes: 4 * 1024 * 1024,
          benchmarkRateBytesPerSecond: 2 * 1024 * 1024,
          benchmarkDurationMilliseconds: 1000,
          chunkBytes: 1024 * 1024,
          fullHeadroomBytes: 2 * 1024 * 1024
        },
        profileName,
        attemptId,
        outputDirectory,
        {
          statSyncImpl: statOnDedicatedVolume(storageRoot),
          mkdirSyncImpl: vi.fn(),
          rmSyncImpl,
          statFreeBytesImpl: () => 64 * 1024 * 1024,
          writeBytesWithOptionalRateLimitImpl
        }
      );

      const fillDirectory = path.join(storageRoot, 'fill', attemptId);
      const writtenPaths = writeBytesWithOptionalRateLimitImpl.mock.calls.map(([filePath]) => filePath);
      expect(writtenPaths.length).toBeGreaterThan(0);
      for (const filePath of writtenPaths) {
        expect(path.dirname(filePath)).toBe(fillDirectory);
        expect(filePath.startsWith(outputDirectory)).toBe(false);
      }
      expect(writtenPaths[0]).toBe(path.join(fillDirectory, 'reserve.bin'));
      expect(profile).toMatchObject({ storageRoot, fillDirectory, outputDirectory });
      expect(rmSyncImpl).toHaveBeenCalledWith(fillDirectory, { recursive: true, force: true });
      expect(fs.existsSync(outputDirectory)).toBe(false);
    }
  );

  it('refuses a fill directory that is not on the storage root filesystem', () => {
    const storageRoot = '/srv/dedicated-volume/storage-drill';
    const writeBytesWithOptionalRateLimitImpl = stubbedWrite();

    expect(() =>
      script.runStorageProfile(
        { storageRoot, writableByteBudget: null, fullHeadroomBytes: 2 * 1024 * 1024 },
        'real-E-full',
        'mprr-storage-drill-mounted-fill',
        path.join(os.tmpdir(), 'mprr-storage-drill-receipts-not-created'),
        {
          statSyncImpl: (candidate: string) => ({
            dev: candidate === storageRoot ? 2 : candidate.startsWith(`${storageRoot}${path.sep}`) ? 3 : 1
          }),
          mkdirSyncImpl: vi.fn(),
          statFreeBytesImpl: () => 64 * 1024 * 1024,
          writeBytesWithOptionalRateLimitImpl
        }
      )
    ).toThrow('is not on the filesystem of storage root /srv/dedicated-volume/storage-drill');
    expect(writeBytesWithOptionalRateLimitImpl).not.toHaveBeenCalled();
  });

  it('refuses an unbudgeted drill on the temp filesystem before writing anything', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-refused-'));
    const writeBytesWithOptionalRateLimitImpl = vi.fn();

    expect(() =>
      script.runStorageProfile(
        { storageRoot: path.join(tempRoot, 'storage-root'), writableByteBudget: null },
        'real-E-near-full',
        'mprr-zero-copy-real-e-refused',
        path.join(tempRoot, 'storage-output'),
        { writeBytesWithOptionalRateLimitImpl }
      )
    ).toThrow('Refusing storage root');
    expect(writeBytesWithOptionalRateLimitImpl).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(tempRoot, 'storage-root'))).toBe(false);
  });

  it(
    'retains authoritative near-full storage evidence under a bounded writable-byte budget',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-near-full-'));
      const outputDirectory = path.join(tempRoot, 'storage-output');
      const storageRoot = path.join(tempRoot, 'storage-root');

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--profile',
          'real-E-near-full',
          '--output-dir',
          outputDirectory,
          '--storage-root',
          storageRoot,
          '--target-free-bytes',
          String(4 * 1024 * 1024),
          '--benchmark-rate-bytes-per-second',
          String(2 * 1024 * 1024),
          '--benchmark-duration-milliseconds',
          '1000',
          '--chunk-bytes',
          String(1024 * 1024),
          '--writable-byte-budget',
          String(10 * 1024 * 1024),
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          env: envWithoutStorageRoot(),
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        schemaVersion: script.expectedReceiptSetSchema,
        authoritativeOutcome: 'authoritative'
      });

      const profile = (payload.profileResults as Array<Record<string, unknown>>)[0];
      expect(profile).toMatchObject({
        profileName: 'real-E-near-full',
        profileOutcome: 'authoritative'
      });
      const recovery = profile.recoveryOutcome as string;
      expect(recovery).toBe('recovered-space-restored');
      expect(Number(profile.freeSpaceAfterBenchmarkBytes)).toBeLessThanOrEqual(4 * 1024 * 1024);
      expect(Number(profile.realizedWriteRateBytesPerSecond)).toBeGreaterThan(0);
    }
  );

  it(
    'retains authoritative full-storage evidence with benchmark-write failure under a bounded writable-byte budget',
    { timeout: 20000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-full-'));
      const outputDirectory = path.join(tempRoot, 'storage-output');
      const storageRoot = path.join(tempRoot, 'storage-root');

      const result = spawnSync(
        'node',
        [
          scriptPath,
          '--profile',
          'real-E-full',
          '--output-dir',
          outputDirectory,
          '--storage-root',
          storageRoot,
          '--benchmark-rate-bytes-per-second',
          String(2 * 1024 * 1024),
          '--benchmark-duration-milliseconds',
          '1000',
          '--chunk-bytes',
          String(1024 * 1024),
          '--full-headroom-bytes',
          String(2 * 1024 * 1024),
          '--writable-byte-budget',
          String(5 * 1024 * 1024),
          '--json'
        ],
        {
          cwd: tempRoot,
          encoding: 'utf8',
          env: envWithoutStorageRoot(),
          shell: false
        }
      );

      expect(result.status, result.stderr || result.stdout).toBe(0);
      const payload = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(payload).toMatchObject({
        schemaVersion: script.expectedReceiptSetSchema,
        authoritativeOutcome: 'authoritative'
      });

      const profile = (payload.profileResults as Array<Record<string, unknown>>)[0];
      expect(profile).toMatchObject({
        profileName: 'real-E-full',
        profileOutcome: 'authoritative',
        firstFailedWriteStage: 'benchmark-write',
        recoveryOutcome: 'recovered-space-restored'
      });
      expect(Number(profile.partialArtifactCount)).toBeGreaterThan(0);
    }
  );

  it('classifies actual storage-exhaustion faults on the benchmark write and cleans up reserve artifacts', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-zero-copy-real-e-enospc-'));
    const outputDirectory = path.join(tempRoot, 'storage-output');
    const storageRoot = path.join(tempRoot, 'storage-root');
    fs.mkdirSync(storageRoot, { recursive: true });
    fs.mkdirSync(outputDirectory, { recursive: true });

    let writeCallCount = 0;

    const profile = script.runStorageProfile(
      {
        storageRoot,
        writableByteBudget: null,
        targetFreeBytes: 4 * 1024 * 1024,
        benchmarkRateBytesPerSecond: 2 * 1024 * 1024,
        benchmarkDurationMilliseconds: 1000,
        chunkBytes: 16 * 1024 * 1024,
        fullHeadroomBytes: 2 * 1024 * 1024
      },
      'real-E-full',
      'mprr-zero-copy-real-e-enospc',
      outputDirectory,
      {
        statSyncImpl: statOnDedicatedVolume(storageRoot),
        statFreeBytesImpl: () => 10 * 1024 * 1024,
        writeBytesWithOptionalRateLimitImpl: (
          filePath: string,
          requestedBytes: number,
          context: Record<string, unknown>
        ) =>
          script.writeBytesWithOptionalRateLimit(filePath, requestedBytes, {
            ...context,
            fsOps: {
              mkdirSync: fs.mkdirSync.bind(fs),
              openSync: fs.openSync.bind(fs),
              closeSync: fs.closeSync.bind(fs),
              writeSync: (
                fd: number,
                buffer: NodeJS.ArrayBufferView,
                offset: number,
                length: number,
                position?: number | null
              ) => {
                writeCallCount += 1;
                if (writeCallCount === 2) {
                  const error = new Error('disk full') as NodeJS.ErrnoException;
                  error.code = 'EIO';
                  throw error;
                }

                return fs.writeSync(fd, buffer, offset, length, position);
              }
            }
          })
      }
    );

    expect(profile).toMatchObject({
      profileName: 'real-E-full',
      profileOutcome: 'authoritative',
      firstFailedWriteStage: 'benchmark-write',
      failureErrorCode: 'EIO',
      recoveryOutcome: 'recovered-space-restored'
    });
    expect(Number(profile.partialArtifactCount)).toBeGreaterThan(0);
    expect(profile.fillDirectory).toBe(path.join(storageRoot, 'fill', 'mprr-zero-copy-real-e-enospc'));
    expect(fs.existsSync(String(profile.fillDirectory))).toBe(false);
    expect(fs.existsSync(path.join(outputDirectory, 'reserve.bin'))).toBe(false);
    expect(fs.existsSync(path.join(outputDirectory, 'full-benchmark.bin'))).toBe(false);
  });
});
