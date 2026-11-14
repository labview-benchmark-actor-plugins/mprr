import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const ringProjectPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-windows-zero-copy-ring',
  'ReviewCaptureWindowsZeroCopyRing.csproj'
);
const ringAssemblyPath = path.resolve(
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

describe('ReviewCaptureWindowsZeroCopyRing dotnet project', () => {
  it(
    'retains one Windows-hosted short-packet zero-copy ring proof from staged packet-harness inputs',
    { timeout: 30000 },
    () => {
      const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-windows-zero-copy-short-ring-'));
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

      const generator = spawnSync(
        'node',
        [
          generatorScriptPath,
          '--output-dir',
          harnessOutputDirectory,
          '--attempt-id',
          'mprr-windows-zero-copy-short-ring-harness',
          '--scenario',
          'warmup-current-plus-next',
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

      const build = spawnSync('dotnet', ['build', ringProjectPath, '-nologo'], {
        cwd: tempRoot,
        encoding: 'utf8',
        shell: false
      });
      expect(build.status, build.stderr || build.stdout).toBe(0);
      expect(fs.existsSync(ringAssemblyPath)).toBe(true);

      const command = `& dotnet ${[
        quotePowerShell(toWindowsPath(ringAssemblyPath)),
        quotePowerShell('--surface-metadata-path'),
        quotePowerShell(toWindowsPath(surfaceMetadataPath)),
        quotePowerShell('--ground-truth-ledger-path'),
        quotePowerShell(toWindowsPath(groundTruthLedgerPath)),
        quotePowerShell('--packet-harness-manifest-path'),
        quotePowerShell(toWindowsPath(packetHarnessManifestPath)),
        quotePowerShell('--output-dir'),
        quotePowerShell(toWindowsPath(outputDirectory)),
        quotePowerShell('--attempt-id'),
        quotePowerShell('mprr-windows-zero-copy-short-ring-smoke')
      ].join(' ')}`;

      const result = runPowerShell(command);
      expect(result.status, result.stderr || result.stdout).toBe(0);
      const summary = JSON.parse(result.stdout) as Record<string, unknown>;
      expect(summary).toMatchObject({
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        AuthoritativeOutcome: 'non-authoritative',
        ScenarioId: 'warmup-current-plus-next',
        StreamId: 'short-packet',
        Topology: 'SPSC',
        MappingMode: 'pagefile-backed-placeholder-double-map',
        WrapObserved: false,
        ProducerWaitObserved: false,
        ConsumerWaitObserved: true,
        SteadyStateReached: false,
        BoundaryTriggerPlacementObserved: false,
        ConfigPath: 'ring-buffer-config.json',
        BlockClockSummaryPath: 'control/block-clock-summary.json',
        BlockJournalPath: 'control/block-journal.jsonl',
        EventWindowJournalPath: 'control/event-window-journal.jsonl',
        PersistenceJournalPath: 'control/persistence-journal.jsonl',
        PressureJournalPath: 'control/pressure-journal.jsonl',
        ActionLogPath: 'control/action-log.jsonl',
        PersistedRangeIndexPath: 'control/persisted-range-index.json',
        RecoveryClassificationPath: 'control/recovery-classification.json',
        SourceShortPacketPath: 'short-packet/source-short.tdms',
        PacketHarnessSummary: {
          ManifestPath: 'packet-harness-inputs/packet-harness-manifest.json',
          SchedulePath: 'packet-harness-inputs/packet-harness-schedule.json',
          SourceShortPacketPath: 'packet-harness-inputs/source-short.tdms',
          SourceLongPacketPath: 'packet-harness-inputs/source-long.tdms',
          PayloadSourceMode: 'generated-synthetic',
          PayloadCorpusId: 'generated-synthetic-v1',
          RateProfileId: 'steady'
        },
        DualPacketBridgeSummary: {
          AuthoritativeOutcome: 'authoritative',
          SharedBlockClock: true,
          ManifestPath: 'dual-packet-manifest.json',
          CorrelationReceiptPath: 'dual-packet-correlation-receipt.json',
          ShortPacketPath: 'short.tdms',
          LongPacketPath: 'long.tdms'
        }
      });

      const receiptPath = path.join(outputDirectory, 'windows-zero-copy-short-ring-receipt.json');
      const configPath = path.join(outputDirectory, 'ring-buffer-config.json');
      const blockClockSummaryPath = path.join(outputDirectory, 'control', 'block-clock-summary.json');
      const persistedRangeIndexPath = path.join(outputDirectory, 'control', 'persisted-range-index.json');
      const recoveryClassificationPath = path.join(outputDirectory, 'control', 'recovery-classification.json');
      const stagedHarnessManifestPath = path.join(
        outputDirectory,
        'packet-harness-inputs',
        'packet-harness-manifest.json'
      );
      const stagedHarnessSchedulePath = path.join(
        outputDirectory,
        'packet-harness-inputs',
        'packet-harness-schedule.json'
      );
      const stagedHarnessShortPath = path.join(outputDirectory, 'packet-harness-inputs', 'source-short.tdms');
      const stagedHarnessLongPath = path.join(outputDirectory, 'packet-harness-inputs', 'source-long.tdms');

      for (const filePath of [
        receiptPath,
        configPath,
        blockClockSummaryPath,
        persistedRangeIndexPath,
        recoveryClassificationPath,
        stagedHarnessManifestPath,
        stagedHarnessSchedulePath,
        stagedHarnessShortPath,
        stagedHarnessLongPath
      ]) {
        expect(fs.existsSync(filePath)).toBe(true);
        expect(fs.statSync(filePath).size).toBeGreaterThan(0);
      }

      const receipt = readJson(receiptPath);
      const config = readJson(configPath);
      const blockClockSummary = readJson(blockClockSummaryPath);
      const persistedRangeIndex = readJson(persistedRangeIndexPath);
      const recoveryClassification = readJson(recoveryClassificationPath);

      expect(config).toMatchObject({
        SchemaVersion: 'mprr-windows-zero-copy-ring-config-v1',
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        ScenarioId: 'warmup-current-plus-next',
        GoverningDefaultBlockDurationMilliseconds: 45000,
        ConfiguredBlockDurationMilliseconds: 45000,
        ConfiguredCapacityBytes: 58000,
        Topology: 'SPSC',
        StreamId: 'short-packet',
        MappingMode: 'pagefile-backed-placeholder-double-map',
        WaitPrimitive: 'WaitOnAddress',
        ExportBoundary: 'beneath-current-dual-packet-path',
        PacketHarnessManifestPath: 'packet-harness-inputs/packet-harness-manifest.json',
        PacketHarnessSchedulePath: 'packet-harness-inputs/packet-harness-schedule.json',
        PacketHarnessSourceShortPath: 'packet-harness-inputs/source-short.tdms',
        PacketHarnessSourceLongPath: 'packet-harness-inputs/source-long.tdms',
        PacketHarnessPayloadSourceMode: 'generated-synthetic',
        PacketHarnessPayloadCorpusId: 'generated-synthetic-v1',
        PacketHarnessRateProfileId: 'steady'
      });

      expect(receipt).toMatchObject({
        SchemaVersion: 'mprr-windows-zero-copy-short-ring-proof-v1',
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        ScenarioId: 'warmup-current-plus-next',
        StreamId: 'short-packet',
        PacketSchemaId: '2.0',
        AliasCheckPassed: true,
        WrapObserved: false,
        ProducerWaitObserved: false,
        ConsumerWaitObserved: true,
        CurrentPlusNextPinApplied: true,
        AuthoritativeOutcome: 'non-authoritative',
        PacketHarnessSummary: {
          ManifestPath: 'packet-harness-inputs/packet-harness-manifest.json',
          SchedulePath: 'packet-harness-inputs/packet-harness-schedule.json',
          SourceShortPacketPath: 'packet-harness-inputs/source-short.tdms',
          SourceLongPacketPath: 'packet-harness-inputs/source-long.tdms'
        }
      });
      expect(Array.isArray(receipt.BlockArtifactPaths)).toBe(true);
      expect((receipt.BlockArtifactPaths as Array<unknown>).length).toBe(2);

      expect(blockClockSummary).toMatchObject({
        SchemaVersion: 'mprr-windows-zero-copy-block-clock-summary-v1',
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        ScenarioId: 'warmup-current-plus-next',
        TriggerBlockId: 0,
        BoundaryTriggerPlacementObserved: false,
        ResolvedEventWindowBlockIds: [0, 1]
      });
      expect(Number(blockClockSummary.TriggerPacketIndex)).toBeGreaterThan(0);

      expect(persistedRangeIndex).toMatchObject({
        SchemaVersion: 'mprr-windows-zero-copy-persisted-range-index-v1',
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke'
      });
      const eventWindows = persistedRangeIndex.EventWindows as Array<Record<string, unknown>>;
      expect(eventWindows).toHaveLength(1);
      expect(eventWindows[0]).toMatchObject({
        CurrentBlockId: 0,
        ReservedNextBlockId: 1
      });

      expect(recoveryClassification).toMatchObject({
        SchemaVersion: 'mprr-windows-zero-copy-recovery-classification-v1',
        AttemptId: 'mprr-windows-zero-copy-short-ring-smoke',
        RecoveryFixtureMode: 'none',
        AuthoritativeOutcome: 'authoritative'
      });
    }
  );
});
