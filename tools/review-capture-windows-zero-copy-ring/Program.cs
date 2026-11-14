using System.Buffers.Binary;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ViHistorySuite.ReviewCaptureTransport;

var options = CliOptions.Parse(args);
if (options.HelpRequested)
{
    Console.WriteLine(CliOptions.GetUsage());
    return;
}

try
{
    var receipt = WindowsZeroCopyShortRingProof.Run(options);
    Console.WriteLine(JsonSerializer.Serialize(receipt.ConsoleSummary, JsonOptions.Default));
}
catch (Exception error)
{
    Console.Error.WriteLine(error.Message);
    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public string SurfaceMetadataPath { get; init; } = string.Empty;
    public string GroundTruthLedgerPath { get; init; } = string.Empty;
    public string PacketHarnessManifestPath { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RecoveryFixtureMode { get; init; } = RecoveryFixtureModes.None;
    public int ConfiguredCapacityBytes { get; init; } = 58_000;
    public int PersistenceDelayMilliseconds { get; init; }
    public int PersistenceHoldUntilActiveBlockId { get; init; } = -1;
    public bool PressureHarnessEnabled { get; init; }
    public bool LiveLongPacketPressureEnabled { get; init; }
    public int LongPacketPersistenceBytesPerSecond { get; init; }

    public static string GetUsage()
        => string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureWindowsZeroCopyRing.dll --surface-metadata-path <path> --ground-truth-ledger-path <path> --packet-harness-manifest-path <path> --output-dir <path> --attempt-id <id> [--recovery-fixture-mode <none|mixed>] [--configured-capacity-bytes <n>] [--persistence-delay-milliseconds <n>] [--persistence-hold-until-active-block-id <n>] [--pressure-harness-enabled] [--live-long-packet-pressure-enabled] [--long-packet-persistence-bytes-per-second <n>] [--help]",
            string.Empty,
            "Retain one Windows-hosted short-packet zero-copy ring proof from retained packet-harness inputs with governed lifecycle scenarios, logical block descriptors, current-plus-next pinning, staged block artifacts, persistence-journal receipts, pressure classification, and recovery classification.");

    public static CliOptions Parse(string[] args)
    {
        var parsed = new CliOptions();
        for (var index = 0; index < args.Length; index += 1)
        {
            var current = args[index];

            string RequireValue(string flag)
            {
                if (index + 1 >= args.Length)
                {
                    throw new ArgumentException($"Missing value for {flag}.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
                }

                index += 1;
                return args[index];
            }

            switch (current)
            {
                case "--help":
                case "-h":
                    parsed = parsed with { HelpRequested = true };
                    break;
                case "--surface-metadata-path":
                    parsed = parsed with { SurfaceMetadataPath = Path.GetFullPath(RequireValue("--surface-metadata-path")) };
                    break;
                case "--ground-truth-ledger-path":
                    parsed = parsed with { GroundTruthLedgerPath = Path.GetFullPath(RequireValue("--ground-truth-ledger-path")) };
                    break;
                case "--packet-harness-manifest-path":
                    parsed = parsed with { PacketHarnessManifestPath = Path.GetFullPath(RequireValue("--packet-harness-manifest-path")) };
                    break;
                case "--output-dir":
                    parsed = parsed with { OutputDirectory = Path.GetFullPath(RequireValue("--output-dir")) };
                    break;
                case "--attempt-id":
                    parsed = parsed with { AttemptId = RequireValue("--attempt-id") };
                    break;
                case "--recovery-fixture-mode":
                    parsed = parsed with { RecoveryFixtureMode = RecoveryFixtureModes.Normalize(RequireValue("--recovery-fixture-mode")) };
                    break;
                case "--configured-capacity-bytes":
                    parsed = parsed with { ConfiguredCapacityBytes = int.Parse(RequireValue("--configured-capacity-bytes")) };
                    break;
                case "--persistence-delay-milliseconds":
                    parsed = parsed with { PersistenceDelayMilliseconds = int.Parse(RequireValue("--persistence-delay-milliseconds")) };
                    break;
                case "--persistence-hold-until-active-block-id":
                    parsed = parsed with { PersistenceHoldUntilActiveBlockId = int.Parse(RequireValue("--persistence-hold-until-active-block-id")) };
                    break;
                case "--pressure-harness-enabled":
                    parsed = parsed with { PressureHarnessEnabled = true };
                    break;
                case "--live-long-packet-pressure-enabled":
                    parsed = parsed with { LiveLongPacketPressureEnabled = true };
                    break;
                case "--long-packet-persistence-bytes-per-second":
                    parsed = parsed with { LongPacketPersistenceBytesPerSecond = int.Parse(RequireValue("--long-packet-persistence-bytes-per-second")) };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        if (!OperatingSystem.IsWindows())
        {
            throw new PlatformNotSupportedException("ReviewCaptureWindowsZeroCopyRing must execute on Windows.");
        }

        if (string.IsNullOrWhiteSpace(parsed.SurfaceMetadataPath)
            || string.IsNullOrWhiteSpace(parsed.GroundTruthLedgerPath)
            || string.IsNullOrWhiteSpace(parsed.PacketHarnessManifestPath)
            || string.IsNullOrWhiteSpace(parsed.OutputDirectory)
            || string.IsNullOrWhiteSpace(parsed.AttemptId))
        {
            throw new ArgumentException($"Missing one or more required arguments.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if (!File.Exists(parsed.SurfaceMetadataPath))
        {
            throw new ArgumentException($"Surface metadata path does not exist: {parsed.SurfaceMetadataPath}.");
        }

        if (!File.Exists(parsed.GroundTruthLedgerPath))
        {
            throw new ArgumentException($"Ground-truth ledger path does not exist: {parsed.GroundTruthLedgerPath}.");
        }

        if (!File.Exists(parsed.PacketHarnessManifestPath))
        {
            throw new ArgumentException($"Packet-harness manifest path does not exist: {parsed.PacketHarnessManifestPath}.");
        }

        if (parsed.ConfiguredCapacityBytes < 4_096)
        {
            throw new ArgumentException($"Configured capacity bytes must be >= 4096, got {parsed.ConfiguredCapacityBytes}.");
        }

        if (parsed.PersistenceDelayMilliseconds < 0)
        {
            throw new ArgumentException(
                $"Persistence delay milliseconds must be >= 0, got {parsed.PersistenceDelayMilliseconds}.");
        }

        if (parsed.PersistenceHoldUntilActiveBlockId < -1)
        {
            throw new ArgumentException(
                $"Persistence hold-until-active-block-id must be >= -1, got {parsed.PersistenceHoldUntilActiveBlockId}.");
        }

        if (parsed.LongPacketPersistenceBytesPerSecond < 0)
        {
            throw new ArgumentException(
                $"Long-packet persistence bytes per second must be >= 0, got {parsed.LongPacketPersistenceBytesPerSecond}.");
        }

        return parsed;
    }
}

internal static class RecoveryFixtureModes
{
    public const string None = "none";
    public const string Mixed = "mixed";

    public static string Normalize(string value)
        => value switch
        {
            None => None,
            Mixed => Mixed,
            _ => throw new ArgumentException(
                $"Unsupported recovery fixture mode '{value}'. Supported modes: {None}, {Mixed}.")
        };
}

internal sealed record ProofScenarioDefinition
{
    public const string WarmupCurrentPlusNextId = "warmup-current-plus-next";
    public const string SteadyStateCurrentPlusNextId = "steady-state-current-plus-next";
    public const string LateSteadyStateCurrentPlusNextId = "late-steady-state-current-plus-next";
    public const string BoundaryCrossingCurrentPlusNextId = "boundary-crossing-current-plus-next";

    public required string ScenarioId { get; init; }
    public required string Description { get; init; }
    public required int TriggerPacketIndex { get; init; }
    public required long ExpectedCurrentBlockId { get; init; }
    public required long ExpectedReservedNextBlockId { get; init; }
    public required bool RequiresSteadyState { get; init; }
    public required bool RequiresBoundaryTriggerPlacement { get; init; }

    public static ProofScenarioDefinition Resolve(PacketHarnessScheduleInput schedule, DualPacketRecord[] shortPackets)
    {
        var triggerIndexes = shortPackets
            .Select(
                (packet, index) => new
                {
                    packet.PacketKind,
                    Index = index
                })
            .Where(entry => entry.PacketKind == DualPacketKind.GovernedTrigger)
            .Select(entry => entry.Index)
            .ToArray();
        if (triggerIndexes.Length != 1)
        {
            throw new InvalidOperationException(
                $"Packet-harness schedule '{schedule.ScheduleId}' must retain exactly one governed trigger packet; found {triggerIndexes.Length}.");
        }

        if (schedule.TriggerPlacements.Length != 1)
        {
            throw new InvalidOperationException(
                $"Packet-harness schedule '{schedule.ScheduleId}' must retain exactly one trigger placement; found {schedule.TriggerPlacements.Length}.");
        }

        var triggerPlacement = schedule.TriggerPlacements[0];
        var requiresSteadyState = !string.Equals(schedule.TriggerWindowClass, "warmup", StringComparison.Ordinal);
        return new ProofScenarioDefinition
        {
            ScenarioId = schedule.ScenarioId,
            Description = schedule.ScenarioDescription,
            TriggerPacketIndex = triggerIndexes[0],
            ExpectedCurrentBlockId = triggerPlacement.LogicalBlockId,
            ExpectedReservedNextBlockId = triggerPlacement.LogicalBlockId + 1,
            RequiresSteadyState = requiresSteadyState,
            RequiresBoundaryTriggerPlacement = string.Equals(
                schedule.ScenarioId,
                BoundaryCrossingCurrentPlusNextId,
                StringComparison.Ordinal)
        };
    }
}

internal sealed record PacketHarnessTriggerPlacement
{
    public required string EventId { get; init; }
    public required long LogicalBlockId { get; init; }
    public required long RelativeMilliseconds { get; init; }
    public required ulong TimingTicks64 { get; init; }
}

internal sealed record PacketHarnessScheduleInput
{
    public required string SchemaVersion { get; init; }
    public required string ScheduleId { get; init; }
    public required string ScenarioId { get; init; }
    public required string ScenarioDescription { get; init; }
    public required int BlockDurationMilliseconds { get; init; }
    public required string TriggerWindowClass { get; init; }
    public required PacketHarnessTriggerPlacement[] TriggerPlacements { get; init; }
    public required string ShortPacketSourcePath { get; init; }
    public required string LongPacketSourcePath { get; init; }

    public static PacketHarnessScheduleInput Load(string schedulePath)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(schedulePath));
        var root = document.RootElement;
        var triggerPlacements = root
            .GetProperty("triggerPlacements")
            .EnumerateArray()
            .Select(
                element => new PacketHarnessTriggerPlacement
                {
                    EventId = element.GetProperty("eventId").GetString() ?? string.Empty,
                    LogicalBlockId = element.GetProperty("logicalBlockId").GetInt64(),
                    RelativeMilliseconds = element.GetProperty("relativeMilliseconds").GetInt64(),
                    TimingTicks64 = element.GetProperty("timingTicks64").GetUInt64()
                })
            .ToArray();
        var sourceArtifactHints = root.GetProperty("sourceArtifactHints");
        return new PacketHarnessScheduleInput
        {
            SchemaVersion = root.GetProperty("schemaVersion").GetString() ?? string.Empty,
            ScheduleId = root.GetProperty("scheduleId").GetString() ?? string.Empty,
            ScenarioId = root.GetProperty("scenarioId").GetString() ?? string.Empty,
            ScenarioDescription = root.GetProperty("scenarioDescription").GetString() ?? string.Empty,
            BlockDurationMilliseconds = root.GetProperty("blockDurationMilliseconds").GetInt32(),
            TriggerWindowClass = root.GetProperty("triggerWindowClass").GetString() ?? string.Empty,
            TriggerPlacements = triggerPlacements,
            ShortPacketSourcePath = sourceArtifactHints.GetProperty("shortPacketSourcePath").GetString() ?? string.Empty,
            LongPacketSourcePath = sourceArtifactHints.GetProperty("longPacketSourcePath").GetString() ?? string.Empty
        };
    }
}

internal sealed record PacketHarnessManifestInput
{
    public required string SchemaVersion { get; init; }
    public required string AttemptId { get; init; }
    public required string ScenarioId { get; init; }
    public required string ScheduleId { get; init; }
    public required string PayloadCorpusId { get; init; }
    public required string PayloadSourceMode { get; init; }
    public required string RateProfileId { get; init; }
    public required string ShortPacketSourcePath { get; init; }
    public required string LongPacketSourcePath { get; init; }
    public required string SchedulePath { get; init; }

    public static PacketHarnessManifestInput Load(string manifestPath)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(manifestPath));
        var root = document.RootElement;
        var plannedArtifacts = root.GetProperty("plannedArtifacts");
        return new PacketHarnessManifestInput
        {
            SchemaVersion = root.GetProperty("schemaVersion").GetString() ?? string.Empty,
            AttemptId = root.GetProperty("attemptId").GetString() ?? string.Empty,
            ScenarioId = root.GetProperty("scenarioId").GetString() ?? string.Empty,
            ScheduleId = root.GetProperty("scheduleId").GetString() ?? string.Empty,
            PayloadCorpusId = root.GetProperty("payloadCorpusId").GetString() ?? string.Empty,
            PayloadSourceMode = root.GetProperty("payloadSourceMode").GetString() ?? string.Empty,
            RateProfileId = root.GetProperty("rateProfileId").GetString() ?? string.Empty,
            ShortPacketSourcePath = plannedArtifacts.GetProperty("shortPacketSourcePath").GetString() ?? string.Empty,
            LongPacketSourcePath = plannedArtifacts.GetProperty("longPacketSourcePath").GetString() ?? string.Empty,
            SchedulePath = plannedArtifacts.GetProperty("schedulePath").GetString() ?? string.Empty
        };
    }
}

internal sealed record PacketHarnessInputBundle
{
    public required string ManifestPath { get; init; }
    public required string SchedulePath { get; init; }
    public required string SourceShortPath { get; init; }
    public required string SourceLongPath { get; init; }
    public required PacketHarnessManifestInput Manifest { get; init; }
    public required PacketHarnessScheduleInput Schedule { get; init; }

    public static PacketHarnessInputBundle Load(string manifestPath)
    {
        var fullManifestPath = Path.GetFullPath(manifestPath);
        var manifest = PacketHarnessManifestInput.Load(fullManifestPath);
        var manifestDirectory = Path.GetDirectoryName(fullManifestPath)
            ?? throw new InvalidOperationException($"Unable to resolve manifest directory for {fullManifestPath}.");
        var schedulePath = Path.GetFullPath(Path.Combine(manifestDirectory, manifest.SchedulePath));
        if (!File.Exists(schedulePath))
        {
            throw new InvalidOperationException(
                $"Packet-harness schedule '{schedulePath}' referenced by '{fullManifestPath}' does not exist.");
        }

        var schedule = PacketHarnessScheduleInput.Load(schedulePath);
        var sourceShortPath = Path.GetFullPath(Path.Combine(manifestDirectory, manifest.ShortPacketSourcePath));
        var sourceLongPath = Path.GetFullPath(Path.Combine(manifestDirectory, manifest.LongPacketSourcePath));
        if (!File.Exists(sourceShortPath) || !File.Exists(sourceLongPath))
        {
            throw new InvalidOperationException(
                $"Packet-harness sources referenced by '{fullManifestPath}' are incomplete: short='{sourceShortPath}', long='{sourceLongPath}'.");
        }

        return new PacketHarnessInputBundle
        {
            ManifestPath = fullManifestPath,
            SchedulePath = schedulePath,
            SourceShortPath = sourceShortPath,
            SourceLongPath = sourceLongPath,
            Manifest = manifest,
            Schedule = schedule
        };
    }
}

internal static class WindowsZeroCopyShortRingProof
{
    private const int GovernedDefaultBlockDurationMilliseconds = 45_000;
    private const string ExpectedSurfaceSchema = "mprr-self-test-surface-v1";
    private const string ExpectedLedgerSchema = "mprr-self-test-ground-truth-ledger-v1";
    private const string BlockJournalSchema = "mprr-windows-zero-copy-block-journal-v1";
    private const string EventWindowJournalSchema = "mprr-windows-zero-copy-event-window-journal-v1";
    private const string PersistenceJournalSchema = "mprr-windows-zero-copy-persistence-journal-v1";
    private const string PressureJournalSchema = "mprr-windows-zero-copy-pressure-journal-v1";
    private const string ActionLogSchema = "mprr-windows-zero-copy-action-log-v1";
    private const string PersistedRangeIndexSchema = "mprr-windows-zero-copy-persisted-range-index-v1";
    private const string PressureClassificationSchema = "mprr-windows-zero-copy-pressure-classification-v1";
    private const string RecoveryClassificationSchema = "mprr-windows-zero-copy-recovery-classification-v1";
    private const string ReceiptSchema = "mprr-windows-zero-copy-short-ring-proof-v1";
    private const string BlockFileMagic = "MPRRBLK1";
    private const string BlockFooterMagic = "MPRRBEND";
    private const int BlockFileHeaderByteLength = 48;
    private const int BlockFileFooterByteLength = 24;
    public const int PacketsPerLogicalBlock = 3;

    public static WindowsZeroCopyShortRingReceipt Run(CliOptions options)
    {
        var metadata = SelfTestSurfaceMetadata.Load(options.SurfaceMetadataPath);
        var ledger = SelfTestGroundTruthLedger.Load(options.GroundTruthLedgerPath);
        if (!string.Equals(metadata.SchemaVersion, ExpectedSurfaceSchema, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Unsupported surface metadata schema {metadata.SchemaVersion}; expected {ExpectedSurfaceSchema}.");
        }

        if (!string.Equals(ledger.SchemaVersion, ExpectedLedgerSchema, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Unsupported ground-truth ledger schema {ledger.SchemaVersion}; expected {ExpectedLedgerSchema}.");
        }

        Directory.CreateDirectory(options.OutputDirectory);
        var shortPacketDirectory = Path.Combine(options.OutputDirectory, "short-packet");
        var shortPacketBlockDirectory = Path.Combine(shortPacketDirectory, "blocks");
        var longPacketDirectory = Path.Combine(options.OutputDirectory, "long-packet");
        var longPacketLiveBlockDirectory = Path.Combine(longPacketDirectory, "live-blocks");
        var harnessInputDirectory = Path.Combine(options.OutputDirectory, "packet-harness-inputs");
        var controlDirectory = Path.Combine(options.OutputDirectory, "control");
        Directory.CreateDirectory(shortPacketDirectory);
        Directory.CreateDirectory(shortPacketBlockDirectory);
        Directory.CreateDirectory(longPacketDirectory);
        Directory.CreateDirectory(longPacketLiveBlockDirectory);
        Directory.CreateDirectory(harnessInputDirectory);
        Directory.CreateDirectory(controlDirectory);

        var configPath = Path.Combine(options.OutputDirectory, "ring-buffer-config.json");
        var blockClockSummaryPath = Path.Combine(controlDirectory, "block-clock-summary.json");
        var blockJournalPath = Path.Combine(controlDirectory, "block-journal.jsonl");
        var eventWindowJournalPath = Path.Combine(controlDirectory, "event-window-journal.jsonl");
        var persistenceJournalPath = Path.Combine(controlDirectory, "persistence-journal.jsonl");
        var pressureJournalPath = Path.Combine(controlDirectory, "pressure-journal.jsonl");
        var actionLogPath = Path.Combine(controlDirectory, "action-log.jsonl");
        var persistedRangeIndexPath = Path.Combine(controlDirectory, "persisted-range-index.json");
        var pressureClassificationPath = Path.Combine(controlDirectory, "pressure-classification.json");
        var recoveryClassificationPath = Path.Combine(controlDirectory, "recovery-classification.json");
        var sourceShortPacketPath = Path.Combine(shortPacketDirectory, "source-short.tdms");
        var sourceLongPacketPath = Path.Combine(longPacketDirectory, "source-long.tdms");
        var receiptPath = Path.Combine(options.OutputDirectory, "windows-zero-copy-short-ring-receipt.json");

        var harnessInputs = StageHarnessInputs(options.PacketHarnessManifestPath, harnessInputDirectory);
        var blockDurationTicks = ConvertMillisecondsToTicks(harnessInputs.Schedule.BlockDurationMilliseconds);
        File.Copy(harnessInputs.SourceShortPath, sourceShortPacketPath, overwrite: true);
        File.Copy(harnessInputs.SourceLongPath, sourceLongPacketPath, overwrite: true);
        var sourceShortPacketBytes = File.ReadAllBytes(sourceShortPacketPath);
        var sourceLongPacketBytes = File.ReadAllBytes(sourceLongPacketPath);
        var reader = new DualPacketStreamReader();
        var shortRead = reader.ReadPackets(sourceShortPacketPath);
        var longRead = reader.ReadPackets(sourceLongPacketPath);
        var packetBuffers = BuildHarnessShortPackets(shortRead, sourceShortPacketBytes);
        var longPacketBlocks = BuildHarnessLongPacketBlocks(longRead, blockDurationTicks);
        var scenario = ProofScenarioDefinition.Resolve(harnessInputs.Schedule, shortRead.Packets);
        var packetSpacingMilliseconds = EstimateAveragePacketSpacingMilliseconds(packetBuffers);
        var packetPayloadBytes = packetBuffers.Length == 0 ? 0 : packetBuffers.Max(packet => packet.PacketBytes.Length);

        var requiredThreeBlockCapacityBytes = ComputeRequiredThreeBlockCapacityBytes(packetBuffers, blockDurationTicks);
        var alignedCapacityBytes = WindowsPlaceholderMappedRing.GetAlignedCapacityBytes(options.ConfiguredCapacityBytes);
        if (alignedCapacityBytes < requiredThreeBlockCapacityBytes)
        {
            throw new InvalidOperationException(
                $"admission-control-blocked: aligned capacity {alignedCapacityBytes} bytes cannot hold required three-block horizon {requiredThreeBlockCapacityBytes} bytes.");
        }

        using var ring = WindowsPlaceholderMappedRing.Create(options.ConfiguredCapacityBytes);
        var aliasCheckPassed = ring.VerifyAliasing();
        var finalPacketSpacingTicks = packetBuffers
            .Zip(packetBuffers.Skip(1), (left, right) => checked((long)right.LogicalTick64 - (long)left.LogicalTick64))
            .LastOrDefault(delta => delta > 0);
        if (finalPacketSpacingTicks <= 0)
        {
            finalPacketSpacingTicks = ConvertMillisecondsToTicks(1);
        }

        var config = new WindowsZeroCopyRingConfig
        {
            SchemaVersion = "mprr-windows-zero-copy-ring-config-v1",
            AttemptId = options.AttemptId,
            ScenarioId = scenario.ScenarioId,
            SurfaceId = metadata.SurfaceId,
            GroundTruthSchemaVersion = ledger.SchemaVersion,
            GoverningDefaultBlockDurationMilliseconds = GovernedDefaultBlockDurationMilliseconds,
            ConfiguredBlockDurationMilliseconds = harnessInputs.Schedule.BlockDurationMilliseconds,
            BlockDurationTicks = blockDurationTicks,
            ConfiguredCapacityBytes = options.ConfiguredCapacityBytes,
            RequiredThreeBlockCapacityBytes = requiredThreeBlockCapacityBytes,
            AlignedCapacityBytes = ring.CapacityBytes,
            AllocationGranularityBytes = ring.AllocationGranularityBytes,
            PacketCount = packetBuffers.Length,
            PacketSpacingMilliseconds = packetSpacingMilliseconds,
            PacketPayloadBytes = packetPayloadBytes,
            PersistenceDelayMilliseconds = options.PersistenceDelayMilliseconds,
            PersistenceHoldUntilActiveBlockId = options.PersistenceHoldUntilActiveBlockId,
            PressureHarnessEnabled = options.PressureHarnessEnabled,
            LiveLongPacketPressureEnabled = options.LiveLongPacketPressureEnabled,
            LongPacketPersistenceBytesPerSecond = options.LongPacketPersistenceBytesPerSecond,
            Topology = "SPSC",
            StreamId = "short-packet",
            MappingMode = "pagefile-backed-placeholder-double-map",
            ControlMappingMode = "pagefile-backed-single-view",
            TimingSource = "synthetic-monotonic-stopwatch-derived",
            WaitPrimitive = "WaitOnAddress",
            ExportBoundary = "beneath-current-dual-packet-path",
            PacketHarnessManifestPath = Path.GetRelativePath(options.OutputDirectory, harnessInputs.ManifestPath).Replace('\\', '/'),
            PacketHarnessSchedulePath = Path.GetRelativePath(options.OutputDirectory, harnessInputs.SchedulePath).Replace('\\', '/'),
            PacketHarnessSourceShortPath = Path.GetRelativePath(options.OutputDirectory, harnessInputs.SourceShortPath).Replace('\\', '/'),
            PacketHarnessSourceLongPath = Path.GetRelativePath(options.OutputDirectory, harnessInputs.SourceLongPath).Replace('\\', '/'),
            PacketHarnessPayloadSourceMode = harnessInputs.Manifest.PayloadSourceMode,
            PacketHarnessPayloadCorpusId = harnessInputs.Manifest.PayloadCorpusId,
            PacketHarnessRateProfileId = harnessInputs.Manifest.RateProfileId
        };
        WriteJson(configPath, config);

        var blockJournal = new JsonlJournalWriter(blockJournalPath);
        var eventJournal = new JsonlJournalWriter(eventWindowJournalPath);
        var persistenceJournal = new JsonlJournalWriter(persistenceJournalPath);
        var pressureJournal = new JsonlJournalWriter(pressureJournalPath);
        var state = new ProofState(
            options.AttemptId,
            options.OutputDirectory,
            blockDurationTicks,
            sourceShortPacketBytes,
            sourceLongPacketBytes,
            shortPacketBlockDirectory,
            longPacketLiveBlockDirectory,
            blockJournal,
            eventJournal,
            persistenceJournal,
            pressureJournal,
            scenario,
            options.PersistenceDelayMilliseconds,
            options.PersistenceHoldUntilActiveBlockId,
            options.PressureHarnessEnabled,
            options.LiveLongPacketPressureEnabled,
            options.LongPacketPersistenceBytesPerSecond,
            longPacketBlocks,
            options.RecoveryFixtureMode);

        state.BeginInitialBlock(0, 0);

        var consumerThread = new Thread(() => RunPersistenceConsumer(state, ring))
        {
            IsBackground = true,
            Name = "mprr-windows-zero-copy-short-ring-consumer"
        };
        consumerThread.Start();
        Thread? longPacketConsumerThread = null;
        if (options.LiveLongPacketPressureEnabled)
        {
            longPacketConsumerThread = new Thread(() => RunLongPacketPersistenceConsumer(state))
            {
                IsBackground = true,
                Name = "mprr-windows-zero-copy-long-packet-consumer"
            };
            longPacketConsumerThread.Start();
        }

        try
        {
            foreach (var packet in packetBuffers)
            {
                state.AdvanceBlocksToTick(packet.LogicalTick64, ring.HeadPublished);
                state.AdvanceLongPacketBlocksToTick(packet.LogicalTick64);
                state.ObserveReclaimPressureThreat(ring.HeadPublished, ring.TailConsumed);
                if (packet.Spec.PacketKind == DualPacketKind.GovernedTrigger)
                {
                    state.TriggerSyntheticEvent(packet);
                }

                var write = ring.Write(packet.PacketBytes);
                state.RecordPacketWrite(packet, write.AbsoluteStartOffset, write.AbsoluteEndOffset, write.WrapOccurred);
                state.ObserveProducerPressureWait(ring);
            }

            state.FinalizeActiveBlock(
                checked(packetBuffers[^1].LogicalTick64 + (ulong)finalPacketSpacingTicks),
                ring.HeadPublished);
            state.FinalizeLongPacketBlocks(checked(packetBuffers[^1].LogicalTick64 + (ulong)finalPacketSpacingTicks));
        }
        finally
        {
            state.MarkProducerCompleted();
            ring.WakeConsumer();
            consumerThread.Join();
            longPacketConsumerThread?.Join();
        }

        InjectRecoveryFixtures(state, options.RecoveryFixtureMode);
        var recoveryClassification = BuildRecoveryClassification(state, persistenceJournalPath, blockJournalPath);
        WriteJson(recoveryClassificationPath, recoveryClassification);
        var dualPacketBridge = BuildDualPacketBridgeArtifacts(
            options,
            metadata,
            ledger,
            blockDurationTicks,
            options.OutputDirectory,
            EventWindowResolvedBlockIds(state));
        var actionLogEntries = state.BuildActionLogEntries(dualPacketBridge);
        WriteJsonLines(actionLogPath, actionLogEntries);
        var persistedRangeIndex = state.BuildPersistedRangeIndex(actionLogPath, dualPacketBridge, actionLogEntries);
        WriteJson(persistedRangeIndexPath, persistedRangeIndex);
        var pressureClassification = state.BuildPressureClassification(
            pressureJournalPath,
            options.ConfiguredCapacityBytes,
            alignedCapacityBytes,
            requiredThreeBlockCapacityBytes,
            ring);
        WriteJson(pressureClassificationPath, pressureClassification);

        var blockVariationPercentObserved = state.ComputeBoundaryVariationPercent(blockDurationTicks);
        var blockClockSummary = state.BuildBlockClockSummary(
            harnessInputs.Schedule.BlockDurationMilliseconds,
            blockVariationPercentObserved,
            GovernedDefaultBlockDurationMilliseconds);
        WriteJson(blockClockSummaryPath, blockClockSummary);
        var scenarioSatisfied = state.ValidateScenario(persistedRangeIndex);
        var exportLineageSatisfied = actionLogEntries.Length == state.EventWindows.Count
            && persistedRangeIndex.EventWindows.All(window => window.ActionIds.Length > 0 && window.PersistedBlocks.Length > 0)
            && string.Equals(dualPacketBridge.Receipt.AuthoritativeOutcome, "authoritative", StringComparison.Ordinal);
        var authoritativeOutcome = aliasCheckPassed
            && state.WrapObserved
            && ring.ConsumerWaitCount > 0
            && ring.ProducerWaitCount > 0
            && blockVariationPercentObserved <= 5.0
            && string.Equals(recoveryClassification.AuthoritativeOutcome, "authoritative", StringComparison.Ordinal)
            && string.Equals(pressureClassification.RecommendedRunAuthorityStatus, "authoritative", StringComparison.Ordinal)
            && exportLineageSatisfied
            && scenarioSatisfied
                ? "authoritative"
                : "non-authoritative";

        var receipt = state.BuildReceipt(
            options,
            harnessInputs,
            ring,
            aliasCheckPassed,
            configPath,
            blockClockSummaryPath,
            blockJournalPath,
            eventWindowJournalPath,
            persistenceJournalPath,
            pressureJournalPath,
            actionLogPath,
            persistedRangeIndexPath,
            pressureClassificationPath,
            recoveryClassificationPath,
            sourceShortPacketPath,
            receiptPath,
            pressureClassification,
            recoveryClassification,
            dualPacketBridge,
            blockVariationPercentObserved,
            GovernedDefaultBlockDurationMilliseconds,
            authoritativeOutcome);
        WriteJson(receiptPath, receipt);
        return receipt;
    }

    private static void RunPersistenceConsumer(ProofState state, WindowsPlaceholderMappedRing ring)
    {
        while (true)
        {
            LogicalBlockRuntime? blockToPersist = null;
            bool shouldExit;
            bool shouldHoldPersistence;
            lock (state.SyncRoot)
            {
                blockToPersist = state.FindNextPersistableBlock();
                state.TryReclaimOldestBlock(ring);
                shouldHoldPersistence = blockToPersist is not null && state.ShouldHoldPersistence();
                shouldExit = state.ProducerCompleted && blockToPersist is null && !state.HasPendingPersistableBlocks();
            }

            if (shouldHoldPersistence)
            {
                Thread.Sleep(10);
                continue;
            }

            if (blockToPersist is not null)
            {
                if (state.PersistenceDelayMilliseconds > 0)
                {
                    Thread.Sleep(state.PersistenceDelayMilliseconds);
                }
                PersistBlock(state, ring, blockToPersist);
                continue;
            }

            if (shouldExit)
            {
                break;
            }

            ring.WaitForHeadAdvanceOrWake();
        }
    }

    private static void RunLongPacketPersistenceConsumer(ProofState state)
    {
        while (true)
        {
            LongPacketBlockRuntime? blockToPersist = null;
            bool shouldExit;
            lock (state.SyncRoot)
            {
                blockToPersist = state.FindNextPersistableLongPacketBlock();
                shouldExit = state.ProducerCompleted
                    && blockToPersist is null
                    && !state.HasPendingPersistableLongPacketBlocks();
            }

            if (blockToPersist is not null)
            {
                PersistLongPacketBlock(state, blockToPersist);
                continue;
            }

            if (shouldExit)
            {
                break;
            }

            Thread.Sleep(10);
        }
    }

    private static void PersistBlock(ProofState state, WindowsPlaceholderMappedRing ring, LogicalBlockRuntime block)
    {
        var payloadLength = checked((int)(block.EndOffset - block.StartOffset));
        var payloadBytes = ring.CopyAbsoluteRange(block.StartOffset, payloadLength);
        var expectedBytes = state.SourceShortPacketBytes.AsSpan(checked((int)block.StartOffset), payloadLength).ToArray();
        var payloadVerified = payloadBytes.AsSpan().SequenceEqual(expectedBytes);
        var payloadCrc32C = Crc32CProof.Compute(payloadBytes);
        var fileName = $"block-{block.BlockId:D6}-{block.StartTick64:D20}-short.bin";
        var partialPath = Path.Combine(state.ShortPacketBlockDirectory, $"{fileName}.partial");
        var finalPath = Path.Combine(state.ShortPacketBlockDirectory, fileName);
        var relativePartialPath = Path.GetRelativePath(state.OutputDirectory, partialPath).Replace('\\', '/');
        var relativeFinalPath = Path.GetRelativePath(state.OutputDirectory, finalPath).Replace('\\', '/');
        Directory.CreateDirectory(state.ShortPacketBlockDirectory);

        state.PersistenceJournal.Write(new PersistenceJournalEntry
        {
            SchemaVersion = PersistenceJournalSchema,
            EntryKind = "persist-begin",
            EntrySource = "runtime",
            AttemptId = state.AttemptId,
            BlockId = block.BlockId,
            RelativePartialPath = relativePartialPath,
            RelativeFinalPath = relativeFinalPath,
            StartTick64 = block.StartTick64,
            EndTick64 = block.EndTick64,
            PayloadBytes = payloadBytes.Length,
            PayloadCrc32C = payloadCrc32C
        });

        using (var stream = File.Create(partialPath))
        {
            var header = BuildBlockFileHeader(block, payloadBytes.Length);
            stream.Write(header);
            stream.Write(payloadBytes);
            var footer = BuildBlockFileFooter(block.BlockId, payloadBytes);
            stream.Write(footer);
            stream.Flush(true);
        }

        state.PersistenceJournal.Write(new PersistenceJournalEntry
        {
            SchemaVersion = PersistenceJournalSchema,
            EntryKind = "partial-written",
            EntrySource = "runtime",
            AttemptId = state.AttemptId,
            BlockId = block.BlockId,
            RelativePartialPath = relativePartialPath,
            RelativeFinalPath = relativeFinalPath,
            StartTick64 = block.StartTick64,
            EndTick64 = block.EndTick64,
            PayloadBytes = payloadBytes.Length,
            PayloadCrc32C = payloadCrc32C,
            FooterMagic = BlockFooterMagic
        });

        if (File.Exists(finalPath))
        {
            File.Delete(finalPath);
        }

        File.Move(partialPath, finalPath);
        var relativePath = Path.GetRelativePath(state.OutputDirectory, finalPath).Replace('\\', '/');
        state.PersistenceJournal.Write(new PersistenceJournalEntry
        {
            SchemaVersion = PersistenceJournalSchema,
            EntryKind = "promoted-final",
            EntrySource = "runtime",
            AttemptId = state.AttemptId,
            BlockId = block.BlockId,
            RelativePartialPath = relativePartialPath,
            RelativeFinalPath = relativePath,
            StartTick64 = block.StartTick64,
            EndTick64 = block.EndTick64,
            PayloadBytes = payloadBytes.Length,
            PayloadCrc32C = payloadCrc32C,
            FooterMagic = BlockFooterMagic
        });

        lock (state.SyncRoot)
        {
            block.MarkPersisted(relativePath, payloadBytes.Length, payloadVerified);
            state.BlockJournal.Write(new BlockJournalEntry
            {
                SchemaVersion = BlockJournalSchema,
                EntryKind = "block-persisted",
                AttemptId = state.AttemptId,
                BlockId = block.BlockId,
                State = block.State.ToStringName(),
                StartTick64 = block.StartTick64,
                EndTick64 = block.EndTick64,
                StartOffset = block.StartOffset,
                EndOffset = block.EndOffset,
                PinCount = block.PinCount,
                PersistDisposition = block.PersistDisposition,
                EventWindowIds = block.EventWindowIds.ToArray(),
                RelativeBlockPath = relativePath,
                PayloadBytes = payloadBytes.Length,
                PayloadVerifiedAgainstSource = payloadVerified
            });
        }
    }

    private static void PersistLongPacketBlock(ProofState state, LongPacketBlockRuntime block)
    {
        var payloadLength = checked(block.SourceEndOffset - block.SourceStartOffset);
        var payloadBytes = state.SourceLongPacketBytes.AsSpan(block.SourceStartOffset, payloadLength).ToArray();
        if (state.LongPacketPersistenceBytesPerSecond > 0)
        {
            var delayMilliseconds = checked((int)Math.Ceiling(
                payloadBytes.Length * 1000.0 / state.LongPacketPersistenceBytesPerSecond));
            if (delayMilliseconds > 0)
            {
                Thread.Sleep(delayMilliseconds);
            }
        }

        var payloadCrc32C = Crc32CProof.Compute(payloadBytes);
        var fileName = $"block-{block.BlockId:D6}-{block.StartTick64:D20}-long.bin";
        var finalPath = Path.Combine(state.LongPacketLiveBlockDirectory, fileName);
        Directory.CreateDirectory(state.LongPacketLiveBlockDirectory);
        state.PressureJournal.Write(new PressureJournalEntry
        {
            SchemaVersion = PressureJournalSchema,
            EntryKind = "long-packet-persist-begin",
            AttemptId = state.AttemptId,
            BlockId = block.BlockId,
            BlockingReason = "background-long-packet-flush",
            LongPacketPressureDisposition = "flush-in-progress",
            LongPacketLagObserved = true,
            LongPacketIncompleteBlockIds = new[] { block.BlockId },
            RelativeLongPacketBlockPath = Path.GetRelativePath(state.OutputDirectory, finalPath).Replace('\\', '/'),
            LongPacketPayloadBytes = payloadBytes.Length,
            LongPacketPayloadCrc32C = payloadCrc32C
        });

        WriteBlockArtifact(
            finalPath,
            block.BlockId,
            block.StartTick64,
            block.EndTick64,
            block.SourceStartOffset,
            payloadBytes,
            true);

        lock (state.SyncRoot)
        {
            block.MarkPersisted(Path.GetRelativePath(state.OutputDirectory, finalPath).Replace('\\', '/'));
        }

        state.PressureJournal.Write(new PressureJournalEntry
        {
            SchemaVersion = PressureJournalSchema,
            EntryKind = "long-packet-persisted",
            AttemptId = state.AttemptId,
            BlockId = block.BlockId,
            BlockingReason = "background-long-packet-flush",
            LongPacketPressureDisposition = "persisted-after-lag",
            LongPacketLagObserved = true,
            LongPacketPersistedBlockIds = new[] { block.BlockId },
            RelativeLongPacketBlockPath = Path.GetRelativePath(state.OutputDirectory, finalPath).Replace('\\', '/'),
            LongPacketPayloadBytes = payloadBytes.Length,
            LongPacketPayloadCrc32C = payloadCrc32C
        });
    }

    private static void InjectRecoveryFixtures(ProofState state, string recoveryFixtureMode)
    {
        if (string.Equals(recoveryFixtureMode, RecoveryFixtureModes.None, StringComparison.Ordinal))
        {
            return;
        }

        if (!string.Equals(recoveryFixtureMode, RecoveryFixtureModes.Mixed, StringComparison.Ordinal))
        {
            throw new InvalidOperationException($"Unsupported recovery fixture mode '{recoveryFixtureMode}'.");
        }

        var referenceBlock = state.Blocks
            .Where(block => block.PayloadBytes > 0 && !string.IsNullOrWhiteSpace(block.RelativeBlockPath))
            .OrderBy(block => block.BlockId)
            .FirstOrDefault();
        if (referenceBlock is null)
        {
            throw new InvalidOperationException("Recovery fixture injection requires one persisted reference block.");
        }

        var payloadBytes = state.SourceShortPacketBytes
            .AsSpan(checked((int)referenceBlock.StartOffset), referenceBlock.PayloadBytes)
            .ToArray();
        var orphanBlockId = 900001L;
        var orphanStartTick64 = checked((orphanBlockId + 1) * state.BlockDurationTicks);
        var orphanEndTick64 = checked(orphanStartTick64 + state.BlockDurationTicks);
        var orphanStartOffset = checked(referenceBlock.EndOffset + payloadBytes.Length);
        var orphanFileName = $"block-{orphanBlockId:D6}-{orphanStartTick64:D20}-short.bin";
        var orphanPartialPath = Path.Combine(state.ShortPacketBlockDirectory, $"{orphanFileName}.partial");
        var orphanFinalPath = Path.Combine(state.ShortPacketBlockDirectory, orphanFileName);
        var orphanRelativePartialPath = Path.GetRelativePath(state.OutputDirectory, orphanPartialPath).Replace('\\', '/');
        var orphanRelativeFinalPath = Path.GetRelativePath(state.OutputDirectory, orphanFinalPath).Replace('\\', '/');
        var payloadCrc32C = Crc32CProof.Compute(payloadBytes);
        state.PersistenceJournal.Write(new PersistenceJournalEntry
        {
            SchemaVersion = PersistenceJournalSchema,
            EntryKind = "persist-begin",
            EntrySource = "recovery-fixture",
            AttemptId = state.AttemptId,
            BlockId = orphanBlockId,
            RelativePartialPath = orphanRelativePartialPath,
            RelativeFinalPath = orphanRelativeFinalPath,
            StartTick64 = orphanStartTick64,
            EndTick64 = orphanEndTick64,
            PayloadBytes = payloadBytes.Length,
            PayloadCrc32C = payloadCrc32C
        });
        WriteBlockArtifact(orphanPartialPath, orphanBlockId, orphanStartTick64, orphanEndTick64, orphanStartOffset, payloadBytes, true);
        state.PersistenceJournal.Write(new PersistenceJournalEntry
        {
            SchemaVersion = PersistenceJournalSchema,
            EntryKind = "partial-written",
            EntrySource = "recovery-fixture",
            AttemptId = state.AttemptId,
            BlockId = orphanBlockId,
            RelativePartialPath = orphanRelativePartialPath,
            RelativeFinalPath = orphanRelativeFinalPath,
            StartTick64 = orphanStartTick64,
            EndTick64 = orphanEndTick64,
            PayloadBytes = payloadBytes.Length,
            PayloadCrc32C = payloadCrc32C,
            FooterMagic = BlockFooterMagic
        });
        if (File.Exists(orphanFinalPath))
        {
            File.Delete(orphanFinalPath);
        }

        File.Move(orphanPartialPath, orphanFinalPath);

        var incompleteBlockId = 900002L;
        var incompleteStartTick64 = checked((incompleteBlockId + 1) * state.BlockDurationTicks);
        var incompleteEndTick64 = checked(incompleteStartTick64 + state.BlockDurationTicks);
        var incompleteStartOffset = checked(orphanStartOffset + payloadBytes.Length);
        var incompleteFileName = $"block-{incompleteBlockId:D6}-{incompleteStartTick64:D20}-short.bin";
        var incompletePartialPath = Path.Combine(state.ShortPacketBlockDirectory, $"{incompleteFileName}.partial");
        var incompleteRelativePartialPath = Path.GetRelativePath(state.OutputDirectory, incompletePartialPath).Replace('\\', '/');
        state.PersistenceJournal.Write(new PersistenceJournalEntry
        {
            SchemaVersion = PersistenceJournalSchema,
            EntryKind = "persist-begin",
            EntrySource = "recovery-fixture",
            AttemptId = state.AttemptId,
            BlockId = incompleteBlockId,
            RelativePartialPath = incompleteRelativePartialPath,
            RelativeFinalPath = Path.GetRelativePath(state.OutputDirectory, Path.Combine(state.ShortPacketBlockDirectory, incompleteFileName)).Replace('\\', '/'),
            StartTick64 = incompleteStartTick64,
            EndTick64 = incompleteEndTick64,
            PayloadBytes = payloadBytes.Length,
            PayloadCrc32C = payloadCrc32C
        });
        WriteTruncatedPartialArtifact(
            incompletePartialPath,
            incompleteBlockId,
            incompleteStartTick64,
            incompleteEndTick64,
            incompleteStartOffset,
            payloadBytes);
    }

    private static byte[] BuildBlockFileHeader(LogicalBlockRuntime block, int payloadBytes)
        => BuildBlockFileHeader(block.BlockId, block.StartTick64, block.EndTick64, block.StartOffset, payloadBytes);

    private static byte[] BuildBlockFileHeader(long blockId, long startTick64, long endTick64, long startOffset, int payloadBytes)
    {
        var header = new byte[BlockFileHeaderByteLength];
        Encoding.ASCII.GetBytes(BlockFileMagic).CopyTo(header, 0);
        BinaryPrimitives.WriteInt64LittleEndian(header.AsSpan(8, 8), blockId);
        BinaryPrimitives.WriteInt64LittleEndian(header.AsSpan(16, 8), startTick64);
        BinaryPrimitives.WriteInt64LittleEndian(header.AsSpan(24, 8), endTick64);
        BinaryPrimitives.WriteInt64LittleEndian(header.AsSpan(32, 8), startOffset);
        BinaryPrimitives.WriteInt64LittleEndian(header.AsSpan(40, 8), payloadBytes);
        return header;
    }

    private static byte[] BuildBlockFileFooter(long blockId, byte[] payloadBytes)
    {
        var footer = new byte[BlockFileFooterByteLength];
        Encoding.ASCII.GetBytes(BlockFooterMagic).CopyTo(footer, 0);
        BinaryPrimitives.WriteUInt32LittleEndian(footer.AsSpan(8, 4), Crc32CProof.Compute(payloadBytes));
        BinaryPrimitives.WriteInt64LittleEndian(footer.AsSpan(12, 8), payloadBytes.Length);
        BinaryPrimitives.WriteInt32LittleEndian(footer.AsSpan(20, 4), checked((int)blockId));
        return footer;
    }

    private static void WriteBlockArtifact(
        string filePath,
        long blockId,
        long startTick64,
        long endTick64,
        long startOffset,
        byte[] payloadBytes,
        bool includeFooter)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filePath))!);
        using var stream = File.Create(filePath);
        var header = BuildBlockFileHeader(blockId, startTick64, endTick64, startOffset, payloadBytes.Length);
        stream.Write(header);
        stream.Write(payloadBytes);
        if (includeFooter)
        {
            var footer = BuildBlockFileFooter(blockId, payloadBytes);
            stream.Write(footer);
        }

        stream.Flush(true);
    }

    private static void WriteTruncatedPartialArtifact(
        string filePath,
        long blockId,
        long startTick64,
        long endTick64,
        long startOffset,
        byte[] payloadBytes)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filePath))!);
        using var stream = File.Create(filePath);
        var header = BuildBlockFileHeader(blockId, startTick64, endTick64, startOffset, payloadBytes.Length);
        stream.Write(header);
        var truncatedLength = Math.Max(1, payloadBytes.Length / 2);
        stream.Write(payloadBytes.AsSpan(0, truncatedLength));
        stream.Flush(true);
    }

    private static WindowsZeroCopyRecoveryClassification BuildRecoveryClassification(
        ProofState state,
        string persistenceJournalPath,
        string blockJournalPath)
    {
        var persistenceEntries = ReadJsonl<PersistenceJournalEntry>(persistenceJournalPath);
        var blockEntries = ReadJsonl<BlockJournalEntry>(blockJournalPath);
        var promotedFinalPaths = persistenceEntries
            .Where(entry => string.Equals(entry.EntryKind, "promoted-final", StringComparison.Ordinal)
                && !string.IsNullOrWhiteSpace(entry.RelativeFinalPath))
            .ToDictionary(entry => entry.RelativeFinalPath!, entry => entry, StringComparer.Ordinal);
        var blockPersistedPaths = blockEntries
            .Where(entry => string.Equals(entry.EntryKind, "block-persisted", StringComparison.Ordinal)
                && !string.IsNullOrWhiteSpace(entry.RelativeBlockPath))
            .ToDictionary(entry => entry.RelativeBlockPath!, entry => entry, StringComparer.Ordinal);
        var artifactFiles = Directory
            .GetFiles(state.ShortPacketBlockDirectory, "block-*", SearchOption.TopDirectoryOnly)
            .OrderBy(filePath => filePath, StringComparer.Ordinal)
            .ToArray();
        var artifacts = artifactFiles
            .Select(filePath =>
            {
                var relativePath = Path.GetRelativePath(state.OutputDirectory, filePath).Replace('\\', '/');
                var bytes = File.ReadAllBytes(filePath);
                var inspection = InspectBlockArtifact(bytes);
                var isPartial = relativePath.EndsWith(".partial", StringComparison.Ordinal);
                var promotedFinalObserved = promotedFinalPaths.ContainsKey(relativePath);
                var blockPersistedObserved = blockPersistedPaths.ContainsKey(relativePath);
                var classification = isPartial
                    ? "incomplete"
                    : promotedFinalObserved && blockPersistedObserved && inspection.CompletionMarkerValid
                        ? "complete"
                        : inspection.CompletionMarkerValid
                            ? "orphaned"
                            : "incomplete";
                return new WindowsZeroCopyRecoveryArtifactSummary
                {
                    RelativePath = relativePath,
                    FileKind = isPartial ? "partial" : "final",
                    BlockId = inspection.BlockId,
                    Classification = classification,
                    FileBytes = bytes.Length,
                    HeaderMagicValid = inspection.HeaderMagicValid,
                    FooterMagicValid = inspection.FooterMagicValid,
                    CompletionMarkerValid = inspection.CompletionMarkerValid,
                    PayloadCrc32C = inspection.PayloadCrc32C,
                    PayloadCrc32CValid = inspection.PayloadCrc32CValid,
                    JournalPromotedFinalObserved = promotedFinalObserved,
                    BlockPersistedObserved = blockPersistedObserved
                };
            })
            .ToArray();
        var missingCommittedArtifactPaths = promotedFinalPaths.Keys
            .Where(relativePath => artifacts.All(artifact => !string.Equals(artifact.RelativePath, relativePath, StringComparison.Ordinal)))
            .OrderBy(value => value, StringComparer.Ordinal)
            .ToArray();
        var authoritativeOutcome = missingCommittedArtifactPaths.Length == 0
            && artifacts.All(artifact => !string.IsNullOrWhiteSpace(artifact.Classification))
                ? "authoritative"
                : "non-authoritative";
        return new WindowsZeroCopyRecoveryClassification
        {
            SchemaVersion = RecoveryClassificationSchema,
            AttemptId = state.AttemptId,
            RecoveryFixtureMode = state.RecoveryFixtureMode,
            ArtifactDirectory = Path.GetRelativePath(state.OutputDirectory, state.ShortPacketBlockDirectory).Replace('\\', '/'),
            PersistenceJournalPath = Path.GetRelativePath(state.OutputDirectory, persistenceJournalPath).Replace('\\', '/'),
            BlockJournalPath = Path.GetRelativePath(state.OutputDirectory, blockJournalPath).Replace('\\', '/'),
            AuthoritativeOutcome = authoritativeOutcome,
            CompleteArtifactCount = artifacts.Count(artifact => string.Equals(artifact.Classification, "complete", StringComparison.Ordinal)),
            IncompleteArtifactCount = artifacts.Count(artifact => string.Equals(artifact.Classification, "incomplete", StringComparison.Ordinal)),
            OrphanedArtifactCount = artifacts.Count(artifact => string.Equals(artifact.Classification, "orphaned", StringComparison.Ordinal)),
            MissingCommittedArtifactPaths = missingCommittedArtifactPaths,
            Artifacts = artifacts
        };
    }

    private static long[] EventWindowResolvedBlockIds(ProofState state)
    {
        var resolved = state.EventWindows
            .SelectMany(window => window.ResolvedBlockIds)
            .Distinct()
            .OrderBy(id => id)
            .ToArray();
        return resolved.Length > 0 ? resolved : new[] { 0L, 1L };
    }

    private static WindowsZeroCopyDualPacketBridgeRuntime BuildDualPacketBridgeArtifacts(
        CliOptions options,
        SelfTestSurfaceMetadata metadata,
        SelfTestGroundTruthLedger ledger,
        long blockDurationTicks,
        string outputDirectory,
        long[] resolvedBlockIds)
    {
        var persistedBlockIds = resolvedBlockIds.Length > 0 ? resolvedBlockIds : new[] { 0L, 1L };
        var frames = BuildBridgeFrames(blockDurationTicks, persistedBlockIds, metadata.SurfaceId);
        var shortSpecs = BuildBridgeShortPacketSpecs(options.AttemptId, metadata.SurfaceId, frames);
        var longSpecs = BuildBridgeLongPacketSpecs(frames);
        var writer = new DualPacketStreamWriter();
        var shortPacketPath = Path.Combine(outputDirectory, "short.tdms");
        var longPacketPath = Path.Combine(outputDirectory, "long.tdms");
        var shortWrite = writer.WritePackets(shortPacketPath, DualPacketStreamId.ShortPacket, shortSpecs.ToArray());
        var longWrite = writer.WritePackets(longPacketPath, DualPacketStreamId.LongPacket, longSpecs.ToArray());
        var shortSourceBytes = File.ReadAllBytes(shortPacketPath);
        var longSourceBytes = File.ReadAllBytes(longPacketPath);
        var shortBuffers = BuildBridgePacketBuffers(shortSpecs, shortWrite, shortSourceBytes);
        var longBuffers = BuildBridgePacketBuffers(longSpecs, longWrite, longSourceBytes);

        using var shortRing = WindowsPlaceholderMappedRing.Create(options.ConfiguredCapacityBytes);
        using var longRing = WindowsPlaceholderMappedRing.Create(options.ConfiguredCapacityBytes);
        var bridgeRoot = Path.Combine(outputDirectory, "dual-packet-bridge");
        var shortStreamResult = PersistBridgeStreamBlocks(
            "short-packet",
            bridgeRoot,
            shortRing,
            shortBuffers,
            shortSourceBytes,
            blockDurationTicks,
            persistedBlockIds);
        var longStreamResult = PersistBridgeStreamBlocks(
            "long-packet",
            bridgeRoot,
            longRing,
            longBuffers,
            longSourceBytes,
            blockDurationTicks,
            persistedBlockIds);

        var reader = new DualPacketStreamReader();
        var shortRead = reader.ReadPackets(shortPacketPath);
        var longRead = reader.ReadPackets(longPacketPath);
        var runId = $"{options.AttemptId}-windows-zero-copy-bridge";
        var timingAuthorityId = "mprr-windows-zero-copy-bridge-block-clock";
        var triggerSessionId = $"{runId}-current-plus-next";

        var manifest = BuildBridgeManifest(runId, options.AttemptId, timingAuthorityId, triggerSessionId, shortRead, longRead);
        var manifestPath = Path.Combine(outputDirectory, "dual-packet-manifest.json");
        WriteJson(manifestPath, manifest);

        var correlationReceipt = BuildBridgeCorrelationReceipt(
            runId,
            options.AttemptId,
            timingAuthorityId,
            triggerSessionId,
            shortRead,
            longRead,
            frames);
        var correlationReceiptPath = Path.Combine(outputDirectory, "dual-packet-correlation-receipt.json");
        WriteJson(correlationReceiptPath, correlationReceipt);

        var analysisSummary = BuildBridgeShortPacketAnalysisSummary(shortRead, frames);
        var analysisSummaryPath = Path.Combine(outputDirectory, "short-packet-analysis-summary.json");
        WriteJson(analysisSummaryPath, analysisSummary);

        var sharedBlockDescriptors = persistedBlockIds
            .Select(blockId =>
            {
                var shortBlock = shortStreamResult.BlockSummaries.FirstOrDefault(entry => entry.BlockId == blockId);
                var longBlock = longStreamResult.BlockSummaries.FirstOrDefault(entry => entry.BlockId == blockId);
                return new WindowsZeroCopyDualPacketSharedBlockDescriptor
                {
                    BlockId = blockId,
                    StartTick64 = blockId * blockDurationTicks,
                    EndTick64 = (blockId + 1) * blockDurationTicks,
                    ShortPacketRelativeBlockPath = shortBlock?.RelativeBlockPath,
                    LongPacketRelativeBlockPath = longBlock?.RelativeBlockPath,
                    ShortPacketPayloadBytes = shortBlock?.PayloadBytes ?? 0,
                    LongPacketPayloadBytes = longBlock?.PayloadBytes ?? 0,
                    PersistedAcrossBothStreams = shortBlock is not null && longBlock is not null
                };
            })
            .ToArray();

        var authoritativeOutcome =
            shortRing.VerifyAliasing()
            && longRing.VerifyAliasing()
            && shortRead.Packets.Length > 0
            && longRead.Packets.Length == frames.Length
            && sharedBlockDescriptors.Length == persistedBlockIds.Length
            && sharedBlockDescriptors.All(entry => entry.PersistedAcrossBothStreams)
            && correlationReceipt.FrameCorrelations.All(entry => string.Equals(entry.CorrelationOutcome, "authoritative", StringComparison.Ordinal))
                ? "authoritative"
                : "non-authoritative";

        var receipt = new WindowsZeroCopyDualPacketBridgeReceipt
        {
            SchemaVersion = "mprr-windows-zero-copy-dual-packet-bridge-v1",
            AttemptId = options.AttemptId,
            RunId = runId,
            OutputDirectory = outputDirectory,
            SharedBlockClock = true,
            AuthoritativeOutcome = authoritativeOutcome,
            PacketSchemaId = DualPacketTransportSchema.Current.ToString(),
            ShortPacketPath = Path.GetRelativePath(outputDirectory, shortPacketPath).Replace('\\', '/'),
            LongPacketPath = Path.GetRelativePath(outputDirectory, longPacketPath).Replace('\\', '/'),
            ManifestPath = Path.GetRelativePath(outputDirectory, manifestPath).Replace('\\', '/'),
            CorrelationReceiptPath = Path.GetRelativePath(outputDirectory, correlationReceiptPath).Replace('\\', '/'),
            ShortPacketAnalysisSummaryPath = Path.GetRelativePath(outputDirectory, analysisSummaryPath).Replace('\\', '/'),
            SharedBlockDescriptors = sharedBlockDescriptors,
            ShortStreamSummary = BuildBridgeStreamSummary(shortRead, shortStreamResult),
            LongStreamSummary = BuildBridgeStreamSummary(longRead, longStreamResult)
        };
        var receiptPath = Path.Combine(outputDirectory, "dual-packet-bridge-receipt.json");
        var finalizedReceipt = receipt with
        {
            BridgeReceiptPath = Path.GetRelativePath(outputDirectory, receiptPath).Replace('\\', '/')
        };
        WriteJson(receiptPath, finalizedReceipt);
        return new WindowsZeroCopyDualPacketBridgeRuntime
        {
            Receipt = finalizedReceipt,
            Manifest = manifest,
            CorrelationReceipt = correlationReceipt,
            AnalysisSummary = analysisSummary,
            Frames = frames
        };
    }

    private static BridgeFrame[] BuildBridgeFrames(long blockDurationTicks, long[] resolvedBlockIds, string surfaceId)
    {
        var uniqueBlockIds = resolvedBlockIds.Distinct().OrderBy(id => id).Take(2).ToArray();
        if (uniqueBlockIds.Length < 2)
        {
            uniqueBlockIds = new[] { 0L, 1L };
        }

        var frames = new List<BridgeFrame>(4);
        ulong frameId = 1;
        ulong payloadDescriptorId = 5_000;
        foreach (var blockId in uniqueBlockIds)
        {
            var baseTick = checked((ulong)(blockId * blockDurationTicks));
            var offsetA = checked((ulong)Math.Max(1L, blockDurationTicks / 4));
            var offsetB = checked((ulong)Math.Max(2L, blockDurationTicks / 2));
            frames.Add(new BridgeFrame
            {
                BlockId = blockId,
                FrameId = frameId++,
                PayloadDescriptorId = payloadDescriptorId++,
                TimingTicks64 = baseTick + offsetA,
                AnnotationText = $"{surfaceId}-block-{blockId}-frame-a",
                EventCode = 0,
                FramePayload = BuildBridgeFramePayload(surfaceId, blockId, "frame-a")
            });
            frames.Add(new BridgeFrame
            {
                BlockId = blockId,
                FrameId = frameId++,
                PayloadDescriptorId = payloadDescriptorId++,
                TimingTicks64 = baseTick + offsetB,
                AnnotationText = $"{surfaceId}-block-{blockId}-frame-b",
                TriggerText = $"bridge-trigger-block-{blockId}",
                TriggerKeyCode = 112 + checked((int)blockId),
                CursorX = checked(200 + ((int)blockId * 40)),
                CursorY = checked(160 + ((int)blockId * 20)),
                IncludeClick = true,
                EventCode = 1 + checked((uint)blockId),
                FramePayload = BuildBridgeFramePayload(surfaceId, blockId, "frame-b")
            });
        }

        return frames.ToArray();
    }

    private static byte[] BuildBridgeFramePayload(string surfaceId, long blockId, string suffix)
    {
        var text = $"{surfaceId}|block={blockId}|{suffix}";
        return Encoding.UTF8.GetBytes(text.PadRight(256, '#'));
    }

    private static BridgePacketBuffer[] BuildBridgePacketBuffers(
        IReadOnlyList<DualPacketSpec> specs,
        DualPacketStreamWriteResult writeResult,
        byte[] sourceBytes)
        => specs.Select((spec, index) =>
        {
            var packetRecord = writeResult.Packets[index];
            var packetStart = checked((int)packetRecord.PacketByteOffset);
            var packetLength = checked((int)packetRecord.PacketSpanBytes);
            return new BridgePacketBuffer
            {
                StreamId = spec.StreamId,
                PacketKind = spec.PacketKind,
                WriterLocalSequence = spec.WriterLocalSequence,
                TimingTicks64 = spec.TimingTicks64,
                FrameId = spec.FrameId,
                PayloadDescriptorId = spec.PayloadDescriptorId,
                PacketBytes = sourceBytes.AsSpan(packetStart, packetLength).ToArray()
            };
        }).ToArray();

    private static IReadOnlyList<DualPacketSpec> BuildBridgeShortPacketSpecs(
        string attemptId,
        string surfaceId,
        IReadOnlyList<BridgeFrame> frames)
    {
        var packets = new List<DualPacketSpec>();
        ulong sequence = 1;
        uint recordId = 1;
        packets.Add(new DualPacketSpec
        {
            StreamId = DualPacketStreamId.ShortPacket,
            PacketKind = DualPacketKind.GovernedTrigger,
            Flags = DualPacketFlags.FrameBound,
            WriterLocalSequence = sequence++,
            TimingTicks64 = 0,
            FrameId = 0,
            PayloadDescriptorId = 0,
            Payload = DualPacketPayloadCodec.EncodeTextPayload(recordId++, 900, 0, $"{attemptId}-bridge-start")
        });

        foreach (var frame in frames)
        {
            packets.Add(new DualPacketSpec
            {
                StreamId = DualPacketStreamId.ShortPacket,
                PacketKind = DualPacketKind.FrameStart,
                Flags = DualPacketFlags.FrameBound | DualPacketFlags.GovernedPayloadReference,
                WriterLocalSequence = sequence++,
                TimingTicks64 = frame.TimingTicks64,
                FrameId = frame.FrameId,
                PayloadDescriptorId = frame.PayloadDescriptorId,
                Payload = DualPacketPayloadCodec.EncodeFrameStartPayload(160, 90, 0x52474241, 4)
            });
            packets.Add(new DualPacketSpec
            {
                StreamId = DualPacketStreamId.ShortPacket,
                PacketKind = DualPacketKind.OperatorAnnotation,
                Flags = DualPacketFlags.FrameBound,
                WriterLocalSequence = sequence++,
                TimingTicks64 = frame.TimingTicks64 + 1,
                FrameId = frame.FrameId,
                PayloadDescriptorId = frame.PayloadDescriptorId,
                Payload = DualPacketPayloadCodec.EncodeTextPayload(
                    recordId++,
                    901,
                    frame.FrameId,
                    frame.AnnotationText)
            });
            if (frame.IncludeClick)
            {
                packets.Add(new DualPacketSpec
                {
                    StreamId = DualPacketStreamId.ShortPacket,
                    PacketKind = DualPacketKind.CursorSample,
                    Flags = DualPacketFlags.FrameBound,
                    WriterLocalSequence = sequence++,
                    TimingTicks64 = frame.TimingTicks64 + 2,
                    FrameId = frame.FrameId,
                    PayloadDescriptorId = frame.PayloadDescriptorId,
                    Payload = TransportPayloadCodec.EncodeCursorSamplePayload(
                        frame.CursorX,
                        frame.CursorY,
                        frame.CursorX,
                        frame.CursorY,
                        1)
                });
                packets.Add(new DualPacketSpec
                {
                    StreamId = DualPacketStreamId.ShortPacket,
                    PacketKind = DualPacketKind.Click,
                    Flags = DualPacketFlags.FrameBound,
                    WriterLocalSequence = sequence++,
                    TimingTicks64 = frame.TimingTicks64 + 3,
                    FrameId = frame.FrameId,
                    PayloadDescriptorId = frame.PayloadDescriptorId,
                    Payload = TransportPayloadCodec.EncodeClickPayload(
                        frame.CursorX,
                        frame.CursorY,
                        frame.CursorX,
                        frame.CursorY,
                        1,
                        1,
                        0,
                        1)
                });
            }

            if (frame.TriggerText is not null)
            {
                packets.Add(new DualPacketSpec
                {
                    StreamId = DualPacketStreamId.ShortPacket,
                    PacketKind = DualPacketKind.Keyboard,
                    Flags = DualPacketFlags.FrameBound,
                    WriterLocalSequence = sequence++,
                    TimingTicks64 = frame.TimingTicks64 + 4,
                    FrameId = frame.FrameId,
                    PayloadDescriptorId = frame.PayloadDescriptorId,
                    Payload = TransportPayloadCodec.EncodeKeyboardPayload(
                        1,
                        1,
                        0,
                        (uint)frame.TriggerKeyCode,
                        0)
                });
                packets.Add(new DualPacketSpec
                {
                    StreamId = DualPacketStreamId.ShortPacket,
                    PacketKind = DualPacketKind.UngovernedTrigger,
                    Flags = DualPacketFlags.FrameBound,
                    WriterLocalSequence = sequence++,
                    TimingTicks64 = frame.TimingTicks64 + 5,
                    FrameId = frame.FrameId,
                    PayloadDescriptorId = frame.PayloadDescriptorId,
                    Payload = DualPacketPayloadCodec.EncodeTextPayload(
                        recordId++,
                        902,
                        frame.FrameId,
                        frame.TriggerText)
                });
            }

            packets.Add(new DualPacketSpec
            {
                StreamId = DualPacketStreamId.ShortPacket,
                PacketKind = DualPacketKind.FrameEnd,
                Flags = DualPacketFlags.FrameBound,
                WriterLocalSequence = sequence++,
                TimingTicks64 = frame.TimingTicks64 + 6,
                FrameId = frame.FrameId,
                PayloadDescriptorId = frame.PayloadDescriptorId,
                Payload = DualPacketPayloadCodec.EncodeFrameEndPayload(
                    frame.IncludeClick ? 3u : 2u,
                    1,
                    frame.TriggerText is null ? (ushort)0 : (ushort)1,
                    checked((uint)(frame.TimingTicks64 / 10_000UL)),
                    frame.EventCode)
            });
        }

        var finalTick = frames[^1].TimingTicks64 + 8;
        packets.Add(new DualPacketSpec
        {
            StreamId = DualPacketStreamId.ShortPacket,
            PacketKind = DualPacketKind.GovernedTrigger,
            Flags = DualPacketFlags.FrameBound,
            WriterLocalSequence = sequence++,
            TimingTicks64 = finalTick,
            FrameId = 0,
            PayloadDescriptorId = 0,
            Payload = DualPacketPayloadCodec.EncodeTextPayload(recordId++, 903, 0, $"{surfaceId}-bridge-stop")
        });

        return packets;
    }

    private static IReadOnlyList<DualPacketSpec> BuildBridgeLongPacketSpecs(IReadOnlyList<BridgeFrame> frames)
        => frames.Select((frame, index) => new DualPacketSpec
        {
            StreamId = DualPacketStreamId.LongPacket,
            PacketKind = DualPacketKind.FramePayload,
            Flags = DualPacketFlags.FrameBound | DualPacketFlags.GovernedPayloadReference,
            WriterLocalSequence = checked((ulong)(index + 1)),
            TimingTicks64 = frame.TimingTicks64 + 2,
            FrameId = frame.FrameId,
            PayloadDescriptorId = frame.PayloadDescriptorId,
            Payload = frame.FramePayload
        }).ToArray();

    private static BridgeStreamPersistResult PersistBridgeStreamBlocks(
        string streamId,
        string bridgeRoot,
        WindowsPlaceholderMappedRing ring,
        BridgePacketBuffer[] packetBuffers,
        byte[] sourceBytes,
        long blockDurationTicks,
        long[] persistedBlockIds)
    {
        var blockDirectory = Path.Combine(bridgeRoot, streamId, "blocks");
        var spans = new Dictionary<long, BridgeBlockRuntime>();
        foreach (var packet in packetBuffers)
        {
            var write = ring.Write(packet.PacketBytes);
            var blockId = checked((long)(packet.TimingTicks64 / (ulong)blockDurationTicks));
            if (!spans.TryGetValue(blockId, out var runtime))
            {
                runtime = new BridgeBlockRuntime
                {
                    BlockId = blockId,
                    StartTick64 = blockId * blockDurationTicks,
                    EndTick64 = (blockId + 1) * blockDurationTicks,
                    StartOffset = write.AbsoluteStartOffset,
                    EndOffset = write.AbsoluteEndOffset
                };
                spans.Add(blockId, runtime);
            }
            else
            {
                runtime.EndOffset = write.AbsoluteEndOffset;
            }

            runtime.FrameIds.Add(packet.FrameId);
        }

        var blockSummaries = new List<BridgeStreamBlockSummary>();
        foreach (var blockId in persistedBlockIds.OrderBy(id => id))
        {
            if (!spans.TryGetValue(blockId, out var runtime))
            {
                continue;
            }

            var payloadLength = checked((int)(runtime.EndOffset - runtime.StartOffset));
            var payloadBytes = ring.CopyAbsoluteRange(runtime.StartOffset, payloadLength);
            var expectedBytes = sourceBytes.AsSpan(checked((int)runtime.StartOffset), payloadLength).ToArray();
            var payloadVerified = payloadBytes.AsSpan().SequenceEqual(expectedBytes);
            var suffix = string.Equals(streamId, "short-packet", StringComparison.Ordinal) ? "short" : "long";
            var fileName = $"block-{runtime.BlockId:D6}-{runtime.StartTick64:D20}-{suffix}.bin";
            var finalPath = Path.Combine(blockDirectory, fileName);
            var partialPath = Path.Combine(blockDirectory, $"{fileName}.partial");
            WriteBlockArtifact(partialPath, runtime.BlockId, runtime.StartTick64, runtime.EndTick64, runtime.StartOffset, payloadBytes, true);
            if (File.Exists(finalPath))
            {
                File.Delete(finalPath);
            }

            File.Move(partialPath, finalPath);
            blockSummaries.Add(new BridgeStreamBlockSummary
            {
                BlockId = runtime.BlockId,
                RelativeBlockPath = Path.GetRelativePath(Path.GetDirectoryName(bridgeRoot)!, finalPath).Replace('\\', '/'),
                PayloadBytes = payloadBytes.Length,
                PayloadVerifiedAgainstSource = payloadVerified,
                StartTick64 = runtime.StartTick64,
                EndTick64 = runtime.EndTick64
            });
            ring.AdvanceTail(runtime.EndOffset);
        }

        return new BridgeStreamPersistResult
        {
            BlockSummaries = blockSummaries.ToArray()
        };
    }

    private static WindowsZeroCopyDualPacketStreamSummary BuildBridgeStreamSummary(
        DualPacketStreamReadResult readResult,
        BridgeStreamPersistResult persistResult)
        => new()
        {
            StreamId = DualPacketNames.GetStreamName(readResult.StreamId),
            RelativePath = readResult.StreamId == DualPacketStreamId.ShortPacket ? "short.tdms" : "long.tdms",
            PacketCount = readResult.Packets.Length,
            FirstWriterLocalSequence = readResult.Packets[0].WriterLocalSequence,
            LastWriterLocalSequence = readResult.Packets[^1].WriterLocalSequence,
            FirstTimingTicks64 = readResult.Packets[0].TimingTicks64,
            LastTimingTicks64 = readResult.Packets[^1].TimingTicks64,
            PacketKindsRetained = readResult.Packets
                .Select(entry => DualPacketNames.GetPacketKindName(entry.PacketKind))
                .Distinct(StringComparer.Ordinal)
                .ToArray(),
            BlockArtifactPaths = persistResult.BlockSummaries.Select(entry => entry.RelativeBlockPath).ToArray()
        };

    private static WindowsZeroCopyDualPacketManifest BuildBridgeManifest(
        string runId,
        string attemptId,
        string timingAuthorityId,
        string triggerSessionId,
        DualPacketStreamReadResult shortRead,
        DualPacketStreamReadResult longRead)
        => new()
        {
            SchemaVersion = "mprr-dual-packet-manifest-v1",
            RunId = runId,
            AttemptId = attemptId,
            TransportSchemaId = "mprr-windows-zero-copy-dual-packet-bridge-v1",
            PacketSchemaId = DualPacketTransportSchema.Current.ToString(),
            TimingAuthorityId = timingAuthorityId,
            TriggerSessionId = triggerSessionId,
            PrimaryAnalysisSurface = "short-packet",
            StreamArtifacts = new[]
            {
                BuildBridgeManifestArtifact(shortRead, "short.tdms", "primary-analysis-surface"),
                BuildBridgeManifestArtifact(longRead, "long.tdms", "payload-surface")
            }
        };

    private static WindowsZeroCopyDualPacketStreamArtifact BuildBridgeManifestArtifact(
        DualPacketStreamReadResult readResult,
        string relativePath,
        string role)
        => new()
        {
            StreamId = DualPacketNames.GetStreamName(readResult.StreamId),
            RelativePath = relativePath,
            Role = role,
            PacketSchemaId = readResult.SchemaVersion.ToString(),
            WireClass = DualPacketNames.GetStreamName(readResult.StreamId),
            AuthoritativeOutcome = "authoritative",
            PacketCount = readResult.Packets.Length,
            FirstWriterLocalSequence = readResult.Packets[0].WriterLocalSequence,
            LastWriterLocalSequence = readResult.Packets[^1].WriterLocalSequence,
            FirstTimingTicks64 = readResult.Packets[0].TimingTicks64,
            LastTimingTicks64 = readResult.Packets[^1].TimingTicks64,
            PacketKindsRetained = readResult.Packets
                .Select(entry => DualPacketNames.GetPacketKindName(entry.PacketKind))
                .Distinct(StringComparer.Ordinal)
                .ToArray(),
            FrameRangeStart = readResult.Packets
                .Where(entry => entry.FrameId != 0)
                .Select(entry => entry.FrameId)
                .DefaultIfEmpty(0UL)
                .Min(),
            FrameRangeEnd = readResult.Packets
                .Where(entry => entry.FrameId != 0)
                .Select(entry => entry.FrameId)
                .DefaultIfEmpty(0UL)
                .Max()
        };

    private static WindowsZeroCopyDualPacketCorrelationReceipt BuildBridgeCorrelationReceipt(
        string runId,
        string attemptId,
        string timingAuthorityId,
        string triggerSessionId,
        DualPacketStreamReadResult shortRead,
        DualPacketStreamReadResult longRead,
        IReadOnlyList<BridgeFrame> frames)
    {
        var shortStart = shortRead.Packets.First().TimingTicks64;
        var longStart = longRead.Packets.First().TimingTicks64;
        return new WindowsZeroCopyDualPacketCorrelationReceipt
        {
            SchemaVersion = "mprr-dual-packet-correlation-receipt-v1",
            RunId = runId,
            AttemptId = attemptId,
            TimingAuthorityId = timingAuthorityId,
            TriggerSessionId = triggerSessionId,
            TriggerIssuedTick = 0,
            ShortWriterAcknowledgedTick = shortStart,
            LongWriterAcknowledgedTick = longStart,
            ShortWriterStartObservedTick = shortStart,
            LongWriterStartObservedTick = longStart,
            StartSkewTicks = (long)longStart - (long)shortStart,
            FrameCorrelations = frames.Select(frame =>
            {
                var shortFrameStart = shortRead.Packets.First(entry => entry.PacketKind == DualPacketKind.FrameStart && entry.FrameId == frame.FrameId);
                var shortFrameEnd = shortRead.Packets.First(entry => entry.PacketKind == DualPacketKind.FrameEnd && entry.FrameId == frame.FrameId);
                var longPayloads = longRead.Packets.Where(entry => entry.FrameId == frame.FrameId).ToArray();
                return new WindowsZeroCopyDualPacketFrameCorrelation
                {
                    FrameId = frame.FrameId,
                    PayloadDescriptorId = frame.PayloadDescriptorId,
                    ShortFrameStartPacketSequence = shortFrameStart.WriterLocalSequence,
                    LongPayloadPacketSequences = longPayloads.Select(entry => entry.WriterLocalSequence).ToArray(),
                    ShortFrameEndPacketSequence = shortFrameEnd.WriterLocalSequence,
                    CorrelationOutcome = longPayloads.Length > 0 ? "authoritative" : "failed",
                    DriftClass = longPayloads.Length > 0 ? "none" : "missing-long-payload"
                };
            }).ToArray()
        };
    }

    private static WindowsZeroCopyDualPacketAnalysisSummary BuildBridgeShortPacketAnalysisSummary(
        DualPacketStreamReadResult shortRead,
        IReadOnlyList<BridgeFrame> frames)
        => new()
        {
            SchemaVersion = "mprr-dual-packet-short-analysis-summary-v1",
            AnalysisSource = "short-packet",
            PacketCount = shortRead.Packets.Length,
            FrameCount = frames.Count,
            CountsByPacketKind = shortRead.Packets
                .GroupBy(entry => DualPacketNames.GetPacketKindName(entry.PacketKind), StringComparer.Ordinal)
                .OrderBy(group => group.Key, StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal),
            Timeline = shortRead.Packets.Select(entry => new WindowsZeroCopyDualPacketTimelineEntry
            {
                WriterLocalSequence = entry.WriterLocalSequence,
                PacketKind = DualPacketNames.GetPacketKindName(entry.PacketKind),
                FrameId = entry.FrameId,
                TimingTicks64 = entry.TimingTicks64,
                PayloadDescriptorId = entry.PayloadDescriptorId,
                Text = entry.PacketKind is DualPacketKind.OperatorAnnotation or DualPacketKind.UngovernedTrigger or DualPacketKind.GovernedTrigger
                    ? DualPacketPayloadCodec.DecodeTextPayload(entry.Payload).Text
                    : null
            }).ToArray()
        };

    private static T[] ReadJsonl<T>(string filePath)
        => File.ReadLines(filePath)
            .Where(line => !string.IsNullOrWhiteSpace(line))
            .Select(line => JsonSerializer.Deserialize<T>(line, JsonOptions.Default)
                ?? throw new InvalidOperationException($"Failed to deserialize {typeof(T).Name} from {filePath}."))
            .ToArray();

    private static BlockArtifactInspection InspectBlockArtifact(byte[] bytes)
    {
        var inspection = new BlockArtifactInspection
        {
            HeaderMagicValid = bytes.Length >= BlockFileHeaderByteLength
                && Encoding.ASCII.GetString(bytes.AsSpan(0, 8)) == BlockFileMagic
        };
        if (inspection.HeaderMagicValid)
        {
            inspection.BlockId = BinaryPrimitives.ReadInt64LittleEndian(bytes.AsSpan(8, 8));
        }

        if (bytes.Length >= BlockFileFooterByteLength)
        {
            var footerOffset = bytes.Length - BlockFileFooterByteLength;
            inspection.FooterMagicValid = Encoding.ASCII.GetString(bytes.AsSpan(footerOffset, 8)) == BlockFooterMagic;
            if (inspection.FooterMagicValid && bytes.Length >= BlockFileHeaderByteLength + BlockFileFooterByteLength)
            {
                inspection.PayloadCrc32C = BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(footerOffset + 8, 4));
                var declaredPayloadLength = checked((int)BinaryPrimitives.ReadInt64LittleEndian(bytes.AsSpan(footerOffset + 12, 8)));
                if (declaredPayloadLength >= 0 && BlockFileHeaderByteLength + declaredPayloadLength + BlockFileFooterByteLength <= bytes.Length)
                {
                    var payloadSpan = bytes.AsSpan(BlockFileHeaderByteLength, declaredPayloadLength);
                    inspection.PayloadCrc32CValid = Crc32CProof.Compute(payloadSpan) == inspection.PayloadCrc32C;
                    inspection.CompletionMarkerValid = inspection.PayloadCrc32CValid;
                }
            }
        }

        return inspection;
    }

    private static PacketHarnessInputBundle StageHarnessInputs(string manifestPath, string harnessInputDirectory)
    {
        Directory.CreateDirectory(harnessInputDirectory);
        var bundle = PacketHarnessInputBundle.Load(manifestPath);
        var stagedManifestPath = Path.Combine(harnessInputDirectory, Path.GetFileName(bundle.ManifestPath));
        var stagedSchedulePath = Path.Combine(harnessInputDirectory, Path.GetFileName(bundle.SchedulePath));
        var stagedSourceShortPath = Path.Combine(harnessInputDirectory, Path.GetFileName(bundle.SourceShortPath));
        var stagedSourceLongPath = Path.Combine(harnessInputDirectory, Path.GetFileName(bundle.SourceLongPath));
        File.Copy(bundle.ManifestPath, stagedManifestPath, overwrite: true);
        File.Copy(bundle.SchedulePath, stagedSchedulePath, overwrite: true);
        File.Copy(bundle.SourceShortPath, stagedSourceShortPath, overwrite: true);
        File.Copy(bundle.SourceLongPath, stagedSourceLongPath, overwrite: true);
        return PacketHarnessInputBundle.Load(stagedManifestPath);
    }

    private static SyntheticShortPacket[] BuildHarnessShortPackets(
        DualPacketStreamReadResult readResult,
        byte[] sourceShortPacketBytes)
        => readResult.Packets
            .Select(
                (packetRecord, index) =>
                {
                    var packetStart = checked((int)packetRecord.PacketByteOffset);
                    var packetLength = checked((int)packetRecord.PacketSpanBytes);
                    return new SyntheticShortPacket
                    {
                        PacketIndex = index,
                        LogicalTick64 = packetRecord.TimingTicks64,
                        Spec = new DualPacketSpec
                        {
                            StreamId = packetRecord.StreamId,
                            PacketKind = packetRecord.PacketKind,
                            Flags = packetRecord.Flags,
                            WriterLocalSequence = packetRecord.WriterLocalSequence,
                            TimingTicks64 = packetRecord.TimingTicks64,
                            FrameId = packetRecord.FrameId,
                            PayloadDescriptorId = packetRecord.PayloadDescriptorId,
                            Payload = packetRecord.Payload
                        },
                        PacketBytes = sourceShortPacketBytes.AsSpan(packetStart, packetLength).ToArray()
                    };
                })
            .ToArray();

    private static LongPacketBlockRuntime[] BuildHarnessLongPacketBlocks(
        DualPacketStreamReadResult readResult,
        long blockDurationTicks)
        => readResult.Packets
            .Where(packetRecord => packetRecord.StreamId == DualPacketStreamId.LongPacket)
            .GroupBy(packetRecord => checked((long)(packetRecord.TimingTicks64 / (ulong)blockDurationTicks)))
            .OrderBy(group => group.Key)
            .Select(group =>
            {
                var firstOffset = checked((int)group.Min(packetRecord => packetRecord.PacketByteOffset));
                var finalOffset = checked((int)group.Max(packetRecord => packetRecord.PacketByteOffset + packetRecord.PacketSpanBytes));
                return new LongPacketBlockRuntime(
                    group.Key,
                    checked(group.Key * blockDurationTicks),
                    checked((group.Key + 1) * blockDurationTicks),
                    firstOffset,
                    finalOffset);
            })
            .ToArray();

    private static int EstimateAveragePacketSpacingMilliseconds(IReadOnlyList<SyntheticShortPacket> packetBuffers)
    {
        if (packetBuffers.Count < 2)
        {
            return 0;
        }

        var deltas = packetBuffers
            .Zip(packetBuffers.Skip(1), (left, right) => checked((long)right.LogicalTick64 - (long)left.LogicalTick64))
            .Where(delta => delta > 0)
            .ToArray();
        if (deltas.Length == 0)
        {
            return 0;
        }

        var averageTicks = deltas.Average(static delta => delta);
        return checked((int)Math.Round(averageTicks * 1000.0 / Stopwatch.Frequency));
    }

    private static long ConvertMillisecondsToTicks(int milliseconds)
        => checked((long)Math.Round(milliseconds * (double)Stopwatch.Frequency / 1000.0));

    private static long ComputeRequiredThreeBlockCapacityBytes(
        IReadOnlyList<SyntheticShortPacket> packetBuffers,
        long blockDurationTicks)
    {
        var bytesByBlockId = packetBuffers
            .GroupBy(packet => checked((long)(packet.LogicalTick64 / (ulong)blockDurationTicks)))
            .ToDictionary(group => group.Key, group => (long)group.Sum(packet => packet.PacketBytes.Length));
        if (bytesByBlockId.Count == 0)
        {
            return 0;
        }

        var minimumBlockId = bytesByBlockId.Keys.Min();
        var maximumBlockId = bytesByBlockId.Keys.Max();
        long maximumThreeBlockWindowBytes = 0;
        for (var windowStart = minimumBlockId; windowStart <= maximumBlockId; windowStart += 1)
        {
            long windowBytes = 0;
            for (var offset = 0; offset < 3; offset += 1)
            {
                if (bytesByBlockId.TryGetValue(windowStart + offset, out var blockBytes))
                {
                    windowBytes += blockBytes;
                }
            }

            if (windowBytes > maximumThreeBlockWindowBytes)
            {
                maximumThreeBlockWindowBytes = windowBytes;
            }
        }

        return checked((long)Math.Ceiling(maximumThreeBlockWindowBytes * 1.10));
    }

    private static void WriteJson<T>(string filePath, T value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filePath))!);
        File.WriteAllText(filePath, JsonSerializer.Serialize(value, JsonOptions.Default), new UTF8Encoding(false));
    }

    private static void WriteJsonLines<T>(string filePath, IEnumerable<T> entries)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filePath))!);
        var lines = entries.Select(entry => JsonSerializer.Serialize(entry, JsonOptions.Compact));
        File.WriteAllText(filePath, string.Join('\n', lines) + '\n', new UTF8Encoding(false));
    }
}

