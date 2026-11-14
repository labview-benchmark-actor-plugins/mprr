using System.Text.Json;
using ViHistorySuite.ReviewCaptureTransport;

var options = CliOptions.Parse(args);
if (options.HelpRequested)
{
    Console.WriteLine(CliOptions.GetUsage());
    return;
}

var receipt = RealAttemptSequentialDualPacketReader.Run(options);
if (!string.IsNullOrWhiteSpace(options.OutputPath))
{
    Directory.CreateDirectory(Path.GetDirectoryName(options.OutputPath)!);
    File.WriteAllText(
        options.OutputPath,
        $"{JsonSerializer.Serialize(receipt, JsonOptions.Value)}{Environment.NewLine}");
}

Console.WriteLine(JsonSerializer.Serialize(receipt.ConsoleSummary, JsonOptions.Value));
if (string.Equals(receipt.VerificationOutcome, "failed", StringComparison.Ordinal))
{
    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public string InputDirectory { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string OutputPath { get; init; } = string.Empty;

    public static string GetUsage()
        => string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureRealAttemptSequentialDualPacketReader.dll --input-dir <path> --attempt-id <id> [--output-path <path>] [--help]",
            string.Empty,
            "Run one bounded-memory sequential dual-packet verification pass over one retained real-attempt raw replay family.");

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
                case "--input-dir":
                    parsed = parsed with { InputDirectory = Path.GetFullPath(RequireValue("--input-dir")) };
                    break;
                case "--attempt-id":
                    parsed = parsed with { AttemptId = RequireValue("--attempt-id") };
                    break;
                case "--output-path":
                    parsed = parsed with { OutputPath = Path.GetFullPath(RequireValue("--output-path")) };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        if (string.IsNullOrWhiteSpace(parsed.InputDirectory) || string.IsNullOrWhiteSpace(parsed.AttemptId))
        {
            throw new ArgumentException($"Missing one or more required arguments.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        return parsed;
    }
}

internal static class RealAttemptSequentialDualPacketReader
{
    private const string ManifestFileName = "dual-packet-manifest.json";
    private const string CorrelationReceiptFileName = "dual-packet-correlation-receipt.json";
    private const string ShortPacketFileName = "short.tdms";
    private const string LongPacketFileName = "long.tdms";
    private const long GovernedSkewThresholdTicks = 100_000;

    public static SequentialDualPacketReaderReceipt Run(CliOptions options)
    {
        var startedAt = DateTimeOffset.UtcNow;
        var overallStopwatch = System.Diagnostics.Stopwatch.StartNew();
        var inputDirectory = Path.GetFullPath(options.InputDirectory);
        var shortPacketPath = Path.Combine(inputDirectory, ShortPacketFileName);
        var longPacketPath = Path.Combine(inputDirectory, LongPacketFileName);
        var manifestPath = Path.Combine(inputDirectory, ManifestFileName);
        var correlationReceiptPath = Path.Combine(inputDirectory, CorrelationReceiptFileName);

        var issues = new List<string>();
        var driftClassCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        var metadataByFrameId = new Dictionary<ulong, FrameAccumulator>();
        var peakFrameMetadataEntries = 0;
        string failureStage = "none";
        string corruptionClass = "none";
        string verificationOutcome;
        string manifestCoherenceOutcome = "failed";
        string shortStreamVerificationOutcome = "failed";
        string longStreamVerificationOutcome = "failed";
        string correlationCompletenessOutcome = "failed";
        long startSkewTicks = 0;
        string startSkewClass = "not-evaluated";
        long stopSkewTicks = 0;
        string stopSkewClass = "not-evaluated";
        DualPacketManifestFile? manifest = null;
        DualPacketCorrelationFile? correlationReceipt = null;
        DualPacketStreamSequentialReadResult? shortRead = null;
        DualPacketStreamSequentialReadResult? longRead = null;

        if (File.Exists(manifestPath))
        {
            try
            {
                manifest = ReadJson<DualPacketManifestFile>(manifestPath);
            }
            catch (Exception error)
            {
                issues.Add($"Manifest deserialization failed: {error.Message}");
                failureStage = "manifest-deserialization";
            }
        }
        else
        {
            issues.Add($"Missing manifest {ManifestFileName}.");
            failureStage = "manifest-presence";
        }

        if (File.Exists(correlationReceiptPath))
        {
            try
            {
                correlationReceipt = ReadJson<DualPacketCorrelationFile>(correlationReceiptPath);
            }
            catch (Exception error)
            {
                issues.Add($"Correlation receipt deserialization failed: {error.Message}");
                if (string.Equals(failureStage, "none", StringComparison.Ordinal))
                {
                    failureStage = "correlation-deserialization";
                }
            }
        }
        else
        {
            issues.Add($"Missing correlation receipt {CorrelationReceiptFileName}.");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "correlation-presence";
            }
        }

        var rawStreamsPresent = File.Exists(shortPacketPath) && File.Exists(longPacketPath);
        if (!File.Exists(shortPacketPath))
        {
            issues.Add($"Missing raw stream {ShortPacketFileName}.");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "short-stream-presence";
            }
        }

        if (!File.Exists(longPacketPath))
        {
            issues.Add($"Missing raw stream {LongPacketFileName}.");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "long-stream-presence";
            }
        }

        var reader = new DualPacketStreamReader();

        if (File.Exists(shortPacketPath))
        {
            try
            {
                shortRead = reader.ReadPacketsSequentially(
                    shortPacketPath,
                    packet =>
                    {
                        AccumulateShortPacket(metadataByFrameId, packet);
                        peakFrameMetadataEntries = Math.Max(peakFrameMetadataEntries, metadataByFrameId.Count);
                    });
                shortStreamVerificationOutcome = "authoritative";
            }
            catch (DualPacketValidationException error)
            {
                shortStreamVerificationOutcome = "failed";
                issues.Add($"Short-packet stream verification failed: {error.Message}");
                corruptionClass = error.CorruptionClass;
                failureStage = $"short-{error.FailureStage}";
            }
        }

        if (File.Exists(longPacketPath))
        {
            try
            {
                longRead = reader.ReadPacketsSequentially(
                    longPacketPath,
                    packet =>
                    {
                        AccumulateLongPacket(metadataByFrameId, packet);
                        peakFrameMetadataEntries = Math.Max(peakFrameMetadataEntries, metadataByFrameId.Count);
                    });
                longStreamVerificationOutcome = "authoritative";
            }
            catch (DualPacketValidationException error)
            {
                longStreamVerificationOutcome = "failed";
                issues.Add($"Long-packet stream verification failed: {error.Message}");
                corruptionClass = error.CorruptionClass;
                failureStage = $"long-{error.FailureStage}";
            }
        }

        if (manifest is not null && shortRead is not null && longRead is not null)
        {
            manifestCoherenceOutcome = EvaluateManifestCoherence(manifest, shortRead, longRead, issues)
                ? "authoritative"
                : "non-authoritative";
        }

        if (shortRead is not null && longRead is not null)
        {
            startSkewTicks = correlationReceipt?.StartSkewTicks
                ?? DeriveStartSkewTicks(shortRead, longRead);
            stopSkewTicks = DeriveStopSkewTicks(shortRead, longRead);
            startSkewClass = ClassifySkew(startSkewTicks, "start");
            stopSkewClass = ClassifySkew(stopSkewTicks, "stop");

            if (!string.Equals(startSkewClass, "within-threshold", StringComparison.Ordinal))
            {
                issues.Add($"Start skew classification is {startSkewClass}.");
            }

            if (!string.Equals(stopSkewClass, "within-threshold", StringComparison.Ordinal))
            {
                issues.Add($"Stop skew classification is {stopSkewClass}.");
            }

            correlationCompletenessOutcome = ClassifyFrames(metadataByFrameId, driftClassCounts, issues);
        }

        verificationOutcome = ClassifyVerificationOutcome(
            rawStreamsPresent,
            manifestCoherenceOutcome,
            shortStreamVerificationOutcome,
            longStreamVerificationOutcome,
            correlationCompletenessOutcome,
            startSkewClass,
            stopSkewClass);

        if (!string.Equals(verificationOutcome, "failed", StringComparison.Ordinal)
            && string.Equals(failureStage, "none", StringComparison.Ordinal))
        {
            failureStage = DetermineNonAuthoritativeStage(
                manifestCoherenceOutcome,
                correlationCompletenessOutcome,
                startSkewClass,
                stopSkewClass);
        }

        overallStopwatch.Stop();

        return new SequentialDualPacketReaderReceipt
        {
            SchemaVersion = "mprr-real-attempt-sequential-dual-packet-reader-receipt-v1",
            GeneratedAtUtc = startedAt.ToString("o"),
            AttemptId = options.AttemptId,
            InputDirectory = inputDirectory,
            VerificationOutcome = verificationOutcome,
            FailureStage = failureStage,
            CorruptionClass = corruptionClass,
            RawStreamsPresent = rawStreamsPresent,
            ManifestPresent = manifest is not null,
            CorrelationReceiptPresent = correlationReceipt is not null,
            RunId = manifest?.RunId ?? $"{options.AttemptId}-unknown-run",
            TransportSchemaId = manifest?.TransportSchemaId ?? "unknown-transport-schema",
            PacketSchemaId = manifest?.PacketSchemaId ?? DualPacketTransportSchema.Current.ToString(),
            ManifestCoherenceOutcome = manifestCoherenceOutcome,
            ShortStreamVerificationOutcome = shortStreamVerificationOutcome,
            LongStreamVerificationOutcome = longStreamVerificationOutcome,
            CorrelationCompletenessOutcome = correlationCompletenessOutcome,
            StartSkewTicks = startSkewTicks,
            StartSkewClass = startSkewClass,
            StopSkewTicks = stopSkewTicks,
            StopSkewClass = stopSkewClass,
            DriftClassCounts = driftClassCounts,
            PeakFrameMetadataEntries = peakFrameMetadataEntries,
            VerificationDurationMilliseconds = overallStopwatch.ElapsedMilliseconds,
            ShortStream = shortRead is null ? null : BuildStreamReceipt(shortRead),
            LongStream = longRead is null ? null : BuildStreamReceipt(longRead),
            Issues = issues.ToArray()
        };
    }

    private static SequentialDualPacketReaderStreamReceipt BuildStreamReceipt(DualPacketStreamSequentialReadResult read)
        => new()
        {
            StreamPath = read.StreamPath,
            StreamId = DualPacketNames.GetStreamName(read.StreamId),
            InputBytes = read.InputBytes,
            PacketCount = read.PacketCount,
            PeakBufferedPacketBytes = read.PeakBufferedPacketBytes,
            PeakPayloadBytes = read.PeakPayloadBytes,
            FirstWriterLocalSequence = read.FirstWriterLocalSequence,
            LastWriterLocalSequence = read.LastWriterLocalSequence,
            FirstTimingTicks64 = read.FirstTimingTicks64,
            LastTimingTicks64 = read.LastTimingTicks64,
            SequentialReadDurationMilliseconds = read.SequentialReadDurationMilliseconds
        };

    private static string DetermineNonAuthoritativeStage(
        string manifestCoherenceOutcome,
        string correlationCompletenessOutcome,
        string startSkewClass,
        string stopSkewClass)
    {
        if (string.Equals(manifestCoherenceOutcome, "non-authoritative", StringComparison.Ordinal))
        {
            return "manifest-coherence";
        }

        if (string.Equals(correlationCompletenessOutcome, "non-authoritative", StringComparison.Ordinal))
        {
            return "correlation-completeness";
        }

        if (!string.Equals(startSkewClass, "within-threshold", StringComparison.Ordinal))
        {
            return "start-skew";
        }

        if (!string.Equals(stopSkewClass, "within-threshold", StringComparison.Ordinal))
        {
            return "stop-skew";
        }

        return "none";
    }

    private static string ClassifyVerificationOutcome(
        bool rawStreamsPresent,
        string manifestCoherenceOutcome,
        string shortStreamVerificationOutcome,
        string longStreamVerificationOutcome,
        string correlationCompletenessOutcome,
        string startSkewClass,
        string stopSkewClass)
    {
        if (!rawStreamsPresent
            || !string.Equals(shortStreamVerificationOutcome, "authoritative", StringComparison.Ordinal)
            || !string.Equals(longStreamVerificationOutcome, "authoritative", StringComparison.Ordinal)
            || string.Equals(manifestCoherenceOutcome, "failed", StringComparison.Ordinal))
        {
            return "failed";
        }

        if (!string.Equals(manifestCoherenceOutcome, "authoritative", StringComparison.Ordinal)
            || !string.Equals(correlationCompletenessOutcome, "authoritative", StringComparison.Ordinal)
            || !string.Equals(startSkewClass, "within-threshold", StringComparison.Ordinal)
            || !string.Equals(stopSkewClass, "within-threshold", StringComparison.Ordinal))
        {
            return "non-authoritative";
        }

        return "authoritative";
    }

    private static long DeriveStartSkewTicks(
        DualPacketStreamSequentialReadResult shortRead,
        DualPacketStreamSequentialReadResult longRead)
        => shortRead.FirstTimingTicks64 is null || longRead.FirstTimingTicks64 is null
            ? 0
            : (long)longRead.FirstTimingTicks64.Value - (long)shortRead.FirstTimingTicks64.Value;

    private static long DeriveStopSkewTicks(
        DualPacketStreamSequentialReadResult shortRead,
        DualPacketStreamSequentialReadResult longRead)
        => shortRead.LastTimingTicks64 is null || longRead.LastTimingTicks64 is null
            ? 0
            : (long)longRead.LastTimingTicks64.Value - (long)shortRead.LastTimingTicks64.Value;

    private static string ClassifySkew(long skewTicks, string phaseLabel)
        => Math.Abs(skewTicks) <= GovernedSkewThresholdTicks
            ? "within-threshold"
            : $"excessive-{phaseLabel}-skew";

    private static bool EvaluateManifestCoherence(
        DualPacketManifestFile manifest,
        DualPacketStreamSequentialReadResult shortRead,
        DualPacketStreamSequentialReadResult longRead,
        List<string> issues)
    {
        var coherent = true;
        if (!string.Equals(manifest.PrimaryAnalysisSurface, "short-packet", StringComparison.Ordinal))
        {
            coherent = false;
            issues.Add("Manifest primaryAnalysisSurface is not short-packet.");
        }

        if (!string.Equals(manifest.PacketSchemaId, DualPacketTransportSchema.Current.ToString(), StringComparison.Ordinal))
        {
            coherent = false;
            issues.Add($"Manifest packetSchemaId {manifest.PacketSchemaId} does not match {DualPacketTransportSchema.Current}.");
        }

        coherent &= EvaluateManifestStreamArtifact(manifest.StreamArtifacts, "short-packet", ShortPacketFileName, shortRead, issues);
        coherent &= EvaluateManifestStreamArtifact(manifest.StreamArtifacts, "long-packet", LongPacketFileName, longRead, issues);
        return coherent;
    }

    private static bool EvaluateManifestStreamArtifact(
        IReadOnlyList<DualPacketManifestStreamArtifact> artifacts,
        string streamId,
        string expectedRelativePath,
        DualPacketStreamSequentialReadResult readResult,
        List<string> issues)
    {
        var artifact = artifacts.FirstOrDefault(entry => string.Equals(entry.StreamId, streamId, StringComparison.Ordinal));
        if (artifact is null)
        {
            issues.Add($"Manifest is missing stream artifact for {streamId}.");
            return false;
        }

        var coherent = true;
        if (!string.Equals(artifact.RelativePath, expectedRelativePath, StringComparison.Ordinal))
        {
            coherent = false;
            issues.Add($"Manifest relative path for {streamId} is {artifact.RelativePath}, expected {expectedRelativePath}.");
        }

        if (artifact.PacketCount != readResult.PacketCount)
        {
            coherent = false;
            issues.Add($"Manifest packet count for {streamId} is {artifact.PacketCount}, expected {readResult.PacketCount}.");
        }

        if (!string.Equals(artifact.PacketSchemaId, readResult.SchemaVersion.ToString(), StringComparison.Ordinal))
        {
            coherent = false;
            issues.Add($"Manifest packet schema for {streamId} is {artifact.PacketSchemaId}, expected {readResult.SchemaVersion}.");
        }

        return coherent;
    }

    private static string ClassifyFrames(
        IReadOnlyDictionary<ulong, FrameAccumulator> frames,
        Dictionary<string, int> driftClassCounts,
        List<string> issues)
    {
        if (frames.Count == 0)
        {
            issues.Add("No governed frame metadata was retained during sequential verification.");
            return "failed";
        }

        var authoritative = true;
        foreach (var frame in frames.Values.OrderBy(entry => entry.FrameId))
        {
            var driftClass = frame.ClassifyDrift();
            driftClassCounts[driftClass] = driftClassCounts.TryGetValue(driftClass, out var existing)
                ? existing + 1
                : 1;

            if (!string.Equals(driftClass, "none", StringComparison.Ordinal))
            {
                authoritative = false;
            }
        }

        if (!authoritative)
        {
            issues.Add("One or more frame correlations were missing, late, or mismatched.");
        }

        return authoritative ? "authoritative" : "non-authoritative";
    }

    private static void AccumulateShortPacket(
        IDictionary<ulong, FrameAccumulator> frames,
        DualPacketRecord packet)
    {
        if (packet.FrameId == 0)
        {
            return;
        }

        if (packet.PacketKind != DualPacketKind.FrameStart && packet.PacketKind != DualPacketKind.FrameEnd)
        {
            return;
        }

        if (!frames.TryGetValue(packet.FrameId, out var frame))
        {
            frame = new FrameAccumulator(packet.FrameId);
            frames[packet.FrameId] = frame;
        }

        if (packet.PacketKind == DualPacketKind.FrameStart)
        {
            frame.ShortFrameStartSequence = packet.WriterLocalSequence;
            frame.ShortFrameStartTimingTicks = packet.TimingTicks64;
            frame.ShortStartPayloadDescriptorId = packet.PayloadDescriptorId;
        }
        else
        {
            frame.ShortFrameEndSequence = packet.WriterLocalSequence;
            frame.ShortFrameEndTimingTicks = packet.TimingTicks64;
            frame.ShortEndPayloadDescriptorId = packet.PayloadDescriptorId;
        }
    }

    private static void AccumulateLongPacket(
        IDictionary<ulong, FrameAccumulator> frames,
        DualPacketRecord packet)
    {
        if (packet.FrameId == 0)
        {
            return;
        }

        if (packet.PacketKind != DualPacketKind.FramePayload && packet.PacketKind != DualPacketKind.FramePayloadChunk)
        {
            return;
        }

        if (!frames.TryGetValue(packet.FrameId, out var frame))
        {
            frame = new FrameAccumulator(packet.FrameId);
            frames[packet.FrameId] = frame;
        }

        frame.LongPacketCount += 1;
        frame.LongMinTimingTicks = frame.LongMinTimingTicks is null
            ? packet.TimingTicks64
            : Math.Min(frame.LongMinTimingTicks.Value, packet.TimingTicks64);
        frame.LongMaxTimingTicks = frame.LongMaxTimingTicks is null
            ? packet.TimingTicks64
            : Math.Max(frame.LongMaxTimingTicks.Value, packet.TimingTicks64);

        if (frame.LongPayloadDescriptorId is null)
        {
            frame.LongPayloadDescriptorId = packet.PayloadDescriptorId;
        }
        else if (frame.LongPayloadDescriptorId.Value != packet.PayloadDescriptorId)
        {
            frame.LongPayloadDescriptorMismatch = true;
        }
    }

    private static T ReadJson<T>(string filePath)
        => JsonSerializer.Deserialize<T>(
               File.ReadAllText(filePath),
               new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
           ?? throw new InvalidOperationException($"Failed to deserialize {filePath}.");
}

internal sealed record SequentialDualPacketReaderReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string GeneratedAtUtc { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string InputDirectory { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string VerificationOutcome { get; init; } = string.Empty;
    public string FailureStage { get; init; } = string.Empty;
    public string CorruptionClass { get; init; } = string.Empty;
    public bool RawStreamsPresent { get; init; }
    public bool ManifestPresent { get; init; }
    public bool CorrelationReceiptPresent { get; init; }
    public string ManifestCoherenceOutcome { get; init; } = string.Empty;
    public string ShortStreamVerificationOutcome { get; init; } = string.Empty;
    public string LongStreamVerificationOutcome { get; init; } = string.Empty;
    public string CorrelationCompletenessOutcome { get; init; } = string.Empty;
    public long StartSkewTicks { get; init; }
    public string StartSkewClass { get; init; } = string.Empty;
    public long StopSkewTicks { get; init; }
    public string StopSkewClass { get; init; } = string.Empty;
    public Dictionary<string, int> DriftClassCounts { get; init; } = new(StringComparer.Ordinal);
    public int PeakFrameMetadataEntries { get; init; }
    public long VerificationDurationMilliseconds { get; init; }
    public SequentialDualPacketReaderStreamReceipt? ShortStream { get; init; }
    public SequentialDualPacketReaderStreamReceipt? LongStream { get; init; }
    public string[] Issues { get; init; } = Array.Empty<string>();

