using System.Globalization;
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
    var outputDirectory = options.OutputDirectory
        ?? throw new InvalidOperationException("Output directory is required.");
    var fixtureKind = options.GetNormalizedFixtureKind();
    var fixtureId = string.IsNullOrWhiteSpace(options.FixtureId)
        ? fixtureKind switch
        {
            "finite-resource-pressure" => "finite-resource-pressure-v1",
            "segment-seal-resilience" => "segment-seal-resilience-v1",
            "rollover-boundary" => "rollover-boundary-v1",
            _ => "packet-catalog-v1"
        }
        : options.FixtureId;
    Directory.CreateDirectory(outputDirectory);

    if (string.Equals(fixtureKind, "rollover-boundary", StringComparison.Ordinal))
    {
        var rolloverFixture = SegmentRolloverBoundaryFixture.Write(fixtureId, outputDirectory);
        var rolloverSummary = new
        {
            fixtureKind,
            fixtureId,
            outputDirectory = Path.GetFullPath(outputDirectory),
            transportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            captureBusPath = rolloverFixture.CaptureBusPath,
            fixtureManifestPath = rolloverFixture.FixtureManifestPath,
            rolloverReceiptPath = rolloverFixture.RolloverReceiptPath,
            segmentCount = rolloverFixture.Segments.Length,
            segments = rolloverFixture.Segments
        };

        Console.WriteLine(JsonSerializer.Serialize(rolloverSummary, JsonOptions.Value));
        return;
    }

    if (string.Equals(fixtureKind, "segment-seal-resilience", StringComparison.Ordinal))
    {
        var sealFixture = SegmentSealResilienceFixture.Write(fixtureId, outputDirectory);
        var sealSummary = new
        {
            fixtureKind,
            fixtureId,
            outputDirectory = Path.GetFullPath(outputDirectory),
            transportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            fixtureManifestPath = sealFixture.FixtureManifestPath,
            resilienceReceiptPath = sealFixture.ResilienceReceiptPath,
            segmentCount = sealFixture.Segments.Length,
            segments = sealFixture.Segments
        };

        Console.WriteLine(JsonSerializer.Serialize(sealSummary, JsonOptions.Value));
        return;
    }

    PressureFixtureSimulation? pressureSimulation = null;
    IReadOnlyList<TransportPacketSpec> fixturePackets = fixtureKind switch
    {
        "packet-catalog" => PacketCatalogFixture.Build(fixtureId),
        "finite-resource-pressure" => (pressureSimulation = FiniteResourcePressureFixture.BuildSimulation(fixtureId, options, outputDirectory)).Packets,
        _ => throw new ArgumentException(
            $"Unsupported fixture kind: {fixtureKind}.{Environment.NewLine}{Environment.NewLine}{CliOptions.GetUsage()}")
    };

    var transportDirectory = Path.Combine(outputDirectory, "capture-transport");
    Directory.CreateDirectory(transportDirectory);

    var relativeSegmentPath = Path.Combine("capture-transport", $"{fixtureId}-segment-0000.tdms");
    var absoluteSegmentPath = Path.Combine(outputDirectory, relativeSegmentPath);

    var segmentWriter = new TransportSegmentWriter();
    var writeResult = segmentWriter.WriteSegment(
        absoluteSegmentPath,
        ReviewCaptureTransportSchema.Current,
        segmentIndex: 0,
        segmentStartPacketSequence: fixturePackets[0].PacketSequence,
        packets: fixturePackets);

    const string relativeCaptureBusPath = "capture-bus.jsonl";
    var captureBusPath = Path.Combine(outputDirectory, relativeCaptureBusPath);
    File.WriteAllLines(
        captureBusPath,
        writeResult.CaptureBusEntries.Select(
            entry => JsonSerializer.Serialize(
                new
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
                    sourceSegmentPath = Path.GetRelativePath(outputDirectory, entry.SourceSegmentPath)
                },
                JsonOptions.JsonLines)));

    var fixtureManifest = new TransportFixtureManifest
    {
        FixtureId = fixtureId,
        TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
        ExpectedSegmentCount = 1,
        ExpectedPacketCount = writeResult.Packets.Length,
        ExpectedFirstPacketSequence = writeResult.Packets[0].PacketSequence,
        ExpectedLastPacketSequence = writeResult.Packets[^1].PacketSequence,
        ExpectedAuthoritativeOutcome = writeResult.AuthoritativeOutcome,
        ExpectedCorruptionClass = writeResult.CorruptionClass,
        ExpectedRolloverBoundaryPresent = false,
        SegmentPaths = [relativeSegmentPath]
    };

    const string relativeFixtureManifestPath = "fixture-manifest.json";
    var fixtureManifestPath = Path.Combine(outputDirectory, relativeFixtureManifestPath);
    File.WriteAllText(
        fixtureManifestPath,
        $"{JsonSerializer.Serialize(fixtureManifest, JsonOptions.Value)}{Environment.NewLine}");

    string? reliabilityReceiptPath = null;
    string? runAuthorityStatus = null;
    if (pressureSimulation is not null)
    {
        reliabilityReceiptPath = "transport-writer-reliability-receipt.json";
        var reliabilityReceipt = FiniteResourcePressureFixture.CreateReceipt(
            pressureSimulation,
            writeResult,
            relativeSegmentPath.Replace('\\', '/'),
            relativeCaptureBusPath,
            relativeFixtureManifestPath);
        File.WriteAllText(
            Path.Combine(outputDirectory, reliabilityReceiptPath),
            $"{JsonSerializer.Serialize(reliabilityReceipt, JsonOptions.Value)}{Environment.NewLine}");
        runAuthorityStatus = reliabilityReceipt.RunAuthorityStatus;
    }

    var summary = new
    {
        fixtureKind,
        fixtureId,
        outputDirectory = Path.GetFullPath(outputDirectory),
        transportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
        segmentPath = relativeSegmentPath,
        captureBusPath = relativeCaptureBusPath,
        fixtureManifestPath = relativeFixtureManifestPath,
        reliabilityReceiptPath,
        runAuthorityStatus,
        packetCount = writeResult.Packets.Length,
        firstPacketSequence = writeResult.Packets[0].PacketSequence,
        lastPacketSequence = writeResult.Packets[^1].PacketSequence,
        packetKinds = writeResult.Packets.Select(packet => TransportNames.GetPacketKindName(packet.PacketKind)).ToArray()
    };

    Console.WriteLine(JsonSerializer.Serialize(summary, JsonOptions.Value));
}
catch (Exception error)
{
    Console.Error.WriteLine(error.Message);
    Environment.ExitCode = 1;
}

