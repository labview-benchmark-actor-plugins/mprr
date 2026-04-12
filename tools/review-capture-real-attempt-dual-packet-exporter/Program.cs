using System.Buffers.Binary;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using ViHistorySuite.ReviewCaptureTransport;

var options = CliOptions.Parse(args);
if (options.HelpRequested)
{
    Console.WriteLine(CliOptions.GetUsage());
    return;
}

try
{
    var receipt = RealAttemptDualPacketExporter.Run(options);
    Console.WriteLine(JsonSerializer.Serialize(receipt.ConsoleSummary, JsonOptions.Value));
}
catch (Exception error)
{
    Console.Error.WriteLine(error.Message);
    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public string ReviewCaptureFinalReceiptPath { get; init; } = string.Empty;
    public string OperatorEventFinalReceiptPath { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;

    public static string GetUsage()
        => string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureRealAttemptDualPacketExporter.dll --review-capture-final-receipt-path <path> --operator-event-final-receipt-path <path> --output-dir <path> --attempt-id <id> [--help]",
            string.Empty,
            "Bridge one sealed real attempt into the governed dual-packet raw export family.");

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
                case "--review-capture-final-receipt-path":
                    parsed = parsed with { ReviewCaptureFinalReceiptPath = Path.GetFullPath(RequireValue("--review-capture-final-receipt-path")) };
                    break;
                case "--operator-event-final-receipt-path":
                    parsed = parsed with { OperatorEventFinalReceiptPath = Path.GetFullPath(RequireValue("--operator-event-final-receipt-path")) };
                    break;
                case "--output-dir":
                    parsed = parsed with { OutputDirectory = Path.GetFullPath(RequireValue("--output-dir")) };
                    break;
                case "--attempt-id":
                    parsed = parsed with { AttemptId = RequireValue("--attempt-id") };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        if (string.IsNullOrWhiteSpace(parsed.ReviewCaptureFinalReceiptPath)
            || string.IsNullOrWhiteSpace(parsed.OperatorEventFinalReceiptPath)
            || string.IsNullOrWhiteSpace(parsed.OutputDirectory)
            || string.IsNullOrWhiteSpace(parsed.AttemptId))
        {
            throw new ArgumentException($"Missing one or more required arguments.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if (!File.Exists(parsed.ReviewCaptureFinalReceiptPath))
        {
            throw new ArgumentException($"Review-capture final receipt path does not exist: {parsed.ReviewCaptureFinalReceiptPath}.");
        }

        if (!File.Exists(parsed.OperatorEventFinalReceiptPath))
        {
            throw new ArgumentException($"Operator-event final receipt path does not exist: {parsed.OperatorEventFinalReceiptPath}.");
        }

        return parsed;
    }
}

internal static class RealAttemptDualPacketExporter
{
    private const string TransportSchemaId = "mprr-real-attempt-dual-packet-export-v1";
    private const string TimingAuthorityId = "review-capture-relative-milliseconds-100ns";
    private const string PrimaryAnalysisSurface = "short-packet";
    private const uint PngPixelFormatCode = 0x20474E50;

    public static RealAttemptDualPacketExportReceipt Run(CliOptions options)
    {
        Directory.CreateDirectory(options.OutputDirectory);

        var reviewCaptureFinal = ReadJson<ReviewCaptureFinalReceiptFile>(options.ReviewCaptureFinalReceiptPath);
        var operatorEventFinal = ReadJson<OperatorEventFinalReceiptFile>(options.OperatorEventFinalReceiptPath);
        var runManifestPath = ResolveRunManifestPath(reviewCaptureFinal);
        var runManifest = ReadJson<ReviewCaptureRunManifestFile>(runManifestPath);

        var transportOutputDirectory = ResolveTransportOutputDirectory(operatorEventFinal);
        var transportSegmentPath = ResolveTransportSegmentPath(operatorEventFinal, transportOutputDirectory);
        var transportSegment = new TransportSegmentReader().ReadSegment(transportSegmentPath);

        if (!string.Equals(runManifest.AttemptId, options.AttemptId, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Run manifest attempt id {runManifest.AttemptId} does not match requested attempt id {options.AttemptId}.");
        }

        if (!string.Equals(operatorEventFinal.AttemptId, options.AttemptId, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                $"Operator-event final receipt attempt id {operatorEventFinal.AttemptId} does not match requested attempt id {options.AttemptId}.");
        }

        var frameRuntimes = BuildFrameRuntimes(runManifest, reviewCaptureFinal.OutputDirectory);
        var framesByIndex = frameRuntimes.ToDictionary(frame => frame.SourceFrameIndex, frame => frame);
        var exportIssues = new List<string>();
        var unsupportedTransportPacketKinds = new List<string>();
        var shortPacketCandidates = new List<ShortPacketCandidate>(frameRuntimes.Count * 2 + transportSegment.Packets.Length);

        foreach (var frame in frameRuntimes)
        {
            shortPacketCandidates.Add(new ShortPacketCandidate
            {
                Priority = 0,
                TimingTicks64 = frame.TimingTicks64,
                FrameRuntime = frame,
                PacketKind = DualPacketKind.FrameStart,
                Flags = BuildFrameFlags(frame, includeGovernedPayloadReference: true),
                PayloadDescriptorId = frame.PayloadDescriptorId,
                Payload = DualPacketPayloadCodec.EncodeFrameStartPayload(
                    frame.WidthPixels,
                    frame.HeightPixels,
                    PngPixelFormatCode,
                    0)
            });
        }

        foreach (var packet in transportSegment.Packets)
        {
            if (!TryMapTransportPacket(packet.PacketKind, out var dualPacketKind))
            {
                unsupportedTransportPacketKinds.Add($"{TransportNames.GetPacketKindName(packet.PacketKind)}:{packet.PacketSequence}");
                continue;
            }

            FrameRuntime? mappedFrame = null;
            if (packet.FrameIndex != ReviewCaptureTransportConstants.UnboundFrameIndex)
            {
                if (!framesByIndex.TryGetValue(packet.FrameIndex, out mappedFrame))
                {
                    exportIssues.Add(
                        $"Transport packet {packet.PacketSequence} references missing frame index {packet.FrameIndex}.");
                    continue;
                }
            }

            var timingTicks64 = packet.TimestampRelativeToSegment * 10_000UL;
            var flags = packet.Flags;
            if (mappedFrame is not null && !mappedFrame.IsAuthoritative)
            {
                flags |= DualPacketFlags.NonAuthoritativeSource;
            }

            shortPacketCandidates.Add(new ShortPacketCandidate
            {
                Priority = 1,
                SortOrdinal = packet.PacketSequence,
                TimingTicks64 = timingTicks64,
                FrameRuntime = mappedFrame,
                PacketKind = dualPacketKind,
                Flags = flags,
                PayloadDescriptorId = mappedFrame?.PayloadDescriptorId ?? 0,
                Payload = packet.Payload,
                Text = packet.DecodedTextPayload?.Text
            });

            if (mappedFrame is not null)
            {
                mappedFrame.EventCount += 1;
                if (dualPacketKind is DualPacketKind.GovernedTrigger or DualPacketKind.UngovernedTrigger)
                {
                    mappedFrame.TriggerCount += 1;
                }

                mappedFrame.LastEventCode = (uint)dualPacketKind;
                mappedFrame.LastShortTimingTicks64 = Math.Max(mappedFrame.LastShortTimingTicks64, timingTicks64);
            }
        }

        foreach (var frame in frameRuntimes)
        {
            shortPacketCandidates.Add(new ShortPacketCandidate
            {
                Priority = 2,
                SortOrdinal = frame.SourceFrameIndex,
                TimingTicks64 = Math.Max(frame.TimingTicks64, frame.LastShortTimingTicks64) + 1UL,
                FrameRuntime = frame,
                PacketKind = DualPacketKind.FrameEnd,
                Flags = BuildFrameFlags(frame, includeGovernedPayloadReference: false),
                PayloadDescriptorId = frame.PayloadDescriptorId,
                Payload = DualPacketPayloadCodec.EncodeFrameEndPayload(
                    frame.EventCount,
                    0,
                    frame.TriggerCount,
                    frame.RenderedCentiseconds,
                    frame.LastEventCode)
            });
        }

        var sortedShortCandidates = shortPacketCandidates
            .OrderBy(entry => entry.TimingTicks64)
            .ThenBy(entry => entry.Priority)
            .ThenBy(entry => entry.SortOrdinal)
            .ToArray();

        var shortPacketSpecs = new List<DualPacketSpec>(sortedShortCandidates.Length);
        var shortTimeline = new List<DualPacketTimelineEntry>(sortedShortCandidates.Length);
        for (ulong index = 0; index < (ulong)sortedShortCandidates.Length; index += 1)
        {
            var candidate = sortedShortCandidates[index];
            var writerLocalSequence = index + 1;
            var frameId = candidate.FrameRuntime?.FrameId ?? 0UL;
            var payloadDescriptorId = candidate.PayloadDescriptorId;
            shortPacketSpecs.Add(new DualPacketSpec
            {
                StreamId = DualPacketStreamId.ShortPacket,
                PacketKind = candidate.PacketKind,
                Flags = candidate.Flags,
                WriterLocalSequence = writerLocalSequence,
                TimingTicks64 = candidate.TimingTicks64,
                FrameId = frameId,
                PayloadDescriptorId = payloadDescriptorId,
                Payload = candidate.Payload
            });

            if (candidate.FrameRuntime is not null)
            {
                if (candidate.PacketKind == DualPacketKind.FrameStart)
                {
                    candidate.FrameRuntime.ShortFrameStartPacketSequence = writerLocalSequence;
                }
                else if (candidate.PacketKind == DualPacketKind.FrameEnd)
                {
                    candidate.FrameRuntime.ShortFrameEndPacketSequence = writerLocalSequence;
                }
            }

            shortTimeline.Add(new DualPacketTimelineEntry
            {
                WriterLocalSequence = writerLocalSequence,
                PacketKind = DualPacketNames.GetPacketKindName(candidate.PacketKind),
                FrameId = frameId,
                TimingTicks64 = candidate.TimingTicks64,
                PayloadDescriptorId = payloadDescriptorId,
                Text = candidate.Text
            });
        }

        var shortPacketPath = Path.Combine(options.OutputDirectory, "short.tdms");
        var shortWrite = new DualPacketStreamWriter().WritePackets(
            shortPacketPath,
            DualPacketStreamId.ShortPacket,
            shortPacketSpecs);

        var longPacketPath = Path.Combine(options.OutputDirectory, "long.tdms");
        var longWriteSummary = WriteLongPacketStream(longPacketPath, frameRuntimes, exportIssues);

        var runId = $"{options.AttemptId}-real-attempt-dual-packet-export";
        var triggerSessionId = $"{runId}-capture-window";
        var manifest = BuildManifest(runId, options.AttemptId, shortWrite, longWriteSummary, triggerSessionId);
        var manifestPath = Path.Combine(options.OutputDirectory, "dual-packet-manifest.json");
        WriteJson(manifestPath, manifest);

        var correlationReceipt = BuildCorrelationReceipt(
            runId,
            options.AttemptId,
            shortWrite,
            longWriteSummary,
            frameRuntimes,
            triggerSessionId);
        var correlationReceiptPath = Path.Combine(options.OutputDirectory, "dual-packet-correlation-receipt.json");
        WriteJson(correlationReceiptPath, correlationReceipt);

        var analysisSummary = BuildShortPacketAnalysisSummary(shortWrite, frameRuntimes, shortTimeline);
        var analysisSummaryPath = Path.Combine(options.OutputDirectory, "short-packet-analysis-summary.json");
        WriteJson(analysisSummaryPath, analysisSummary);

        var authoritativeOutcome =
            string.Equals(reviewCaptureFinal.AuthorityStatus, "authoritative", StringComparison.Ordinal)
            && string.Equals(operatorEventFinal.AuthorityStatus, "authoritative", StringComparison.Ordinal)
            && unsupportedTransportPacketKinds.Count == 0
            && exportIssues.Count == 0
            && correlationReceipt.FrameCorrelations.All(entry => entry.CorrelationOutcome == "authoritative")
                ? "authoritative"
                : "non-authoritative";

        var receipt = new RealAttemptDualPacketExportReceipt
        {
            SchemaVersion = "mprr-real-attempt-dual-packet-export-receipt-v1",
            GeneratedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            AttemptId = options.AttemptId,
            RunId = runId,
            OutputDirectory = Path.GetFullPath(options.OutputDirectory),
            ReviewCaptureFinalReceiptPath = options.ReviewCaptureFinalReceiptPath,
            OperatorEventFinalReceiptPath = options.OperatorEventFinalReceiptPath,
            ReviewCaptureManifestPath = runManifestPath,
            TransportSegmentPath = transportSegmentPath,
            TransportSchemaId = TransportSchemaId,
            PacketSchemaId = DualPacketTransportSchema.Current.ToString(),
            TimingAuthorityId = TimingAuthorityId,
            TriggerSessionId = triggerSessionId,
            PrimaryAnalysisSurface = PrimaryAnalysisSurface,
            ManifestPath = "dual-packet-manifest.json",
            CorrelationReceiptPath = "dual-packet-correlation-receipt.json",
            ShortPacketAnalysisSummaryPath = "short-packet-analysis-summary.json",
            AuthoritativeOutcome = authoritativeOutcome,
            ReviewCaptureAuthorityStatus = reviewCaptureFinal.AuthorityStatus ?? "unknown",
            OperatorEventAuthorityStatus = operatorEventFinal.AuthorityStatus ?? "unknown",
            UnsupportedTransportPacketKinds = unsupportedTransportPacketKinds.ToArray(),
            NonAuthoritativeReasons = exportIssues.ToArray(),
            StreamSummaries = new[]
            {
                BuildStreamSummary(shortWrite),
                BuildStreamSummary(longWriteSummary)
            },
            FrameCount = frameRuntimes.Count,
            LongPacketFrameCount = longWriteSummary.PacketCount,
            ExportedImageByteCount = longWriteSummary.ExportedPayloadBytes,
            FrameCorrelations = correlationReceipt.FrameCorrelations
        };

        var receiptPath = Path.Combine(options.OutputDirectory, "real-attempt-dual-packet-export-receipt.json");
        WriteJson(receiptPath, receipt);
        return receipt;
    }

    private static ReviewCaptureFinalReceiptFile ReadReviewCaptureFinalReceipt(string filePath)
        => ReadJson<ReviewCaptureFinalReceiptFile>(filePath);

    private static T ReadJson<T>(string filePath)
    {
        using var stream = File.OpenRead(filePath);
        var value = JsonSerializer.Deserialize<T>(stream, JsonOptions.Read);
        return value ?? throw new InvalidOperationException($"Failed to deserialize {typeof(T).Name} from {filePath}.");
    }

    private static void WriteJson<T>(string filePath, T value)
    {
        File.WriteAllText(filePath, $"{JsonSerializer.Serialize(value, JsonOptions.Value)}{Environment.NewLine}");
    }

    private static string ResolveRunManifestPath(ReviewCaptureFinalReceiptFile reviewCaptureFinal)
    {
        if (string.IsNullOrWhiteSpace(reviewCaptureFinal.ManifestPath))
        {
            throw new InvalidOperationException("Review-capture final receipt is missing manifestPath.");
        }

        if (!File.Exists(reviewCaptureFinal.ManifestPath))
        {
            throw new InvalidOperationException($"Run manifest is missing at {reviewCaptureFinal.ManifestPath}.");
        }

        return Path.GetFullPath(reviewCaptureFinal.ManifestPath);
    }

    private static string ResolveTransportOutputDirectory(OperatorEventFinalReceiptFile operatorEventFinal)
    {
        var outputDirectory = operatorEventFinal.Transport?.OutputDirectory
            ?? operatorEventFinal.Files?.TransportOutputDirectory;
        if (string.IsNullOrWhiteSpace(outputDirectory))
        {
            throw new InvalidOperationException("Operator-event final receipt is missing transport outputDirectory.");
        }

        return Path.GetFullPath(outputDirectory);
    }

    private static string ResolveTransportSegmentPath(
        OperatorEventFinalReceiptFile operatorEventFinal,
        string transportOutputDirectory)
    {
        var relativeSegmentPath = operatorEventFinal.Transport?.SegmentPath;
        if (string.IsNullOrWhiteSpace(relativeSegmentPath))
        {
            throw new InvalidOperationException("Operator-event final receipt is missing transport.segmentPath.");
        }

        var segmentPath = Path.Combine(transportOutputDirectory, relativeSegmentPath);
        if (!File.Exists(segmentPath))
        {
            throw new InvalidOperationException($"Transport segment is missing at {segmentPath}.");
        }

        return Path.GetFullPath(segmentPath);
    }

    private static List<FrameRuntime> BuildFrameRuntimes(
        ReviewCaptureRunManifestFile manifest,
        string captureOutputDirectory)
    {
        var runtimes = new List<FrameRuntime>(manifest.Frames.Length);
        foreach (var frame in manifest.Frames.OrderBy(entry => entry.FrameIndex))
        {
            var frameId = checked(frame.FrameIndex + 1UL);
            var payloadDescriptorId = frameId;
            var absoluteImagePath = Path.Combine(captureOutputDirectory, frame.ImagePath);
            runtimes.Add(new FrameRuntime
            {
                SourceFrameIndex = frame.FrameIndex,
                FrameId = frameId,
                PayloadDescriptorId = payloadDescriptorId,
                TimingTicks64 = ToTimingTicks(frame.RelativeMilliseconds),
                RelativeMilliseconds = frame.RelativeMilliseconds,
                RenderedCentiseconds = checked((uint)Math.Round(frame.RelativeMilliseconds / 10d, MidpointRounding.AwayFromZero)),
                AbsoluteImagePath = absoluteImagePath,
                WidthPixels = frame.Geometry.WidthPixels,
                HeightPixels = frame.Geometry.HeightPixels,
                ExpectedImageSha256 = frame.Sha256,
                ExpectedImageByteCount = frame.ByteCount,
                IsAuthoritative = string.Equals(frame.AuthorityClassification, "authoritative", StringComparison.Ordinal)
            });
        }

        return runtimes;
    }

    private static ulong ToTimingTicks(double relativeMilliseconds)
        => checked((ulong)Math.Round(relativeMilliseconds * 10_000d, MidpointRounding.AwayFromZero));

    private static bool TryMapTransportPacket(TransportPacketKind packetKind, out DualPacketKind mapped)
    {
        mapped = packetKind switch
        {
            TransportPacketKind.CursorSample => DualPacketKind.CursorSample,
            TransportPacketKind.Click => DualPacketKind.Click,
            TransportPacketKind.Keyboard => DualPacketKind.Keyboard,
            TransportPacketKind.OperatorAnnotation => DualPacketKind.OperatorAnnotation,
            TransportPacketKind.UngovernedTrigger => DualPacketKind.UngovernedTrigger,
            TransportPacketKind.GovernedTrigger => DualPacketKind.GovernedTrigger,
            _ => default
        };
        return packetKind is not TransportPacketKind.FrameImage and not TransportPacketKind.FrameEnd;
    }

    private static ushort BuildFrameFlags(FrameRuntime frame, bool includeGovernedPayloadReference)
    {
        var flags = DualPacketFlags.FrameBound;
        if (includeGovernedPayloadReference)
        {
            flags |= DualPacketFlags.GovernedPayloadReference;
        }

        if (!frame.IsAuthoritative)
        {
            flags |= DualPacketFlags.NonAuthoritativeSource;
        }

        return flags;
    }

    private static StreamWriteSummary WriteLongPacketStream(
        string streamPath,
        IReadOnlyList<FrameRuntime> frames,
        List<string> issues)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(streamPath))!);
        using var writer = new SequentialDualPacketStreamWriter(streamPath, DualPacketStreamId.LongPacket);

        ulong writerLocalSequence = 0;
        long exportedPayloadBytes = 0;
        ulong firstTimingTicks64 = 0;
        ulong lastTimingTicks64 = 0;
        ulong firstFrameId = 0;
        ulong lastFrameId = 0;
        var packetKinds = new HashSet<string>(StringComparer.Ordinal);

        foreach (var frame in frames)
        {
            if (!File.Exists(frame.AbsoluteImagePath))
            {
                issues.Add($"Missing frame image payload for frame index {frame.SourceFrameIndex} at {frame.AbsoluteImagePath}.");
                continue;
            }

            var payload = File.ReadAllBytes(frame.AbsoluteImagePath);
            exportedPayloadBytes += payload.LongLength;

            var payloadSha256 = Convert.ToHexString(SHA256.HashData(payload)).ToLowerInvariant();
            if (!string.IsNullOrWhiteSpace(frame.ExpectedImageSha256)
                && !string.Equals(payloadSha256, frame.ExpectedImageSha256, StringComparison.OrdinalIgnoreCase))
            {
                issues.Add(
                    $"Frame image payload hash mismatch for frame index {frame.SourceFrameIndex}: expected {frame.ExpectedImageSha256}, retained {payloadSha256}.");
            }

            if (frame.ExpectedImageByteCount > 0 && frame.ExpectedImageByteCount != payload.LongLength)
            {
                issues.Add(
                    $"Frame image byte-count mismatch for frame index {frame.SourceFrameIndex}: expected {frame.ExpectedImageByteCount}, retained {payload.LongLength}.");
            }

            writerLocalSequence += 1;
            var spec = new DualPacketSpec
            {
                StreamId = DualPacketStreamId.LongPacket,
                PacketKind = DualPacketKind.FramePayload,
                Flags = BuildFrameFlags(frame, includeGovernedPayloadReference: true),
                WriterLocalSequence = writerLocalSequence,
                TimingTicks64 = frame.TimingTicks64,
                FrameId = frame.FrameId,
                PayloadDescriptorId = frame.PayloadDescriptorId,
                Payload = payload
            };
            writer.WritePacket(spec);
            frame.LongPayloadPacketSequence = writerLocalSequence;

            if (writerLocalSequence == 1)
            {
                firstTimingTicks64 = spec.TimingTicks64;
                firstFrameId = spec.FrameId;
            }

            lastTimingTicks64 = spec.TimingTicks64;
            lastFrameId = spec.FrameId;
            packetKinds.Add(DualPacketNames.GetPacketKindName(spec.PacketKind));
        }

        writer.Complete();

        return new StreamWriteSummary
        {
            StreamPath = Path.GetFullPath(streamPath),
            StreamId = DualPacketStreamId.LongPacket,
            PacketCount = checked((int)writerLocalSequence),
            FirstWriterLocalSequence = writerLocalSequence > 0 ? 1UL : 0UL,
            LastWriterLocalSequence = writerLocalSequence,
            FirstTimingTicks64 = firstTimingTicks64,
            LastTimingTicks64 = lastTimingTicks64,
            FrameRangeStart = firstFrameId,
            FrameRangeEnd = lastFrameId,
            PacketKindsRetained = packetKinds.OrderBy(entry => entry, StringComparer.Ordinal).ToArray(),
            ExportedPayloadBytes = exportedPayloadBytes
        };
    }

    private static DualPacketManifest BuildManifest(
        string runId,
        string attemptId,
        DualPacketStreamWriteResult shortWrite,
        StreamWriteSummary longWrite,
        string triggerSessionId)
        => new()
        {
            SchemaVersion = "mprr-dual-packet-manifest-v1",
            RunId = runId,
            AttemptId = attemptId,
            TransportSchemaId = TransportSchemaId,
            PacketSchemaId = DualPacketTransportSchema.Current.ToString(),
            TimingAuthorityId = TimingAuthorityId,
            TriggerSessionId = triggerSessionId,
            PrimaryAnalysisSurface = PrimaryAnalysisSurface,
            StreamArtifacts = new[]
            {
                BuildManifestArtifact(shortWrite),
                BuildManifestArtifact(longWrite)
            }
        };

    private static DualPacketStreamArtifact BuildManifestArtifact(DualPacketStreamWriteResult write)
        => new()
        {
            StreamId = DualPacketNames.GetStreamName(write.StreamId),
            RelativePath = write.StreamId == DualPacketStreamId.ShortPacket ? "short.tdms" : "long.tdms",
            Role = write.StreamId == DualPacketStreamId.ShortPacket ? "primary-analysis-surface" : "payload-surface",
            PacketSchemaId = write.SchemaVersion.ToString(),
            WireClass = DualPacketNames.GetStreamName(write.StreamId),
            AuthoritativeOutcome = "authoritative",
            PacketCount = write.Packets.Length,
            FirstWriterLocalSequence = write.Packets[0].WriterLocalSequence,
            LastWriterLocalSequence = write.Packets[^1].WriterLocalSequence,
            FirstTimingTicks64 = write.Packets[0].TimingTicks64,
            LastTimingTicks64 = write.Packets[^1].TimingTicks64,
            PacketKindsRetained = write.Packets
                .Select(entry => DualPacketNames.GetPacketKindName(entry.PacketKind))
                .Distinct(StringComparer.Ordinal)
                .OrderBy(entry => entry, StringComparer.Ordinal)
                .ToArray(),
            FrameRangeStart = write.Packets
                .Where(entry => entry.FrameId != 0)
                .Select(entry => entry.FrameId)
                .DefaultIfEmpty(0UL)
                .Min(),
            FrameRangeEnd = write.Packets
                .Where(entry => entry.FrameId != 0)
                .Select(entry => entry.FrameId)
                .DefaultIfEmpty(0UL)
                .Max()
        };

    private static DualPacketStreamArtifact BuildManifestArtifact(StreamWriteSummary write)
        => new()
        {
            StreamId = DualPacketNames.GetStreamName(write.StreamId),
            RelativePath = write.StreamId == DualPacketStreamId.ShortPacket ? "short.tdms" : "long.tdms",
            Role = write.StreamId == DualPacketStreamId.ShortPacket ? "primary-analysis-surface" : "payload-surface",
            PacketSchemaId = DualPacketTransportSchema.Current.ToString(),
            WireClass = DualPacketNames.GetStreamName(write.StreamId),
            AuthoritativeOutcome = write.PacketCount > 0 ? "authoritative" : "non-authoritative",
            PacketCount = write.PacketCount,
            FirstWriterLocalSequence = write.FirstWriterLocalSequence,
            LastWriterLocalSequence = write.LastWriterLocalSequence,
            FirstTimingTicks64 = write.FirstTimingTicks64,
            LastTimingTicks64 = write.LastTimingTicks64,
            PacketKindsRetained = write.PacketKindsRetained,
            FrameRangeStart = write.FrameRangeStart,
            FrameRangeEnd = write.FrameRangeEnd
        };

    private static DualPacketCorrelationReceipt BuildCorrelationReceipt(
        string runId,
        string attemptId,
        DualPacketStreamWriteResult shortWrite,
        StreamWriteSummary longWrite,
        IReadOnlyList<FrameRuntime> frames,
        string triggerSessionId)
    {
        var shortStart = shortWrite.Packets[0].TimingTicks64;
        var longStart = longWrite.PacketCount > 0 ? longWrite.FirstTimingTicks64 : 0UL;
        return new DualPacketCorrelationReceipt
        {
            SchemaVersion = "mprr-dual-packet-correlation-receipt-v1",
            RunId = runId,
            AttemptId = attemptId,
            TimingAuthorityId = TimingAuthorityId,
            TriggerSessionId = triggerSessionId,
            TriggerIssuedTick = 0,
            ShortWriterAcknowledgedTick = shortStart,
            LongWriterAcknowledgedTick = longStart,
            ShortWriterStartObservedTick = shortStart,
            LongWriterStartObservedTick = longStart,
            StartSkewTicks = (long)longStart - (long)shortStart,
            FrameCorrelations = frames.Select(frame => new DualPacketFrameCorrelation
            {
                FrameId = frame.FrameId,
                PayloadDescriptorId = frame.PayloadDescriptorId,
                ShortFrameStartPacketSequence = frame.ShortFrameStartPacketSequence,
                LongPayloadPacketSequences = frame.LongPayloadPacketSequence is null
                    ? Array.Empty<ulong>()
                    : new[] { frame.LongPayloadPacketSequence.Value },
                ShortFrameEndPacketSequence = frame.ShortFrameEndPacketSequence,
                CorrelationOutcome = frame.ShortFrameStartPacketSequence > 0
                    && frame.ShortFrameEndPacketSequence > 0
                    && frame.LongPayloadPacketSequence is not null
                        ? "authoritative"
                        : "failed",
                DriftClass = frame.LongPayloadPacketSequence is null ? "missing-long-payload" : "none"
            }).ToArray()
        };
    }

    private static DualPacketAnalysisSummary BuildShortPacketAnalysisSummary(
        DualPacketStreamWriteResult shortWrite,
        IReadOnlyList<FrameRuntime> frames,
        IReadOnlyList<DualPacketTimelineEntry> timeline)
        => new()
        {
            SchemaVersion = "mprr-dual-packet-short-analysis-summary-v1",
            AnalysisSource = PrimaryAnalysisSurface,
            PacketCount = shortWrite.Packets.Length,
            FrameCount = frames.Count,
            Timeline = timeline.ToArray(),
            CountsByPacketKind = timeline
                .GroupBy(entry => entry.PacketKind, StringComparer.Ordinal)
                .OrderBy(group => group.Key, StringComparer.Ordinal)
                .ToDictionary(group => group.Key, group => group.Count(), StringComparer.Ordinal)
        };

    private static DualPacketStreamSummary BuildStreamSummary(DualPacketStreamWriteResult write)
        => new()
        {
            StreamId = DualPacketNames.GetStreamName(write.StreamId),
            RelativePath = write.StreamId == DualPacketStreamId.ShortPacket ? "short.tdms" : "long.tdms",
            PacketCount = write.Packets.Length,
            FirstWriterLocalSequence = write.Packets[0].WriterLocalSequence,
            LastWriterLocalSequence = write.Packets[^1].WriterLocalSequence,
            FirstTimingTicks64 = write.Packets[0].TimingTicks64,
            LastTimingTicks64 = write.Packets[^1].TimingTicks64,
            PacketKindsRetained = write.Packets
                .Select(entry => DualPacketNames.GetPacketKindName(entry.PacketKind))
                .Distinct(StringComparer.Ordinal)
                .OrderBy(entry => entry, StringComparer.Ordinal)
                .ToArray()
        };

    private static DualPacketStreamSummary BuildStreamSummary(StreamWriteSummary write)
        => new()
        {
            StreamId = DualPacketNames.GetStreamName(write.StreamId),
            RelativePath = write.StreamId == DualPacketStreamId.ShortPacket ? "short.tdms" : "long.tdms",
            PacketCount = write.PacketCount,
            FirstWriterLocalSequence = write.FirstWriterLocalSequence,
            LastWriterLocalSequence = write.LastWriterLocalSequence,
            FirstTimingTicks64 = write.FirstTimingTicks64,
            LastTimingTicks64 = write.LastTimingTicks64,
            PacketKindsRetained = write.PacketKindsRetained
        };
}