internal sealed class ProofState
{
    private const string SyntheticEventWindowId = "synthetic-event-window-001";
    private const string SyntheticEventSource = "synthetic-proof";

    public ProofState(
        string attemptId,
        string outputDirectory,
        long blockDurationTicks,
        byte[] sourceShortPacketBytes,
        byte[] sourceLongPacketBytes,
        string shortPacketBlockDirectory,
        string longPacketLiveBlockDirectory,
        JsonlJournalWriter blockJournal,
        JsonlJournalWriter eventWindowJournal,
        JsonlJournalWriter persistenceJournal,
        JsonlJournalWriter pressureJournal,
        ProofScenarioDefinition scenario,
        int persistenceDelayMilliseconds,
        int persistenceHoldUntilActiveBlockId,
        bool pressureHarnessEnabled,
        bool liveLongPacketPressureEnabled,
        int longPacketPersistenceBytesPerSecond,
        IEnumerable<LongPacketBlockRuntime> longPacketBlocks,
        string recoveryFixtureMode = RecoveryFixtureModes.None)
    {
        AttemptId = attemptId;
        OutputDirectory = outputDirectory;
        BlockDurationTicks = blockDurationTicks;
        SourceShortPacketBytes = sourceShortPacketBytes;
        SourceLongPacketBytes = sourceLongPacketBytes;
        ShortPacketBlockDirectory = shortPacketBlockDirectory;
        LongPacketLiveBlockDirectory = longPacketLiveBlockDirectory;
        BlockJournal = blockJournal;
        EventWindowJournal = eventWindowJournal;
        PersistenceJournal = persistenceJournal;
        PressureJournal = pressureJournal;
        Scenario = scenario;
        PersistenceDelayMilliseconds = persistenceDelayMilliseconds;
        PersistenceHoldUntilActiveBlockId = persistenceHoldUntilActiveBlockId;
        PressureHarnessEnabled = pressureHarnessEnabled;
        LiveLongPacketPressureEnabled = liveLongPacketPressureEnabled;
        LongPacketPersistenceBytesPerSecond = longPacketPersistenceBytesPerSecond;
        RecoveryFixtureMode = recoveryFixtureMode;
        LongPacketBlocks.AddRange(longPacketBlocks);
        _longPacketBlocksById = LongPacketBlocks.ToDictionary(block => block.BlockId, block => block);
    }