internal sealed record CliOptions
{
    public bool HelpRequested { get; init; }
    public string? OutputDirectory { get; init; }
    public string? FixtureId { get; init; }
    public string? FixtureKind { get; init; }
    public string? SetupProfilePath { get; init; }
    public int? FrameCount { get; init; }
    public int? FrameImageByteCount { get; init; }
    public double? TargetFps { get; init; }
    public double? MaxRamMiB { get; init; }
    public int? TargetTailFrames { get; init; }
    public int? MinTailFrames { get; init; }
    public double? SinkSpillLagMilliseconds { get; init; }

    public string GetNormalizedFixtureKind()
    {
        return string.IsNullOrWhiteSpace(FixtureKind) ? "packet-catalog" : FixtureKind!;
    }

    public static string GetUsage()
    {
        return string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureTransportWriter.dll --output-dir <path> [--fixture-id <id>] [--fixture-kind <packet-catalog|finite-resource-pressure|segment-seal-resilience|rollover-boundary>] [--setup-profile-path <path>] [--frame-count <n>] [--frame-image-bytes <n>] [--target-fps <n>] [--max-ram-mib <n>] [--target-tail-frames <n>] [--min-tail-frames <n>] [--sink-spill-lag-ms <n>] [--help]",
            "",
            "Emit one deterministic transport-writer fixture through the governed transport-writer surface.",
            "",
            "fixture kinds:",
            "  packet-catalog            Retain timestamp-ordered cursor, click, keyboard, annotation, trigger, frame-image, and frame-end packets in one authoritative segment.",
            "  finite-resource-pressure  Retain one writer-only finite-resource pressure receipt with explicit backlog and overflow evidence while preserving full packet sequence; requires --setup-profile-path.",
            "  segment-seal-resilience   Retain two sealed readable segments plus one interrupted-write segment and one non-clean sealed segment for reader resilience proofs.",
            "  rollover-boundary         Retain a forced-threshold multi-segment fixture that exercises the same split logic used at the governed 4 GiB rollover boundary.");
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
                return args[index];
            }

            switch (current)
            {
                case "--help":
                case "-h":
                    parsed = parsed with { HelpRequested = true };
                    break;
                case "--output-dir":
                    parsed = parsed with { OutputDirectory = Path.GetFullPath(RequireValue("--output-dir")) };
                    break;
                case "--fixture-id":
                    parsed = parsed with { FixtureId = RequireValue("--fixture-id") };
                    break;
                case "--fixture-kind":
                    parsed = parsed with { FixtureKind = RequireValue("--fixture-kind") };
                    break;
                case "--setup-profile-path":
                    parsed = parsed with { SetupProfilePath = Path.GetFullPath(RequireValue("--setup-profile-path")) };
                    break;
                case "--frame-count":
                    parsed = parsed with { FrameCount = int.Parse(RequireValue("--frame-count"), CultureInfo.InvariantCulture) };
                    break;
                case "--frame-image-bytes":
                    parsed = parsed with { FrameImageByteCount = int.Parse(RequireValue("--frame-image-bytes"), CultureInfo.InvariantCulture) };
                    break;
                case "--target-fps":
                    parsed = parsed with { TargetFps = double.Parse(RequireValue("--target-fps"), CultureInfo.InvariantCulture) };
                    break;
                case "--max-ram-mib":
                    parsed = parsed with { MaxRamMiB = double.Parse(RequireValue("--max-ram-mib"), CultureInfo.InvariantCulture) };
                    break;
                case "--target-tail-frames":
                    parsed = parsed with { TargetTailFrames = int.Parse(RequireValue("--target-tail-frames"), CultureInfo.InvariantCulture) };
                    break;
                case "--min-tail-frames":
                    parsed = parsed with { MinTailFrames = int.Parse(RequireValue("--min-tail-frames"), CultureInfo.InvariantCulture) };
                    break;
                case "--sink-spill-lag-ms":
                    parsed = parsed with { SinkSpillLagMilliseconds = double.Parse(RequireValue("--sink-spill-lag-ms"), CultureInfo.InvariantCulture) };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        if (string.IsNullOrWhiteSpace(parsed.OutputDirectory))
        {
            throw new ArgumentException($"Missing required argument: --output-dir.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        var fixtureKind = parsed.GetNormalizedFixtureKind();
        if (!string.Equals(fixtureKind, "packet-catalog", StringComparison.Ordinal)
            && !string.Equals(fixtureKind, "finite-resource-pressure", StringComparison.Ordinal)
            && !string.Equals(fixtureKind, "segment-seal-resilience", StringComparison.Ordinal)
            && !string.Equals(fixtureKind, "rollover-boundary", StringComparison.Ordinal))
        {
            throw new ArgumentException($"Unsupported fixture kind: {fixtureKind}.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        return parsed;
    }
}

internal static class PacketCatalogFixture
{
    public static IReadOnlyList<TransportPacketSpec> Build(string fixtureId)
    {
        var frameIndex = 0UL;
        var packets = new List<TransportPacketSpec>
        {
            new()
            {
                PacketSequence = 1,
                TimestampRelativeToSegment = 1_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.CursorSample,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeCursorSamplePayload(
                    sourceCursorX: 640,
                    sourceCursorY: 360,
                    mappedVmClientX: 608,
                    mappedVmClientY: 344,
                    pointerStatusFlags: 0x0000_0001)
            },
            new()
            {
                PacketSequence = 2,
                TimestampRelativeToSegment = 2_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.Click,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeClickPayload(
                    sourceCursorX: 640,
                    sourceCursorY: 360,
                    mappedVmClientX: 608,
                    mappedVmClientY: 344,
                    buttonId: 2,
                    transitionId: 1,
                    modifierFlags: 0,
                    clickOrdinalWithinFrame: 1)
            },
            new()
            {
                PacketSequence = 3,
                TimestampRelativeToSegment = 3_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.Keyboard,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeKeyboardPayload(
                    keyTransitionId: 1,
                    keyboardDeviceClass: 1,
                    modifierFlags: 0,
                    keyCode: 0x0000_0041,
                    unicodeScalar: 0x0000_0041)
            },
            new()
            {
                PacketSequence = 4,
                TimestampRelativeToSegment = 4_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.OperatorAnnotation,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeTextPayload(
                    recordId: 1,
                    classificationCode: 10,
                    relatedFrameIndex: frameIndex,
                    text: $"{fixtureId}-operator-note")
            },
            new()
            {
                PacketSequence = 5,
                TimestampRelativeToSegment = 5_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.UngovernedTrigger,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeTextPayload(
                    recordId: 2,
                    classificationCode: 20,
                    relatedFrameIndex: frameIndex,
                    text: $"{fixtureId}-ungoverned-trigger")
            },
            new()
            {
                PacketSequence = 6,
                TimestampRelativeToSegment = 6_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.GovernedTrigger,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeTextPayload(
                    recordId: 3,
                    classificationCode: 30,
                    relatedFrameIndex: frameIndex,
                    text: $"{fixtureId}-governed-trigger")
            },
            new()
            {
                PacketSequence = 7,
                TimestampRelativeToSegment = 7_000,
                WireClass = TransportWireClass.Long,
                PacketKind = TransportPacketKind.FrameImage,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameImagePayload(
                    widthPixels: 320,
                    heightPixels: 240,
                    imageFormatCode: 1,
                    payloadEncodingCode: 0,
                    payloadBody: "IMG0"u8.ToArray())
            },
            new()
            {
                PacketSequence = 8,
                TimestampRelativeToSegment = 8_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.FrameEnd,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameEndPayload(
                    frameFlags: (byte)(FrameEndFrameFlags.AuthoritativeImage | FrameEndFrameFlags.CalibrationMatched),
                    clickFlags: FrameEndClickFlags.RightTransition,
                    keyFlags: (byte)(FrameEndKeyFlags.KeyDown | FrameEndKeyFlags.UnicodeScalarRetained),
                    latestSourceCursorX: 640,
                    latestSourceCursorY: 360,
                    latestMappedVmClientX: 608,
                    latestMappedVmClientY: 344,
                    latestKeyCode: 0x0000_0041,
                    latestUnicodeScalar: 0x0000_0041)
            }
        };

        return packets;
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

    public static readonly JsonSerializerOptions JsonLines = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };
}
