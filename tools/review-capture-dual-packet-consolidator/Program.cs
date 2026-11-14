using System.Buffers.Binary;
using System.Diagnostics;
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

var result = DualPacketConsolidator.Run(options);
Console.WriteLine(JsonSerializer.Serialize(result.ConsoleSummary, JsonOptions.Value));

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public string InputDirectory { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;

    public static string GetUsage()
        => string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureDualPacketConsolidator.dll --input-dir <path> --output-dir <path> --attempt-id <id> [--help]",
            string.Empty,
            "Run one governed post-seal consolidation over short.tdms and long.tdms while retaining one consolidation receipt and one verification receipt.");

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

        if (string.IsNullOrWhiteSpace(parsed.InputDirectory)
            || string.IsNullOrWhiteSpace(parsed.OutputDirectory)
            || string.IsNullOrWhiteSpace(parsed.AttemptId))
        {
            throw new ArgumentException($"Missing one or more required arguments.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        return parsed;
    }
}

internal static class DualPacketConsolidator
{
    private const string ConsolidatedArtifactFileName = "consolidated.tdms";
    private const string ConsolidationReceiptFileName = "dual-packet-consolidation-receipt.json";
    private const string VerificationReceiptFileName = "dual-packet-verification-receipt.json";
    private const string ManifestFileName = "dual-packet-manifest.json";
    private const string CorrelationReceiptFileName = "dual-packet-correlation-receipt.json";
    private const string ShortPacketFileName = "short.tdms";
    private const string LongPacketFileName = "long.tdms";
    private const long GovernedSkewThresholdTicks = 100_000;
    private static readonly byte[] ConsolidatedMagic = "MPRRDPC1"u8.ToArray();
    private const uint ConsolidatedVersion = 1;
    private const int ConsolidatedHeaderBytes = 48;

    public static DualPacketConsolidationResult Run(CliOptions options)
    {
        Directory.CreateDirectory(options.OutputDirectory);
        var manifestPath = Path.Combine(options.InputDirectory, ManifestFileName);
        var correlationReceiptPath = Path.Combine(options.InputDirectory, CorrelationReceiptFileName);
        var shortPacketPath = Path.Combine(options.InputDirectory, ShortPacketFileName);
        var longPacketPath = Path.Combine(options.InputDirectory, LongPacketFileName);

        var verificationStopwatch = Stopwatch.StartNew();
        var issues = new List<string>();
        var driftClasses = new Dictionary<string, int>(StringComparer.Ordinal);
        var frameAccumulators = new Dictionary<ulong, FrameAccumulator>();
        var peakFrameMetadataEntries = 0;
        var rawStreamsPresent = File.Exists(shortPacketPath) && File.Exists(longPacketPath);
        var corruptionClass = "none";
        var failureStage = "none";
        if (!File.Exists(shortPacketPath))
        {
            issues.Add($"Missing raw stream {ShortPacketFileName}.");
            failureStage = "short-stream-presence";
        }

        if (!File.Exists(longPacketPath))
        {
            issues.Add($"Missing raw stream {LongPacketFileName}.");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "long-stream-presence";
            }
        }

