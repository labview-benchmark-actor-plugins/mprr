using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using ViHistorySuite.ReviewCaptureTransport;

internal static class FiniteResourcePressureFixture
{
    private static readonly DateTimeOffset SimulationStartedAtUtc = new(2026, 4, 10, 12, 0, 0, TimeSpan.Zero);
    private const string ReceiptSchemaVersion = "review-capture-transport-writer-reliability-receipt-v1";

    public static PressureFixtureSimulation BuildSimulation(string fixtureId, CliOptions options, string outputDirectory)
    {
        var configuration = PressureFixtureConfiguration.FromCliOptions(options);
        var setupProfile = PrepareSetupProfileReference(configuration.SetupProfilePath, outputDirectory);
        var packets = new List<TransportPacketSpec>(configuration.FrameCount * 2);
        var frameIntervals = new List<PressureFrameInterval>(configuration.FrameCount);

        ulong nextPacketSequence = 1;
        for (var frameIndex = 0; frameIndex < configuration.FrameCount; frameIndex += 1)
        {
            var imagePacket = new TransportPacketSpec
            {
                PacketSequence = nextPacketSequence,
                TimestampRelativeToSegment = ComputeNominalTimestampUs(frameIndex, configuration.TargetFps, intraFrameOffsetUs: 1),
                WireClass = TransportWireClass.Long,
                PacketKind = TransportPacketKind.FrameImage,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = (ulong)frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameImagePayload(
                    widthPixels: 320,
                    heightPixels: 240,
                    imageFormatCode: 1,
                    payloadEncodingCode: 0,
                    payloadBody: BuildFrameImageBody(frameIndex, configuration.FrameImageByteCount))
            };
            nextPacketSequence += 1;

            var frameEndPacket = new TransportPacketSpec
            {
                PacketSequence = nextPacketSequence,
                TimestampRelativeToSegment = ComputeNominalTimestampUs(frameIndex, configuration.TargetFps, intraFrameOffsetUs: 2),
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.FrameEnd,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = (ulong)frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameEndPayload(
                    frameFlags: FrameEndFrameFlags.AuthoritativeImage,
                    clickFlags: 0,
                    keyFlags: 0,
                    latestSourceCursorX: 640 + frameIndex,
                    latestSourceCursorY: 360 + frameIndex,
                    latestMappedVmClientX: 608 + frameIndex,
                    latestMappedVmClientY: 344 + frameIndex,
                    latestKeyCode: 0,
                    latestUnicodeScalar: 0)
            };
            nextPacketSequence += 1;

            packets.Add(imagePacket);
            packets.Add(frameEndPacket);

            var intervalByteCount = ComputePacketFootprint(imagePacket) + ComputePacketFootprint(frameEndPacket);
            var captureCompletedAtUtc = SimulationStartedAtUtc.AddMilliseconds(frameIndex * configuration.NominalFrameIntervalMilliseconds);
            var flushCompletedAtUtc = captureCompletedAtUtc.AddMilliseconds(configuration.SinkSpillLagMilliseconds);
            frameIntervals.Add(new PressureFrameInterval
            {
                FrameIndex = frameIndex,
                CaptureCompletedAtUtc = captureCompletedAtUtc,
                FlushCompletedAtUtc = flushCompletedAtUtc,
                FrameIntervalByteCount = intervalByteCount
            });
        }

        var simulationTelemetry = Simulate(configuration, frameIntervals);
        return new PressureFixtureSimulation
        {
            FixtureId = fixtureId,
            Packets = packets.ToArray(),
            SetupProfile = setupProfile,
            TargetFps = configuration.TargetFps,
            FrameCount = configuration.FrameCount,
            FrameImageByteCount = configuration.FrameImageByteCount,
            MaxRamMiB = configuration.MaxRamMiB,
            MaxRamBytes = configuration.MaxRamBytes,
            TargetTailFrames = configuration.TargetTailFrames,
            MinTailFrames = configuration.MinTailFrames,
            SinkSpillLagMilliseconds = configuration.SinkSpillLagMilliseconds,
            NominalFrameIntervalMilliseconds = configuration.NominalFrameIntervalMilliseconds,
            GoverningFrameIntervalByteCount = simulationTelemetry.GoverningFrameIntervalByteCount,
            EffectiveCapacityFrames = simulationTelemetry.EffectiveCapacityFrames,
            MaximumObservedPendingFrames = simulationTelemetry.MaximumObservedPendingFrames,
            MaximumObservedPendingBytes = simulationTelemetry.MaximumObservedPendingBytes,
            PendingSamples = simulationTelemetry.PendingSamples,
            SteadyStateWindowFrameCount = simulationTelemetry.SteadyStateWindowFrameCount,
            SteadyStateWindowStartFrameIndex = simulationTelemetry.SteadyStateWindowStartFrameIndex,
            SteadyStateWindowEndFrameIndex = simulationTelemetry.SteadyStateWindowEndFrameIndex,
            LateWindowPendingFrameSlopePerFrame = simulationTelemetry.LateWindowPendingFrameSlopePerFrame,
            LateWindowPendingByteSlopePerFrame = simulationTelemetry.LateWindowPendingByteSlopePerFrame,
            MemoryGrowthClassification = simulationTelemetry.MemoryGrowthClassification,
            BacklogEvents = simulationTelemetry.BacklogEvents,
            OverflowEvents = simulationTelemetry.OverflowEvents,
            AverageObservedFlushLatencyMilliseconds = simulationTelemetry.AverageObservedFlushLatencyMilliseconds,
            MaximumObservedFlushLatencyMilliseconds = simulationTelemetry.MaximumObservedFlushLatencyMilliseconds,
            TailFloorSatisfied = simulationTelemetry.TailFloorSatisfied,
            RunAuthorityStatus = simulationTelemetry.RunAuthorityStatus,
            SimulationStartedAtUtc = SimulationStartedAtUtc,
            SimulationCompletedAtUtc = frameIntervals.Count == 0
                ? SimulationStartedAtUtc
                : frameIntervals[^1].FlushCompletedAtUtc
        };
    }