    public object SyncRoot { get; } = new();
    public string AttemptId { get; }
    public string OutputDirectory { get; }
    public long BlockDurationTicks { get; }
    public byte[] SourceShortPacketBytes { get; }
    public byte[] SourceLongPacketBytes { get; }
    public string ShortPacketBlockDirectory { get; }
    public string LongPacketLiveBlockDirectory { get; }
    public JsonlJournalWriter BlockJournal { get; }
    public JsonlJournalWriter EventWindowJournal { get; }
    public JsonlJournalWriter PersistenceJournal { get; }
    public JsonlJournalWriter PressureJournal { get; }
    public ProofScenarioDefinition Scenario { get; }
    public int PersistenceDelayMilliseconds { get; }
    public int PersistenceHoldUntilActiveBlockId { get; }
    public bool PressureHarnessEnabled { get; }
    public bool LiveLongPacketPressureEnabled { get; }
    public int LongPacketPersistenceBytesPerSecond { get; }
    public string RecoveryFixtureMode { get; }
    public List<LogicalBlockRuntime> Blocks { get; } = new();
    public List<LongPacketBlockRuntime> LongPacketBlocks { get; } = new();
    public List<EventWindowRuntime> EventWindows { get; } = new();
    public bool WrapObserved { get; private set; }
    public bool ProducerCompleted { get; private set; }
    public bool SteadyStateReached { get; private set; }
    public long? SteadyStateReachedAtBlockId { get; private set; }
    public bool BoundaryTriggerPlacementObserved { get; private set; }
    public long? TriggerBlockId { get; private set; }
    public ulong? TriggerTick64 { get; private set; }
    public long? TriggerTicksIntoBlock { get; private set; }
    public long? TriggerTicksUntilBoundary { get; private set; }
    public int LiveBlockHighWatermark { get; private set; }
    public int RolloverCount { get; private set; }
    public List<long> ReclaimEligibleBlockIds { get; } = new();
    public List<long> ReclaimedBlockIds { get; } = new();
    public bool ReclaimPressureObserved { get; private set; }
    public int ReclaimPressureEventCount { get; private set; }
    public long? OldestBlockedBlockId { get; private set; }
    public string PressureBlockingReason { get; private set; } = string.Empty;
    public HashSet<long> ObservedLongPacketIncompleteBlockIds { get; } = new();
    private readonly Dictionary<long, LongPacketBlockRuntime> _longPacketBlocksById = new();
    private long _observedProducerWaitCount;
    private long _activeBlockId;