        DualPacketManifestFile? manifest = null;
        if (File.Exists(manifestPath))
        {
            try
            {
                manifest = ReadJson<DualPacketManifestFile>(manifestPath);
            }
            catch (Exception error)
            {
                issues.Add($"Manifest deserialization failed: {error.Message}");
                if (string.Equals(failureStage, "none", StringComparison.Ordinal))
                {
                    failureStage = "manifest-deserialization";
                }
            }
        }
        else
        {
            issues.Add($"Missing manifest {ManifestFileName}.");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "manifest-presence";
            }
        }

        DualPacketCorrelationFile? correlationReceipt = null;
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

        var reader = new DualPacketStreamReader();
        DualPacketStreamSequentialReadResult? shortRead = null;
        DualPacketStreamSequentialReadResult? longRead = null;
        string shortStreamVerificationOutcome;
        string longStreamVerificationOutcome;

        try
        {
            if (File.Exists(shortPacketPath))
            {
                shortRead = reader.ReadPacketsSequentially(
                    shortPacketPath,
                    packet =>
                    {
                        AccumulateShortPacket(frameAccumulators, packet);
                        peakFrameMetadataEntries = Math.Max(peakFrameMetadataEntries, frameAccumulators.Count);
                    });
            }

            shortStreamVerificationOutcome = shortRead is null ? "failed" : "authoritative";
        }
        catch (DualPacketValidationException error)
        {
            shortStreamVerificationOutcome = "failed";
            issues.Add($"Short-packet stream verification failed: {error.Message}");
            corruptionClass = error.CorruptionClass;
            failureStage = $"short-{error.FailureStage}";
        }
        catch (Exception error)
        {
            shortStreamVerificationOutcome = "failed";
            issues.Add($"Short-packet stream verification failed: {error.Message}");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "short-stream-execution";
            }
        }

        try
        {
            if (File.Exists(longPacketPath))
            {
                longRead = reader.ReadPacketsSequentially(
                    longPacketPath,
                    packet =>
                    {
                        AccumulateLongPacket(frameAccumulators, packet);
                        peakFrameMetadataEntries = Math.Max(peakFrameMetadataEntries, frameAccumulators.Count);
                    });
            }

            longStreamVerificationOutcome = longRead is null ? "failed" : "authoritative";
        }
        catch (DualPacketValidationException error)
        {
            longStreamVerificationOutcome = "failed";
            issues.Add($"Long-packet stream verification failed: {error.Message}");
            corruptionClass = error.CorruptionClass;
            failureStage = $"long-{error.FailureStage}";
        }
        catch (Exception error)
        {
            longStreamVerificationOutcome = "failed";
            issues.Add($"Long-packet stream verification failed: {error.Message}");
            if (string.Equals(failureStage, "none", StringComparison.Ordinal))
            {
                failureStage = "long-stream-execution";
            }
        }

        var manifestCoherenceOutcome = "failed";
        if (manifest is not null && shortRead is not null && longRead is not null)
        {
            manifestCoherenceOutcome = EvaluateManifestCoherence(manifest, shortRead, longRead, issues)
                ? "authoritative"
                : "non-authoritative";
        }

        var startSkewTicks = correlationReceipt?.StartSkewTicks
            ?? DeriveStartSkewTicks(shortRead, longRead);
        var stopSkewTicks = DeriveStopSkewTicks(shortRead, longRead);
        var startSkewClass = ClassifySkew(startSkewTicks, "start");
        var stopSkewClass = ClassifySkew(stopSkewTicks, "stop");
        if (!string.Equals(startSkewClass, "within-threshold", StringComparison.Ordinal))
        {
            issues.Add($"Start skew classification is {startSkewClass}.");
        }

        if (!string.Equals(stopSkewClass, "within-threshold", StringComparison.Ordinal))
        {
            issues.Add($"Stop skew classification is {stopSkewClass}.");
        }

        var classifiedFrames = ClassifyFrames(frameAccumulators, driftClasses);
        var correlationCompletenessOutcome = classifiedFrames.All(entry => entry.CorrelationOutcome == "authoritative")
            ? "authoritative"
            : (classifiedFrames.Count > 0 ? "non-authoritative" : "failed");
        if (!string.Equals(correlationCompletenessOutcome, "authoritative", StringComparison.Ordinal))
        {
            issues.Add("One or more frame correlations were missing, late, or mismatched.");
        }

        var verificationOutcome = ClassifyVerificationOutcome(
            rawStreamsPresent,
            manifestCoherenceOutcome,
            shortStreamVerificationOutcome,
            longStreamVerificationOutcome,
            correlationCompletenessOutcome,
            startSkewClass,
            stopSkewClass);
        var mergeAuthorityClass = verificationOutcome switch
        {
            "authoritative" => "authoritative-merge",
            "non-authoritative" => "non-authoritative-merge",
            _ => "failed-merge"
        };

        if (!string.Equals(verificationOutcome, "failed", StringComparison.Ordinal)
            && string.Equals(failureStage, "none", StringComparison.Ordinal))
        {
            failureStage = DetermineFailureStage(
                manifestCoherenceOutcome,
                correlationCompletenessOutcome,
                startSkewClass,
                stopSkewClass);
        }

        verificationStopwatch.Stop();

        string? consolidatedArtifactPath = null;
        long? consolidatedBytes = null;
        string? consolidatedArtifactSha256 = null;

        var verificationReceipt = new DualPacketVerificationReceipt
        {
            SchemaVersion = "mprr-dual-packet-verification-receipt-v1",
            GeneratedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            AttemptId = options.AttemptId,
            RunId = manifest?.RunId ?? $"{options.AttemptId}-unknown-run",
            InputDirectory = Path.GetFullPath(options.InputDirectory),
            PacketSchemaId = manifest?.PacketSchemaId ?? DualPacketTransportSchema.Current.ToString(),
            TransportSchemaId = manifest?.TransportSchemaId ?? "mprr-dual-packet-self-test-live-v1",
            VerificationOutcome = verificationOutcome,
            MergeAuthorityClass = mergeAuthorityClass,
            RawStreamsPresent = rawStreamsPresent,
            ManifestPresent = manifest is not null,
            ManifestCoherenceOutcome = manifestCoherenceOutcome,
            ShortStreamVerificationOutcome = shortStreamVerificationOutcome,
            LongStreamVerificationOutcome = longStreamVerificationOutcome,
            ReaderMode = "sequential-bounded-memory",
            FailureStage = failureStage,
            CorruptionClass = corruptionClass,
            CorrelationCompletenessOutcome = correlationCompletenessOutcome,
            StartSkewTicks = startSkewTicks,
            StartSkewClass = startSkewClass,
            StopSkewTicks = stopSkewTicks,
            StopSkewClass = stopSkewClass,
            DriftClassCounts = driftClasses,
            PeakFrameMetadataEntries = peakFrameMetadataEntries,
            VerificationDurationMilliseconds = verificationStopwatch.ElapsedMilliseconds,
            ShortStream = shortRead is null ? null : BuildStreamSummary(shortRead),
            LongStream = longRead is null ? null : BuildStreamSummary(longRead),
            ClassifiedFrames = classifiedFrames.ToArray(),
            Issues = issues.ToArray()
        };

        if (!string.Equals(verificationOutcome, "failed", StringComparison.Ordinal)
            && manifest is not null
            && shortRead is not null
            && longRead is not null
            && File.Exists(shortPacketPath)
            && File.Exists(longPacketPath))
        {
            var artifactPath = Path.Combine(options.OutputDirectory, ConsolidatedArtifactFileName);
            var artifact = BuildConsolidatedArtifact(
                artifactPath,
                manifestPath,
                File.Exists(correlationReceiptPath) ? correlationReceiptPath : null,
                verificationReceipt,
                shortPacketPath,
                longPacketPath);
            consolidatedArtifactPath = artifactPath;
            consolidatedBytes = artifact.BytesWritten;
            consolidatedArtifactSha256 = artifact.Sha256;
        }

        var verificationReceiptPath = Path.Combine(options.OutputDirectory, VerificationReceiptFileName);
        WriteJson(verificationReceiptPath, verificationReceipt);

        var consolidationReceipt = new DualPacketConsolidationReceipt
        {
            SchemaVersion = "mprr-dual-packet-consolidation-receipt-v1",
            GeneratedAtUtc = DateTimeOffset.UtcNow.ToString("o"),
            AttemptId = options.AttemptId,
            RunId = verificationReceipt.RunId,
            InputDirectory = Path.GetFullPath(options.InputDirectory),
            OutputDirectory = Path.GetFullPath(options.OutputDirectory),
            ConsolidatedArtifactRelativePath = consolidatedArtifactPath is null
                ? null
                : ConsolidatedArtifactFileName,
            MergePolicy = "preserve-raw-streams-and-embed-manifest-correlation-verification-and-stream-bytes",
            StartSkewTicks = startSkewTicks,
            StopSkewTicks = stopSkewTicks,
            MergeAuthorityClass = mergeAuthorityClass,
            VerificationOutcome = verificationOutcome,
            VerificationReceiptPath = VerificationReceiptFileName,
            ManifestPath = Path.GetFullPath(manifestPath),
            CorrelationReceiptPath = File.Exists(correlationReceiptPath) ? Path.GetFullPath(correlationReceiptPath) : null,
            PreservedRawStreamPaths = new[]
            {
                Path.GetFullPath(shortPacketPath),
                Path.GetFullPath(longPacketPath)
            },
            ConsolidatedBytes = consolidatedBytes,
            ConsolidatedArtifactSha256 = consolidatedArtifactSha256
        };
        var consolidationReceiptPath = Path.Combine(options.OutputDirectory, ConsolidationReceiptFileName);
        WriteJson(consolidationReceiptPath, consolidationReceipt);

        return new DualPacketConsolidationResult
        {
            Receipt = consolidationReceipt,
            VerificationReceipt = verificationReceipt,
            ConsolidationReceiptPath = consolidationReceiptPath,
            VerificationReceiptPath = verificationReceiptPath,
            ConsolidatedArtifactPath = consolidatedArtifactPath
        };
    }

    private static string DetermineFailureStage(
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

    private static DualPacketVerificationStreamSummary BuildStreamSummary(DualPacketStreamSequentialReadResult readResult)
        => new()
        {
            StreamPath = readResult.StreamPath,
            StreamId = DualPacketNames.GetStreamName(readResult.StreamId),
            InputBytes = readResult.InputBytes,
            PacketCount = readResult.PacketCount,
            PeakBufferedPacketBytes = readResult.PeakBufferedPacketBytes,
            PeakPayloadBytes = readResult.PeakPayloadBytes,
            FirstWriterLocalSequence = readResult.FirstWriterLocalSequence,
            LastWriterLocalSequence = readResult.LastWriterLocalSequence,
            FirstTimingTicks64 = readResult.FirstTimingTicks64,
            LastTimingTicks64 = readResult.LastTimingTicks64,
            SequentialReadDurationMilliseconds = readResult.SequentialReadDurationMilliseconds
        };

    private static long DeriveStartSkewTicks(DualPacketStreamSequentialReadResult? shortRead, DualPacketStreamSequentialReadResult? longRead)
    {
        if (shortRead?.FirstTimingTicks64 is null || longRead?.FirstTimingTicks64 is null)
        {
            return 0;
        }

        return (long)longRead.FirstTimingTicks64.Value - (long)shortRead.FirstTimingTicks64.Value;
    }

    private static long DeriveStopSkewTicks(DualPacketStreamSequentialReadResult? shortRead, DualPacketStreamSequentialReadResult? longRead)
    {
        if (shortRead?.LastTimingTicks64 is null || longRead?.LastTimingTicks64 is null)
        {
            return 0;
        }

        return (long)longRead.LastTimingTicks64.Value - (long)shortRead.LastTimingTicks64.Value;
    }

    private static string ClassifySkew(long skewTicks, string phaseLabel)
    {
        return Math.Abs(skewTicks) <= GovernedSkewThresholdTicks
            ? "within-threshold"
            : $"excessive-{phaseLabel}-skew";
    }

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

    private static List<DualPacketFrameVerification> ClassifyFrames(
        IReadOnlyDictionary<ulong, FrameAccumulator> frameAccumulators,
        Dictionary<string, int> driftClasses)
    {
        var results = new List<DualPacketFrameVerification>();

        foreach (var frame in frameAccumulators.Values.OrderBy(entry => entry.FrameId))
        {
            var driftClass = frame.ClassifyDrift();

            driftClasses[driftClass] = driftClasses.TryGetValue(driftClass, out var existing)
                ? existing + 1
                : 1;

            results.Add(new DualPacketFrameVerification
            {
                FrameId = frame.FrameId,
                PayloadDescriptorId = frame.ExpectedPayloadDescriptorId ?? 0UL,
                CorrelationOutcome = string.Equals(driftClass, "none", StringComparison.Ordinal)
                    ? "authoritative"
                    : "classified-drift",
                DriftClass = driftClass,
                ShortFrameStartSequence = frame.ShortFrameStartSequence,
                LongPayloadPacketCount = frame.LongPacketCount,
                ShortFrameEndSequence = frame.ShortFrameEndSequence
            });
        }

        return results;
    }

    private static ConsolidatedArtifactResult BuildConsolidatedArtifact(
        string artifactPath,
        string manifestPath,
        string? correlationReceiptPath,
        DualPacketVerificationReceipt verificationReceipt,
        string shortPacketPath,
        string longPacketPath)
    {
        var manifestBytes = File.ReadAllBytes(manifestPath);
        var correlationBytes = correlationReceiptPath is not null && File.Exists(correlationReceiptPath)
            ? File.ReadAllBytes(correlationReceiptPath)
            : Array.Empty<byte>();
        var verificationBytes = JsonSerializer.SerializeToUtf8Bytes(verificationReceipt, JsonOptions.Value);
        var shortBytesLength = new FileInfo(shortPacketPath).Length;
        var longBytesLength = new FileInfo(longPacketPath).Length;
        var header = new byte[ConsolidatedHeaderBytes];
        ConsolidatedMagic.CopyTo(header.AsSpan(0, 8));
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(8, 4), ConsolidatedVersion);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(12, 4), ConsolidatedHeaderBytes);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(16, 4), (uint)manifestBytes.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(20, 4), (uint)correlationBytes.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(24, 4), (uint)verificationBytes.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(28, 8), (ulong)shortBytesLength);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(36, 8), (ulong)longBytesLength);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(44, 4), 0U);

        long bytesWritten = 0;
        using var artifactHash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        using (var output = File.Create(artifactPath))
        {
            WriteAndHash(output, artifactHash, header, ref bytesWritten);
            WriteAndHash(output, artifactHash, manifestBytes, ref bytesWritten);
            WriteAndHash(output, artifactHash, correlationBytes, ref bytesWritten);
            WriteAndHash(output, artifactHash, verificationBytes, ref bytesWritten);
            CopyFileIntoArtifact(shortPacketPath, output, artifactHash, ref bytesWritten);
            CopyFileIntoArtifact(longPacketPath, output, artifactHash, ref bytesWritten);
            output.Flush(true);
        }

        return new ConsolidatedArtifactResult
        {
            BytesWritten = bytesWritten,
            Sha256 = Convert.ToHexString(artifactHash.GetHashAndReset()).ToLowerInvariant()
        };
    }

    private static void AccumulateShortPacket(
        IDictionary<ulong, FrameAccumulator> frameAccumulators,
        DualPacketRecord packet)
    {
        if (packet.FrameId == 0)
        {
            return;
        }

        if (packet.PacketKind != DualPacketKind.FrameStart
            && packet.PacketKind != DualPacketKind.FrameEnd)
        {
            return;
        }

        if (!frameAccumulators.TryGetValue(packet.FrameId, out var frame))
        {
            frame = new FrameAccumulator(packet.FrameId);
            frameAccumulators[packet.FrameId] = frame;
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
        IDictionary<ulong, FrameAccumulator> frameAccumulators,
        DualPacketRecord packet)
    {
        if (packet.FrameId == 0)
        {
            return;
        }

        if (packet.PacketKind != DualPacketKind.FramePayload
            && packet.PacketKind != DualPacketKind.FramePayloadChunk)
        {
            return;
        }

        if (!frameAccumulators.TryGetValue(packet.FrameId, out var frame))
        {
            frame = new FrameAccumulator(packet.FrameId);
            frameAccumulators[packet.FrameId] = frame;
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

    private static void WriteAndHash(
        Stream output,
        IncrementalHash artifactHash,
        ReadOnlySpan<byte> bytes,
        ref long bytesWritten)
    {
        if (bytes.Length == 0)
        {
            return;
        }

        output.Write(bytes);
        artifactHash.AppendData(bytes);
        bytesWritten += bytes.Length;
    }

    private static void CopyFileIntoArtifact(
        string inputPath,
        Stream output,
        IncrementalHash artifactHash,
        ref long bytesWritten)
    {
        using var input = File.OpenRead(inputPath);
        var buffer = new byte[64 * 1024];
        while (true)
        {
            var read = input.Read(buffer, 0, buffer.Length);
            if (read <= 0)
            {
                break;
            }

            output.Write(buffer, 0, read);
            artifactHash.AppendData(buffer, 0, read);
            bytesWritten += read;
        }
    }

    private static T ReadJson<T>(string filePath)
        => JsonSerializer.Deserialize<T>(
            File.ReadAllText(filePath),
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
           ?? throw new InvalidOperationException($"Failed to deserialize {filePath}.");

    private static void WriteJson<T>(string filePath, T value)
        => File.WriteAllText(filePath, $"{JsonSerializer.Serialize(value, JsonOptions.Value)}{Environment.NewLine}");
}

internal static class JsonOptions
{
    public static readonly JsonSerializerOptions Value = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase
    };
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

internal sealed record DualPacketFrameVerification
{
    public ulong FrameId { get; init; }
    public ulong PayloadDescriptorId { get; init; }
    public string CorrelationOutcome { get; init; } = string.Empty;
    public string DriftClass { get; init; } = string.Empty;
    public ulong? ShortFrameStartSequence { get; init; }
    public int LongPayloadPacketCount { get; init; }
    public ulong? ShortFrameEndSequence { get; init; }
}

internal sealed record DualPacketVerificationStreamSummary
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

internal sealed record DualPacketVerificationReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string GeneratedAtUtc { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string InputDirectory { get; init; } = string.Empty;
    public string PacketSchemaId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string VerificationOutcome { get; init; } = string.Empty;
    public string MergeAuthorityClass { get; init; } = string.Empty;
    public bool RawStreamsPresent { get; init; }
    public bool ManifestPresent { get; init; }
    public string ManifestCoherenceOutcome { get; init; } = string.Empty;
    public string ShortStreamVerificationOutcome { get; init; } = string.Empty;
    public string LongStreamVerificationOutcome { get; init; } = string.Empty;
    public string ReaderMode { get; init; } = string.Empty;
    public string FailureStage { get; init; } = string.Empty;
    public string CorruptionClass { get; init; } = string.Empty;
    public string CorrelationCompletenessOutcome { get; init; } = string.Empty;
    public long StartSkewTicks { get; init; }
    public string StartSkewClass { get; init; } = string.Empty;
    public long StopSkewTicks { get; init; }
    public string StopSkewClass { get; init; } = string.Empty;
    public Dictionary<string, int> DriftClassCounts { get; init; } = new(StringComparer.Ordinal);
    public int PeakFrameMetadataEntries { get; init; }
    public long VerificationDurationMilliseconds { get; init; }
    public DualPacketVerificationStreamSummary? ShortStream { get; init; }
    public DualPacketVerificationStreamSummary? LongStream { get; init; }
    public DualPacketFrameVerification[] ClassifiedFrames { get; init; } = Array.Empty<DualPacketFrameVerification>();
    public string[] Issues { get; init; } = Array.Empty<string>();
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

    public ulong? ExpectedPayloadDescriptorId => ShortStartPayloadDescriptorId ?? ShortEndPayloadDescriptorId;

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

        if (ExpectedPayloadDescriptorId is null
            || (ShortStartPayloadDescriptorId is not null
                && ShortEndPayloadDescriptorId is not null
                && ShortStartPayloadDescriptorId.Value != ShortEndPayloadDescriptorId.Value)
            || LongPayloadDescriptorMismatch
            || LongPayloadDescriptorId != ExpectedPayloadDescriptorId)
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

internal sealed record DualPacketConsolidationReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string GeneratedAtUtc { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string RunId { get; init; } = string.Empty;
    public string InputDirectory { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string? ConsolidatedArtifactRelativePath { get; init; }
    public string MergePolicy { get; init; } = string.Empty;
    public long StartSkewTicks { get; init; }
    public long StopSkewTicks { get; init; }
    public string MergeAuthorityClass { get; init; } = string.Empty;
    public string VerificationOutcome { get; init; } = string.Empty;
    public string VerificationReceiptPath { get; init; } = string.Empty;
    public string ManifestPath { get; init; } = string.Empty;
    public string? CorrelationReceiptPath { get; init; }
    public string[] PreservedRawStreamPaths { get; init; } = Array.Empty<string>();
    public long? ConsolidatedBytes { get; init; }
    public string? ConsolidatedArtifactSha256 { get; init; }
}

internal sealed record DualPacketConsolidationResult
{
    public DualPacketConsolidationReceipt Receipt { get; init; } = new();
    public DualPacketVerificationReceipt VerificationReceipt { get; init; } = new();
    public string ConsolidationReceiptPath { get; init; } = string.Empty;
    public string VerificationReceiptPath { get; init; } = string.Empty;
    public string? ConsolidatedArtifactPath { get; init; }

    public object ConsoleSummary => new
    {
        attemptId = Receipt.AttemptId,
        runId = Receipt.RunId,
        outputDirectory = Receipt.OutputDirectory,
        mergeAuthorityClass = Receipt.MergeAuthorityClass,
        verificationOutcome = Receipt.VerificationOutcome,
        consolidatedArtifactPath = ConsolidatedArtifactPath,
        consolidationReceiptPath = Path.GetFileName(ConsolidationReceiptPath),
        verificationReceiptPath = Path.GetFileName(VerificationReceiptPath),
        startSkewTicks = Receipt.StartSkewTicks,
        stopSkewTicks = Receipt.StopSkewTicks
    };
}

internal sealed record ConsolidatedArtifactResult
{
    public long BytesWritten { get; init; }
    public string Sha256 { get; init; } = string.Empty;
}