    public object ConsoleSummary => new
    {
        attemptId = AttemptId,
        verificationOutcome = VerificationOutcome,
        failureStage = FailureStage,
        corruptionClass = CorruptionClass,
        shortPacketCount = ShortStream?.PacketCount ?? 0,
        longPacketCount = LongStream?.PacketCount ?? 0,
        peakBufferedPacketBytes = Math.Max(
            ShortStream?.PeakBufferedPacketBytes ?? 0,
            LongStream?.PeakBufferedPacketBytes ?? 0),
        peakFrameMetadataEntries = PeakFrameMetadataEntries,
        verificationDurationMilliseconds = VerificationDurationMilliseconds
    };
}

internal sealed record SequentialDualPacketReaderStreamReceipt
{
    public string StreamPath { get; init; } = string.Empty;
    public string StreamId { get; init; } = string.Empty;
    public long InputBytes { get; init; }
    public int PacketCount { get; init; }
    public long PeakBufferedPacketBytes { get; init; }
    public uint PeakPayloadBytes { get; init; }
    public ulong? FirstWriterLocalSequence { get; init; }
    public ulong? LastWriterLocalSequence { get; init; }
    public ulong? FirstTimingTicks64 { get; init; }
    public ulong? LastTimingTicks64 { get; init; }
    public long SequentialReadDurationMilliseconds { get; init; }
}

internal sealed record DualPacketManifestFile
{
    public string RunId { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string PrimaryAnalysisSurface { get; init; } = string.Empty;
    public DualPacketManifestStreamArtifact[] StreamArtifacts { get; init; } = Array.Empty<DualPacketManifestStreamArtifact>();
}

internal sealed record DualPacketManifestStreamArtifact
{
    public string StreamId { get; init; } = string.Empty;
    public string RelativePath { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public int PacketCount { get; init; }
}

internal sealed record DualPacketCorrelationFile
{
    public long StartSkewTicks { get; init; }
}

internal sealed class FrameAccumulator
{
    public FrameAccumulator(ulong frameId)
    {
        FrameId = frameId;
    }