    public void BeginInitialBlock(long blockId, long startOffset)
    {
        var block = new LogicalBlockRuntime(blockId, blockId * BlockDurationTicks, startOffset);
        Blocks.Add(block);
        _activeBlockId = blockId;
        UpdateLiveBlockHighWatermark();
        BlockJournal.Write(new BlockJournalEntry
        {
            SchemaVersion = "mprr-windows-zero-copy-block-journal-v1",
            EntryKind = "block-started",
            AttemptId = AttemptId,
            BlockId = block.BlockId,
            State = block.State.ToStringName(),
            StartTick64 = block.StartTick64,
            StartOffset = block.StartOffset,
            EndOffset = block.EndOffset,
            PinCount = block.PinCount,
            PersistDisposition = block.PersistDisposition,
            EventWindowIds = Array.Empty<string>()
        });
    }

    public void AdvanceBlocksToTick(ulong logicalTick64, long currentHeadOffset)
    {
        var nextBlockId = checked((long)(logicalTick64 / (ulong)BlockDurationTicks));
        while (_activeBlockId < nextBlockId)
        {
            var current = GetBlock(_activeBlockId);
            current.Seal(checked((ulong)((_activeBlockId + 1) * BlockDurationTicks)), currentHeadOffset);
            BlockJournal.Write(new BlockJournalEntry
            {
                SchemaVersion = "mprr-windows-zero-copy-block-journal-v1",
                EntryKind = "block-sealed",
                AttemptId = AttemptId,
                BlockId = current.BlockId,
                State = current.State.ToStringName(),
                StartTick64 = current.StartTick64,
                EndTick64 = current.EndTick64,
                StartOffset = current.StartOffset,
                EndOffset = current.EndOffset,
                PinCount = current.PinCount,
                PersistDisposition = current.PersistDisposition,
                EventWindowIds = current.EventWindowIds.ToArray()
            });

            _activeBlockId += 1;
            RolloverCount += 1;
            var created = new LogicalBlockRuntime(_activeBlockId, _activeBlockId * BlockDurationTicks, currentHeadOffset);
            var reservation = EventWindows.FirstOrDefault(window => window.ReservedNextBlockId == created.BlockId);
            if (reservation is not null)
            {
                created.Pin(reservation.EventWindowId, "reserved-next-attached");
                reservation.AttachReservedNext(created.BlockId);
                PinLongPacketBlock(created.BlockId, reservation.EventWindowId);
                EventWindowJournal.Write(new EventWindowJournalEntry
                {
                    SchemaVersion = "mprr-windows-zero-copy-event-window-journal-v1",
                    EntryKind = "reserved-next-attached",
                    AttemptId = AttemptId,
                    EventWindowId = reservation.EventWindowId,
                    EventSource = reservation.EventSource,
                    CurrentBlockId = reservation.CurrentBlockId,
                    ReservedNextBlockId = reservation.ReservedNextBlockId,
                    AttachedNextBlockId = created.BlockId,
                    TriggerPacketSequence = reservation.TriggerPacketSequence
                });
            }

            Blocks.Add(created);
            UpdateLiveBlockHighWatermark();
            if (!SteadyStateReached && GetLiveBlockCount() >= 3)
            {
                SteadyStateReached = true;
                SteadyStateReachedAtBlockId = created.BlockId;
            }
            BlockJournal.Write(new BlockJournalEntry
            {
                SchemaVersion = "mprr-windows-zero-copy-block-journal-v1",
                EntryKind = "block-started",
                AttemptId = AttemptId,
                BlockId = created.BlockId,
                State = created.State.ToStringName(),
                StartTick64 = created.StartTick64,
                StartOffset = created.StartOffset,
                EndOffset = created.EndOffset,
                PinCount = created.PinCount,
                PersistDisposition = created.PersistDisposition,
                EventWindowIds = created.EventWindowIds.ToArray()
            });
        }
    }