internal sealed class SequentialDualPacketStreamWriter : IDisposable
{
    private readonly FileStream _stream;
    private readonly DualPacketStreamId _streamId;
    private ulong _previousWriterLocalSequence;
    private bool _completed;

    public SequentialDualPacketStreamWriter(string streamPath, DualPacketStreamId streamId)
    {
        _streamId = streamId;
        _stream = File.Create(streamPath);
    }

    public void WritePacket(DualPacketSpec packet)
    {
        if (_completed)
        {
            throw new InvalidOperationException("Sequential writer is already completed.");
        }

        if (packet.StreamId != _streamId)
        {
            throw new ArgumentException(
                $"Packet {packet.WriterLocalSequence} declares stream {DualPacketNames.GetStreamName(packet.StreamId)} but writer is retaining {DualPacketNames.GetStreamName(_streamId)}.");
        }

        if (_previousWriterLocalSequence > 0 && packet.WriterLocalSequence <= _previousWriterLocalSequence)
        {
            throw new ArgumentException(
                $"Writer local sequence must increase monotonically. Packet {packet.WriterLocalSequence} is not greater than {_previousWriterLocalSequence}.");
        }

        if ((packet.Flags & DualPacketFlags.ReservedMask) != 0)
        {
            throw new ArgumentException(
                $"Packet {packet.WriterLocalSequence} sets reserved flag bits 0x{(packet.Flags & DualPacketFlags.ReservedMask):x4}.");
        }

        DualPacketPayloadCodec.ValidatePayloadLayout(packet.StreamId, packet.PacketKind, packet.Payload, packet.WriterLocalSequence);
        var footerBytes = _streamId == DualPacketStreamId.ShortPacket
            ? DualPacketBinaryLayout.ShortPacketFooterByteLength
            : DualPacketBinaryLayout.LongPacketFooterByteLength;
        var header = BuildHeader(packet, footerBytes);
        var payloadCrc32C = StreamingCrc32C.Compute(packet.Payload);
        var packetSpanBytes = (uint)(DualPacketBinaryLayout.PacketHeaderByteLength + packet.Payload.Length + footerBytes);
        var payloadSha256 = _streamId == DualPacketStreamId.LongPacket
            ? SHA256.HashData(packet.Payload)
            : null;
        var footer = BuildFooter(_streamId, payloadCrc32C, packetSpanBytes, payloadSha256);

        _stream.Write(header);
        _stream.Write(packet.Payload);
        _stream.Write(footer);
        _previousWriterLocalSequence = packet.WriterLocalSequence;
    }

