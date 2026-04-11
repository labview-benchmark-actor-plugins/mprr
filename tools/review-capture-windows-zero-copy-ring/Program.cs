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
    public string OutputDirectory { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string ScenarioId { get; init; } = ProofScenarioDefinition.WarmupCurrentPlusNextId;
    public string RecoveryFixtureMode { get; init; } = RecoveryFixtureModes.None;
    public int ConfiguredCapacityBytes { get; init; } = 58_000;
    public int BlockDurationMilliseconds { get; init; } = 45_000;
    public int PacketCount { get; init; } = 12;
    public int PacketSpacingMilliseconds { get; init; } = 40;
    public int PacketPayloadBytes { get; init; } = 6_144;

    public static string GetUsage()
        => string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureWindowsZeroCopyRing.dll --surface-metadata-path <path> --ground-truth-ledger-path <path> --output-dir <path> --attempt-id <id> [--scenario <id>] [--recovery-fixture-mode <none|mixed>] [--configured-capacity-bytes <n>] [--block-duration-milliseconds <n>] [--packet-count <n>] [--packet-spacing-milliseconds <n>] [--packet-payload-bytes <n>] [--help]",
            string.Empty,
            "Retain one Windows-hosted short-packet zero-copy ring proof with governed lifecycle scenarios, logical block descriptors, current-plus-next pinning, staged block artifacts, persistence-journal receipts, and recovery classification.");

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
                case "--output-dir":
                    parsed = parsed with { OutputDirectory = Path.GetFullPath(RequireValue("--output-dir")) };
                    break;
                case "--attempt-id":
                    parsed = parsed with { AttemptId = RequireValue("--attempt-id") };
                    break;
                case "--scenario":
                    parsed = parsed with { ScenarioId = RequireValue("--scenario") };
                    break;
                case "--recovery-fixture-mode":
                    parsed = parsed with { RecoveryFixtureMode = RecoveryFixtureModes.Normalize(RequireValue("--recovery-fixture-mode")) };
                    break;
                case "--configured-capacity-bytes":
                    parsed = parsed with { ConfiguredCapacityBytes = int.Parse(RequireValue("--configured-capacity-bytes")) };
                    break;
                case "--block-duration-milliseconds":
                    parsed = parsed with { BlockDurationMilliseconds = int.Parse(RequireValue("--block-duration-milliseconds")) };
                    break;
                case "--packet-count":
                    parsed = parsed with { PacketCount = int.Parse(RequireValue("--packet-count")) };
                    break;
                case "--packet-spacing-milliseconds":
                    parsed = parsed with { PacketSpacingMilliseconds = int.Parse(RequireValue("--packet-spacing-milliseconds")) };
                    break;
                case "--packet-payload-bytes":
                    parsed = parsed with { PacketPayloadBytes = int.Parse(RequireValue("--packet-payload-bytes")) };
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

        if (parsed.ConfiguredCapacityBytes < 4_096)
        {
            throw new ArgumentException($"Configured capacity bytes must be >= 4096, got {parsed.ConfiguredCapacityBytes}.");
        }

        if (parsed.BlockDurationMilliseconds < 10)
        {
            throw new ArgumentException(
                $"Block duration milliseconds must be >= 10, got {parsed.BlockDurationMilliseconds}.");
        }

        if (parsed.PacketCount < 10)
        {
            throw new ArgumentException($"Packet count must be >= 10, got {parsed.PacketCount}.");
        }

        if (parsed.PacketSpacingMilliseconds < 1)
        {
            throw new ArgumentException(
                $"Packet spacing milliseconds must be >= 1, got {parsed.PacketSpacingMilliseconds}.");
        }

        if (parsed.PacketPayloadBytes < 1_024)
        {
            throw new ArgumentException($"Packet payload bytes must be >= 1024, got {parsed.PacketPayloadBytes}.");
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
    public const string BoundaryCrossingCurrentPlusNextId = "boundary-crossing-current-plus-next";

    public required string ScenarioId { get; init; }
    public required string Description { get; init; }
    public required int TriggerPacketIndex { get; init; }
    public required int MinimumPacketCount { get; init; }
    public required bool RequiresSteadyState { get; init; }
    public required bool RequiresBoundaryTriggerPlacement { get; init; }

    public long ExpectedCurrentBlockId
        => TriggerPacketIndex / WindowsZeroCopyShortRingProof.PacketsPerLogicalBlock;

    public long ExpectedReservedNextBlockId
        => ExpectedCurrentBlockId + 1;

    public static ProofScenarioDefinition Resolve(string scenarioId, int packetCount)
    {
        var scenario = scenarioId switch
        {
            WarmupCurrentPlusNextId => new ProofScenarioDefinition
            {
                ScenarioId = WarmupCurrentPlusNextId,
                Description = "Trigger during warm-up before the three-block horizon is fully populated.",
                TriggerPacketIndex = 1,
                MinimumPacketCount = 12,
                RequiresSteadyState = false,
                RequiresBoundaryTriggerPlacement = false
            },
            SteadyStateCurrentPlusNextId => new ProofScenarioDefinition
            {
                ScenarioId = SteadyStateCurrentPlusNextId,
                Description = "Trigger in steady state after the three-block horizon is fully populated.",
                TriggerPacketIndex = 7,
                MinimumPacketCount = 15,
                RequiresSteadyState = true,
                RequiresBoundaryTriggerPlacement = false
            },
            BoundaryCrossingCurrentPlusNextId => new ProofScenarioDefinition
            {
                ScenarioId = BoundaryCrossingCurrentPlusNextId,
                Description = "Trigger at the end of one steady-state block so the reserved-next block must attach across the rollover boundary.",
                TriggerPacketIndex = 8,
                MinimumPacketCount = 15,
                RequiresSteadyState = true,
                RequiresBoundaryTriggerPlacement = true
            },
            _ => throw new ArgumentException(
                $"Unsupported proof scenario '{scenarioId}'. Supported scenarios: {WarmupCurrentPlusNextId}, {SteadyStateCurrentPlusNextId}, {BoundaryCrossingCurrentPlusNextId}.")
        };

        if (packetCount < scenario.MinimumPacketCount)
        {
            throw new ArgumentException(
                $"Scenario '{scenario.ScenarioId}' requires packet-count >= {scenario.MinimumPacketCount}, got {packetCount}.");
        }

        return scenario;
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
    private const string PersistedRangeIndexSchema = "mprr-windows-zero-copy-persisted-range-index-v1";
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
        var scenario = ProofScenarioDefinition.Resolve(options.ScenarioId, options.PacketCount);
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
        var controlDirectory = Path.Combine(options.OutputDirectory, "control");
        Directory.CreateDirectory(shortPacketDirectory);
        Directory.CreateDirectory(shortPacketBlockDirectory);
        Directory.CreateDirectory(controlDirectory);

        var configPath = Path.Combine(options.OutputDirectory, "ring-buffer-config.json");
        var blockClockSummaryPath = Path.Combine(controlDirectory, "block-clock-summary.json");
        var blockJournalPath = Path.Combine(controlDirectory, "block-journal.jsonl");
        var eventWindowJournalPath = Path.Combine(controlDirectory, "event-window-journal.jsonl");
        var persistenceJournalPath = Path.Combine(controlDirectory, "persistence-journal.jsonl");
        var persistedRangeIndexPath = Path.Combine(controlDirectory, "persisted-range-index.json");
        var recoveryClassificationPath = Path.Combine(controlDirectory, "recovery-classification.json");
        var sourceShortPacketPath = Path.Combine(shortPacketDirectory, "source-short.tdms");
        var receiptPath = Path.Combine(options.OutputDirectory, "windows-zero-copy-short-ring-receipt.json");

        var packetSpacingTicks = ConvertMillisecondsToTicks(options.PacketSpacingMilliseconds);
        var blockDurationTicks = ConvertMillisecondsToTicks(options.BlockDurationMilliseconds);

        var packets = BuildSyntheticShortPackets(options, metadata, ledger, packetSpacingTicks, scenario);
        var writer = new DualPacketStreamWriter();
        var writeResult = writer.WritePackets(sourceShortPacketPath, DualPacketStreamId.ShortPacket, packets.Select(entry => entry.Spec).ToArray());
        var sourceShortPacketBytes = File.ReadAllBytes(sourceShortPacketPath);
        var packetBuffers = packets
            .Select((entry, index) =>
            {
                var packetRecord = writeResult.Packets[index];
                var packetStart = checked((int)packetRecord.PacketByteOffset);
                var packetLength = checked((int)packetRecord.PacketSpanBytes);
                return entry with
                {
                    PacketBytes = sourceShortPacketBytes.AsSpan(packetStart, packetLength).ToArray()
                };
            })
            .ToArray();

        using var ring = WindowsPlaceholderMappedRing.Create(options.ConfiguredCapacityBytes);
        var aliasCheckPassed = ring.VerifyAliasing();

        var config = new WindowsZeroCopyRingConfig
        {
            SchemaVersion = "mprr-windows-zero-copy-ring-config-v1",
            AttemptId = options.AttemptId,
            ScenarioId = scenario.ScenarioId,
            SurfaceId = metadata.SurfaceId,
            GroundTruthSchemaVersion = ledger.SchemaVersion,
            GoverningDefaultBlockDurationMilliseconds = GovernedDefaultBlockDurationMilliseconds,
            ConfiguredBlockDurationMilliseconds = options.BlockDurationMilliseconds,
            BlockDurationTicks = blockDurationTicks,
            ConfiguredCapacityBytes = options.ConfiguredCapacityBytes,
            AlignedCapacityBytes = ring.CapacityBytes,
            AllocationGranularityBytes = ring.AllocationGranularityBytes,
            PacketCount = packetBuffers.Length,
            PacketSpacingMilliseconds = options.PacketSpacingMilliseconds,
            PacketPayloadBytes = options.PacketPayloadBytes,
            Topology = "SPSC",
            StreamId = "short-packet",
            MappingMode = "pagefile-backed-placeholder-double-map",
            ControlMappingMode = "pagefile-backed-single-view",
            TimingSource = "synthetic-monotonic-stopwatch-derived",
            WaitPrimitive = "WaitOnAddress",
            ExportBoundary = "beneath-current-dual-packet-path"
        };
        WriteJson(configPath, config);

        var blockJournal = new JsonlJournalWriter(blockJournalPath);
        var eventJournal = new JsonlJournalWriter(eventWindowJournalPath);
        var persistenceJournal = new JsonlJournalWriter(persistenceJournalPath);
        var state = new ProofState(
            options.AttemptId,
            options.OutputDirectory,
            blockDurationTicks,
            sourceShortPacketBytes,
            shortPacketBlockDirectory,
            blockJournal,
            eventJournal,
            persistenceJournal,
            scenario,
            options.RecoveryFixtureMode);

        state.BeginInitialBlock(0, 0);

        var consumerThread = new Thread(() => RunPersistenceConsumer(state, ring))
        {
            IsBackground = true,
            Name = "mprr-windows-zero-copy-short-ring-consumer"
        };
        consumerThread.Start();

        try
        {
            foreach (var packet in packetBuffers)
            {
                state.AdvanceBlocksToTick(packet.LogicalTick64, ring.HeadPublished);
                if (packet.PacketIndex == scenario.TriggerPacketIndex)
                {
                    state.TriggerSyntheticEvent(packet);
                }

                var write = ring.Write(packet.PacketBytes);
                state.RecordPacketWrite(packet, write.AbsoluteStartOffset, write.AbsoluteEndOffset, write.WrapOccurred);
            }

            state.FinalizeActiveBlock(
                checked(packetBuffers[^1].LogicalTick64 + (ulong)packetSpacingTicks),
                ring.HeadPublished);
        }
        finally
        {
            state.MarkProducerCompleted();
            ring.WakeConsumer();
            consumerThread.Join();
        }

        InjectRecoveryFixtures(state, options.RecoveryFixtureMode);
        var persistedRangeIndex = state.BuildPersistedRangeIndex();
        WriteJson(persistedRangeIndexPath, persistedRangeIndex);
        var recoveryClassification = BuildRecoveryClassification(state, persistenceJournalPath, blockJournalPath);
        WriteJson(recoveryClassificationPath, recoveryClassification);

        var blockVariationPercentObserved = state.ComputeBoundaryVariationPercent(blockDurationTicks);
        var blockClockSummary = state.BuildBlockClockSummary(
            options,
            blockVariationPercentObserved,
            GovernedDefaultBlockDurationMilliseconds);
        WriteJson(blockClockSummaryPath, blockClockSummary);
        var scenarioSatisfied = state.ValidateScenario(persistedRangeIndex);
        var authoritativeOutcome = aliasCheckPassed
            && state.WrapObserved
            && ring.ConsumerWaitCount > 0
            && ring.ProducerWaitCount > 0
            && blockVariationPercentObserved <= 5.0
            && string.Equals(recoveryClassification.AuthoritativeOutcome, "authoritative", StringComparison.Ordinal)
            && scenarioSatisfied
                ? "authoritative"
                : "non-authoritative";

        var receipt = state.BuildReceipt(
            options,
            ring,
            aliasCheckPassed,
            configPath,
            blockClockSummaryPath,
            blockJournalPath,
            eventWindowJournalPath,
            persistenceJournalPath,
            persistedRangeIndexPath,
            recoveryClassificationPath,
            sourceShortPacketPath,
            receiptPath,
            recoveryClassification,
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
            lock (state.SyncRoot)
            {
                blockToPersist = state.FindNextPersistableBlock();
                state.TryReclaimOldestBlock(ring);
                shouldExit = state.ProducerCompleted && blockToPersist is null && !state.HasPendingPersistableBlocks();
            }

            if (blockToPersist is not null)
            {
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

    private static SyntheticShortPacket[] BuildSyntheticShortPackets(
        CliOptions options,
        SelfTestSurfaceMetadata metadata,
        SelfTestGroundTruthLedger ledger,
        long packetSpacingTicks,
        ProofScenarioDefinition scenario)
    {
        var packets = new List<SyntheticShortPacket>(options.PacketCount);
        for (var index = 0; index < options.PacketCount; index += 1)
        {
            var packetKind = index == scenario.TriggerPacketIndex
                ? DualPacketKind.GovernedTrigger
                : DualPacketKind.OperatorAnnotation;
            var logicalTick64 = checked((ulong)(index * packetSpacingTicks));
            var payloadDescriptorId = checked((ulong)(10_000 + index));
            var blockHint = index / PacketsPerLogicalBlock;
            var fillerLength = Math.Max(512, options.PacketPayloadBytes - 256);
            var repeated = new string((char)('A' + (index % 26)), fillerLength);
            var text = string.Join(
                "|",
                $"attempt={options.AttemptId}",
                $"surface={metadata.SurfaceId}",
                $"ledger={ledger.SchemaVersion}",
                $"packet={index + 1}",
                $"blockHint={blockHint}",
                $"kind={DualPacketNames.GetPacketKindName(packetKind)}",
                $"filler={repeated}");
            var payload = DualPacketPayloadCodec.EncodeTextPayload(
                checked((uint)(index + 1)),
                packetKind == DualPacketKind.GovernedTrigger ? 0x47u : 0x41u,
                0,
                text);
            packets.Add(new SyntheticShortPacket
            {
                PacketIndex = index,
                LogicalTick64 = logicalTick64,
                Spec = new DualPacketSpec
                {
                    StreamId = DualPacketStreamId.ShortPacket,
                    PacketKind = packetKind,
                    Flags = 0,
                    WriterLocalSequence = checked((ulong)(index + 1)),
                    TimingTicks64 = logicalTick64,
                    FrameId = 0,
                    PayloadDescriptorId = payloadDescriptorId,
                    Payload = payload
                }
            });
        }

        return packets.ToArray();
    }

    private static long ConvertMillisecondsToTicks(int milliseconds)
        => checked((long)Math.Round(milliseconds * (double)Stopwatch.Frequency / 1000.0));

    private static void WriteJson<T>(string filePath, T value)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(filePath))!);
        File.WriteAllText(filePath, JsonSerializer.Serialize(value, JsonOptions.Default), new UTF8Encoding(false));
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
        string shortPacketBlockDirectory,
        JsonlJournalWriter blockJournal,
        JsonlJournalWriter eventWindowJournal,
        JsonlJournalWriter persistenceJournal,
        ProofScenarioDefinition scenario,
        string recoveryFixtureMode = RecoveryFixtureModes.None)
    {
        AttemptId = attemptId;
        OutputDirectory = outputDirectory;
        BlockDurationTicks = blockDurationTicks;
        SourceShortPacketBytes = sourceShortPacketBytes;
        ShortPacketBlockDirectory = shortPacketBlockDirectory;
        BlockJournal = blockJournal;
        EventWindowJournal = eventWindowJournal;
        PersistenceJournal = persistenceJournal;
        Scenario = scenario;
        RecoveryFixtureMode = recoveryFixtureMode;
    }

    public object SyncRoot { get; } = new();
    public string AttemptId { get; }
    public string OutputDirectory { get; }
    public long BlockDurationTicks { get; }
    public byte[] SourceShortPacketBytes { get; }
    public string ShortPacketBlockDirectory { get; }
    public JsonlJournalWriter BlockJournal { get; }
    public JsonlJournalWriter EventWindowJournal { get; }
    public JsonlJournalWriter PersistenceJournal { get; }
    public ProofScenarioDefinition Scenario { get; }
    public string RecoveryFixtureMode { get; }
    public List<LogicalBlockRuntime> Blocks { get; } = new();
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
            if (!oldest.IsReclaimable)
            {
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

    public PersistedRangeIndex BuildPersistedRangeIndex()
        => new()
        {
            SchemaVersion = "mprr-windows-zero-copy-persisted-range-index-v1",
            AttemptId = AttemptId,
            EventWindows = EventWindows.Select(window =>
            {
                var persistedBlocks = Blocks
                    .Where(block => window.ResolvedBlockIds.Contains(block.BlockId) && !string.IsNullOrWhiteSpace(block.RelativeBlockPath))
                    .OrderBy(block => block.BlockId)
                    .Select(block => new PersistedRangeBlock
                    {
                        BlockId = block.BlockId,
                        RelativeBlockPath = block.RelativeBlockPath!,
                        StartOffset = block.StartOffset,
                        EndOffset = block.EndOffset,
                        PayloadBytes = block.PayloadBytes,
                        PayloadVerifiedAgainstSource = block.PayloadVerifiedAgainstSource
                    })
                    .ToArray();
                return new PersistedRangeEventWindow
                {
                    EventWindowId = window.EventWindowId,
                    EventSource = window.EventSource,
                    CurrentBlockId = window.CurrentBlockId,
                    ReservedNextBlockId = window.ReservedNextBlockId,
                    TriggerPacketSequence = window.TriggerPacketSequence,
                    PersistedBlocks = persistedBlocks
                };
            }).ToArray()
        };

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
        WindowsPlaceholderMappedRing ring,
        bool aliasCheckPassed,
        string configPath,
        string blockClockSummaryPath,
        string blockJournalPath,
        string eventWindowJournalPath,
        string persistenceJournalPath,
        string persistedRangeIndexPath,
        string recoveryClassificationPath,
        string sourceShortPacketPath,
        string receiptPath,
        WindowsZeroCopyRecoveryClassification recoveryClassification,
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
            ConfiguredBlockDurationMilliseconds = options.BlockDurationMilliseconds,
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
            PersistedRangeIndexPath = Path.GetRelativePath(OutputDirectory, persistedRangeIndexPath).Replace('\\', '/'),
            RecoveryClassificationPath = Path.GetRelativePath(OutputDirectory, recoveryClassificationPath).Replace('\\', '/'),
            SourceShortPacketPath = Path.GetRelativePath(OutputDirectory, sourceShortPacketPath).Replace('\\', '/'),
            ReceiptPath = Path.GetRelativePath(OutputDirectory, receiptPath).Replace('\\', '/'),
            RecoveryClassificationSummary = new WindowsZeroCopyRecoveryClassificationSummary
            {
                AuthoritativeOutcome = recoveryClassification.AuthoritativeOutcome,
                CompleteArtifactCount = recoveryClassification.CompleteArtifactCount,
                IncompleteArtifactCount = recoveryClassification.IncompleteArtifactCount,
                OrphanedArtifactCount = recoveryClassification.OrphanedArtifactCount,
                MissingCommittedArtifactCount = recoveryClassification.MissingCommittedArtifactPaths.Length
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
                PersistedRangeIndexPath = "control/persisted-range-index.json",
                RecoveryClassificationPath = "control/recovery-classification.json",
                SourceShortPacketPath = "short-packet/source-short.tdms",
                RecoveryClassificationSummary = new WindowsZeroCopyRecoveryClassificationSummary
                {
                    AuthoritativeOutcome = recoveryClassification.AuthoritativeOutcome,
                    CompleteArtifactCount = recoveryClassification.CompleteArtifactCount,
                    IncompleteArtifactCount = recoveryClassification.IncompleteArtifactCount,
                    OrphanedArtifactCount = recoveryClassification.OrphanedArtifactCount,
                    MissingCommittedArtifactCount = recoveryClassification.MissingCommittedArtifactPaths.Length
                },
                BlockArtifactPaths = persistedBlocks.Select(block => block.RelativeBlockPath!).ToArray()
            }
        };
    }

    public WindowsZeroCopyBlockClockSummary BuildBlockClockSummary(
        CliOptions options,
        double blockBoundaryVariationPercent,
        int governingDefaultBlockDurationMilliseconds)
        => new()
        {
            SchemaVersion = "mprr-windows-zero-copy-block-clock-summary-v1",
            AttemptId = AttemptId,
            ScenarioId = Scenario.ScenarioId,
            ScenarioDescription = Scenario.Description,
            GoverningDefaultBlockDurationMilliseconds = governingDefaultBlockDurationMilliseconds,
            ConfiguredBlockDurationMilliseconds = options.BlockDurationMilliseconds,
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
        TriggerPacketSequence = triggerPacketSequence;
        TriggerTick64 = triggerTick64;
        ResolvedBlockIds.Add(currentBlockId);
    }

    public string EventWindowId { get; }
    public string EventSource { get; }
    public long CurrentBlockId { get; }
    public long ReservedNextBlockId { get; }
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
    public long ProducerWaitCount => AtomicReadInt64(_producerWaitAddress);
    public long ConsumerWaitCount => AtomicReadInt64(_consumerWaitAddress);
    public long HeadWakeCount => AtomicReadInt64(_headWakeAddress);
    public long TailWakeCount => AtomicReadInt64(_tailWakeAddress);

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
    public long AlignedCapacityBytes { get; init; }
    public long AllocationGranularityBytes { get; init; }
    public int PacketCount { get; init; }
    public int PacketSpacingMilliseconds { get; init; }
    public int PacketPayloadBytes { get; init; }
    public string Topology { get; init; } = string.Empty;
    public string StreamId { get; init; } = string.Empty;
    public string MappingMode { get; init; } = string.Empty;
    public string ControlMappingMode { get; init; } = string.Empty;
    public string TimingSource { get; init; } = string.Empty;
    public string WaitPrimitive { get; init; } = string.Empty;
    public string ExportBoundary { get; init; } = string.Empty;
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
    public string PersistedRangeIndexPath { get; init; } = string.Empty;
    public string RecoveryClassificationPath { get; init; } = string.Empty;
    public string SourceShortPacketPath { get; init; } = string.Empty;
    public string ReceiptPath { get; init; } = string.Empty;
    public WindowsZeroCopyRecoveryClassificationSummary RecoveryClassificationSummary { get; init; } = new();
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
    public string PersistedRangeIndexPath { get; init; } = string.Empty;
    public string RecoveryClassificationPath { get; init; } = string.Empty;
    public string SourceShortPacketPath { get; init; } = string.Empty;
    public WindowsZeroCopyRecoveryClassificationSummary RecoveryClassificationSummary { get; init; } = new();
    public string[] BlockArtifactPaths { get; init; } = Array.Empty<string>();
}