    public static TransportWriterReliabilityReceipt CreateReceipt(
        PressureFixtureSimulation simulation,
        TransportSegmentWriteResult writeResult,
        string relativeSegmentPath,
        string relativeCaptureBusPath,
        string relativeFixtureManifestPath)
    {
        var normalizedSegmentPath = NormalizeRelativePath(relativeSegmentPath);
        var normalizedCaptureBusPath = NormalizeRelativePath(relativeCaptureBusPath);
        var normalizedFixtureManifestPath = NormalizeRelativePath(relativeFixtureManifestPath);
        var plannedPacketCount = simulation.Packets.Count;
        var retainedPacketCount = writeResult.Packets.Length;
        var captureBusEntryCount = writeResult.CaptureBusEntries.Length;

        return new TransportWriterReliabilityReceipt
        {
            SchemaVersion = ReceiptSchemaVersion,
            FixtureId = simulation.FixtureId,
            TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            SetupProfile = simulation.SetupProfile,
            TargetFps = simulation.TargetFps,
            FrameCount = simulation.FrameCount,
            FrameImageByteCount = simulation.FrameImageByteCount,
            MaxRamMiB = simulation.MaxRamMiB,
            MaxRamBytes = simulation.MaxRamBytes,
            TargetTailFrames = simulation.TargetTailFrames,
            MinTailFrames = simulation.MinTailFrames,
            SinkSpillLagMilliseconds = simulation.SinkSpillLagMilliseconds,
            NominalFrameIntervalMilliseconds = simulation.NominalFrameIntervalMilliseconds,
            GoverningFrameIntervalByteCount = simulation.GoverningFrameIntervalByteCount,
            EffectiveCapacityFrames = simulation.EffectiveCapacityFrames,
            MaximumObservedPendingFrames = simulation.MaximumObservedPendingFrames,
            MaximumObservedPendingBytes = simulation.MaximumObservedPendingBytes,
            PendingSampleCount = simulation.PendingSamples.Length,
            PendingSamples = simulation.PendingSamples,
            SteadyStateWindowFrameCount = simulation.SteadyStateWindowFrameCount,
            SteadyStateWindowStartFrameIndex = simulation.SteadyStateWindowStartFrameIndex,
            SteadyStateWindowEndFrameIndex = simulation.SteadyStateWindowEndFrameIndex,
            LateWindowPendingFrameSlopePerFrame = simulation.LateWindowPendingFrameSlopePerFrame,
            LateWindowPendingByteSlopePerFrame = simulation.LateWindowPendingByteSlopePerFrame,
            MemoryGrowthClassification = simulation.MemoryGrowthClassification,
            BacklogEventCount = simulation.BacklogEvents.Length,
            BacklogEvents = simulation.BacklogEvents,
            OverflowEventCount = simulation.OverflowEvents.Length,
            OverflowEvents = simulation.OverflowEvents,
            AverageObservedFlushLatencyMilliseconds = simulation.AverageObservedFlushLatencyMilliseconds,
            MaximumObservedFlushLatencyMilliseconds = simulation.MaximumObservedFlushLatencyMilliseconds,
            TailFloorSatisfied = simulation.TailFloorSatisfied,
            RunAuthorityStatus = simulation.RunAuthorityStatus,
            PlannedPacketCount = plannedPacketCount,
            RetainedPacketCount = retainedPacketCount,
            CaptureBusEntryCount = captureBusEntryCount,
            SilentPacketLossDetected = retainedPacketCount != plannedPacketCount || captureBusEntryCount != plannedPacketCount,
            SegmentEnvelopeAuthoritativeOutcome = writeResult.AuthoritativeOutcome,
            SegmentEnvelopeCorruptionClass = writeResult.CorruptionClass,
            SegmentPath = normalizedSegmentPath,
            CaptureBusPath = normalizedCaptureBusPath,
            FixtureManifestPath = normalizedFixtureManifestPath,
            SimulationStartedAtUtc = simulation.SimulationStartedAtUtc,
            SimulationCompletedAtUtc = simulation.SimulationCompletedAtUtc
        };
    }