    public void AdvanceLongPacketBlocksToTick(ulong logicalTick64)
    {
        if (!LiveLongPacketPressureEnabled)
        {
            return;
        }

        foreach (var block in LongPacketBlocks)
        {
            if (!block.AvailableForFlush && logicalTick64 >= checked((ulong)block.EndTick64))
            {
                block.MarkAvailableForFlush();
            }
        }
    }

    public void TriggerSyntheticEvent(SyntheticShortPacket packet)
    {
        if (EventWindows.Count > 0)
        {
            return;
        }

        var current = GetBlock(_activeBlockId);
        TriggerBlockId = current.BlockId;
        TriggerTick64 = packet.LogicalTick64;
        var ticksIntoBlock = checked((long)packet.LogicalTick64 - current.StartTick64);
        TriggerTicksIntoBlock = ticksIntoBlock;
        TriggerTicksUntilBoundary = BlockDurationTicks - ticksIntoBlock;
        BoundaryTriggerPlacementObserved = Scenario.RequiresBoundaryTriggerPlacement
            && TriggerTicksUntilBoundary <= BlockDurationTicks / WindowsZeroCopyShortRingProof.PacketsPerLogicalBlock;
        current.Pin(SyntheticEventWindowId, "current-block-pinned");
        PinLongPacketBlock(current.BlockId, SyntheticEventWindowId);
        var window = new EventWindowRuntime(
            SyntheticEventWindowId,
            SyntheticEventSource,
            current.BlockId,
            current.BlockId + 1,
            packet.Spec.WriterLocalSequence,
            packet.LogicalTick64);
        EventWindows.Add(window);
        EventWindowJournal.Write(new EventWindowJournalEntry
        {
            SchemaVersion = "mprr-windows-zero-copy-event-window-journal-v1",
            EntryKind = "event-window-created",
            AttemptId = AttemptId,
            EventWindowId = window.EventWindowId,
            EventSource = window.EventSource,
            CurrentBlockId = window.CurrentBlockId,
            ReservedNextBlockId = window.ReservedNextBlockId,
            TriggerPacketSequence = window.TriggerPacketSequence,
            TriggerTick64 = window.TriggerTick64
        });
        EventWindowJournal.Write(new EventWindowJournalEntry
        {
            SchemaVersion = "mprr-windows-zero-copy-event-window-journal-v1",
            EntryKind = "current-block-pinned",
            AttemptId = AttemptId,
            EventWindowId = window.EventWindowId,
            EventSource = window.EventSource,
            CurrentBlockId = window.CurrentBlockId,
            ReservedNextBlockId = window.ReservedNextBlockId,
            TriggerPacketSequence = window.TriggerPacketSequence,
            TriggerTick64 = window.TriggerTick64
        });
        EventWindowJournal.Write(new EventWindowJournalEntry
        {
            SchemaVersion = "mprr-windows-zero-copy-event-window-journal-v1",
            EntryKind = "next-block-reserved",
            AttemptId = AttemptId,
            EventWindowId = window.EventWindowId,
            EventSource = window.EventSource,
            CurrentBlockId = window.CurrentBlockId,
            ReservedNextBlockId = window.ReservedNextBlockId,
            TriggerPacketSequence = window.TriggerPacketSequence,
            TriggerTick64 = window.TriggerTick64
        });
    }

    public void RecordPacketWrite(SyntheticShortPacket packet, long absoluteStartOffset, long absoluteEndOffset, bool wrapOccurred)
    {
        var block = GetBlock(_activeBlockId);
        block.RecordPacket(packet.Spec.WriterLocalSequence, packet.LogicalTick64, absoluteStartOffset, absoluteEndOffset);
        WrapObserved |= wrapOccurred;
    }

    public void FinalizeActiveBlock(ulong finalTick64, long currentHeadOffset)
    {
        var active = GetBlock(_activeBlockId);
        active.Seal(finalTick64, currentHeadOffset);
        BlockJournal.Write(new BlockJournalEntry
        {
            SchemaVersion = "mprr-windows-zero-copy-block-journal-v1",
            EntryKind = "block-sealed",
            AttemptId = AttemptId,
            BlockId = active.BlockId,
            State = active.State.ToStringName(),
            StartTick64 = active.StartTick64,
            EndTick64 = active.EndTick64,
            StartOffset = active.StartOffset,
            EndOffset = active.EndOffset,
            PinCount = active.PinCount,
            PersistDisposition = active.PersistDisposition,
            EventWindowIds = active.EventWindowIds.ToArray()
        });
    }

    public void FinalizeLongPacketBlocks(ulong finalTick64)
    {
        if (!LiveLongPacketPressureEnabled)
        {
            return;
        }

        foreach (var block in LongPacketBlocks)
        {
            if (!block.AvailableForFlush && finalTick64 >= checked((ulong)block.EndTick64))
            {
                block.MarkAvailableForFlush();
            }
        }
    }

    public void MarkProducerCompleted()
    {
        lock (SyncRoot)
        {
            ProducerCompleted = true;
        }
    }

    public LogicalBlockRuntime? FindNextPersistableBlock()
        => Blocks.FirstOrDefault(block => block.State == LogicalBlockStateKind.SealedPendingFlush);

    public bool HasPendingPersistableBlocks()
        => Blocks.Any(block => block.State == LogicalBlockStateKind.SealedPendingFlush);

    public LongPacketBlockRuntime? FindNextPersistableLongPacketBlock()
        => LongPacketBlocks.FirstOrDefault(block => block.IsPendingFlush);

    public bool HasPendingPersistableLongPacketBlocks()
        => LongPacketBlocks.Any(block => block.IsPendingFlush);

    public bool ShouldHoldPersistence()
        => PersistenceHoldUntilActiveBlockId >= 0 && _activeBlockId < PersistenceHoldUntilActiveBlockId;

    public void ObserveReclaimPressureThreat(long headPublished, long tailConsumed)
    {
        if (!PressureHarnessEnabled)
        {
            return;
        }

        var liveBlocks = Blocks.Where(block => block.State != LogicalBlockStateKind.Reclaimed).OrderBy(block => block.BlockId).ToArray();
        if (liveBlocks.Length <= 3)
        {
            return;
        }

        var oldest = liveBlocks[0];
        if (!IsBlockReclaimable(oldest))
        {
            RecordReclaimPressure(oldest, liveBlocks.Length, headPublished, tailConsumed, DescribeBlockingReason(oldest));
        }
    }

    public void ObserveProducerPressureWait(WindowsPlaceholderMappedRing ring)
    {
        if (!PressureHarnessEnabled)
        {
            return;
        }

        var producerWaitCount = ring.ProducerWaitCount;
        if (producerWaitCount <= _observedProducerWaitCount)
        {
            return;
        }

        _observedProducerWaitCount = producerWaitCount;
        var liveBlocks = Blocks.Where(block => block.State != LogicalBlockStateKind.Reclaimed).OrderBy(block => block.BlockId).ToArray();
        if (liveBlocks.Length == 0)
        {
            return;
        }

        var oldest = liveBlocks[0];
        if (!IsBlockReclaimable(oldest))
        {
            RecordReclaimPressure(oldest, liveBlocks.Length, ring.HeadPublished, ring.TailConsumed, DescribeBlockingReason(oldest));
        }
    }

    public void TryReclaimOldestBlock(WindowsPlaceholderMappedRing ring)
    {
        while (true)
        {
            var liveBlocks = Blocks.Where(block => block.State != LogicalBlockStateKind.Reclaimed).OrderBy(block => block.BlockId).ToArray();
            if (liveBlocks.Length <= 3)
            {
                return;
            }

            var oldest = liveBlocks[0];
            if (!IsBlockReclaimable(oldest))
            {
                RecordReclaimPressure(oldest, liveBlocks.Length, ring.HeadPublished, ring.TailConsumed, DescribeBlockingReason(oldest));
                return;
            }

            if (!ReclaimEligibleBlockIds.Contains(oldest.BlockId))
            {
                ReclaimEligibleBlockIds.Add(oldest.BlockId);
            }
            oldest.MarkReclaimed();
            ReclaimedBlockIds.Add(oldest.BlockId);
            ring.AdvanceTail(oldest.EndOffset);
            BlockJournal.Write(new BlockJournalEntry
            {
                SchemaVersion = "mprr-windows-zero-copy-block-journal-v1",
                EntryKind = "block-reclaimed",
                AttemptId = AttemptId,
                BlockId = oldest.BlockId,
                State = oldest.State.ToStringName(),
                StartTick64 = oldest.StartTick64,
                EndTick64 = oldest.EndTick64,
                StartOffset = oldest.StartOffset,
                EndOffset = oldest.EndOffset,
                PinCount = oldest.PinCount,
                PersistDisposition = oldest.PersistDisposition,
                EventWindowIds = oldest.EventWindowIds.ToArray()
            });
        }
    }

    public WindowsZeroCopyPressureClassification BuildPressureClassification(
        string pressureJournalPath,
        int configuredCapacityBytes,
        long alignedCapacityBytes,
        long requiredThreeBlockCapacityBytes,
        WindowsPlaceholderMappedRing ring)
    {
        var producerBlockedUnderPressure = ReclaimPressureObserved && ring.ProducerWaitCount > 0;
        var longPacketIncompleteBlockIds = ObservedLongPacketIncompleteBlockIds
            .OrderBy(blockId => blockId)
            .ToArray();
        var longPacketPersistedBlockIds = LongPacketBlocks
            .Where(block => block.EventWindowIds.Count > 0 && block.Persisted)
            .Select(block => block.BlockId)
            .OrderBy(blockId => blockId)
            .ToArray();
        var longPacketLiveBlockPaths = LongPacketBlocks
            .Where(block => !string.IsNullOrWhiteSpace(block.RelativeBlockPath))
            .Select(block => block.RelativeBlockPath!)
            .OrderBy(relativePath => relativePath, StringComparer.Ordinal)
            .ToArray();
        var longPacketLagObserved = longPacketIncompleteBlockIds.Length > 0;
        var shortPacketContinuityStatus = ReclaimPressureObserved
            ? producerBlockedUnderPressure
                ? "protected-via-producer-wait"
                : "at-risk"
            : "protected";
        var longPacketPressureDisposition = ReclaimPressureObserved
            ? longPacketLagObserved
                ? "incomplete-before-short-overwrite"
                : "deferred-before-short-overwrite"
            : "not-evaluated";

        return new WindowsZeroCopyPressureClassification
        {
            SchemaVersion = "mprr-windows-zero-copy-pressure-classification-v1",
            AttemptId = AttemptId,
            PressureJournalPath = Path.GetRelativePath(OutputDirectory, pressureJournalPath).Replace('\\', '/'),
            ConfiguredCapacityBytes = configuredCapacityBytes,
            AlignedCapacityBytes = alignedCapacityBytes,
            RequiredThreeBlockCapacityBytes = requiredThreeBlockCapacityBytes,
            AdmissionControlStatus = "pass",
            ReclaimPressureObserved = ReclaimPressureObserved,
            ReclaimPressureEventCount = ReclaimPressureEventCount,
            OldestBlockedBlockId = OldestBlockedBlockId,
            BlockingReason = string.IsNullOrWhiteSpace(PressureBlockingReason)
                ? null
                : PressureBlockingReason,
            ProducerBlockedUnderPressure = producerBlockedUnderPressure,
            ProducerWaitObserved = ring.ProducerWaitCount > 0,
            ConsumerWaitObserved = ring.ConsumerWaitCount > 0,
            ShortPacketContinuityStatus = shortPacketContinuityStatus,
            LongPacketLagObserved = longPacketLagObserved,
            LongPacketIncompleteBlockIds = longPacketIncompleteBlockIds,
            LongPacketPersistedBlockIds = longPacketPersistedBlockIds,
            LongPacketLiveBlockPaths = longPacketLiveBlockPaths,
            LongPacketPressureDisposition = longPacketPressureDisposition,
            PinnedShortOverwritePrevented = producerBlockedUnderPressure && shortPacketContinuityStatus == "protected-via-producer-wait",
            ClassificationOutcome = shortPacketContinuityStatus == "at-risk"
                ? "non-authoritative"
                : "authoritative",
            RecommendedRunAuthorityStatus = ReclaimPressureObserved ? "non-authoritative" : "authoritative"
        };
    }

    private void RecordReclaimPressure(
        LogicalBlockRuntime oldest,
        int liveBlockCount,
        long headPublished,
        long tailConsumed,
        string blockingReason)
    {
        ReclaimPressureObserved = true;
        ReclaimPressureEventCount += 1;
        OldestBlockedBlockId ??= oldest.BlockId;
        if (string.IsNullOrWhiteSpace(PressureBlockingReason))
        {
            PressureBlockingReason = blockingReason;
        }

        var longPacketBlock = FindLongPacketBlock(oldest.BlockId);
        var longPacketLagObserved = string.Equals(blockingReason, "paired-long-span-incomplete", StringComparison.Ordinal)
            && longPacketBlock is not null
            && !longPacketBlock.Persisted;
        if (longPacketLagObserved)
        {
            ObservedLongPacketIncompleteBlockIds.Add(oldest.BlockId);
        }
        PressureJournal.Write(new PressureJournalEntry
        {
            SchemaVersion = "mprr-windows-zero-copy-pressure-journal-v1",
            EntryKind = "reclaim-pressure-observed",
            AttemptId = AttemptId,
            BlockId = oldest.BlockId,
            LiveBlockCount = liveBlockCount,
            HeadPublished = headPublished,
            TailConsumed = tailConsumed,
            BlockingReason = PressureBlockingReason,
            ShortPacketContinuityStatus = "protected-via-producer-wait",
            LongPacketLagObserved = longPacketLagObserved,
            LongPacketIncompleteBlockIds = longPacketLagObserved ? new[] { oldest.BlockId } : Array.Empty<long>(),
            LongPacketPersistedBlockIds = longPacketLagObserved ? Array.Empty<long>() : GetPersistedLongPacketBlockIds(),
            LongPacketPressureDisposition = longPacketLagObserved
                ? "incomplete-before-short-overwrite"
                : "deferred-before-short-overwrite"
        });
    }

    private void PinLongPacketBlock(long blockId, string eventWindowId)
    {
        if (!LiveLongPacketPressureEnabled)
        {
            return;
        }

        var block = FindLongPacketBlock(blockId);
        block?.Pin(eventWindowId);
    }

    private LongPacketBlockRuntime? FindLongPacketBlock(long blockId)
        => _longPacketBlocksById.TryGetValue(blockId, out var block) ? block : null;

    private bool IsBlockReclaimable(LogicalBlockRuntime block)
    {
        if (block.State == LogicalBlockStateKind.SealedUnpinned)
        {
            return true;
        }

        if (block.State != LogicalBlockStateKind.Persisted)
        {
            return false;
        }

        if (!LiveLongPacketPressureEnabled || block.EventWindowIds.Count == 0)
        {
            return true;
        }

        var longPacketBlock = FindLongPacketBlock(block.BlockId);
        return longPacketBlock is null || longPacketBlock.Persisted;
    }

    private string DescribeBlockingReason(LogicalBlockRuntime block)
    {
        if (block.State == LogicalBlockStateKind.Persisted)
        {
            var longPacketBlock = FindLongPacketBlock(block.BlockId);
            if (LiveLongPacketPressureEnabled
                && block.EventWindowIds.Count > 0
                && longPacketBlock is not null
                && !longPacketBlock.Persisted)
            {
                return "paired-long-span-incomplete";
            }
        }

        return "oldest-block-not-reclaimable";
    }

    private long[] GetPersistedLongPacketBlockIds()
        => LongPacketBlocks
            .Where(block => block.Persisted)
            .Select(block => block.BlockId)
            .OrderBy(blockId => blockId)
            .ToArray();

    public WindowsZeroCopyActionLogEntry[] BuildActionLogEntries(WindowsZeroCopyDualPacketBridgeRuntime bridgeRuntime)
    {
        var correlationsByFrameId = bridgeRuntime.CorrelationReceipt.FrameCorrelations
            .ToDictionary(entry => entry.FrameId, entry => entry);
        return EventWindows
            .Select((window, index) =>
            {
                var relatedFrames = bridgeRuntime.Frames
                    .Where(frame => window.ResolvedBlockIds.Contains(frame.BlockId))
                    .OrderBy(frame => frame.FrameId)
                    .ToArray();
                var relatedCorrelations = relatedFrames
                    .Select(frame => correlationsByFrameId.TryGetValue(frame.FrameId, out var correlation) ? correlation : null)
                    .Where(correlation => correlation is not null)
                    .Cast<WindowsZeroCopyDualPacketFrameCorrelation>()
                    .ToArray();
                return new WindowsZeroCopyActionLogEntry
                {
                    SchemaVersion = "mprr-windows-zero-copy-action-log-v1",
                    ActionId = $"action-{index + 1:D4}",
                    EventWindowId = window.EventWindowId,
                    EventSource = window.EventSource,
                    ActionKind = "synthetic-current-plus-next-trigger",
                    PersistSetId = window.PersistSetId,
                    CurrentBlockId = window.CurrentBlockId,
                    ReservedNextBlockId = window.ReservedNextBlockId,
                    TriggerPacketSequence = window.TriggerPacketSequence,
                    TriggerTick64 = window.TriggerTick64,
                    ResolvedBlockIds = window.ResolvedBlockIds.OrderBy(id => id).ToArray(),
                    FrameIds = relatedFrames.Select(frame => frame.FrameId).ToArray(),
                    PayloadDescriptorIds = relatedFrames.Select(frame => frame.PayloadDescriptorId).ToArray(),
                    ManifestPath = bridgeRuntime.Receipt.ManifestPath,
                    CorrelationReceiptPath = bridgeRuntime.Receipt.CorrelationReceiptPath,
                    ShortPacketPath = bridgeRuntime.Receipt.ShortPacketPath,
                    LongPacketPath = bridgeRuntime.Receipt.LongPacketPath,
                    ShortPacketAnalysisSummaryPath = bridgeRuntime.Receipt.ShortPacketAnalysisSummaryPath,
                    BridgeReceiptPath = bridgeRuntime.Receipt.BridgeReceiptPath,
                    PrimaryAnalysisSurface = bridgeRuntime.Manifest.PrimaryAnalysisSurface,
                    AuthoritativeOutcome = relatedFrames.Length > 0
                        && relatedFrames.Length == relatedCorrelations.Length
                        && relatedCorrelations.All(entry => string.Equals(entry.CorrelationOutcome, "authoritative", StringComparison.Ordinal))
                            ? "authoritative"
                            : "non-authoritative"
                };
            })
            .ToArray();
    }

    public PersistedRangeIndex BuildPersistedRangeIndex(
        string actionLogPath,
        WindowsZeroCopyDualPacketBridgeRuntime bridgeRuntime,
        WindowsZeroCopyActionLogEntry[] actionLogEntries)
    {
        var sharedBlocksById = bridgeRuntime.Receipt.SharedBlockDescriptors
            .ToDictionary(entry => entry.BlockId, entry => entry);
        var correlationsByFrameId = bridgeRuntime.CorrelationReceipt.FrameCorrelations
            .ToDictionary(entry => entry.FrameId, entry => entry);
        var actionIdsByEventWindow = actionLogEntries
            .GroupBy(entry => entry.EventWindowId, StringComparer.Ordinal)
            .ToDictionary(
                group => group.Key,
                group => group.Select(entry => entry.ActionId).ToArray(),
                StringComparer.Ordinal);
        return new PersistedRangeIndex
        {
            SchemaVersion = "mprr-windows-zero-copy-persisted-range-index-v1",
            AttemptId = AttemptId,
            ActionLogPath = Path.GetRelativePath(OutputDirectory, actionLogPath).Replace('\\', '/'),
            ActionLogEntryCount = actionLogEntries.Length,
            ExportedArtifacts = new PersistedRangeExportedArtifacts
            {
                ShortPacketPath = bridgeRuntime.Receipt.ShortPacketPath,
                LongPacketPath = bridgeRuntime.Receipt.LongPacketPath,
                ManifestPath = bridgeRuntime.Receipt.ManifestPath,
                CorrelationReceiptPath = bridgeRuntime.Receipt.CorrelationReceiptPath,
                ShortPacketAnalysisSummaryPath = bridgeRuntime.Receipt.ShortPacketAnalysisSummaryPath,
                BridgeReceiptPath = bridgeRuntime.Receipt.BridgeReceiptPath,
                PrimaryAnalysisSurface = bridgeRuntime.Manifest.PrimaryAnalysisSurface
            },
            EventWindows = EventWindows.Select(window =>
            {
                var relatedFrames = bridgeRuntime.Frames
                    .Where(frame => window.ResolvedBlockIds.Contains(frame.BlockId))
                    .OrderBy(frame => frame.FrameId)
                    .ToArray();
                var persistedBlocks = Blocks
                    .Where(block => window.ResolvedBlockIds.Contains(block.BlockId) && !string.IsNullOrWhiteSpace(block.RelativeBlockPath))
                    .OrderBy(block => block.BlockId)
                    .Select(block =>
                    {
                        sharedBlocksById.TryGetValue(block.BlockId, out var sharedBlock);
                        var blockFrames = relatedFrames
                            .Where(frame => frame.BlockId == block.BlockId)
                            .OrderBy(frame => frame.FrameId)
                            .ToArray();
                        return new PersistedRangeBlock
                        {
                            BlockId = block.BlockId,
                            RelativeBlockPath = block.RelativeBlockPath!,
                            ShortPacketRelativeBlockPath = block.RelativeBlockPath!,
                            LongPacketRelativeBlockPath = sharedBlock?.LongPacketRelativeBlockPath,
                            StartOffset = block.StartOffset,
                            EndOffset = block.EndOffset,
                            PayloadBytes = block.PayloadBytes,
                            PayloadVerifiedAgainstSource = block.PayloadVerifiedAgainstSource,
                            LongPacketPayloadBytes = sharedBlock?.LongPacketPayloadBytes ?? 0,
                            PersistedAcrossBothStreams = sharedBlock?.PersistedAcrossBothStreams ?? false,
                            ExportedFrameIds = blockFrames.Select(frame => frame.FrameId).ToArray(),
                            PayloadDescriptorIds = blockFrames.Select(frame => frame.PayloadDescriptorId).ToArray()
                        };
                    })
                    .ToArray();
                return new PersistedRangeEventWindow
                {
                    EventWindowId = window.EventWindowId,
                    EventSource = window.EventSource,
                    PersistSetId = window.PersistSetId,
                    CurrentBlockId = window.CurrentBlockId,
                    ReservedNextBlockId = window.ReservedNextBlockId,
                    TriggerPacketSequence = window.TriggerPacketSequence,
                    TriggerTick64 = window.TriggerTick64,
                    ResolvedBlockIds = window.ResolvedBlockIds.OrderBy(id => id).ToArray(),
                    ActionIds = actionIdsByEventWindow.TryGetValue(window.EventWindowId, out var actionIds)
                        ? actionIds
                        : Array.Empty<string>(),
                    PersistedBlocks = persistedBlocks,
                    ExportedFrames = relatedFrames
                        .Select(frame =>
                        {
                            correlationsByFrameId.TryGetValue(frame.FrameId, out var correlation);
                            return new PersistedRangeExportedFrame
                            {
                                FrameId = frame.FrameId,
                                BlockId = frame.BlockId,
                                PayloadDescriptorId = frame.PayloadDescriptorId,
                                TimingTicks64 = frame.TimingTicks64,
                                ShortFrameStartPacketSequence = correlation?.ShortFrameStartPacketSequence ?? 0,
                                LongPayloadPacketSequences = correlation?.LongPayloadPacketSequences ?? Array.Empty<ulong>(),
                                ShortFrameEndPacketSequence = correlation?.ShortFrameEndPacketSequence ?? 0,
                                CorrelationOutcome = correlation?.CorrelationOutcome ?? "missing",
                                DriftClass = correlation?.DriftClass ?? "missing-correlation"
                            };
                        })
                        .ToArray()
                };
            }).ToArray()
        };
    }