    public void Complete()
    {
        if (_completed)
        {
            return;
        }

        _stream.Flush(true);
        _completed = true;
    }

    public void Dispose()
    {
        Complete();
        _stream.Dispose();
    }

    private static byte[] BuildHeader(DualPacketSpec packet, int footerBytes)
    {
        var header = new byte[DualPacketBinaryLayout.PacketHeaderByteLength];
        DualPacketTransportConstants.PacketMagicBytes.CopyTo(header.AsSpan(0, 8));
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(8, 4), DualPacketTransportSchema.Current.EncodedValue);
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(12, 2), DualPacketBinaryLayout.PacketHeaderByteLength);
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(14, 2), (ushort)footerBytes);
        header[16] = (byte)packet.StreamId;
        header[17] = (byte)packet.PacketKind;
        BinaryPrimitives.WriteUInt16LittleEndian(header.AsSpan(18, 2), packet.Flags);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(24, 8), packet.WriterLocalSequence);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(32, 8), packet.TimingTicks64);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(40, 8), packet.FrameId);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(48, 8), packet.PayloadDescriptorId);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(56, 4), (uint)packet.Payload.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(60, 4), 0U);
        var headerCrc32C = StreamingCrc32C.Compute(header.AsSpan(8, DualPacketBinaryLayout.PacketHeaderByteLength - 8));
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(20, 4), headerCrc32C);
        return header;
    }

    private static byte[] BuildFooter(DualPacketStreamId streamId, uint payloadCrc32C, uint packetSpanBytes, byte[]? payloadSha256)
    {
        var footerBytes = streamId == DualPacketStreamId.ShortPacket
            ? DualPacketBinaryLayout.ShortPacketFooterByteLength
            : DualPacketBinaryLayout.LongPacketFooterByteLength;
        var footer = new byte[footerBytes];
        DualPacketTransportConstants.FooterMagicBytes.CopyTo(footer.AsSpan(0, 8));
        BinaryPrimitives.WriteUInt32LittleEndian(footer.AsSpan(8, 4), payloadCrc32C);
        BinaryPrimitives.WriteUInt32LittleEndian(footer.AsSpan(12, 4), packetSpanBytes);
        if (streamId == DualPacketStreamId.LongPacket)
        {
            if (payloadSha256 is null || payloadSha256.Length != SHA256.HashSizeInBytes)
            {
                throw new ArgumentException("Long-packet footer requires one SHA-256 digest.");
            }

            payloadSha256.CopyTo(footer.AsSpan(16, SHA256.HashSizeInBytes));
        }

        return footer;
    }
}