    private static PressureSimulationTelemetry Simulate(
        PressureFixtureConfiguration configuration,
        IReadOnlyList<PressureFrameInterval> frameIntervals)
    {
        var backlogEvents = new List<PressureBufferEvent>();
        var overflowEvents = new List<PressureBufferEvent>();
        var backlogEventKeys = new HashSet<string>(StringComparer.Ordinal);
        var overflowEventKeys = new HashSet<string>(StringComparer.Ordinal);
        var pendingIntervals = new Queue<PressureFrameInterval>();
        var pendingSamples = new List<PressurePendingSample>(frameIntervals.Count);
        long pendingBytes = 0;
        long maximumObservedPendingBytes = 0;
        var maximumObservedPendingFrames = 0;
        var governingFrameIntervalByteCount = frameIntervals.Count == 0 ? 0 : frameIntervals.Max(interval => interval.FrameIntervalByteCount);
        var effectiveCapacityFrames = governingFrameIntervalByteCount <= 0
            ? 0
            : (int)(configuration.MaxRamBytes / governingFrameIntervalByteCount);
        var backlogThresholdBytes = (long)Math.Floor(configuration.MaxRamBytes * 0.8d);

        foreach (var interval in frameIntervals)
        {
            while (pendingIntervals.Count > 0 && pendingIntervals.Peek().FlushCompletedAtUtc <= interval.CaptureCompletedAtUtc)
            {
                pendingBytes -= pendingIntervals.Dequeue().FrameIntervalByteCount;
            }

            pendingIntervals.Enqueue(interval);
            pendingBytes += interval.FrameIntervalByteCount;

            maximumObservedPendingFrames = Math.Max(maximumObservedPendingFrames, pendingIntervals.Count);
            maximumObservedPendingBytes = Math.Max(maximumObservedPendingBytes, pendingBytes);
            pendingSamples.Add(new PressurePendingSample
            {
                FrameIndex = interval.FrameIndex,
                ObservedAtUtc = interval.CaptureCompletedAtUtc,
                PendingFrames = pendingIntervals.Count,
                PendingBytes = pendingBytes
            });

            if (pendingIntervals.Count > configuration.TargetTailFrames)
            {
                AddEvent(
                    backlogEvents,
                    backlogEventKeys,
                    "pending-frames-exceeded-target-tail",
                    $"pending-frames-{pendingIntervals.Count}-exceeded-target-tail-{configuration.TargetTailFrames}",
                    interval.CaptureCompletedAtUtc);
            }

            if (pendingBytes >= backlogThresholdBytes)
            {
                AddEvent(
                    backlogEvents,
                    backlogEventKeys,
                    "pending-bytes-near-ram-ceiling",
                    $"pending-bytes-{pendingBytes}-near-ram-ceiling-{backlogThresholdBytes}",
                    interval.CaptureCompletedAtUtc);
            }

            if (pendingBytes > configuration.MaxRamBytes)
            {
                AddEvent(
                    overflowEvents,
                    overflowEventKeys,
                    "ram-budget-exceeded",
                    $"pending-bytes-{pendingBytes}-exceeded-max-ram-bytes-{configuration.MaxRamBytes}",
                    interval.CaptureCompletedAtUtc);
            }

            if (effectiveCapacityFrames > 0 && pendingIntervals.Count > effectiveCapacityFrames)
            {
                AddEvent(
                    overflowEvents,
                    overflowEventKeys,
                    "backlog-frames-exceeded-effective-capacity",
                    $"pending-frames-{pendingIntervals.Count}-exceeded-effective-capacity-{effectiveCapacityFrames}",
                    interval.CaptureCompletedAtUtc);
            }
        }

        if (effectiveCapacityFrames < configuration.MinTailFrames)
        {
            AddEvent(
                overflowEvents,
                overflowEventKeys,
                "effective-capacity-below-min-tail-floor",
                $"effective-capacity-{effectiveCapacityFrames}-below-min-tail-{configuration.MinTailFrames}",
                frameIntervals.Count == 0 ? SimulationStartedAtUtc : frameIntervals[^1].FlushCompletedAtUtc);
        }

        var runAuthorityStatus = overflowEvents.Count > 0
            ? "non-authoritative"
            : backlogEvents.Count > 0
                ? "diagnostic-only"
                : "authoritative";
        var steadyStateSamples = GetSteadyStateSamples(pendingSamples);
        var lateWindowPendingFrameSlopePerFrame = ComputeSlope(
            steadyStateSamples,
            sample => sample.PendingFrames);
        var lateWindowPendingByteSlopePerFrame = ComputeSlope(
            steadyStateSamples,
            sample => sample.PendingBytes);
        var memoryGrowthClassification = ClassifyMemoryGrowth(
            governingFrameIntervalByteCount,
            lateWindowPendingFrameSlopePerFrame,
            lateWindowPendingByteSlopePerFrame);

        return new PressureSimulationTelemetry
        {
            GoverningFrameIntervalByteCount = governingFrameIntervalByteCount,
            EffectiveCapacityFrames = effectiveCapacityFrames,
            MaximumObservedPendingFrames = maximumObservedPendingFrames,
            MaximumObservedPendingBytes = maximumObservedPendingBytes,
            PendingSamples = pendingSamples.ToArray(),
            SteadyStateWindowFrameCount = steadyStateSamples.Count,
            SteadyStateWindowStartFrameIndex = steadyStateSamples.Count == 0 ? -1 : steadyStateSamples[0].FrameIndex,
            SteadyStateWindowEndFrameIndex = steadyStateSamples.Count == 0 ? -1 : steadyStateSamples[^1].FrameIndex,
            LateWindowPendingFrameSlopePerFrame = lateWindowPendingFrameSlopePerFrame,
            LateWindowPendingByteSlopePerFrame = lateWindowPendingByteSlopePerFrame,
            MemoryGrowthClassification = memoryGrowthClassification,
            BacklogEvents = backlogEvents.ToArray(),
            OverflowEvents = overflowEvents.ToArray(),
            AverageObservedFlushLatencyMilliseconds = frameIntervals.Count == 0
                ? 0d
                : frameIntervals.Average(
                    interval => Math.Max(0d, (interval.FlushCompletedAtUtc - interval.CaptureCompletedAtUtc).TotalMilliseconds)),
            MaximumObservedFlushLatencyMilliseconds = frameIntervals.Count == 0
                ? 0d
                : frameIntervals.Max(
                    interval => Math.Max(0d, (interval.FlushCompletedAtUtc - interval.CaptureCompletedAtUtc).TotalMilliseconds)),
            TailFloorSatisfied = effectiveCapacityFrames >= configuration.MinTailFrames,
            RunAuthorityStatus = runAuthorityStatus
        };
    }