internal sealed record WindowsZeroCopyRecoveryClassificationSummary
{
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public int CompleteArtifactCount { get; init; }
    public int IncompleteArtifactCount { get; init; }
    public int OrphanedArtifactCount { get; init; }
    public int MissingCommittedArtifactCount { get; init; }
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

internal sealed record PersistedRangeIndex
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public PersistedRangeEventWindow[] EventWindows { get; init; } = Array.Empty<PersistedRangeEventWindow>();
}

internal sealed record PersistedRangeEventWindow
{
    public string EventWindowId { get; init; } = string.Empty;
    public string EventSource { get; init; } = string.Empty;
    public long CurrentBlockId { get; init; }
    public long ReservedNextBlockId { get; init; }
    public ulong TriggerPacketSequence { get; init; }
    public PersistedRangeBlock[] PersistedBlocks { get; init; } = Array.Empty<PersistedRangeBlock>();
}

internal sealed record PersistedRangeBlock
{
    public long BlockId { get; init; }
    public string RelativeBlockPath { get; init; } = string.Empty;
    public long StartOffset { get; init; }
    public long EndOffset { get; init; }
    public int PayloadBytes { get; init; }
    public bool PayloadVerifiedAgainstSource { get; init; }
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

internal sealed class BlockArtifactInspection
{
    public long? BlockId { get; set; }
    public bool HeaderMagicValid { get; set; }
    public bool FooterMagicValid { get; set; }
    public bool CompletionMarkerValid { get; set; }
    public uint PayloadCrc32C { get; set; }
    public bool PayloadCrc32CValid { get; set; }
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
