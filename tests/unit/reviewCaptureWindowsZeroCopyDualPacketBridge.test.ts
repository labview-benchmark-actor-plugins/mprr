import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const projectPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-windows-zero-copy-ring',
  'ReviewCaptureWindowsZeroCopyRing.csproj'
);
const assemblyPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-windows-zero-copy-ring',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureWindowsZeroCopyRing.dll'
);
const generatorScriptPath = path.resolve(
  __dirname,
  '..',
  '..',
  'scripts',
  'runReviewCaptureWindowsZeroCopyPacketHarnessGenerator.js'
);

function writeJson(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function toWindowsPath(linuxPath: string) {
  const result = spawnSync('wslpath', ['-w', linuxPath], {
    encoding: 'utf8',
    shell: false
  });

  expect(result.status, result.stderr || result.stdout).toBe(0);
  return String(result.stdout).trim();
}

function runPowerShell(command: string) {
  return spawnSync('powershell.exe', ['-NoProfile', '-Command', command], {
    cwd: '/mnt/c',
    encoding: 'utf8',
    shell: false
  });
}

function quotePowerShell(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

function readJson(filePath: string) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>;
}

describe('ReviewCaptureWindowsZeroCopyRing dual-packet bridge', () => {
  it('exports governed short.tdms and long.tdms artifacts from one shared Windows zero-copy block clock', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-dual-packet-bridge-'));
    const surfaceMetadataPath = path.join(tempRoot, 'surface-metadata.json');
    const groundTruthLedgerPath = path.join(tempRoot, 'ground-truth-ledger.json');
    const harnessOutputDirectory = path.join(tempRoot, 'packet-harness');
    const outputDirectory = path.join(tempRoot, 'output');

    writeJson(surfaceMetadataPath, {
      schemaVersion: 'mprr-self-test-surface-v1',
      surfaceId: 'mprr-windows-primary-monitor-self-test'
    });
    writeJson(groundTruthLedgerPath, {
      schemaVersion: 'mprr-self-test-ground-truth-ledger-v1'
    });

    const build = spawnSync('dotnet', ['build', projectPath, '-nologo'], {
      cwd: tempRoot,
      encoding: 'utf8',
      shell: false
    });
    expect(build.status, build.stderr || build.stdout).toBe(0);
    expect(fs.existsSync(assemblyPath)).toBe(true);

    const generator = spawnSync(
      'node',
      [
        generatorScriptPath,
        '--output-dir',
        harnessOutputDirectory,
        '--attempt-id',
        'mprr-windows-zero-copy-dual-packet-bridge-harness',
        '--scenario',
        'steady-state-current-plus-next',
        '--json'
      ],
      {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      }
    );
    expect(generator.status, generator.stderr || generator.stdout).toBe(0);
    const generatorReceiptSet = JSON.parse(generator.stdout) as Record<string, unknown>;
    const scenarioResult = (generatorReceiptSet.scenarioResults as Array<Record<string, unknown>>)[0];
    const packetHarnessManifestPath = path.join(
      String(scenarioResult.outputDirectory),
      String(scenarioResult.manifestPath)
    );

    const command = `& dotnet ${[
      quotePowerShell(toWindowsPath(assemblyPath)),
      quotePowerShell('--surface-metadata-path'),
      quotePowerShell(toWindowsPath(surfaceMetadataPath)),
      quotePowerShell('--ground-truth-ledger-path'),
      quotePowerShell(toWindowsPath(groundTruthLedgerPath)),
      quotePowerShell('--packet-harness-manifest-path'),
      quotePowerShell(toWindowsPath(packetHarnessManifestPath)),
      quotePowerShell('--output-dir'),
      quotePowerShell(toWindowsPath(outputDirectory)),
      quotePowerShell('--attempt-id'),
      quotePowerShell('mprr-windows-zero-copy-dual-packet-bridge-smoke')
    ].join(' ')}`;

    const result = runPowerShell(command);
    expect(result.status, result.stderr || result.stdout).toBe(0);

    const mainReceipt = readJson(path.join(outputDirectory, 'windows-zero-copy-short-ring-receipt.json'));
    const bridgeReceipt = readJson(path.join(outputDirectory, 'dual-packet-bridge-receipt.json'));
    const manifest = readJson(path.join(outputDirectory, 'dual-packet-manifest.json'));
    const correlationReceipt = readJson(path.join(outputDirectory, 'dual-packet-correlation-receipt.json'));
    const analysisSummary = readJson(path.join(outputDirectory, 'short-packet-analysis-summary.json'));

    expect(mainReceipt).toMatchObject({
      AttemptId: 'mprr-windows-zero-copy-dual-packet-bridge-smoke',
      ScenarioId: 'steady-state-current-plus-next',
      DualPacketBridgeSummary: {
        AuthoritativeOutcome: 'authoritative',
        SharedBlockClock: true,
        ManifestPath: 'dual-packet-manifest.json',
        CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
        ShortPacketPath: 'short.tdms',
        LongPacketPath: 'long.tdms',
        SharedPersistedBlockIds: [2, 3]
      }
    });

    expect(bridgeReceipt).toMatchObject({
      SchemaVersion: 'mprr-windows-zero-copy-dual-packet-bridge-v1',
      AttemptId: 'mprr-windows-zero-copy-dual-packet-bridge-smoke',
      SharedBlockClock: true,
      AuthoritativeOutcome: 'authoritative',
      PacketSchemaId: '2.0',
      ShortPacketPath: 'short.tdms',
      LongPacketPath: 'long.tdms',
      ManifestPath: 'dual-packet-manifest.json',
      CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
      ShortPacketAnalysisSummaryPath: 'short-packet-analysis-summary.json',
      ShortStreamSummary: {
        StreamId: 'short-packet',
        RelativePath: 'short.tdms',
        PacketCount: 22
      },
      LongStreamSummary: {
        StreamId: 'long-packet',
        RelativePath: 'long.tdms',
        PacketCount: 4
      }
    });

    const sharedBlocks = bridgeReceipt.SharedBlockDescriptors as Array<Record<string, unknown>>;
    expect(sharedBlocks).toHaveLength(2);
    expect(sharedBlocks.every((entry) => entry.PersistedAcrossBothStreams === true)).toBe(true);
    expect(sharedBlocks.map((entry) => entry.BlockId)).toEqual([2, 3]);
    for (const entry of sharedBlocks) {
      const shortPath = path.join(outputDirectory, String(entry.ShortPacketRelativeBlockPath));
      const longPath = path.join(outputDirectory, String(entry.LongPacketRelativeBlockPath));
      expect(fs.existsSync(shortPath)).toBe(true);
      expect(fs.existsSync(longPath)).toBe(true);
      expect(fs.readFileSync(shortPath).subarray(0, 8).toString('ascii')).toBe('MPRRBLK1');
      const longBytes = fs.readFileSync(longPath);
      expect(longBytes.subarray(0, 8).toString('ascii')).toBe('MPRRBLK1');
      expect(longBytes.subarray(longBytes.length - 24, longBytes.length - 16).toString('ascii')).toBe(
        'MPRRBEND'
      );
    }

    expect(manifest).toMatchObject({
      SchemaVersion: 'mprr-dual-packet-manifest-v1',
      AttemptId: 'mprr-windows-zero-copy-dual-packet-bridge-smoke',
      PacketSchemaId: '2.0',
      PrimaryAnalysisSurface: 'short-packet'
    });
    expect(manifest.StreamArtifacts).toMatchObject([
      {
        StreamId: 'short-packet',
        RelativePath: 'short.tdms',
        Role: 'primary-analysis-surface'
      },
      {
        StreamId: 'long-packet',
        RelativePath: 'long.tdms',
        Role: 'payload-surface'
      }
    ]);

    expect(correlationReceipt).toMatchObject({
      SchemaVersion: 'mprr-dual-packet-correlation-receipt-v1',
      AttemptId: 'mprr-windows-zero-copy-dual-packet-bridge-smoke'
    });
    expect((correlationReceipt.FrameCorrelations as Array<Record<string, unknown>>).length).toBe(4);
    expect(
      (correlationReceipt.FrameCorrelations as Array<Record<string, unknown>>).every(
        (entry) => entry.CorrelationOutcome === 'authoritative' && entry.DriftClass === 'none'
      )
    ).toBe(true);

    expect(analysisSummary).toMatchObject({
      SchemaVersion: 'mprr-dual-packet-short-analysis-summary-v1',
      AnalysisSource: 'short-packet',
      FrameCount: 4
    });
    expect(analysisSummary.CountsByPacketKind).toMatchObject({
      'frame-start': 4,
      'frame-end': 4,
      'operator-annotation': 4,
      'governed-trigger': 2,
      'cursor-sample': 2,
      click: 2,
      keyboard: 2,
      'ungoverned-trigger': 2
    });
  });
});