    private static IReadOnlyList<PressurePendingSample> GetSteadyStateSamples(
        IReadOnlyList<PressurePendingSample> pendingSamples)
    {
        if (pendingSamples.Count == 0)
        {
            return [];
        }

        var steadyStateSampleCount = Math.Min(
            pendingSamples.Count,
            Math.Max(4, (int)Math.Ceiling(pendingSamples.Count / 3d)));
        return pendingSamples.Skip(pendingSamples.Count - steadyStateSampleCount).ToArray();
    }

    private static double ComputeSlope(
        IReadOnlyList<PressurePendingSample> samples,
        Func<PressurePendingSample, double> selector)
    {
        if (samples.Count < 2)
        {
            return 0d;
        }

        return (selector(samples[^1]) - selector(samples[0])) / (samples.Count - 1);
    }

    private static string ClassifyMemoryGrowth(
        long governingFrameIntervalByteCount,
        double lateWindowPendingFrameSlopePerFrame,
        double lateWindowPendingByteSlopePerFrame)
    {
        var stableFrameThreshold = 0.05d;
        var stableByteThreshold = Math.Max(1d, governingFrameIntervalByteCount * 0.05d);
        if (Math.Abs(lateWindowPendingFrameSlopePerFrame) <= stableFrameThreshold
            && Math.Abs(lateWindowPendingByteSlopePerFrame) <= stableByteThreshold)
        {
            return "stable";
        }

        if (lateWindowPendingFrameSlopePerFrame > 0d || lateWindowPendingByteSlopePerFrame > 0d)
        {
            return "growing";
        }

        return "shrinking";
    }