internal static class StreamingCrc32C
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
                value = (value & 1) != 0 ? (value >> 1) ^ Polynomial : value >> 1;
            }

            table[index] = value;
        }

        return table;
    }
}

internal sealed class FrameRuntime
{
    public ulong SourceFrameIndex { get; init; }
    public ulong FrameId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public ulong TimingTicks64 { get; init; }
    public double RelativeMilliseconds { get; init; }
    public uint RenderedCentiseconds { get; init; }
    public string AbsoluteImagePath { get; init; } = string.Empty;
    public int WidthPixels { get; init; }
    public int HeightPixels { get; init; }
    public string? ExpectedImageSha256 { get; init; }
    public long ExpectedImageByteCount { get; init; }
    public bool IsAuthoritative { get; init; }
    public ulong ShortFrameStartPacketSequence { get; set; }
    public ulong ShortFrameEndPacketSequence { get; set; }
    public ulong? LongPayloadPacketSequence { get; set; }
    public ulong LastShortTimingTicks64 { get; set; }
    public uint EventCount { get; set; }
    public ushort TriggerCount { get; set; }
    public uint LastEventCode { get; set; }
}

internal sealed class ShortPacketCandidate
{
    public int Priority { get; init; }
    public ulong SortOrdinal { get; init; }
    public ulong TimingTicks64 { get; init; }
    public FrameRuntime? FrameRuntime { get; init; }
    public DualPacketKind PacketKind { get; init; }
    public ushort Flags { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public byte[] Payload { get; init; } = Array.Empty<byte>();
    public string? Text { get; init; }
}

internal sealed record StreamWriteSummary
{
    public string StreamPath { get; init; } = string.Empty;
    public DualPacketStreamId StreamId { get; init; }
    public int PacketCount { get; init; }
    public ulong FirstWriterLocalSequence { get; init; }
    public ulong LastWriterLocalSequence { get; init; }
    public ulong FirstTimingTicks64 { get; init; }
    public ulong LastTimingTicks64 { get; init; }
    public ulong FrameRangeStart { get; init; }
    public ulong FrameRangeEnd { get; init; }
    public string[] PacketKindsRetained { get; init; } = Array.Empty<string>();
    public long ExportedPayloadBytes { get; init; }
}

internal sealed record DualPacketManifest
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string TimingAuthorityId { get; init; } = string.Empty;
    public string TriggerSessionId { get; init; } = string.Empty;
    public string PrimaryAnalysisSurface { get; init; } = string.Empty;
    public DualPacketStreamArtifact[] StreamArtifacts { get; init; } = Array.Empty<DualPacketStreamArtifact>();
}