    public double ComputeBoundaryVariationPercent(long expectedBlockDurationTicks)
    {
        var sealedBlocks = Blocks.Where(block => block.EndTick64 > block.StartTick64).ToArray();
        if (sealedBlocks.Length == 0)
        {
            return 0;
        }

        var maxPercent = 0.0;
        foreach (var block in sealedBlocks)
        {
            var actual = block.EndTick64 - block.StartTick64;
            var delta = Math.Abs(actual - expectedBlockDurationTicks);
            var percent = delta * 100.0 / expectedBlockDurationTicks;
            if (percent > maxPercent)
            {
                maxPercent = percent;
            }
        }

        return Math.Round(maxPercent, 6);
    }

    public WindowsZeroCopyShortRingReceipt BuildReceipt(
        CliOptions options,
        PacketHarnessInputBundle harnessInputs,
        WindowsPlaceholderMappedRing ring,
        bool aliasCheckPassed,
        string configPath,
        string blockClockSummaryPath,
        string blockJournalPath,
        string eventWindowJournalPath,
        string persistenceJournalPath,
        string pressureJournalPath,
        string actionLogPath,
        string persistedRangeIndexPath,
        string pressureClassificationPath,
        string recoveryClassificationPath,
        string sourceShortPacketPath,
        string receiptPath,
        WindowsZeroCopyPressureClassification pressureClassification,
        WindowsZeroCopyRecoveryClassification recoveryClassification,
        WindowsZeroCopyDualPacketBridgeRuntime dualPacketBridge,
        double blockBoundaryVariationPercent,
        int governingDefaultBlockDurationMilliseconds,
        string authoritativeOutcome)
    {
        var persistedBlocks = Blocks.Where(block => !string.IsNullOrWhiteSpace(block.RelativeBlockPath)).OrderBy(block => block.BlockId).ToArray();
        return new WindowsZeroCopyShortRingReceipt
        {
            SchemaVersion = "mprr-windows-zero-copy-short-ring-proof-v1",
            AttemptId = options.AttemptId,
            GeneratedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            OutputDirectory = OutputDirectory,
            SurfaceMetadataPath = options.SurfaceMetadataPath,
            GroundTruthLedgerPath = options.GroundTruthLedgerPath,
            ScenarioId = Scenario.ScenarioId,
            StreamId = "short-packet",
            PacketSchemaId = DualPacketTransportSchema.Current.ToString(),
            Topology = "SPSC",
            MappingMode = "pagefile-backed-placeholder-double-map",
            ControlMappingMode = "pagefile-backed-single-view",
            WaitPrimitive = "WaitOnAddress",
            ExportBoundary = "beneath-current-dual-packet-path",
            GoverningDefaultBlockDurationMilliseconds = governingDefaultBlockDurationMilliseconds,
            ConfiguredBlockDurationMilliseconds = harnessInputs.Schedule.BlockDurationMilliseconds,
            ConfiguredCapacityBytes = options.ConfiguredCapacityBytes,
            AlignedCapacityBytes = ring.CapacityBytes,
            AllocationGranularityBytes = ring.AllocationGranularityBytes,
            AliasCheckPassed = aliasCheckPassed,
            WrapObserved = WrapObserved,
            ProducerWaitObserved = ring.ProducerWaitCount > 0,
            ConsumerWaitObserved = ring.ConsumerWaitCount > 0,
            HeadWakeCount = ring.HeadWakeCount,
            TailWakeCount = ring.TailWakeCount,
            BlockBoundaryVariationPercent = blockBoundaryVariationPercent,
            SteadyStateReached = SteadyStateReached,
            SteadyStateReachedAtBlockId = SteadyStateReachedAtBlockId,
            BoundaryTriggerPlacementObserved = BoundaryTriggerPlacementObserved,
            RolloverCount = RolloverCount,
            CurrentPlusNextPinApplied = EventWindows.Count == 1
                && EventWindows[0].ResolvedBlockIds.Contains(EventWindows[0].CurrentBlockId)
                && EventWindows[0].ResolvedBlockIds.Contains(EventWindows[0].ReservedNextBlockId),
            RecoveryFixtureMode = options.RecoveryFixtureMode,
            AuthoritativeOutcome = authoritativeOutcome,
            ConfigPath = Path.GetRelativePath(OutputDirectory, configPath).Replace('\\', '/'),
            BlockClockSummaryPath = Path.GetRelativePath(OutputDirectory, blockClockSummaryPath).Replace('\\', '/'),
            BlockJournalPath = Path.GetRelativePath(OutputDirectory, blockJournalPath).Replace('\\', '/'),
            EventWindowJournalPath = Path.GetRelativePath(OutputDirectory, eventWindowJournalPath).Replace('\\', '/'),
            PersistenceJournalPath = Path.GetRelativePath(OutputDirectory, persistenceJournalPath).Replace('\\', '/'),
            PressureJournalPath = Path.GetRelativePath(OutputDirectory, pressureJournalPath).Replace('\\', '/'),
            ActionLogPath = Path.GetRelativePath(OutputDirectory, actionLogPath).Replace('\\', '/'),
            PersistedRangeIndexPath = Path.GetRelativePath(OutputDirectory, persistedRangeIndexPath).Replace('\\', '/'),
            PressureClassificationPath = Path.GetRelativePath(OutputDirectory, pressureClassificationPath).Replace('\\', '/'),
            RecoveryClassificationPath = Path.GetRelativePath(OutputDirectory, recoveryClassificationPath).Replace('\\', '/'),
            SourceShortPacketPath = Path.GetRelativePath(OutputDirectory, sourceShortPacketPath).Replace('\\', '/'),
            PacketHarnessSummary = new WindowsZeroCopyPacketHarnessSummary
            {
                ManifestPath = Path.GetRelativePath(OutputDirectory, harnessInputs.ManifestPath).Replace('\\', '/'),
                SchedulePath = Path.GetRelativePath(OutputDirectory, harnessInputs.SchedulePath).Replace('\\', '/'),
                SourceShortPacketPath = Path.GetRelativePath(OutputDirectory, harnessInputs.SourceShortPath).Replace('\\', '/'),
                SourceLongPacketPath = Path.GetRelativePath(OutputDirectory, harnessInputs.SourceLongPath).Replace('\\', '/'),
                PayloadSourceMode = harnessInputs.Manifest.PayloadSourceMode,
                PayloadCorpusId = harnessInputs.Manifest.PayloadCorpusId,
                RateProfileId = harnessInputs.Manifest.RateProfileId
            },
            ReceiptPath = Path.GetRelativePath(OutputDirectory, receiptPath).Replace('\\', '/'),
            PressureSummary = new WindowsZeroCopyPressureSummary
            {
                ClassificationOutcome = pressureClassification.ClassificationOutcome,
                AdmissionControlStatus = pressureClassification.AdmissionControlStatus,
                RequiredThreeBlockCapacityBytes = pressureClassification.RequiredThreeBlockCapacityBytes,
                ReclaimPressureObserved = pressureClassification.ReclaimPressureObserved,
                ReclaimPressureEventCount = pressureClassification.ReclaimPressureEventCount,
                ProducerBlockedUnderPressure = pressureClassification.ProducerBlockedUnderPressure,
                ShortPacketContinuityStatus = pressureClassification.ShortPacketContinuityStatus,
                LongPacketLagObserved = pressureClassification.LongPacketLagObserved,
                LongPacketIncompleteBlockIds = pressureClassification.LongPacketIncompleteBlockIds,
                LongPacketLiveBlockPaths = pressureClassification.LongPacketLiveBlockPaths,
                LongPacketPressureDisposition = pressureClassification.LongPacketPressureDisposition,
                PinnedShortOverwritePrevented = pressureClassification.PinnedShortOverwritePrevented,
                RecommendedRunAuthorityStatus = pressureClassification.RecommendedRunAuthorityStatus
            },
            RecoveryClassificationSummary = new WindowsZeroCopyRecoveryClassificationSummary
            {
                AuthoritativeOutcome = recoveryClassification.AuthoritativeOutcome,
                CompleteArtifactCount = recoveryClassification.CompleteArtifactCount,
                IncompleteArtifactCount = recoveryClassification.IncompleteArtifactCount,
                OrphanedArtifactCount = recoveryClassification.OrphanedArtifactCount,
                MissingCommittedArtifactCount = recoveryClassification.MissingCommittedArtifactPaths.Length
            },
            DualPacketBridgeSummary = new WindowsZeroCopyDualPacketBridgeSummary
            {
                AuthoritativeOutcome = dualPacketBridge.Receipt.AuthoritativeOutcome,
                SharedBlockClock = dualPacketBridge.Receipt.SharedBlockClock,
                ManifestPath = dualPacketBridge.Receipt.ManifestPath,
                CorrelationReceiptPath = dualPacketBridge.Receipt.CorrelationReceiptPath,
                ShortPacketPath = dualPacketBridge.Receipt.ShortPacketPath,
                LongPacketPath = dualPacketBridge.Receipt.LongPacketPath,
                SharedPersistedBlockIds = dualPacketBridge.Receipt.SharedBlockDescriptors
                    .Where(entry => entry.PersistedAcrossBothStreams)
                    .Select(entry => entry.BlockId)
                    .ToArray()
            },
            BlockSummaries = Blocks
                .OrderBy(block => block.BlockId)
                .Select(block => new WindowsZeroCopyBlockSummary
                {
                    BlockId = block.BlockId,
                    State = block.State.ToStringName(),
                    StartTick64 = block.StartTick64,
                    EndTick64 = block.EndTick64,
                    StartOffset = block.StartOffset,
                    EndOffset = block.EndOffset,
                    PinCount = block.PinCount,
                    PersistDisposition = block.PersistDisposition,
                    RelativeBlockPath = block.RelativeBlockPath,
                    EventWindowIds = block.EventWindowIds.ToArray(),
                    PayloadBytes = block.PayloadBytes,
                    PayloadVerifiedAgainstSource = block.PayloadVerifiedAgainstSource
                })
                .ToArray(),
            BlockArtifactPaths = persistedBlocks.Select(block => block.RelativeBlockPath!).ToArray(),
            EventWindowSummaries = EventWindows.Select(window => new WindowsZeroCopyEventWindowSummary
            {
                EventWindowId = window.EventWindowId,
                EventSource = window.EventSource,
                PersistSetId = window.PersistSetId,
                CurrentBlockId = window.CurrentBlockId,
                ReservedNextBlockId = window.ReservedNextBlockId,
                TriggerPacketSequence = window.TriggerPacketSequence,
                ResolvedBlockIds = window.ResolvedBlockIds.ToArray()
            }).ToArray(),
            ConsoleSummary = new WindowsZeroCopyShortRingConsoleSummary
            {
                AttemptId = options.AttemptId,
                AuthoritativeOutcome = authoritativeOutcome,
                OutputDirectory = OutputDirectory,
                ScenarioId = Scenario.ScenarioId,
                StreamId = "short-packet",
                Topology = "SPSC",
                MappingMode = "pagefile-backed-placeholder-double-map",
                WrapObserved = WrapObserved,
                ProducerWaitObserved = ring.ProducerWaitCount > 0,
                ConsumerWaitObserved = ring.ConsumerWaitCount > 0,
                SteadyStateReached = SteadyStateReached,
                RolloverCount = RolloverCount,
                BoundaryTriggerPlacementObserved = BoundaryTriggerPlacementObserved,
                ConfigPath = "ring-buffer-config.json",
                BlockClockSummaryPath = "control/block-clock-summary.json",
                BlockJournalPath = "control/block-journal.jsonl",
                EventWindowJournalPath = "control/event-window-journal.jsonl",
                PersistenceJournalPath = "control/persistence-journal.jsonl",
                PressureJournalPath = "control/pressure-journal.jsonl",
                ActionLogPath = "control/action-log.jsonl",
                PersistedRangeIndexPath = "control/persisted-range-index.json",
                PressureClassificationPath = "control/pressure-classification.json",
                RecoveryClassificationPath = "control/recovery-classification.json",
                SourceShortPacketPath = "short-packet/source-short.tdms",
                PacketHarnessSummary = new WindowsZeroCopyPacketHarnessSummary
                {
                    ManifestPath = Path.GetRelativePath(OutputDirectory, harnessInputs.ManifestPath).Replace('\\', '/'),
                    SchedulePath = Path.GetRelativePath(OutputDirectory, harnessInputs.SchedulePath).Replace('\\', '/'),
                    SourceShortPacketPath = Path.GetRelativePath(OutputDirectory, harnessInputs.SourceShortPath).Replace('\\', '/'),
                    SourceLongPacketPath = Path.GetRelativePath(OutputDirectory, harnessInputs.SourceLongPath).Replace('\\', '/'),
                    PayloadSourceMode = harnessInputs.Manifest.PayloadSourceMode,
                    PayloadCorpusId = harnessInputs.Manifest.PayloadCorpusId,
                    RateProfileId = harnessInputs.Manifest.RateProfileId
                },
                PressureSummary = new WindowsZeroCopyPressureSummary
                {
                    ClassificationOutcome = pressureClassification.ClassificationOutcome,
                    AdmissionControlStatus = pressureClassification.AdmissionControlStatus,
                    RequiredThreeBlockCapacityBytes = pressureClassification.RequiredThreeBlockCapacityBytes,
                    ReclaimPressureObserved = pressureClassification.ReclaimPressureObserved,
                    ReclaimPressureEventCount = pressureClassification.ReclaimPressureEventCount,
                    ProducerBlockedUnderPressure = pressureClassification.ProducerBlockedUnderPressure,
                    ShortPacketContinuityStatus = pressureClassification.ShortPacketContinuityStatus,
                    LongPacketLagObserved = pressureClassification.LongPacketLagObserved,
                    LongPacketIncompleteBlockIds = pressureClassification.LongPacketIncompleteBlockIds,
                    LongPacketLiveBlockPaths = pressureClassification.LongPacketLiveBlockPaths,
                    LongPacketPressureDisposition = pressureClassification.LongPacketPressureDisposition,
                    PinnedShortOverwritePrevented = pressureClassification.PinnedShortOverwritePrevented,
                    RecommendedRunAuthorityStatus = pressureClassification.RecommendedRunAuthorityStatus
                },
                RecoveryClassificationSummary = new WindowsZeroCopyRecoveryClassificationSummary
                {
                    AuthoritativeOutcome = recoveryClassification.AuthoritativeOutcome,
                    CompleteArtifactCount = recoveryClassification.CompleteArtifactCount,
                    IncompleteArtifactCount = recoveryClassification.IncompleteArtifactCount,
                    OrphanedArtifactCount = recoveryClassification.OrphanedArtifactCount,
                    MissingCommittedArtifactCount = recoveryClassification.MissingCommittedArtifactPaths.Length
                },
                DualPacketBridgeSummary = new WindowsZeroCopyDualPacketBridgeSummary
                {
                    AuthoritativeOutcome = dualPacketBridge.Receipt.AuthoritativeOutcome,
                    SharedBlockClock = dualPacketBridge.Receipt.SharedBlockClock,
                    ManifestPath = dualPacketBridge.Receipt.ManifestPath,
                    CorrelationReceiptPath = dualPacketBridge.Receipt.CorrelationReceiptPath,
                    ShortPacketPath = dualPacketBridge.Receipt.ShortPacketPath,
                    LongPacketPath = dualPacketBridge.Receipt.LongPacketPath,
                    SharedPersistedBlockIds = dualPacketBridge.Receipt.SharedBlockDescriptors
                        .Where(entry => entry.PersistedAcrossBothStreams)
                        .Select(entry => entry.BlockId)
                        .ToArray()
                },
                BlockArtifactPaths = persistedBlocks.Select(block => block.RelativeBlockPath!).ToArray()
            }
        };
    }

    public WindowsZeroCopyBlockClockSummary BuildBlockClockSummary(
        int configuredBlockDurationMilliseconds,
        double blockBoundaryVariationPercent,
        int governingDefaultBlockDurationMilliseconds)
        => new()
        {
            SchemaVersion = "mprr-windows-zero-copy-block-clock-summary-v1",
            AttemptId = AttemptId,
            ScenarioId = Scenario.ScenarioId,
            ScenarioDescription = Scenario.Description,
            GoverningDefaultBlockDurationMilliseconds = governingDefaultBlockDurationMilliseconds,
            ConfiguredBlockDurationMilliseconds = configuredBlockDurationMilliseconds,
            BlockDurationTicks = BlockDurationTicks,
            TriggerPacketIndex = Scenario.TriggerPacketIndex,
            TriggerBlockId = TriggerBlockId,
            TriggerTick64 = TriggerTick64,
            TriggerTicksIntoBlock = TriggerTicksIntoBlock,
            TriggerTicksUntilBoundary = TriggerTicksUntilBoundary,
            BoundaryTriggerPlacementObserved = BoundaryTriggerPlacementObserved,
            SteadyStateReached = SteadyStateReached,
            SteadyStateReachedAtBlockId = SteadyStateReachedAtBlockId,
            RolloverCount = RolloverCount,
            TotalBlocksStarted = Blocks.Count,
            LiveBlockHighWatermark = LiveBlockHighWatermark,
            BlockBoundaryVariationPercent = blockBoundaryVariationPercent,
            ReclaimEligibleBlockIds = ReclaimEligibleBlockIds.ToArray(),
            ReclaimedBlockIds = ReclaimedBlockIds.ToArray(),
            ResolvedEventWindowBlockIds = EventWindows.SelectMany(window => window.ResolvedBlockIds).Distinct().OrderBy(id => id).ToArray(),
            FinalBlockStates = Blocks
                .OrderBy(block => block.BlockId)
                .Select(block => new WindowsZeroCopyBlockClockStateSummary
                {
                    BlockId = block.BlockId,
                    State = block.State.ToStringName(),
                    StartTick64 = block.StartTick64,
                    EndTick64 = block.EndTick64,
                    StartOffset = block.StartOffset,
                    EndOffset = block.EndOffset
                })
                .ToArray()
        };

    public bool ValidateScenario(PersistedRangeIndex persistedRangeIndex)
    {
        if (persistedRangeIndex.EventWindows.Length != 1)
        {
            return false;
        }

        var eventWindow = persistedRangeIndex.EventWindows[0];
        var persistedBlockIds = eventWindow.PersistedBlocks.Select(block => block.BlockId).OrderBy(id => id).ToArray();
        var expectedPersistedBlockIds = new[] { Scenario.ExpectedCurrentBlockId, Scenario.ExpectedReservedNextBlockId };
        if (!persistedBlockIds.SequenceEqual(expectedPersistedBlockIds))
        {
            return false;
        }

        if (eventWindow.CurrentBlockId != Scenario.ExpectedCurrentBlockId
            || eventWindow.ReservedNextBlockId != Scenario.ExpectedReservedNextBlockId)
        {
            return false;
        }

        if (Scenario.RequiresSteadyState && !SteadyStateReached)
        {
            return false;
        }

        if (Scenario.RequiresBoundaryTriggerPlacement && !BoundaryTriggerPlacementObserved)
        {
            return false;
        }

        return ReclaimedBlockIds.Count > 0;
    }

    private LogicalBlockRuntime GetBlock(long blockId)
        => Blocks.First(block => block.BlockId == blockId);

    private int GetLiveBlockCount()
        => Blocks.Count(block => block.State != LogicalBlockStateKind.Reclaimed);

    private void UpdateLiveBlockHighWatermark()
    {
        var liveBlocks = GetLiveBlockCount();
        if (liveBlocks > LiveBlockHighWatermark)
        {
            LiveBlockHighWatermark = liveBlocks;
        }
    }
}

internal sealed class LogicalBlockRuntime
{
    public LogicalBlockRuntime(long blockId, long startTick64, long startOffset)
    {
        BlockId = blockId;
        StartTick64 = startTick64;
        StartOffset = startOffset;
        EndOffset = startOffset;
    }

    public long BlockId { get; }
    public long StartTick64 { get; }
    public long EndTick64 { get; private set; }
    public long StartOffset { get; }
    public long EndOffset { get; private set; }
    public int PinCount { get; private set; }
    public LogicalBlockStateKind State { get; private set; } = LogicalBlockStateKind.Active;
    public string PersistDisposition { get; private set; } = "none";
    public string? RelativeBlockPath { get; private set; }
    public bool PayloadVerifiedAgainstSource { get; private set; }
    public int PayloadBytes { get; private set; }
    public List<string> EventWindowIds { get; } = new();

    public bool IsReclaimable
        => State == LogicalBlockStateKind.Persisted || State == LogicalBlockStateKind.SealedUnpinned;

    public void Pin(string eventWindowId, string disposition)
    {
        if (!EventWindowIds.Contains(eventWindowId, StringComparer.Ordinal))
        {
            EventWindowIds.Add(eventWindowId);
        }

        PinCount += 1;
        PersistDisposition = disposition;
        State = LogicalBlockStateKind.ActivePinned;
    }

    public void RecordPacket(ulong packetSequence, ulong logicalTick64, long absoluteStartOffset, long absoluteEndOffset)
    {
        if (absoluteStartOffset < StartOffset)
        {
            throw new InvalidOperationException(
                $"Block {BlockId} observed packet {packetSequence} start offset {absoluteStartOffset} before block start {StartOffset}.");
        }

        EndOffset = absoluteEndOffset;
        EndTick64 = checked((long)logicalTick64);
    }

    public void Seal(ulong endTick64, long currentHeadOffset)
    {
        EndTick64 = checked((long)endTick64);
        EndOffset = currentHeadOffset;
        State = PinCount > 0
            ? LogicalBlockStateKind.SealedPendingFlush
            : LogicalBlockStateKind.SealedUnpinned;
        PersistDisposition = PinCount > 0 ? "pending-persistence" : PersistDisposition;
    }

    public void MarkPersisted(string relativeBlockPath, int payloadBytes, bool payloadVerifiedAgainstSource)
    {
        RelativeBlockPath = relativeBlockPath;
        PayloadBytes = payloadBytes;
        PayloadVerifiedAgainstSource = payloadVerifiedAgainstSource;
        PersistDisposition = "persisted";
        State = LogicalBlockStateKind.Persisted;
        PinCount = 0;
    }

    public void MarkReclaimed()
    {
        State = LogicalBlockStateKind.Reclaimed;
        PersistDisposition = "reclaimed";
    }
}

internal sealed class LongPacketBlockRuntime
{
    public LongPacketBlockRuntime(
        long blockId,
        long startTick64,
        long endTick64,
        int sourceStartOffset,
        int sourceEndOffset)
    {
        BlockId = blockId;
        StartTick64 = startTick64;
        EndTick64 = endTick64;
        SourceStartOffset = sourceStartOffset;
        SourceEndOffset = sourceEndOffset;
    }

    public long BlockId { get; }
    public long StartTick64 { get; }
    public long EndTick64 { get; }
    public int SourceStartOffset { get; }
    public int SourceEndOffset { get; }
    public bool AvailableForFlush { get; private set; }
    public bool Persisted { get; private set; }
    public string? RelativeBlockPath { get; private set; }
    public List<string> EventWindowIds { get; } = new();

    public bool IsPendingFlush => EventWindowIds.Count > 0 && AvailableForFlush && !Persisted;

    public void Pin(string eventWindowId)
    {
        if (!EventWindowIds.Contains(eventWindowId, StringComparer.Ordinal))
        {
            EventWindowIds.Add(eventWindowId);
        }
    }

