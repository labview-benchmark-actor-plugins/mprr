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
    var reader = new TransportSegmentReader();
    TransportFixtureManifest? fixtureManifest = null;
    if (!string.IsNullOrWhiteSpace(options.FixtureManifestPath))
    {
        fixtureManifest = JsonSerializer.Deserialize<TransportFixtureManifest>(
            File.ReadAllText(options.FixtureManifestPath!),
            JsonOptions.Value)
            ?? throw new InvalidOperationException($"Fixture manifest {options.FixtureManifestPath} could not be parsed.");
    }

    if (options.ReplayPlan)
    {
        var replayInputs = ReplayPlanInputLoader.Load(reader, options, fixtureManifest);
        var manifestValidation = ManifestValidationSummary.ValidateAll(replayInputs, fixtureManifest);
        if (manifestValidation is not null && !manifestValidation.Passed)
        {
            throw new TransportValidationException(
                "fixture-manifest-mismatch",
                string.Join(Environment.NewLine, manifestValidation.Errors));
        }

        var replayPlan = TransportReplayPlanProjector.Project(replayInputs);
        var replaySummary = new
        {
            fixtureManifestValidation = manifestValidation,
            replayPlan
        };

        if (options.Json)
        {
            Console.WriteLine(JsonSerializer.Serialize(replaySummary, JsonOptions.Value));
        }
        else
        {
            Console.WriteLine(
                $"Projected {replayPlan.PacketCount} packet(s) across {replayPlan.SegmentCount} segment(s) into one normalized replay timeline.");
        }

        return;
    }

    var segmentPath = options.SegmentPath
        ?? throw new InvalidOperationException("Segment path is required.");
    var readResult = reader.ReadSegment(segmentPath);

    TransportManifestValidationResult? singleSegmentManifestValidation = null;
    if (fixtureManifest is not null)
    {
        singleSegmentManifestValidation = TransportManifestValidator.Validate(readResult, fixtureManifest);
        if (!singleSegmentManifestValidation.Passed)
        {
            throw new TransportValidationException(
                "fixture-manifest-mismatch",
                string.Join(Environment.NewLine, singleSegmentManifestValidation.Errors));
        }
    }

    var summary = new
    {
        segmentPath = readResult.SegmentPath,
        schemaVersion = readResult.SchemaVersion.ToString(),
        segmentIndex = readResult.SegmentIndex,
        segmentStartPacketSequence = readResult.SegmentStartPacketSequence,
        authoritativeOutcome = readResult.AuthoritativeOutcome,
        corruptionClass = readResult.CorruptionClass,
        packetCount = readResult.Packets.Length,
        captureBusEntries = readResult.CaptureBusEntries.Select(
            entry => new
            {
                segmentIndex = entry.SegmentIndex,
                packetSequence = entry.PacketSequence,
                packetByteOffset = entry.PacketByteOffset,
                wireClassCode = entry.WireClassCode,
                packetKindCode = entry.PacketKindCode,
                frameIndex = entry.FrameIndex,
                timestampRelativeToSegment = entry.TimestampRelativeToSegment,
                payloadLength = entry.PayloadLength,
                payloadSha256 = entry.PayloadSha256,
                packetHeaderFlags = entry.PacketHeaderFlags,
                sourceSegmentPath = entry.SourceSegmentPath
            }),
        packets = readResult.Packets.Select(
            packet => new
            {
                packetByteOffset = packet.PacketByteOffset,
                packetSequence = packet.PacketSequence,
                timestampRelativeToSegment = packet.TimestampRelativeToSegment,
                wireClassCode = (byte)packet.WireClass,
                wireClass = TransportNames.GetWireClassName(packet.WireClass),
                packetKindCode = (byte)packet.PacketKind,
                packetKind = TransportNames.GetPacketKindName(packet.PacketKind),
                flags = packet.Flags,
                frameIndex = packet.FrameIndex,
                payloadLength = packet.PayloadLength,
                payloadSha256 = Convert.ToHexString(packet.PayloadSha256).ToLowerInvariant(),
                decodedText = packet.DecodedTextPayload
            }),
        fixtureManifestValidation = singleSegmentManifestValidation
    };

    if (options.Json)
    {
        Console.WriteLine(JsonSerializer.Serialize(summary, JsonOptions.Value));
    }
    else
    {
        Console.WriteLine(
            $"Read {readResult.Packets.Length} packet(s) from {readResult.SegmentPath} with transport schema {readResult.SchemaVersion}.");
    }
}
catch (Exception error)
{
    if (error is TransportValidationException transportValidationError)
    {
        if (options.Json && (!string.IsNullOrWhiteSpace(options.SegmentPath) || !string.IsNullOrWhiteSpace(options.FixtureManifestPath)))
        {
            var failureSummary = new
            {
                segmentPath = options.SegmentPath,
                fixtureManifestPath = options.FixtureManifestPath,
                authoritativeOutcome = "non-authoritative",
                corruptionClass = transportValidationError.CorruptionClass
            };
            Console.Out.WriteLine(JsonSerializer.Serialize(failureSummary, JsonOptions.Value));
        }

        Console.Error.WriteLine($"{transportValidationError.CorruptionClass}: {transportValidationError.Message}");
    }
    else
    {
        Console.Error.WriteLine(error.Message);
    }

    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public bool Json { get; init; }
    public bool ReplayPlan { get; init; }
    public string? SegmentPath { get; init; }
    public string? FixtureManifestPath { get; init; }

    public static string GetUsage()
    {
        return string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureTransportReader.dll [--segment <path>] [--fixture-manifest <path>] [--replay-plan] [--json] [--help]",
            "",
            "Read one governed transport segment, validate the retained binary envelope, decode retained payloads, and optionally project one normalized replay timeline.",
            "",
            "The current reader surface accepts only transport schema 1.0, enforces the governed fixed-width packet layouts, and fails closed on unknown major or minor versions.",
            "",
            "When --replay-plan is supplied, the reader projects one deterministic replay timeline from either --segment or the segmentPaths retained by --fixture-manifest.");
    }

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
                return Path.GetFullPath(args[index]);
            }

            switch (current)
            {
                case "--help":
                case "-h":
                    parsed = parsed with { HelpRequested = true };
                    break;
                case "--json":
                    parsed = parsed with { Json = true };
                    break;
                case "--replay-plan":
                    parsed = parsed with { ReplayPlan = true };
                    break;
                case "--segment":
                    parsed = parsed with { SegmentPath = RequireValue("--segment") };
                    break;
                case "--fixture-manifest":
                    parsed = parsed with { FixtureManifestPath = RequireValue("--fixture-manifest") };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        if (parsed.ReplayPlan)
        {
            if (string.IsNullOrWhiteSpace(parsed.SegmentPath) && string.IsNullOrWhiteSpace(parsed.FixtureManifestPath))
            {
                throw new ArgumentException(
                    $"Replay-plan projection requires --segment or --fixture-manifest.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }

            return parsed;
        }

        if (string.IsNullOrWhiteSpace(parsed.SegmentPath))
        {
            throw new ArgumentException($"Missing required argument: --segment.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        return parsed;
    }
}

internal static class JsonOptions
{
    public static readonly JsonSerializerOptions Value = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = true
    };
}

internal static class ReplayPlanInputLoader
{
    public static TransportSegmentReadResult[] Load(
        TransportSegmentReader reader,
        CliOptions options,
        TransportFixtureManifest? fixtureManifest)
    {
        if (fixtureManifest is not null && fixtureManifest.SegmentPaths.Length > 0)
        {
            var fixtureManifestDirectory = Path.GetDirectoryName(options.FixtureManifestPath!)
                ?? Directory.GetCurrentDirectory();
            return fixtureManifest.SegmentPaths
                .Select(segmentPath => ResolveManifestSegmentPath(fixtureManifestDirectory, segmentPath))
                .Select(reader.ReadSegment)
                .ToArray();
        }

        if (!string.IsNullOrWhiteSpace(options.SegmentPath))
        {
            return [reader.ReadSegment(options.SegmentPath)];
        }

        throw new InvalidOperationException("Replay-plan projection requires at least one retained segment.");
    }

    private static string ResolveManifestSegmentPath(string fixtureManifestDirectory, string segmentPath)
    {
        var combinedPath = Path.IsPathRooted(segmentPath)
            ? segmentPath
            : Path.Combine(fixtureManifestDirectory, segmentPath);
        return Path.GetFullPath(combinedPath);
    }
}

internal sealed record ManifestValidationSummary
{
    public bool Passed { get; init; }
    public string[] Errors { get; init; } = Array.Empty<string>();

    public static ManifestValidationSummary? ValidateAll(
        IReadOnlyList<TransportSegmentReadResult> replayInputs,
        TransportFixtureManifest? fixtureManifest)
    {
        if (fixtureManifest is null)
        {
            return null;
        }

        var errors = new List<string>();
        foreach (var replayInput in replayInputs)
        {
            var validation = TransportManifestValidator.Validate(replayInput, fixtureManifest);
            if (!validation.Passed)
            {
                errors.AddRange(validation.Errors);
            }
        }

        return new ManifestValidationSummary
        {
            Passed = errors.Count == 0,
            Errors = errors.Distinct(StringComparer.Ordinal).ToArray()
        };
    }
}
