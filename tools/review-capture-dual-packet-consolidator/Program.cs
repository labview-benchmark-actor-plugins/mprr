using System.Buffers.Binary;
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

        var issues = new List<string>();
        var driftClasses = new Dictionary<string, int>(StringComparer.Ordinal);
        var rawStreamsPresent = File.Exists(shortPacketPath) && File.Exists(longPacketPath);
        if (!File.Exists(shortPacketPath))
        {
            issues.Add($"Missing raw stream {ShortPacketFileName}.");
        }

        if (!File.Exists(longPacketPath))
        {
            issues.Add($"Missing raw stream {LongPacketFileName}.");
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
            }
        }
        else
        {
            issues.Add($"Missing manifest {ManifestFileName}.");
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
            }
        }
        else
        {
            issues.Add($"Missing correlation receipt {CorrelationReceiptFileName}.");
        }

        var reader = new DualPacketStreamReader();
        DualPacketStreamReadResult? shortRead = null;
        DualPacketStreamReadResult? longRead = null;
        string shortStreamVerificationOutcome;
        string longStreamVerificationOutcome;

        try
        {
            if (File.Exists(shortPacketPath))
            {
                shortRead = reader.ReadPackets(shortPacketPath);
            }

            shortStreamVerificationOutcome = shortRead is null ? "failed" : "authoritative";
        }
        catch (Exception error)
        {
            shortStreamVerificationOutcome = "failed";
            issues.Add($"Short-packet stream verification failed: {error.Message}");
        }

        try
        {
            if (File.Exists(longPacketPath))
            {
                longRead = reader.ReadPackets(longPacketPath);
            }

            longStreamVerificationOutcome = longRead is null ? "failed" : "authoritative";
        }
        catch (Exception error)
        {
            longStreamVerificationOutcome = "failed";
            issues.Add($"Long-packet stream verification failed: {error.Message}");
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

        var classifiedFrames = ClassifyFrames(shortRead, longRead, driftClasses);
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
            CorrelationCompletenessOutcome = correlationCompletenessOutcome,
            StartSkewTicks = startSkewTicks,
            StartSkewClass = startSkewClass,
            StopSkewTicks = stopSkewTicks,
            StopSkewClass = stopSkewClass,
            DriftClassCounts = driftClasses,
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

    private static long DeriveStartSkewTicks(DualPacketStreamReadResult? shortRead, DualPacketStreamReadResult? longRead)
    {
        if (shortRead is null || longRead is null || shortRead.Packets.Length == 0 || longRead.Packets.Length == 0)
        {
            return 0;
        }

        return (long)longRead.Packets[0].TimingTicks64 - (long)shortRead.Packets[0].TimingTicks64;
    }

    private static long DeriveStopSkewTicks(DualPacketStreamReadResult? shortRead, DualPacketStreamReadResult? longRead)
    {
        if (shortRead is null || longRead is null || shortRead.Packets.Length == 0 || longRead.Packets.Length == 0)
        {
            return 0;
        }

        return (long)longRead.Packets[^1].TimingTicks64 - (long)shortRead.Packets[^1].TimingTicks64;
    }

    private static string ClassifySkew(long skewTicks, string phaseLabel)
    {
        return Math.Abs(skewTicks) <= GovernedSkewThresholdTicks
            ? "within-threshold"
            : $"excessive-{phaseLabel}-skew";
    }

    private static bool EvaluateManifestCoherence(
        DualPacketManifestFile manifest,
        DualPacketStreamReadResult shortRead,
        DualPacketStreamReadResult longRead,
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
        DualPacketStreamReadResult readResult,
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

        if (artifact.PacketCount != readResult.Packets.Length)
        {
            coherent = false;
            issues.Add($"Manifest packet count for {streamId} is {artifact.PacketCount}, expected {readResult.Packets.Length}.");
        }

        if (!string.Equals(artifact.PacketSchemaId, readResult.SchemaVersion.ToString(), StringComparison.Ordinal))
        {
            coherent = false;
            issues.Add($"Manifest packet schema for {streamId} is {artifact.PacketSchemaId}, expected {readResult.SchemaVersion}.");
        }

        return coherent;
    }

    private static List<DualPacketFrameVerification> ClassifyFrames(
        DualPacketStreamReadResult? shortRead,
        DualPacketStreamReadResult? longRead,
        Dictionary<string, int> driftClasses)
    {
        var results = new List<DualPacketFrameVerification>();
        if (shortRead is null || longRead is null)
        {
            return results;
        }

        var shortStarts = shortRead.Packets
            .Where(entry => entry.PacketKind == DualPacketKind.FrameStart && entry.FrameId != 0)
            .ToDictionary(entry => entry.FrameId, entry => entry);
        var shortEnds = shortRead.Packets
            .Where(entry => entry.PacketKind == DualPacketKind.FrameEnd && entry.FrameId != 0)
            .ToDictionary(entry => entry.FrameId, entry => entry);
        var longByFrame = longRead.Packets
            .Where(entry => (entry.PacketKind == DualPacketKind.FramePayload || entry.PacketKind == DualPacketKind.FramePayloadChunk) && entry.FrameId != 0)
            .GroupBy(entry => entry.FrameId)
            .ToDictionary(group => group.Key, group => group.OrderBy(entry => entry.WriterLocalSequence).ToArray());

        var frameIds = shortStarts.Keys
            .Union(shortEnds.Keys)
            .Union(longByFrame.Keys)
            .OrderBy(entry => entry)
            .ToArray();

        foreach (var frameId in frameIds)
        {
            shortStarts.TryGetValue(frameId, out var shortStart);
            shortEnds.TryGetValue(frameId, out var shortEnd);
            longByFrame.TryGetValue(frameId, out var longPackets);
            var payloadDescriptorId = shortStart?.PayloadDescriptorId
                ?? shortEnd?.PayloadDescriptorId
                ?? longPackets?.FirstOrDefault()?.PayloadDescriptorId
                ?? 0UL;

            string driftClass;
            if (shortStart is null || shortEnd is null)
            {
                driftClass = "missing-short-boundary";
            }
            else if (longPackets is null || longPackets.Length == 0)
            {
                driftClass = "missing-long-payload";
            }
            else if (shortStart.PayloadDescriptorId != shortEnd.PayloadDescriptorId
                     || longPackets.Any(entry => entry.PayloadDescriptorId != shortStart.PayloadDescriptorId))
            {
                driftClass = "payload-descriptor-mismatch";
            }
            else if (longPackets.Min(entry => entry.TimingTicks64) < shortStart.TimingTicks64)
            {
                driftClass = "long-before-frame-start";
            }
            else if (longPackets.Max(entry => entry.TimingTicks64) > shortEnd.TimingTicks64)
            {
                driftClass = "long-after-frame-end";
            }
            else
            {
                driftClass = "none";
            }

            driftClasses[driftClass] = driftClasses.TryGetValue(driftClass, out var existing)
                ? existing + 1
                : 1;

            results.Add(new DualPacketFrameVerification
            {
                FrameId = frameId,
                PayloadDescriptorId = payloadDescriptorId,
                CorrelationOutcome = string.Equals(driftClass, "none", StringComparison.Ordinal)
                    ? "authoritative"
                    : "classified-drift",
                DriftClass = driftClass,
                ShortFrameStartSequence = shortStart?.WriterLocalSequence,
                LongPayloadSequences = longPackets?.Select(entry => entry.WriterLocalSequence).ToArray() ?? Array.Empty<ulong>(),
                ShortFrameEndSequence = shortEnd?.WriterLocalSequence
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
        var shortBytes = File.ReadAllBytes(shortPacketPath);
        var longBytes = File.ReadAllBytes(longPacketPath);
        var header = new byte[ConsolidatedHeaderBytes];
        ConsolidatedMagic.CopyTo(header.AsSpan(0, 8));
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(8, 4), ConsolidatedVersion);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(12, 4), ConsolidatedHeaderBytes);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(16, 4), (uint)manifestBytes.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(20, 4), (uint)correlationBytes.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(24, 4), (uint)verificationBytes.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(28, 8), (ulong)shortBytes.Length);
        BinaryPrimitives.WriteUInt64LittleEndian(header.AsSpan(36, 8), (ulong)longBytes.Length);
        BinaryPrimitives.WriteUInt32LittleEndian(header.AsSpan(44, 4), 0U);

        long bytesWritten;
        using (var output = File.Create(artifactPath))
        {
            output.Write(header);
            output.Write(manifestBytes);
            output.Write(correlationBytes);
            output.Write(verificationBytes);
            output.Write(shortBytes);
            output.Write(longBytes);
            output.Flush(true);
            bytesWritten = output.Length;
        }

        return new ConsolidatedArtifactResult
        {
            BytesWritten = bytesWritten,
            Sha256 = Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(artifactPath))).ToLowerInvariant()
        };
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
    public ulong[] LongPayloadSequences { get; init; } = Array.Empty<ulong>();
    public ulong? ShortFrameEndSequence { get; init; }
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
    public string CorrelationCompletenessOutcome { get; init; } = string.Empty;
    public long StartSkewTicks { get; init; }
    public string StartSkewClass { get; init; } = string.Empty;
    public long StopSkewTicks { get; init; }
    public string StopSkewClass { get; init; } = string.Empty;
    public Dictionary<string, int> DriftClassCounts { get; init; } = new(StringComparer.Ordinal);
    public DualPacketFrameVerification[] ClassifiedFrames { get; init; } = Array.Empty<DualPacketFrameVerification>();
    public string[] Issues { get; init; } = Array.Empty<string>();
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
