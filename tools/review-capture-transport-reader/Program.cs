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
    var segmentPath = options.SegmentPath
        ?? throw new InvalidOperationException("Segment path is required.");
    var reader = new TransportSegmentReader();
    var readResult = reader.ReadSegment(segmentPath);

    TransportManifestValidationResult? manifestValidation = null;
    if (!string.IsNullOrWhiteSpace(options.FixtureManifestPath))
    {
        var manifest = JsonSerializer.Deserialize<TransportFixtureManifest>(
            File.ReadAllText(options.FixtureManifestPath!),
            JsonOptions.Value)
            ?? throw new InvalidOperationException($"Fixture manifest {options.FixtureManifestPath} could not be parsed.");
        manifestValidation = TransportManifestValidator.Validate(readResult, manifest);
        if (!manifestValidation.Passed)
        {
            throw new TransportValidationException(
                "fixture-manifest-mismatch",
                string.Join(Environment.NewLine, manifestValidation.Errors));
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
        fixtureManifestValidation = manifestValidation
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
        if (options.Json && !string.IsNullOrWhiteSpace(options.SegmentPath))
        {
            var failureSummary = new
            {
                segmentPath = options.SegmentPath,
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
    public string? SegmentPath { get; init; }
    public string? FixtureManifestPath { get; init; }

    public static string GetUsage()
    {
        return string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureTransportReader.dll --segment <path> [--fixture-manifest <path>] [--json] [--help]",
            "",
            "Read one governed transport segment, validate the retained binary envelope, and decode text-bearing annotation or trigger payloads.",
            "",
            "The current reader surface accepts only transport schema 1.0, enforces the governed fixed-width packet layouts, and fails closed on unknown major or minor versions.");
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