    private static PressureSetupProfileReference PrepareSetupProfileReference(string setupProfilePath, string outputDirectory)
    {
        var resolvedSourcePath = Path.GetFullPath(setupProfilePath);
        if (!File.Exists(resolvedSourcePath))
        {
            throw new InvalidOperationException($"setup profile path does not exist: {resolvedSourcePath}");
        }

        var destinationPath = Path.Combine(outputDirectory, "setup-profile.json");
        if (!string.Equals(resolvedSourcePath, destinationPath, StringComparison.Ordinal))
        {
            File.Copy(resolvedSourcePath, destinationPath, overwrite: true);
        }

        using var document = JsonDocument.Parse(File.ReadAllText(destinationPath, Encoding.UTF8));
        var root = document.RootElement;
        return new PressureSetupProfileReference
        {
            Path = NormalizeRelativePath(Path.GetRelativePath(outputDirectory, destinationPath)),
            Sha256 = ComputeSha256(destinationPath),
            SchemaVersion = TryGetString(root, "schemaVersion"),
            HostPlatform = TryGetString(root, "hostPlatform"),
            CapturedAtUtc = TryGetDateTimeOffset(root, "capturedAtUtc"),
            ObservedDriveLetters = ExtractObservedDriveLetters(root)
        };
    }

    private static string[] ExtractObservedDriveLetters(JsonElement root)
    {
        if (!root.TryGetProperty("storageVolumes", out var storageVolumes) || storageVolumes.ValueKind != JsonValueKind.Array)
        {
            return [];
        }

        return storageVolumes
            .EnumerateArray()
            .Select(volume => TryGetString(volume, "driveLetter"))
            .Where(value => !string.IsNullOrWhiteSpace(value))
            .Select(value => value!.Trim().ToUpperInvariant())
            .Distinct(StringComparer.Ordinal)
            .ToArray();
    }