internal sealed record DualPacketStreamArtifact
{
    public string StreamId { get; init; } = string.Empty;
    public string RelativePath { get; init; } = string.Empty;
    public string Role { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string WireClass { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = "authoritative";
    public int PacketCount { get; init; }
    public ulong FirstWriterLocalSequence { get; init; }
    public ulong LastWriterLocalSequence { get; init; }
    public ulong FirstTimingTicks64 { get; init; }
    public ulong LastTimingTicks64 { get; init; }
    public string[] PacketKindsRetained { get; init; } = Array.Empty<string>();
    public ulong FrameRangeStart { get; init; }
    public ulong FrameRangeEnd { get; init; }
}

internal sealed record DualPacketCorrelationReceipt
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
    public DualPacketFrameCorrelation[] FrameCorrelations { get; init; } = Array.Empty<DualPacketFrameCorrelation>();
}

internal sealed record DualPacketFrameCorrelation
{
    public ulong FrameId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public ulong ShortFrameStartPacketSequence { get; init; }
    public ulong[] LongPayloadPacketSequences { get; init; } = Array.Empty<ulong>();
    public ulong ShortFrameEndPacketSequence { get; init; }
    public string CorrelationOutcome { get; init; } = string.Empty;
    public string DriftClass { get; init; } = string.Empty;
}

internal sealed record DualPacketAnalysisSummary
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AnalysisSource { get; init; } = string.Empty;
    public int PacketCount { get; init; }
    public int FrameCount { get; init; }
    public Dictionary<string, int> CountsByPacketKind { get; init; } = new(StringComparer.Ordinal);
    public DualPacketTimelineEntry[] Timeline { get; init; } = Array.Empty<DualPacketTimelineEntry>();
}