    public void MarkAvailableForFlush()
        => AvailableForFlush = true;

    public void MarkPersisted(string relativeBlockPath)
    {
        RelativeBlockPath = relativeBlockPath;
        Persisted = true;
    }
}

internal sealed class EventWindowRuntime
{
    public EventWindowRuntime(
        string eventWindowId,
        string eventSource,
        long currentBlockId,
        long reservedNextBlockId,
        ulong triggerPacketSequence,
        ulong triggerTick64)
    {
        EventWindowId = eventWindowId;
        EventSource = eventSource;
        CurrentBlockId = currentBlockId;
        ReservedNextBlockId = reservedNextBlockId;
        PersistSetId = $"persist-set-{currentBlockId:D6}-{reservedNextBlockId:D6}";
        TriggerPacketSequence = triggerPacketSequence;
        TriggerTick64 = triggerTick64;
        ResolvedBlockIds.Add(currentBlockId);
    }

    public string EventWindowId { get; }
    public string EventSource { get; }
    public long CurrentBlockId { get; }
    public long ReservedNextBlockId { get; }
    public string PersistSetId { get; }
    public ulong TriggerPacketSequence { get; }
    public ulong TriggerTick64 { get; }
    public List<long> ResolvedBlockIds { get; } = new();

    public void AttachReservedNext(long blockId)
    {
        if (!ResolvedBlockIds.Contains(blockId))
        {
            ResolvedBlockIds.Add(blockId);
        }
    }
}

internal enum LogicalBlockStateKind
{
    Active,
    ActivePinned,
    SealedPendingFlush,
    SealedUnpinned,
    Persisted,
    Reclaimed
}

internal static class LogicalBlockStateKindExtensions
{
    public static string ToStringName(this LogicalBlockStateKind state)
        => state switch
        {
            LogicalBlockStateKind.Active => "active",
            LogicalBlockStateKind.ActivePinned => "active-pinned",
            LogicalBlockStateKind.SealedPendingFlush => "sealed-pending-flush",
            LogicalBlockStateKind.SealedUnpinned => "sealed-unpinned",
            LogicalBlockStateKind.Persisted => "persisted",
            LogicalBlockStateKind.Reclaimed => "reclaimed",
            _ => $"unknown-{(int)state}"
        };
}

internal sealed record SyntheticShortPacket
{
    public int PacketIndex { get; init; }
    public ulong LogicalTick64 { get; init; }
    public DualPacketSpec Spec { get; init; } = new();
    public byte[] PacketBytes { get; init; } = Array.Empty<byte>();
}

internal sealed class JsonlJournalWriter
{
    private readonly string _filePath;
    private readonly object _syncRoot = new();

    public JsonlJournalWriter(string filePath)
    {
        _filePath = filePath;
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filePath))!);
        File.WriteAllText(_filePath, string.Empty, new UTF8Encoding(false));
    }

    public void Write<T>(T entry)
    {
        lock (_syncRoot)
        {
            File.AppendAllText(
                _filePath,
                $"{JsonSerializer.Serialize(entry, JsonOptions.Compact)}{Environment.NewLine}",
                new UTF8Encoding(false));
        }
    }
}

internal sealed class WindowsPlaceholderMappedRing : IDisposable
{
    private const uint PageReadWrite = 0x04;
    private const uint PageNoAccess = 0x01;
    private const uint MemReserve = 0x00002000;
    private const uint MemRelease = 0x00008000;
    private const uint MemReservePlaceholder = 0x00040000;
    private const uint MemPreservePlaceholder = 0x00000002;
    private const uint MemReplacePlaceholder = 0x00004000;
    private const uint FileMapAllAccess = 0x000F001F;
    private const uint Infinite = 0xFFFFFFFF;

    private readonly IntPtr _dataMappingHandle;
    private readonly IntPtr _controlMappingHandle;
    private readonly IntPtr _reservedView;
    private readonly IntPtr _controlView;
    private readonly IntPtr _headReservedAddress;
    private readonly IntPtr _headPublishedAddress;
    private readonly IntPtr _tailConsumedAddress;
    private readonly IntPtr _producerWaitAddress;
    private readonly IntPtr _consumerWaitAddress;
    private readonly IntPtr _headWakeAddress;
    private readonly IntPtr _tailWakeAddress;
    private readonly IntPtr _wrapWriteAddress;

    private WindowsPlaceholderMappedRing(
        long capacityBytes,
        long allocationGranularityBytes,
        IntPtr dataMappingHandle,
        IntPtr controlMappingHandle,
        IntPtr reservedView,
        IntPtr controlView)
    {
        CapacityBytes = capacityBytes;
        AllocationGranularityBytes = allocationGranularityBytes;
        _dataMappingHandle = dataMappingHandle;
        _controlMappingHandle = controlMappingHandle;
        _reservedView = reservedView;
        _controlView = controlView;
        _headReservedAddress = IntPtr.Add(_controlView, 0);
        _headPublishedAddress = IntPtr.Add(_controlView, 8);
        _tailConsumedAddress = IntPtr.Add(_controlView, 16);
        _producerWaitAddress = IntPtr.Add(_controlView, 24);
        _consumerWaitAddress = IntPtr.Add(_controlView, 32);
        _headWakeAddress = IntPtr.Add(_controlView, 40);
        _tailWakeAddress = IntPtr.Add(_controlView, 48);
        _wrapWriteAddress = IntPtr.Add(_controlView, 56);
    }

    public long CapacityBytes { get; }
    public long AllocationGranularityBytes { get; }
    public long HeadPublished => AtomicReadInt64(_headPublishedAddress);
    public long TailConsumed => AtomicReadInt64(_tailConsumedAddress);
    public long ProducerWaitCount => AtomicReadInt64(_producerWaitAddress);
    public long ConsumerWaitCount => AtomicReadInt64(_consumerWaitAddress);
    public long HeadWakeCount => AtomicReadInt64(_headWakeAddress);
    public long TailWakeCount => AtomicReadInt64(_tailWakeAddress);

    public static long GetAlignedCapacityBytes(long configuredCapacityBytes)
    {
        WindowsNativeMethods.GetSystemInfo(out var systemInfo);
        var granularity = checked((long)systemInfo.dwAllocationGranularity);
        return AlignUp(configuredCapacityBytes, granularity);
    }

    public static WindowsPlaceholderMappedRing Create(long configuredCapacityBytes)
    {
        WindowsNativeMethods.GetSystemInfo(out var systemInfo);
        var granularity = checked((long)systemInfo.dwAllocationGranularity);
        var alignedCapacity = AlignUp(configuredCapacityBytes, granularity);
        var totalReservedBytes = checked((nuint)(alignedCapacity * 2));

        var reservedView = WindowsNativeMethods.VirtualAlloc2(
            WindowsNativeMethods.CurrentProcessPseudoHandle,
            IntPtr.Zero,
            totalReservedBytes,
            MemReserve | MemReservePlaceholder,
            PageNoAccess,
            IntPtr.Zero,
            0);
        if (reservedView == IntPtr.Zero)
        {
            ThrowLastWin32Error("VirtualAlloc2 reserve placeholder range");
        }

        var secondPlaceholderBase = IntPtr.Add(reservedView, checked((int)alignedCapacity));
        if (!WindowsNativeMethods.VirtualFree(
                secondPlaceholderBase,
                checked((nuint)alignedCapacity),
                MemRelease | MemPreservePlaceholder))
        {
            ThrowLastWin32Error("VirtualFree split placeholder");
        }

        var dataMappingHandle = WindowsNativeMethods.CreateFileMapping(
            WindowsNativeMethods.InvalidHandleValue,
            IntPtr.Zero,
            PageReadWrite,
            0,
            checked((uint)alignedCapacity),
            null);
        if (dataMappingHandle == IntPtr.Zero || dataMappingHandle == new IntPtr(-1))
        {
            ThrowLastWin32Error("CreateFileMapping data section");
        }

        var firstView = WindowsNativeMethods.MapViewOfFile3(
            dataMappingHandle,
            WindowsNativeMethods.CurrentProcessPseudoHandle,
            reservedView,
            0,
            checked((nuint)alignedCapacity),
            MemReplacePlaceholder,
            PageReadWrite,
            IntPtr.Zero,
            0);
        if (firstView == IntPtr.Zero)
        {
            ThrowLastWin32Error("MapViewOfFile3 first placeholder replacement");
        }

        var secondView = WindowsNativeMethods.MapViewOfFile3(
            dataMappingHandle,
            WindowsNativeMethods.CurrentProcessPseudoHandle,
            secondPlaceholderBase,
            0,
            checked((nuint)alignedCapacity),
            MemReplacePlaceholder,
            PageReadWrite,
            IntPtr.Zero,
            0);
        if (secondView == IntPtr.Zero)
        {
            ThrowLastWin32Error("MapViewOfFile3 second placeholder replacement");
        }

        var controlMappingHandle = WindowsNativeMethods.CreateFileMapping(
            WindowsNativeMethods.InvalidHandleValue,
            IntPtr.Zero,
            PageReadWrite,
            0,
            4_096,
            null);
        if (controlMappingHandle == IntPtr.Zero || controlMappingHandle == new IntPtr(-1))
        {
            ThrowLastWin32Error("CreateFileMapping control section");
        }

        var controlView = WindowsNativeMethods.MapViewOfFile(
            controlMappingHandle,
            FileMapAllAccess,
            0,
            0,
            new UIntPtr(4_096));
        if (controlView == IntPtr.Zero)
        {
            ThrowLastWin32Error("MapViewOfFile control section");
        }

        return new WindowsPlaceholderMappedRing(
            alignedCapacity,
            granularity,
            dataMappingHandle,
            controlMappingHandle,
            reservedView,
            controlView);
    }

    public bool VerifyAliasing()
    {
        unsafe
        {
            var firstByte = (byte*)_reservedView.ToPointer();
            var aliasByte = (byte*)IntPtr.Add(_reservedView, checked((int)CapacityBytes)).ToPointer();
            var original = *firstByte;
            *firstByte = 0x5A;
            var aliasMatches = *aliasByte == 0x5A;
            *firstByte = original;
            return aliasMatches;
        }
    }

    public RingWriteResult Write(ReadOnlySpan<byte> payload)
    {
        if (payload.Length > CapacityBytes)
        {
            throw new InvalidOperationException(
                $"Payload length {payload.Length} exceeds aligned capacity {CapacityBytes}.");
        }

        long startOffset;
        bool wrapOccurred;
        while (true)
        {
            var headReserved = AtomicReadInt64(_headReservedAddress);
            var tailConsumed = AtomicReadInt64(_tailConsumedAddress);
            var usedBytes = headReserved - tailConsumed;
            if (usedBytes + payload.Length <= CapacityBytes)
            {
                startOffset = headReserved;
                AtomicWriteInt64(_headReservedAddress, headReserved + payload.Length);
                break;
            }

            AtomicIncrement(_producerWaitAddress);
            WaitOnInt64(_tailConsumedAddress, tailConsumed, Infinite);
        }

        wrapOccurred = (startOffset % CapacityBytes) + payload.Length > CapacityBytes;
        if (wrapOccurred)
        {
            AtomicIncrement(_wrapWriteAddress);
        }

        unsafe
        {
            var destination = new Span<byte>((void*)IntPtr.Add(_reservedView, checked((int)(startOffset % CapacityBytes))), payload.Length);
            payload.CopyTo(destination);
        }

        var publishedEnd = startOffset + payload.Length;
        AtomicWriteInt64(_headPublishedAddress, publishedEnd);
        AtomicIncrement(_headWakeAddress);
        WindowsNativeMethods.WakeByAddressSingle(_headPublishedAddress);
        return new RingWriteResult
        {
            AbsoluteStartOffset = startOffset,
            AbsoluteEndOffset = publishedEnd,
            WrapOccurred = wrapOccurred
        };
    }

    public void AdvanceTail(long absoluteOffset)
    {
        AtomicWriteInt64(_tailConsumedAddress, absoluteOffset);
        AtomicIncrement(_tailWakeAddress);
        WindowsNativeMethods.WakeByAddressSingle(_tailConsumedAddress);
    }

    public void WaitForHeadAdvanceOrWake()
    {
        var observed = AtomicReadInt64(_headPublishedAddress);
        AtomicIncrement(_consumerWaitAddress);
        WaitOnInt64(_headPublishedAddress, observed, 250);
    }

    public void WakeConsumer()
    {
        AtomicIncrement(_headWakeAddress);
        WindowsNativeMethods.WakeByAddressSingle(_headPublishedAddress);
    }

    public byte[] CopyAbsoluteRange(long absoluteStartOffset, int length)
    {
        var bytes = new byte[length];
        unsafe
        {
            var source = new ReadOnlySpan<byte>((void*)IntPtr.Add(_reservedView, checked((int)(absoluteStartOffset % CapacityBytes))), length);
            source.CopyTo(bytes);
        }

        return bytes;
    }

    public void Dispose()
    {
        if (_controlView != IntPtr.Zero)
        {
            WindowsNativeMethods.UnmapViewOfFile(_controlView);
        }

        if (_reservedView != IntPtr.Zero)
        {
            WindowsNativeMethods.UnmapViewOfFile(_reservedView);
            WindowsNativeMethods.UnmapViewOfFile(IntPtr.Add(_reservedView, checked((int)CapacityBytes)));
        }

        if (_controlMappingHandle != IntPtr.Zero)
        {
            WindowsNativeMethods.CloseHandle(_controlMappingHandle);
        }

        if (_dataMappingHandle != IntPtr.Zero)
        {
            WindowsNativeMethods.CloseHandle(_dataMappingHandle);
        }
    }

    private static long AlignUp(long value, long alignment)
    {
        if (alignment <= 0)
        {
            throw new ArgumentOutOfRangeException(nameof(alignment));
        }

        var remainder = value % alignment;
        return remainder == 0 ? value : checked(value + alignment - remainder);
    }

    private static unsafe long AtomicReadInt64(IntPtr address)
        => Interlocked.Read(ref *(long*)address.ToPointer());

    private static unsafe void AtomicWriteInt64(IntPtr address, long value)
        => Interlocked.Exchange(ref *(long*)address.ToPointer(), value);

    private static unsafe void AtomicIncrement(IntPtr address)
        => Interlocked.Increment(ref *(long*)address.ToPointer());

    private static unsafe void WaitOnInt64(IntPtr address, long compareValue, uint timeoutMilliseconds)
    {
        var compare = compareValue;
        var comparePtr = (IntPtr)(&compare);
        _ = WindowsNativeMethods.WaitOnAddress(address, comparePtr, (nuint)sizeof(long), timeoutMilliseconds);
    }

    private static void ThrowLastWin32Error(string operation)
        => throw new InvalidOperationException($"{operation} failed with Win32 error {Marshal.GetLastWin32Error()}.");
}

internal sealed record RingWriteResult
{
    public long AbsoluteStartOffset { get; init; }
    public long AbsoluteEndOffset { get; init; }
    public bool WrapOccurred { get; init; }
}

internal static class WindowsNativeMethods
{
    public static readonly IntPtr InvalidHandleValue = new(-1);
    public static readonly IntPtr CurrentProcessPseudoHandle = new(-1);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern IntPtr CreateFileMapping(
        IntPtr hFile,
        IntPtr lpFileMappingAttributes,
        uint flProtect,
        uint dwMaximumSizeHigh,
        uint dwMaximumSizeLow,
        string? lpName);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool CloseHandle(IntPtr hObject);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern IntPtr MapViewOfFile(
        IntPtr hFileMappingObject,
        uint dwDesiredAccess,
        uint dwFileOffsetHigh,
        uint dwFileOffsetLow,
        UIntPtr dwNumberOfBytesToMap);

    [DllImport("kernel32.dll", SetLastError = true)]
    public static extern bool UnmapViewOfFile(IntPtr lpBaseAddress);

    [DllImport("kernelbase.dll", SetLastError = true)]
    public static extern IntPtr VirtualAlloc2(
        IntPtr process,
        IntPtr baseAddress,
        nuint size,
        uint allocationType,
        uint pageProtection,
        IntPtr extendedParameters,
        uint parameterCount);

    [DllImport("kernelbase.dll", SetLastError = true)]
    public static extern bool VirtualFree(IntPtr address, nuint size, uint freeType);

    [DllImport("kernelbase.dll", SetLastError = true)]
    public static extern IntPtr MapViewOfFile3(
        IntPtr fileMapping,
        IntPtr process,
        IntPtr baseAddress,
        ulong offset,
        nuint viewSize,
        uint allocationType,
        uint pageProtection,
        IntPtr extendedParameters,
        uint parameterCount);

    [DllImport("kernel32.dll")]
    public static extern void GetSystemInfo(out SYSTEM_INFO lpSystemInfo);

    [DllImport("api-ms-win-core-synch-l1-2-0.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool WaitOnAddress(
        IntPtr address,
        IntPtr compareAddress,
        nuint addressSize,
        uint dwMilliseconds);

    [DllImport("api-ms-win-core-synch-l1-2-0.dll")]
    public static extern void WakeByAddressSingle(IntPtr address);
}

[StructLayout(LayoutKind.Sequential)]
internal struct SYSTEM_INFO
{
    public ushort wProcessorArchitecture;
    public ushort wReserved;
    public uint dwPageSize;
    public IntPtr lpMinimumApplicationAddress;
    public IntPtr lpMaximumApplicationAddress;
    public IntPtr dwActiveProcessorMask;
    public uint dwNumberOfProcessors;
    public uint dwProcessorType;
    public uint dwAllocationGranularity;
    public ushort wProcessorLevel;
    public ushort wProcessorRevision;
}

internal sealed class SelfTestSurfaceMetadata
{
    public required string SchemaVersion { get; init; }
    public required string SurfaceId { get; init; }

    public static SelfTestSurfaceMetadata Load(string filePath)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(filePath));
        var root = document.RootElement;
        return new SelfTestSurfaceMetadata
        {
            SchemaVersion = root.GetProperty("schemaVersion").GetString() ?? string.Empty,
            SurfaceId = root.GetProperty("surfaceId").GetString() ?? string.Empty
        };
    }
}

internal sealed class SelfTestGroundTruthLedger
{
    public required string SchemaVersion { get; init; }

    public static SelfTestGroundTruthLedger Load(string filePath)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(filePath));
        var root = document.RootElement;
        return new SelfTestGroundTruthLedger
        {
            SchemaVersion = root.GetProperty("schemaVersion").GetString() ?? string.Empty
        };
    }
}

internal sealed record WindowsZeroCopyRingConfig
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string ScenarioId { get; init; } = string.Empty;
    public string SurfaceId { get; init; } = string.Empty;
    public string GroundTruthSchemaVersion { get; init; } = string.Empty;
    public int GoverningDefaultBlockDurationMilliseconds { get; init; }
    public int ConfiguredBlockDurationMilliseconds { get; init; }
    public long BlockDurationTicks { get; init; }
    public int ConfiguredCapacityBytes { get; init; }
    public long RequiredThreeBlockCapacityBytes { get; init; }
    public long AlignedCapacityBytes { get; init; }
    public long AllocationGranularityBytes { get; init; }
    public int PacketCount { get; init; }
    public int PacketSpacingMilliseconds { get; init; }
    public int PacketPayloadBytes { get; init; }
    public int PersistenceDelayMilliseconds { get; init; }
    public int PersistenceHoldUntilActiveBlockId { get; init; }
    public bool PressureHarnessEnabled { get; init; }
    public bool LiveLongPacketPressureEnabled { get; init; }
    public int LongPacketPersistenceBytesPerSecond { get; init; }
    public string Topology { get; init; } = string.Empty;
    public string StreamId { get; init; } = string.Empty;
    public string MappingMode { get; init; } = string.Empty;
    public string ControlMappingMode { get; init; } = string.Empty;
    public string TimingSource { get; init; } = string.Empty;
    public string WaitPrimitive { get; init; } = string.Empty;
    public string ExportBoundary { get; init; } = string.Empty;
    public string PacketHarnessManifestPath { get; init; } = string.Empty;
    public string PacketHarnessSchedulePath { get; init; } = string.Empty;
    public string PacketHarnessSourceShortPath { get; init; } = string.Empty;
    public string PacketHarnessSourceLongPath { get; init; } = string.Empty;
    public string PacketHarnessPayloadSourceMode { get; init; } = string.Empty;
    public string PacketHarnessPayloadCorpusId { get; init; } = string.Empty;
    public string PacketHarnessRateProfileId { get; init; } = string.Empty;
}

internal sealed record WindowsZeroCopyShortRingReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string GeneratedAtUtc { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string SurfaceMetadataPath { get; init; } = string.Empty;
    public string GroundTruthLedgerPath { get; init; } = string.Empty;
    public string ScenarioId { get; init; } = string.Empty;
    public string StreamId { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string Topology { get; init; } = string.Empty;
    public string MappingMode { get; init; } = string.Empty;
    public string ControlMappingMode { get; init; } = string.Empty;
    public string WaitPrimitive { get; init; } = string.Empty;
    public string ExportBoundary { get; init; } = string.Empty;
    public int GoverningDefaultBlockDurationMilliseconds { get; init; }
    public int ConfiguredBlockDurationMilliseconds { get; init; }
    public int ConfiguredCapacityBytes { get; init; }
    public long AlignedCapacityBytes { get; init; }
    public long AllocationGranularityBytes { get; init; }
    public bool AliasCheckPassed { get; init; }
    public bool WrapObserved { get; init; }
    public bool ProducerWaitObserved { get; init; }
    public bool ConsumerWaitObserved { get; init; }
    public long HeadWakeCount { get; init; }
    public long TailWakeCount { get; init; }
    public double BlockBoundaryVariationPercent { get; init; }
    public bool SteadyStateReached { get; init; }
    public long? SteadyStateReachedAtBlockId { get; init; }
    public bool BoundaryTriggerPlacementObserved { get; init; }
    public int RolloverCount { get; init; }
    public bool CurrentPlusNextPinApplied { get; init; }
    public string RecoveryFixtureMode { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public string ConfigPath { get; init; } = string.Empty;
    public string BlockClockSummaryPath { get; init; } = string.Empty;
    public string BlockJournalPath { get; init; } = string.Empty;
    public string EventWindowJournalPath { get; init; } = string.Empty;
    public string PersistenceJournalPath { get; init; } = string.Empty;
    public string PressureJournalPath { get; init; } = string.Empty;
    public string ActionLogPath { get; init; } = string.Empty;
    public string PersistedRangeIndexPath { get; init; } = string.Empty;
    public string PressureClassificationPath { get; init; } = string.Empty;
    public string RecoveryClassificationPath { get; init; } = string.Empty;
    public string SourceShortPacketPath { get; init; } = string.Empty;
    public WindowsZeroCopyPacketHarnessSummary PacketHarnessSummary { get; init; } = new();
    public string ReceiptPath { get; init; } = string.Empty;
    public WindowsZeroCopyPressureSummary PressureSummary { get; init; } = new();
    public WindowsZeroCopyRecoveryClassificationSummary RecoveryClassificationSummary { get; init; } = new();
    public WindowsZeroCopyDualPacketBridgeSummary DualPacketBridgeSummary { get; init; } = new();
    public WindowsZeroCopyBlockSummary[] BlockSummaries { get; init; } = Array.Empty<WindowsZeroCopyBlockSummary>();
    public WindowsZeroCopyEventWindowSummary[] EventWindowSummaries { get; init; } = Array.Empty<WindowsZeroCopyEventWindowSummary>();
    public string[] BlockArtifactPaths { get; init; } = Array.Empty<string>();
    public WindowsZeroCopyShortRingConsoleSummary ConsoleSummary { get; init; } = new();
}

internal sealed record WindowsZeroCopyShortRingConsoleSummary
{
    public string AttemptId { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string ScenarioId { get; init; } = string.Empty;
    public string StreamId { get; init; } = string.Empty;
    public string Topology { get; init; } = string.Empty;
    public string MappingMode { get; init; } = string.Empty;
    public bool WrapObserved { get; init; }
    public bool ProducerWaitObserved { get; init; }
    public bool ConsumerWaitObserved { get; init; }
    public bool SteadyStateReached { get; init; }
    public int RolloverCount { get; init; }
    public bool BoundaryTriggerPlacementObserved { get; init; }
    public string ConfigPath { get; init; } = string.Empty;
    public string BlockClockSummaryPath { get; init; } = string.Empty;
    public string BlockJournalPath { get; init; } = string.Empty;
    public string EventWindowJournalPath { get; init; } = string.Empty;
    public string PersistenceJournalPath { get; init; } = string.Empty;
    public string PressureJournalPath { get; init; } = string.Empty;
    public string ActionLogPath { get; init; } = string.Empty;
    public string PersistedRangeIndexPath { get; init; } = string.Empty;
    public string PressureClassificationPath { get; init; } = string.Empty;
    public string RecoveryClassificationPath { get; init; } = string.Empty;
    public string SourceShortPacketPath { get; init; } = string.Empty;
    public WindowsZeroCopyPacketHarnessSummary PacketHarnessSummary { get; init; } = new();
    public WindowsZeroCopyPressureSummary PressureSummary { get; init; } = new();
    public WindowsZeroCopyRecoveryClassificationSummary RecoveryClassificationSummary { get; init; } = new();
    public WindowsZeroCopyDualPacketBridgeSummary DualPacketBridgeSummary { get; init; } = new();
    public string[] BlockArtifactPaths { get; init; } = Array.Empty<string>();
}

internal sealed record WindowsZeroCopyPacketHarnessSummary
{
    public string ManifestPath { get; init; } = string.Empty;
    public string SchedulePath { get; init; } = string.Empty;
    public string SourceShortPacketPath { get; init; } = string.Empty;
    public string SourceLongPacketPath { get; init; } = string.Empty;
    public string PayloadSourceMode { get; init; } = string.Empty;
    public string PayloadCorpusId { get; init; } = string.Empty;
    public string RateProfileId { get; init; } = string.Empty;
}

internal sealed record WindowsZeroCopyPressureSummary
{
    public string ClassificationOutcome { get; init; } = string.Empty;
    public string AdmissionControlStatus { get; init; } = string.Empty;
    public long RequiredThreeBlockCapacityBytes { get; init; }
    public bool ReclaimPressureObserved { get; init; }
    public int ReclaimPressureEventCount { get; init; }
    public bool ProducerBlockedUnderPressure { get; init; }
    public string ShortPacketContinuityStatus { get; init; } = string.Empty;
    public bool LongPacketLagObserved { get; init; }
    public long[] LongPacketIncompleteBlockIds { get; init; } = Array.Empty<long>();
    public string[] LongPacketLiveBlockPaths { get; init; } = Array.Empty<string>();
    public string LongPacketPressureDisposition { get; init; } = string.Empty;
    public bool PinnedShortOverwritePrevented { get; init; }
    public string RecommendedRunAuthorityStatus { get; init; } = string.Empty;
}

internal sealed record WindowsZeroCopyRecoveryClassificationSummary
{
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public int CompleteArtifactCount { get; init; }
    public int IncompleteArtifactCount { get; init; }
    public int OrphanedArtifactCount { get; init; }
    public int MissingCommittedArtifactCount { get; init; }
}

internal sealed record WindowsZeroCopyDualPacketBridgeSummary
{
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public bool SharedBlockClock { get; init; }
    public string ManifestPath { get; init; } = string.Empty;
    public string CorrelationReceiptPath { get; init; } = string.Empty;
    public string ShortPacketPath { get; init; } = string.Empty;
    public string LongPacketPath { get; init; } = string.Empty;
    public long[] SharedPersistedBlockIds { get; init; } = Array.Empty<long>();
}

internal sealed record WindowsZeroCopyBlockClockSummary
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string ScenarioId { get; init; } = string.Empty;
    public string ScenarioDescription { get; init; } = string.Empty;
    public int GoverningDefaultBlockDurationMilliseconds { get; init; }
    public int ConfiguredBlockDurationMilliseconds { get; init; }
    public long BlockDurationTicks { get; init; }
    public int TriggerPacketIndex { get; init; }
    public long? TriggerBlockId { get; init; }
    public ulong? TriggerTick64 { get; init; }
    public long? TriggerTicksIntoBlock { get; init; }
    public long? TriggerTicksUntilBoundary { get; init; }
    public bool BoundaryTriggerPlacementObserved { get; init; }
    public bool SteadyStateReached { get; init; }
    public long? SteadyStateReachedAtBlockId { get; init; }
    public int RolloverCount { get; init; }
    public int TotalBlocksStarted { get; init; }
    public int LiveBlockHighWatermark { get; init; }
    public double BlockBoundaryVariationPercent { get; init; }
    public long[] ReclaimEligibleBlockIds { get; init; } = Array.Empty<long>();
    public long[] ReclaimedBlockIds { get; init; } = Array.Empty<long>();
    public long[] ResolvedEventWindowBlockIds { get; init; } = Array.Empty<long>();
    public WindowsZeroCopyBlockClockStateSummary[] FinalBlockStates { get; init; } = Array.Empty<WindowsZeroCopyBlockClockStateSummary>();
}

internal sealed record WindowsZeroCopyBlockClockStateSummary
{
    public long BlockId { get; init; }
    public string State { get; init; } = string.Empty;
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
    public long StartOffset { get; init; }
    public long EndOffset { get; init; }
}

internal sealed record WindowsZeroCopyBlockSummary
{
    public long BlockId { get; init; }
    public string State { get; init; } = string.Empty;
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
    public long StartOffset { get; init; }
    public long EndOffset { get; init; }
    public int PinCount { get; init; }
    public string PersistDisposition { get; init; } = string.Empty;
    public string? RelativeBlockPath { get; init; }
    public string[] EventWindowIds { get; init; } = Array.Empty<string>();
    public int PayloadBytes { get; init; }
    public bool PayloadVerifiedAgainstSource { get; init; }
}

internal sealed record WindowsZeroCopyEventWindowSummary
{
    public string EventWindowId { get; init; } = string.Empty;
    public string EventSource { get; init; } = string.Empty;
    public string PersistSetId { get; init; } = string.Empty;
    public long CurrentBlockId { get; init; }
    public long ReservedNextBlockId { get; init; }
    public ulong TriggerPacketSequence { get; init; }
    public long[] ResolvedBlockIds { get; init; } = Array.Empty<long>();
}

internal sealed record BlockJournalEntry
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string EntryKind { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public long BlockId { get; init; }
    public string State { get; init; } = string.Empty;
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
    public long StartOffset { get; init; }
    public long EndOffset { get; init; }
    public int PinCount { get; init; }
    public string PersistDisposition { get; init; } = string.Empty;
    public string[] EventWindowIds { get; init; } = Array.Empty<string>();
    public string? RelativeBlockPath { get; init; }
    public int PayloadBytes { get; init; }
    public bool PayloadVerifiedAgainstSource { get; init; }
}

internal sealed record EventWindowJournalEntry
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string EntryKind { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string EventWindowId { get; init; } = string.Empty;
    public string EventSource { get; init; } = string.Empty;
    public long CurrentBlockId { get; init; }
    public long ReservedNextBlockId { get; init; }
    public long? AttachedNextBlockId { get; init; }
    public ulong TriggerPacketSequence { get; init; }
    public ulong TriggerTick64 { get; init; }
}

internal sealed record PersistenceJournalEntry
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string EntryKind { get; init; } = string.Empty;
    public string EntrySource { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public long BlockId { get; init; }
    public string? RelativePartialPath { get; init; }
    public string? RelativeFinalPath { get; init; }
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
    public int PayloadBytes { get; init; }
    public uint PayloadCrc32C { get; init; }
    public string? FooterMagic { get; init; }
}

internal sealed record PressureJournalEntry
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string EntryKind { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public long? BlockId { get; init; }
    public int LiveBlockCount { get; init; }
    public long HeadPublished { get; init; }
    public long TailConsumed { get; init; }
    public string BlockingReason { get; init; } = string.Empty;
    public string ShortPacketContinuityStatus { get; init; } = string.Empty;
    public bool LongPacketLagObserved { get; init; }
    public long[] LongPacketIncompleteBlockIds { get; init; } = Array.Empty<long>();
    public long[] LongPacketPersistedBlockIds { get; init; } = Array.Empty<long>();
    public string LongPacketPressureDisposition { get; init; } = string.Empty;
    public string? RelativeLongPacketBlockPath { get; init; }
    public int LongPacketPayloadBytes { get; init; }
    public uint LongPacketPayloadCrc32C { get; init; }
}

internal sealed record PersistedRangeIndex
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string ActionLogPath { get; init; } = string.Empty;
    public int ActionLogEntryCount { get; init; }
    public PersistedRangeExportedArtifacts ExportedArtifacts { get; init; } = new();
    public PersistedRangeEventWindow[] EventWindows { get; init; } = Array.Empty<PersistedRangeEventWindow>();
}

internal sealed record PersistedRangeEventWindow
{
    public string EventWindowId { get; init; } = string.Empty;
    public string EventSource { get; init; } = string.Empty;
    public string PersistSetId { get; init; } = string.Empty;
    public long CurrentBlockId { get; init; }
    public long ReservedNextBlockId { get; init; }
    public ulong TriggerPacketSequence { get; init; }
    public ulong TriggerTick64 { get; init; }
    public long[] ResolvedBlockIds { get; init; } = Array.Empty<long>();
    public string[] ActionIds { get; init; } = Array.Empty<string>();
    public PersistedRangeBlock[] PersistedBlocks { get; init; } = Array.Empty<PersistedRangeBlock>();
    public PersistedRangeExportedFrame[] ExportedFrames { get; init; } = Array.Empty<PersistedRangeExportedFrame>();
}

internal sealed record PersistedRangeBlock
{
    public long BlockId { get; init; }
    public string RelativeBlockPath { get; init; } = string.Empty;
    public string ShortPacketRelativeBlockPath { get; init; } = string.Empty;
    public string? LongPacketRelativeBlockPath { get; init; }
    public long StartOffset { get; init; }
    public long EndOffset { get; init; }
    public int PayloadBytes { get; init; }
    public bool PayloadVerifiedAgainstSource { get; init; }
    public int LongPacketPayloadBytes { get; init; }
    public bool PersistedAcrossBothStreams { get; init; }
    public ulong[] ExportedFrameIds { get; init; } = Array.Empty<ulong>();
    public ulong[] PayloadDescriptorIds { get; init; } = Array.Empty<ulong>();
}

internal sealed record PersistedRangeExportedArtifacts
{
    public string ShortPacketPath { get; init; } = string.Empty;
    public string LongPacketPath { get; init; } = string.Empty;
    public string ManifestPath { get; init; } = string.Empty;
    public string CorrelationReceiptPath { get; init; } = string.Empty;
    public string ShortPacketAnalysisSummaryPath { get; init; } = string.Empty;
    public string BridgeReceiptPath { get; init; } = string.Empty;
    public string PrimaryAnalysisSurface { get; init; } = string.Empty;
}

internal sealed record PersistedRangeExportedFrame
{
    public ulong FrameId { get; init; }
    public long BlockId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public ulong TimingTicks64 { get; init; }
    public ulong ShortFrameStartPacketSequence { get; init; }
    public ulong[] LongPayloadPacketSequences { get; init; } = Array.Empty<ulong>();
    public ulong ShortFrameEndPacketSequence { get; init; }
    public string CorrelationOutcome { get; init; } = string.Empty;
    public string DriftClass { get; init; } = string.Empty;
}

internal sealed record WindowsZeroCopyRecoveryClassification
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RecoveryFixtureMode { get; init; } = string.Empty;
    public string ArtifactDirectory { get; init; } = string.Empty;
    public string PersistenceJournalPath { get; init; } = string.Empty;
    public string BlockJournalPath { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public int CompleteArtifactCount { get; init; }
    public int IncompleteArtifactCount { get; init; }
    public int OrphanedArtifactCount { get; init; }
    public string[] MissingCommittedArtifactPaths { get; init; } = Array.Empty<string>();
    public WindowsZeroCopyRecoveryArtifactSummary[] Artifacts { get; init; } = Array.Empty<WindowsZeroCopyRecoveryArtifactSummary>();
}

internal sealed record WindowsZeroCopyRecoveryArtifactSummary
{
    public string RelativePath { get; init; } = string.Empty;
    public string FileKind { get; init; } = string.Empty;
    public long? BlockId { get; init; }
    public string Classification { get; init; } = string.Empty;
    public int FileBytes { get; init; }
    public bool HeaderMagicValid { get; init; }
    public bool FooterMagicValid { get; init; }
    public bool CompletionMarkerValid { get; init; }
    public uint PayloadCrc32C { get; init; }
    public bool PayloadCrc32CValid { get; init; }
    public bool JournalPromotedFinalObserved { get; init; }
    public bool BlockPersistedObserved { get; init; }
}

internal sealed record WindowsZeroCopyPressureClassification
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string PressureJournalPath { get; init; } = string.Empty;
    public int ConfiguredCapacityBytes { get; init; }
    public long AlignedCapacityBytes { get; init; }
    public long RequiredThreeBlockCapacityBytes { get; init; }
    public string AdmissionControlStatus { get; init; } = string.Empty;
    public bool ReclaimPressureObserved { get; init; }
    public int ReclaimPressureEventCount { get; init; }
    public long? OldestBlockedBlockId { get; init; }
    public string? BlockingReason { get; init; }
    public bool ProducerBlockedUnderPressure { get; init; }
    public bool ProducerWaitObserved { get; init; }
    public bool ConsumerWaitObserved { get; init; }
    public string ShortPacketContinuityStatus { get; init; } = string.Empty;
    public bool LongPacketLagObserved { get; init; }
    public long[] LongPacketIncompleteBlockIds { get; init; } = Array.Empty<long>();
    public long[] LongPacketPersistedBlockIds { get; init; } = Array.Empty<long>();
    public string[] LongPacketLiveBlockPaths { get; init; } = Array.Empty<string>();
    public string LongPacketPressureDisposition { get; init; } = string.Empty;
    public bool PinnedShortOverwritePrevented { get; init; }
    public string ClassificationOutcome { get; init; } = string.Empty;
    public string RecommendedRunAuthorityStatus { get; init; } = string.Empty;
}

internal sealed class BlockArtifactInspection
{
    public long? BlockId { get; set; }
    public bool HeaderMagicValid { get; set; }
    public bool FooterMagicValid { get; set; }
    public bool CompletionMarkerValid { get; set; }
    public uint PayloadCrc32C { get; set; }
    public bool PayloadCrc32CValid { get; set; }
}

internal sealed record WindowsZeroCopyActionLogEntry
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string ActionId { get; init; } = string.Empty;
    public string EventWindowId { get; init; } = string.Empty;
    public string EventSource { get; init; } = string.Empty;
    public string ActionKind { get; init; } = string.Empty;
    public string PersistSetId { get; init; } = string.Empty;
    public long CurrentBlockId { get; init; }
    public long ReservedNextBlockId { get; init; }
    public ulong TriggerPacketSequence { get; init; }
    public ulong TriggerTick64 { get; init; }
    public long[] ResolvedBlockIds { get; init; } = Array.Empty<long>();
    public ulong[] FrameIds { get; init; } = Array.Empty<ulong>();
    public ulong[] PayloadDescriptorIds { get; init; } = Array.Empty<ulong>();
    public string ManifestPath { get; init; } = string.Empty;
    public string CorrelationReceiptPath { get; init; } = string.Empty;
    public string ShortPacketPath { get; init; } = string.Empty;
    public string LongPacketPath { get; init; } = string.Empty;
    public string ShortPacketAnalysisSummaryPath { get; init; } = string.Empty;
    public string BridgeReceiptPath { get; init; } = string.Empty;
    public string PrimaryAnalysisSurface { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = string.Empty;
}

internal sealed record WindowsZeroCopyDualPacketBridgeRuntime
{
    public WindowsZeroCopyDualPacketBridgeReceipt Receipt { get; init; } = new();
    public WindowsZeroCopyDualPacketManifest Manifest { get; init; } = new();
    public WindowsZeroCopyDualPacketCorrelationReceipt CorrelationReceipt { get; init; } = new();
    public WindowsZeroCopyDualPacketAnalysisSummary AnalysisSummary { get; init; } = new();
    public BridgeFrame[] Frames { get; init; } = Array.Empty<BridgeFrame>();
}

internal sealed record BridgeFrame
{
    public long BlockId { get; init; }
    public ulong FrameId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public ulong TimingTicks64 { get; init; }
    public string AnnotationText { get; init; } = string.Empty;
    public string? TriggerText { get; init; }
    public int TriggerKeyCode { get; init; }
    public int CursorX { get; init; }
    public int CursorY { get; init; }
    public bool IncludeClick { get; init; }
    public uint EventCode { get; init; }
    public byte[] FramePayload { get; init; } = Array.Empty<byte>();
}

internal sealed record BridgePacketBuffer
{
    public DualPacketStreamId StreamId { get; init; }
    public DualPacketKind PacketKind { get; init; }
    public ulong WriterLocalSequence { get; init; }
    public ulong TimingTicks64 { get; init; }
    public ulong FrameId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public byte[] PacketBytes { get; init; } = Array.Empty<byte>();
}

internal sealed class BridgeBlockRuntime
{
    public long BlockId { get; init; }
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
    public long StartOffset { get; init; }
    public long EndOffset { get; set; }
    public HashSet<ulong> FrameIds { get; } = new();
}

internal sealed record BridgeStreamPersistResult
{
    public BridgeStreamBlockSummary[] BlockSummaries { get; init; } = Array.Empty<BridgeStreamBlockSummary>();
}

internal sealed record BridgeStreamBlockSummary
{
    public long BlockId { get; init; }
    public string RelativeBlockPath { get; init; } = string.Empty;
    public int PayloadBytes { get; init; }
    public bool PayloadVerifiedAgainstSource { get; init; }
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
}

internal sealed record WindowsZeroCopyDualPacketBridgeReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public bool SharedBlockClock { get; init; }
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string ShortPacketPath { get; init; } = string.Empty;
    public string LongPacketPath { get; init; } = string.Empty;
    public string ManifestPath { get; init; } = string.Empty;
    public string CorrelationReceiptPath { get; init; } = string.Empty;
    public string ShortPacketAnalysisSummaryPath { get; init; } = string.Empty;
    public string BridgeReceiptPath { get; init; } = string.Empty;
    public WindowsZeroCopyDualPacketSharedBlockDescriptor[] SharedBlockDescriptors { get; init; } = Array.Empty<WindowsZeroCopyDualPacketSharedBlockDescriptor>();
    public WindowsZeroCopyDualPacketStreamSummary ShortStreamSummary { get; init; } = new();
    public WindowsZeroCopyDualPacketStreamSummary LongStreamSummary { get; init; } = new();
}

internal sealed record WindowsZeroCopyDualPacketSharedBlockDescriptor
{
    public long BlockId { get; init; }
    public long StartTick64 { get; init; }
    public long EndTick64 { get; init; }
    public string? ShortPacketRelativeBlockPath { get; init; }
    public string? LongPacketRelativeBlockPath { get; init; }
    public int ShortPacketPayloadBytes { get; init; }
    public int LongPacketPayloadBytes { get; init; }
    public bool PersistedAcrossBothStreams { get; init; }
}

internal sealed record WindowsZeroCopyDualPacketStreamSummary
{
    public string StreamId { get; init; } = string.Empty;
    public string RelativePath { get; init; } = string.Empty;
    public int PacketCount { get; init; }
    public ulong FirstWriterLocalSequence { get; init; }
    public ulong LastWriterLocalSequence { get; init; }
    public ulong FirstTimingTicks64 { get; init; }
    public ulong LastTimingTicks64 { get; init; }
    public string[] PacketKindsRetained { get; init; } = Array.Empty<string>();
    public string[] BlockArtifactPaths { get; init; } = Array.Empty<string>();
}

internal sealed record WindowsZeroCopyDualPacketManifest
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string TimingAuthorityId { get; init; } = string.Empty;
    public string TriggerSessionId { get; init; } = string.Empty;
    public string PrimaryAnalysisSurface { get; init; } = string.Empty;
    public WindowsZeroCopyDualPacketStreamArtifact[] StreamArtifacts { get; init; } = Array.Empty<WindowsZeroCopyDualPacketStreamArtifact>();
}

internal sealed record WindowsZeroCopyDualPacketStreamArtifact
{
    public string StreamId { get; init; } = string.Empty;
    public string RelativePath { get; init; } = string.Empty;
    public string Role { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string WireClass { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public int PacketCount { get; init; }
    public ulong FirstWriterLocalSequence { get; init; }
    public ulong LastWriterLocalSequence { get; init; }
    public ulong FirstTimingTicks64 { get; init; }
    public ulong LastTimingTicks64 { get; init; }
    public string[] PacketKindsRetained { get; init; } = Array.Empty<string>();
    public ulong FrameRangeStart { get; init; }
    public ulong FrameRangeEnd { get; init; }
}

internal sealed record WindowsZeroCopyDualPacketCorrelationReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string TimingAuthorityId { get; init; } = string.Empty;
    public string TriggerSessionId { get; init; } = string.Empty;
    public ulong TriggerIssuedTick { get; init; }
    public ulong ShortWriterAcknowledgedTick { get; init; }
    public ulong LongWriterAcknowledgedTick { get; init; }
    public ulong ShortWriterStartObservedTick { get; init; }
    public ulong LongWriterStartObservedTick { get; init; }
    public long StartSkewTicks { get; init; }
    public WindowsZeroCopyDualPacketFrameCorrelation[] FrameCorrelations { get; init; } = Array.Empty<WindowsZeroCopyDualPacketFrameCorrelation>();
}

internal sealed record WindowsZeroCopyDualPacketFrameCorrelation
{
    public ulong FrameId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public ulong ShortFrameStartPacketSequence { get; init; }
    public ulong[] LongPayloadPacketSequences { get; init; } = Array.Empty<ulong>();
    public ulong ShortFrameEndPacketSequence { get; init; }
    public string CorrelationOutcome { get; init; } = string.Empty;
    public string DriftClass { get; init; } = string.Empty;
}

internal sealed record WindowsZeroCopyDualPacketAnalysisSummary
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AnalysisSource { get; init; } = string.Empty;
    public int PacketCount { get; init; }
    public int FrameCount { get; init; }
    public Dictionary<string, int> CountsByPacketKind { get; init; } = new(StringComparer.Ordinal);
    public WindowsZeroCopyDualPacketTimelineEntry[] Timeline { get; init; } = Array.Empty<WindowsZeroCopyDualPacketTimelineEntry>();
}

internal sealed record WindowsZeroCopyDualPacketTimelineEntry
{
    public ulong WriterLocalSequence { get; init; }
    public string PacketKind { get; init; } = string.Empty;
    public ulong FrameId { get; init; }
    public ulong TimingTicks64 { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public string? Text { get; init; }
}

internal static class JsonOptions
{
    public static readonly JsonSerializerOptions Default = new()
    {
        WriteIndented = true
    };

    public static readonly JsonSerializerOptions Compact = new()
    {
        WriteIndented = false
    };
}

internal static class Crc32CProof
{
    private const uint Polynomial = 0x82F63B78;
    private static readonly uint[] Table = BuildTable();

    public static uint Compute(ReadOnlySpan<byte> data)
    {
        var crc = 0xFFFFFFFFu;
        foreach (var value in data)
        {
            var tableIndex = (crc ^ value) & 0xFF;
            crc = Table[tableIndex] ^ (crc >> 8);
        }

        return ~crc;
    }

    private static uint[] BuildTable()
    {
        var table = new uint[256];
        for (uint index = 0; index < table.Length; index += 1)
        {
            var value = index;
            for (var bit = 0; bit < 8; bit += 1)
            {
                value = (value & 1) != 0
                    ? (value >> 1) ^ Polynomial
                    : value >> 1;
            }

            table[index] = value;
        }

        return table;
    }
}