    private static void AddEvent(
        ICollection<PressureBufferEvent> events,
        ISet<string> seenKeys,
        string kind,
        string detail,
        DateTimeOffset observedAtUtc)
    {
        var key = $"{kind}:{detail}";
        if (!seenKeys.Add(key))
        {
            return;
        }

        events.Add(new PressureBufferEvent
        {
            Kind = kind,
            Detail = detail,
            ObservedAtUtc = observedAtUtc
        });
    }

    private static byte[] BuildFrameImageBody(int frameIndex, int byteCount)
    {
        var payload = new byte[byteCount];
        for (var index = 0; index < payload.Length; index += 1)
        {
            payload[index] = (byte)((frameIndex + index) % 251);
        }

        return payload;
    }

    private static ulong ComputeNominalTimestampUs(int frameIndex, double targetFps, ulong intraFrameOffsetUs)
    {
        var nominalMicroseconds = (decimal)frameIndex * 1_000_000m / (decimal)targetFps;
        return checked((ulong)Math.Round(nominalMicroseconds, MidpointRounding.AwayFromZero) + intraFrameOffsetUs);
    }

    private static int ComputePacketFootprint(TransportPacketSpec packet)
    {
        return checked(TransportBinaryLayout.PacketHeaderByteLength + (packet.Payload?.Length ?? 0));
    }

    private static string ComputeSha256(string filePath)
    {
        var bytes = File.ReadAllBytes(filePath);
        return Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    }

    private static string NormalizeRelativePath(string path)
    {
        return path.Replace('\\', '/');
    }

    private static string? TryGetString(JsonElement root, string propertyName)
    {
        return root.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.String
            ? property.GetString()
            : null;
    }

    private static DateTimeOffset? TryGetDateTimeOffset(JsonElement root, string propertyName)
    {
        if (!root.TryGetProperty(propertyName, out var property) || property.ValueKind != JsonValueKind.String)
        {
            return null;
        }

        return DateTimeOffset.TryParse(
            property.GetString(),
            CultureInfo.InvariantCulture,
            DateTimeStyles.RoundtripKind,
            out var parsed)
            ? parsed
            : null;
    }
}