internal sealed record DualPacketTimelineEntry
{
    public ulong WriterLocalSequence { get; init; }
    public string PacketKind { get; init; } = string.Empty;
    public ulong FrameId { get; init; }
    public ulong TimingTicks64 { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public string? Text { get; init; }
}

internal sealed record DualPacketStreamSummary
{
    public string StreamId { get; init; } = string.Empty;
    public string RelativePath { get; init; } = string.Empty;
    public int PacketCount { get; init; }
    public ulong FirstWriterLocalSequence { get; init; }
    public ulong LastWriterLocalSequence { get; init; }
    public ulong FirstTimingTicks64 { get; init; }
    public ulong LastTimingTicks64 { get; init; }
    public string[] PacketKindsRetained { get; init; } = Array.Empty<string>();
}

internal sealed record RealAttemptDualPacketExportReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string GeneratedAtUtc { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string ReviewCaptureFinalReceiptPath { get; init; } = string.Empty;
    public string OperatorEventFinalReceiptPath { get; init; } = string.Empty;
    public string ReviewCaptureManifestPath { get; init; } = string.Empty;
    public string TransportSegmentPath { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string TimingAuthorityId { get; init; } = string.Empty;
    public string TriggerSessionId { get; init; } = string.Empty;
    public string PrimaryAnalysisSurface { get; init; } = string.Empty;
    public string ManifestPath { get; init; } = string.Empty;
    public string CorrelationReceiptPath { get; init; } = string.Empty;
    public string ShortPacketAnalysisSummaryPath { get; init; } = string.Empty;
    public string AuthoritativeOutcome { get; init; } = string.Empty;
    public string ReviewCaptureAuthorityStatus { get; init; } = string.Empty;
    public string OperatorEventAuthorityStatus { get; init; } = string.Empty;
    public int FrameCount { get; init; }
    public int LongPacketFrameCount { get; init; }
    public long ExportedImageByteCount { get; init; }
    public string[] UnsupportedTransportPacketKinds { get; init; } = Array.Empty<string>();
    public string[] NonAuthoritativeReasons { get; init; } = Array.Empty<string>();
    public DualPacketStreamSummary[] StreamSummaries { get; init; } = Array.Empty<DualPacketStreamSummary>();
    public DualPacketFrameCorrelation[] FrameCorrelations { get; init; } = Array.Empty<DualPacketFrameCorrelation>();

    public object ConsoleSummary => new
    {
        attemptId = AttemptId,
        runId = RunId,
        outputDirectory = OutputDirectory,
        authoritativeOutcome = AuthoritativeOutcome,
        shortPacketPath = "short.tdms",
        longPacketPath = "long.tdms",
        manifestPath = ManifestPath,
        correlationReceiptPath = CorrelationReceiptPath,
        shortPacketAnalysisSummaryPath = ShortPacketAnalysisSummaryPath,
        shortPacketCount = StreamSummaries.First(entry => entry.StreamId == "short-packet").PacketCount,
        longPacketCount = StreamSummaries.First(entry => entry.StreamId == "long-packet").PacketCount
    };
}

internal sealed record ReviewCaptureFinalReceiptFile
{
    public string AttemptId { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string ManifestPath { get; init; } = string.Empty;
    public string? AuthorityStatus { get; init; }
    public string? FinalStatus { get; init; }
}

internal sealed record OperatorEventFinalReceiptFile
{
    public string AttemptId { get; init; } = string.Empty;
    public string? AuthorityStatus { get; init; }
    public string OutputDirectory { get; init; } = string.Empty;
    public OperatorEventTransportSummaryFile? Transport { get; init; }
    public OperatorEventFilesFile? Files { get; init; }
}

internal sealed record OperatorEventTransportSummaryFile
{
    public string AttemptId { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string SegmentPath { get; init; } = string.Empty;
    public string CaptureBusPath { get; init; } = string.Empty;
    public string FixtureManifestPath { get; init; } = string.Empty;
    public string ReceiptPath { get; init; } = string.Empty;
    public int PacketCount { get; init; }
}

internal sealed record OperatorEventFilesFile
{
    public string? TransportOutputDirectory { get; init; }
}

internal sealed record ReviewCaptureRunManifestFile
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string SurfaceId { get; init; } = string.Empty;
    public int TargetFps { get; init; }
    public ReviewCaptureFrameFile[] Frames { get; init; } = Array.Empty<ReviewCaptureFrameFile>();
}

internal sealed record ReviewCaptureFrameFile
{
    public ulong FrameIndex { get; init; }
    public double RelativeMilliseconds { get; init; }
    public string ImagePath { get; init; } = string.Empty;
    public string Sha256 { get; init; } = string.Empty;
    public long ByteCount { get; init; }
    public ReviewCaptureGeometryFile Geometry { get; init; } = new();
    public string AuthorityClassification { get; init; } = string.Empty;
}

internal sealed record ReviewCaptureGeometryFile
{
    public int WidthPixels { get; init; }
    public int HeightPixels { get; init; }
}

internal static class JsonOptions
{
    public static readonly JsonSerializerOptions Value = new()
    {
        WriteIndented = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    public static readonly JsonSerializerOptions Read = new()
    {
        PropertyNameCaseInsensitive = true
    };
}