    public ulong FrameId { get; }
    public ulong? ShortFrameStartSequence { get; set; }
    public ulong? ShortFrameEndSequence { get; set; }
    public ulong? ShortFrameStartTimingTicks { get; set; }
    public ulong? ShortFrameEndTimingTicks { get; set; }
    public ulong? ShortStartPayloadDescriptorId { get; set; }
    public ulong? ShortEndPayloadDescriptorId { get; set; }
    public int LongPacketCount { get; set; }
    public ulong? LongMinTimingTicks { get; set; }
    public ulong? LongMaxTimingTicks { get; set; }
    public ulong? LongPayloadDescriptorId { get; set; }
    public bool LongPayloadDescriptorMismatch { get; set; }

    public string ClassifyDrift()
    {
        if (ShortFrameStartTimingTicks is null || ShortFrameEndTimingTicks is null)
        {
            return "missing-short-boundary";
        }

        if (LongPacketCount == 0 || LongMinTimingTicks is null || LongMaxTimingTicks is null)
        {
            return "missing-long-payload";
        }

        var expectedPayloadDescriptorId = ShortStartPayloadDescriptorId ?? ShortEndPayloadDescriptorId;
        if (expectedPayloadDescriptorId is null
            || (ShortStartPayloadDescriptorId is not null
                && ShortEndPayloadDescriptorId is not null
                && ShortStartPayloadDescriptorId.Value != ShortEndPayloadDescriptorId.Value)
            || LongPayloadDescriptorMismatch
            || LongPayloadDescriptorId != expectedPayloadDescriptorId)
        {
            return "payload-descriptor-mismatch";
        }

        if (LongMinTimingTicks.Value < ShortFrameStartTimingTicks.Value)
        {
            return "long-before-frame-start";
        }

        if (LongMaxTimingTicks.Value > ShortFrameEndTimingTicks.Value)
        {
            return "long-after-frame-end";
        }

        return "none";
    }
}

internal static class JsonOptions
{
    public static readonly JsonSerializerOptions Value = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };
}