internal sealed record PressureFixtureConfiguration
{
    public required string SetupProfilePath { get; init; }
    public required int FrameCount { get; init; }
    public required int FrameImageByteCount { get; init; }
    public required double TargetFps { get; init; }
    public required double MaxRamMiB { get; init; }
    public required long MaxRamBytes { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
    public required double SinkSpillLagMilliseconds { get; init; }
    public required double NominalFrameIntervalMilliseconds { get; init; }

    public static PressureFixtureConfiguration FromCliOptions(CliOptions options)
    {
        var setupProfilePath = options.SetupProfilePath;
        if (string.IsNullOrWhiteSpace(setupProfilePath))
        {
            throw new ArgumentException("--setup-profile-path is required for --fixture-kind finite-resource-pressure.");
        }

        var frameCount = options.FrameCount ?? 6;
        if (frameCount <= 0)
        {
            throw new ArgumentException("--frame-count must be greater than zero.");
        }

        var frameImageByteCount = options.FrameImageByteCount ?? 65_536;
        if (frameImageByteCount <= 0)
        {
            throw new ArgumentException("--frame-image-bytes must be greater than zero.");
        }

        var targetFps = options.TargetFps ?? 8d;
        if (targetFps <= 0d)
        {
            throw new ArgumentException("--target-fps must be greater than zero.");
        }

        var maxRamMiB = options.MaxRamMiB ?? 0.25d;
        if (maxRamMiB <= 0d)
        {
            throw new ArgumentException("--max-ram-mib must be greater than zero.");
        }

        var targetTailFrames = options.TargetTailFrames ?? 4;
        if (targetTailFrames <= 0)
        {
            throw new ArgumentException("--target-tail-frames must be greater than zero.");
        }

        var minTailFrames = options.MinTailFrames ?? Math.Max(1, Math.Min(targetTailFrames, 3));
        if (minTailFrames <= 0)
        {
            throw new ArgumentException("--min-tail-frames must be greater than zero.");
        }

        if (minTailFrames > targetTailFrames)
        {
            throw new ArgumentException("--min-tail-frames cannot exceed --target-tail-frames.");
        }

        var sinkSpillLagMilliseconds = options.SinkSpillLagMilliseconds ?? 400d;
        if (sinkSpillLagMilliseconds < 0d)
        {
            throw new ArgumentException("--sink-spill-lag-ms cannot be negative.");
        }

        var maxRamBytes = checked((long)Math.Floor(maxRamMiB * 1_048_576d));
        if (maxRamBytes <= 0)
        {
            throw new ArgumentException("--max-ram-mib resolved to zero bytes.");
        }

        return new PressureFixtureConfiguration
        {
            SetupProfilePath = Path.GetFullPath(setupProfilePath),
            FrameCount = frameCount,
            FrameImageByteCount = frameImageByteCount,
            TargetFps = targetFps,
            MaxRamMiB = maxRamMiB,
            MaxRamBytes = maxRamBytes,
            TargetTailFrames = targetTailFrames,
            MinTailFrames = minTailFrames,
            SinkSpillLagMilliseconds = sinkSpillLagMilliseconds,
            NominalFrameIntervalMilliseconds = 1_000d / targetFps
        };
    }
}

internal sealed record PressureFixtureSimulation
{
    public required string FixtureId { get; init; }
    public required IReadOnlyList<TransportPacketSpec> Packets { get; init; }
    public required PressureSetupProfileReference SetupProfile { get; init; }
    public required double TargetFps { get; init; }
    public required int FrameCount { get; init; }
    public required int FrameImageByteCount { get; init; }
    public required double MaxRamMiB { get; init; }
    public required long MaxRamBytes { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
    public required double SinkSpillLagMilliseconds { get; init; }
    public required double NominalFrameIntervalMilliseconds { get; init; }
    public required long GoverningFrameIntervalByteCount { get; init; }
    public required int EffectiveCapacityFrames { get; init; }
    public required int MaximumObservedPendingFrames { get; init; }
    public required long MaximumObservedPendingBytes { get; init; }
    public required PressurePendingSample[] PendingSamples { get; init; }
    public required int SteadyStateWindowFrameCount { get; init; }
    public required int SteadyStateWindowStartFrameIndex { get; init; }
    public required int SteadyStateWindowEndFrameIndex { get; init; }
    public required double LateWindowPendingFrameSlopePerFrame { get; init; }
    public required double LateWindowPendingByteSlopePerFrame { get; init; }
    public required string MemoryGrowthClassification { get; init; }
    public required PressureBufferEvent[] BacklogEvents { get; init; }
    public required PressureBufferEvent[] OverflowEvents { get; init; }
    public required double AverageObservedFlushLatencyMilliseconds { get; init; }
    public required double MaximumObservedFlushLatencyMilliseconds { get; init; }
    public required bool TailFloorSatisfied { get; init; }
    public required string RunAuthorityStatus { get; init; }
    public required DateTimeOffset SimulationStartedAtUtc { get; init; }
    public required DateTimeOffset SimulationCompletedAtUtc { get; init; }
}

internal sealed record PressureSimulationTelemetry
{
    public required long GoverningFrameIntervalByteCount { get; init; }
    public required int EffectiveCapacityFrames { get; init; }
    public required int MaximumObservedPendingFrames { get; init; }
    public required long MaximumObservedPendingBytes { get; init; }
    public required PressurePendingSample[] PendingSamples { get; init; }
    public required int SteadyStateWindowFrameCount { get; init; }
    public required int SteadyStateWindowStartFrameIndex { get; init; }
    public required int SteadyStateWindowEndFrameIndex { get; init; }
    public required double LateWindowPendingFrameSlopePerFrame { get; init; }
    public required double LateWindowPendingByteSlopePerFrame { get; init; }
    public required string MemoryGrowthClassification { get; init; }
    public required PressureBufferEvent[] BacklogEvents { get; init; }
    public required PressureBufferEvent[] OverflowEvents { get; init; }
    public required double AverageObservedFlushLatencyMilliseconds { get; init; }
    public required double MaximumObservedFlushLatencyMilliseconds { get; init; }
    public required bool TailFloorSatisfied { get; init; }
    public required string RunAuthorityStatus { get; init; }
}

internal sealed record PressureFrameInterval
{
    public required int FrameIndex { get; init; }
    public required DateTimeOffset CaptureCompletedAtUtc { get; init; }
    public required DateTimeOffset FlushCompletedAtUtc { get; init; }
    public required long FrameIntervalByteCount { get; init; }
}

internal sealed record PressureSetupProfileReference
{
    public required string Path { get; init; }
    public required string Sha256 { get; init; }
    public string? SchemaVersion { get; init; }
    public string? HostPlatform { get; init; }
    public DateTimeOffset? CapturedAtUtc { get; init; }
    public required string[] ObservedDriveLetters { get; init; }
}

internal sealed record PressurePendingSample
{
    public required int FrameIndex { get; init; }
    public required DateTimeOffset ObservedAtUtc { get; init; }
    public required int PendingFrames { get; init; }
    public required long PendingBytes { get; init; }
}

internal sealed record PressureBufferEvent
{
    public required string Kind { get; init; }
    public required string Detail { get; init; }
    public required DateTimeOffset ObservedAtUtc { get; init; }
}

internal sealed record TransportWriterReliabilityReceipt
{
    public required string SchemaVersion { get; init; }
    public required string FixtureId { get; init; }
    public required string TransportSchemaId { get; init; }
    public required PressureSetupProfileReference SetupProfile { get; init; }
    public required double TargetFps { get; init; }
    public required int FrameCount { get; init; }
    public required int FrameImageByteCount { get; init; }
    public required double MaxRamMiB { get; init; }
    public required long MaxRamBytes { get; init; }
    public required int TargetTailFrames { get; init; }
    public required int MinTailFrames { get; init; }
    public required double SinkSpillLagMilliseconds { get; init; }
    public required double NominalFrameIntervalMilliseconds { get; init; }
    public required long GoverningFrameIntervalByteCount { get; init; }
    public required int EffectiveCapacityFrames { get; init; }
    public required int MaximumObservedPendingFrames { get; init; }
    public required long MaximumObservedPendingBytes { get; init; }
    public required int PendingSampleCount { get; init; }
    public required PressurePendingSample[] PendingSamples { get; init; }
    public required int SteadyStateWindowFrameCount { get; init; }
    public required int SteadyStateWindowStartFrameIndex { get; init; }
    public required int SteadyStateWindowEndFrameIndex { get; init; }
    public required double LateWindowPendingFrameSlopePerFrame { get; init; }
    public required double LateWindowPendingByteSlopePerFrame { get; init; }
    public required string MemoryGrowthClassification { get; init; }
    public required int BacklogEventCount { get; init; }
    public required PressureBufferEvent[] BacklogEvents { get; init; }
    public required int OverflowEventCount { get; init; }
    public required PressureBufferEvent[] OverflowEvents { get; init; }
    public required double AverageObservedFlushLatencyMilliseconds { get; init; }
    public required double MaximumObservedFlushLatencyMilliseconds { get; init; }
    public required bool TailFloorSatisfied { get; init; }
    public required string RunAuthorityStatus { get; init; }
    public required int PlannedPacketCount { get; init; }
    public required int RetainedPacketCount { get; init; }
    public required int CaptureBusEntryCount { get; init; }
    public required bool SilentPacketLossDetected { get; init; }
    public required string SegmentEnvelopeAuthoritativeOutcome { get; init; }
    public required string SegmentEnvelopeCorruptionClass { get; init; }
    public required string SegmentPath { get; init; }
    public required string CaptureBusPath { get; init; }
    public required string FixtureManifestPath { get; init; }
    public required DateTimeOffset SimulationStartedAtUtc { get; init; }
    public required DateTimeOffset SimulationCompletedAtUtc { get; init; }
}
