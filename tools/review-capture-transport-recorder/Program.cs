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
    Directory.CreateDirectory(options.OutputDirectory);
    var rawEvents = RawOperatorEvent.LoadAll(options.EventLogPath);
    var segmentPackets = OperatorEventTransportBuilder.BuildPackets(
        options.AttemptId,
        rawEvents,
        options.TargetFps,
        options.CapturedFrameCount);

    var transportDirectory = Path.Combine(options.OutputDirectory, "capture-transport");
    Directory.CreateDirectory(transportDirectory);

    var relativeSegmentPath = Path.Combine("capture-transport", $"{options.AttemptId}-segment-0000.tdms");
    var absoluteSegmentPath = Path.Combine(options.OutputDirectory, relativeSegmentPath);
    var writer = new TransportSegmentWriter();
    var writeResult = writer.WriteSegment(
        absoluteSegmentPath,
        ReviewCaptureTransportSchema.Current,
        segmentIndex: 0,
        segmentStartPacketSequence: segmentPackets[0].PacketSequence,
        packets: segmentPackets);

    const string relativeCaptureBusPath = "capture-bus.jsonl";
    var captureBusPath = Path.Combine(options.OutputDirectory, relativeCaptureBusPath);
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
                    sourceSegmentPath = Path.GetRelativePath(options.OutputDirectory, entry.SourceSegmentPath)
                },
                JsonOptions.JsonLines)));

    const string relativeFixtureManifestPath = "fixture-manifest.json";
    var fixtureManifest = new TransportFixtureManifest
    {
        FixtureId = options.AttemptId,
        TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
        ExpectedSegmentCount = 1,
        ExpectedPacketCount = writeResult.Packets.Length,
        ExpectedFirstPacketSequence = writeResult.Packets[0].PacketSequence,
        ExpectedLastPacketSequence = writeResult.Packets[^1].PacketSequence,
        ExpectedAuthoritativeOutcome = writeResult.AuthoritativeOutcome,
        ExpectedCorruptionClass = writeResult.CorruptionClass,
        ExpectedRolloverBoundaryPresent = false,
        SegmentPaths = [relativeSegmentPath.Replace('\\', '/')]
    };
    var fixtureManifestPath = Path.Combine(options.OutputDirectory, relativeFixtureManifestPath);
    File.WriteAllText(
        fixtureManifestPath,
        $"{JsonSerializer.Serialize(fixtureManifest, JsonOptions.Value)}{Environment.NewLine}");

    const string relativeReceiptPath = "operator-event-transport-receipt.json";
    var receiptPath = Path.Combine(options.OutputDirectory, relativeReceiptPath);
    var receipt = OperatorEventTransportBuilder.CreateReceipt(
        options,
        rawEvents,
        writeResult,
        relativeSegmentPath.Replace('\\', '/'),
        relativeCaptureBusPath,
        relativeFixtureManifestPath,
        relativeReceiptPath);
    File.WriteAllText(
        receiptPath,
        $"{JsonSerializer.Serialize(receipt, JsonOptions.Value)}{Environment.NewLine}");

    var summary = new
    {
        attemptId = options.AttemptId,
        outputDirectory = Path.GetFullPath(options.OutputDirectory),
        transportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
        segmentPath = relativeSegmentPath.Replace('\\', '/'),
        captureBusPath = relativeCaptureBusPath,
        fixtureManifestPath = relativeFixtureManifestPath,
        receiptPath = relativeReceiptPath,
        packetCount = writeResult.Packets.Length,
        firstPacketSequence = writeResult.Packets[0].PacketSequence,
        lastPacketSequence = writeResult.Packets[^1].PacketSequence,
        cursorSampleCount = receipt.CursorSampleCount,
        clickCount = receipt.ClickCount,
        keyboardCount = receipt.KeyboardCount,
        governedTriggerCount = receipt.GovernedTriggerCount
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
    public string EventLogPath { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public double TargetFps { get; init; }
    public int CapturedFrameCount { get; init; }
    public string SourceMonitorBoundsJson { get; init; } = string.Empty;

    public static string GetUsage()
    {
        return string.Join(
            Environment.NewLine,
            "Usage: dotnet ReviewCaptureTransportRecorder.dll --event-log-path <path> --output-dir <path> --attempt-id <id> --target-fps <n> --captured-frame-count <n> --source-monitor-bounds-json <json> [--help]",
            "",
            "Package one retained operator-event JSONL log into the governed TDMS-compatible transport surface.");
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
                case "--event-log-path":
                    parsed = parsed with { EventLogPath = Path.GetFullPath(RequireValue("--event-log-path")) };
                    break;
                case "--output-dir":
                    parsed = parsed with { OutputDirectory = Path.GetFullPath(RequireValue("--output-dir")) };
                    break;
                case "--attempt-id":
                    parsed = parsed with { AttemptId = RequireValue("--attempt-id") };
                    break;
                case "--target-fps":
                    parsed = parsed with { TargetFps = double.Parse(RequireValue("--target-fps"), CultureInfo.InvariantCulture) };
                    break;
                case "--captured-frame-count":
                    parsed = parsed with { CapturedFrameCount = int.Parse(RequireValue("--captured-frame-count"), CultureInfo.InvariantCulture) };
                    break;
                case "--source-monitor-bounds-json":
                    parsed = parsed with { SourceMonitorBoundsJson = RequireValue("--source-monitor-bounds-json") };
                    break;
                default:
                    throw new ArgumentException($"Unknown argument: {current}{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
            }
        }

        if (parsed.HelpRequested)
        {
            return parsed;
        }

        if (string.IsNullOrWhiteSpace(parsed.EventLogPath)
            || string.IsNullOrWhiteSpace(parsed.OutputDirectory)
            || string.IsNullOrWhiteSpace(parsed.AttemptId)
            || string.IsNullOrWhiteSpace(parsed.SourceMonitorBoundsJson))
        {
            throw new ArgumentException($"Missing one or more required arguments.{Environment.NewLine}{Environment.NewLine}{GetUsage()}");
        }

        if (!File.Exists(parsed.EventLogPath))
        {
            throw new ArgumentException($"Event log path does not exist: {parsed.EventLogPath}.");
        }

        if (!double.IsFinite(parsed.TargetFps) || parsed.TargetFps <= 0)
        {
            throw new ArgumentException($"Unsupported target FPS: {parsed.TargetFps.ToString(CultureInfo.InvariantCulture)}.");
        }

        if (parsed.CapturedFrameCount < 1)
        {
            throw new ArgumentException($"Captured frame count must be >= 1, got {parsed.CapturedFrameCount}.");
        }

        _ = JsonDocument.Parse(parsed.SourceMonitorBoundsJson);
        return parsed;
    }
}

internal sealed record RawOperatorEvent
{
    public string Kind { get; init; } = string.Empty;
    public ulong RelativeMilliseconds { get; init; }
    public int SourceCursorX { get; init; }
    public int SourceCursorY { get; init; }
    public uint PointerStatusFlags { get; init; }
    public byte ButtonId { get; init; }
    public byte TransitionId { get; init; }
    public ushort ModifierFlags { get; init; }
    public byte KeyTransitionId { get; init; }
    public byte KeyboardDeviceClass { get; init; }
    public uint KeyCode { get; init; }
    public uint UnicodeScalar { get; init; }

    public static IReadOnlyList<RawOperatorEvent> LoadAll(string eventLogPath)
    {
        var lines = File.ReadAllLines(eventLogPath)
            .Select(line => line.Trim())
            .Where(line => !string.IsNullOrWhiteSpace(line))
            .ToArray();
        if (lines.Length == 0)
        {
            return Array.Empty<RawOperatorEvent>();
        }

        var result = new List<RawOperatorEvent>(lines.Length);
        foreach (var line in lines)
        {
            using var document = JsonDocument.Parse(line);
            var root = document.RootElement;
            var kind = root.GetProperty("kind").GetString() ?? string.Empty;
            var entry = new RawOperatorEvent
            {
                Kind = kind,
                RelativeMilliseconds = ReadUInt64(root, "relativeMilliseconds"),
                SourceCursorX = ReadInt32(root, "sourceCursorX"),
                SourceCursorY = ReadInt32(root, "sourceCursorY"),
                PointerStatusFlags = ReadUInt32(root, "pointerStatusFlags"),
                ButtonId = ReadByte(root, "buttonId"),
                TransitionId = ReadByte(root, "transitionId"),
                ModifierFlags = ReadUInt16(root, "modifierFlags"),
                KeyTransitionId = ReadByte(root, "keyTransitionId"),
                KeyboardDeviceClass = ReadByte(root, "keyboardDeviceClass"),
                KeyCode = ReadUInt32(root, "keyCode"),
                UnicodeScalar = ReadUInt32(root, "unicodeScalar")
            };
            result.Add(entry);
        }

        return result;
    }

    private static int ReadInt32(JsonElement root, string propertyName)
    {
        return root.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.Number
            ? property.GetInt32()
            : 0;
    }

    private static uint ReadUInt32(JsonElement root, string propertyName)
    {
        return root.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.Number
            ? property.GetUInt32()
            : 0U;
    }

    private static ushort ReadUInt16(JsonElement root, string propertyName)
    {
        return root.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.Number
            ? property.GetUInt16()
            : (ushort)0;
    }

    private static byte ReadByte(JsonElement root, string propertyName)
    {
        return root.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.Number
            ? property.GetByte()
            : (byte)0;
    }

    private static ulong ReadUInt64(JsonElement root, string propertyName)
    {
        return root.TryGetProperty(propertyName, out var property) && property.ValueKind == JsonValueKind.Number
            ? property.GetUInt64()
            : 0UL;
    }
}

internal static class OperatorEventTransportBuilder
{
    public static IReadOnlyList<TransportPacketSpec> BuildPackets(
        string attemptId,
        IReadOnlyList<RawOperatorEvent> rawEvents,
        double targetFps,
        int capturedFrameCount)
    {
        var packets = new List<TransportPacketSpec>(rawEvents.Count + 2);
        ulong packetSequence = 1;
        uint recordId = 1;
        var clickOrdinalByFrameIndex = new Dictionary<ulong, uint>();
        var maxFrameIndex = (ulong)Math.Max(0, capturedFrameCount - 1);
        var lastRelativeMilliseconds = rawEvents.Count == 0 ? 0UL : rawEvents.Max(entry => entry.RelativeMilliseconds);

        packets.Add(new TransportPacketSpec
        {
            PacketSequence = packetSequence++,
            TimestampRelativeToSegment = 0,
            WireClass = TransportWireClass.Short,
            PacketKind = TransportPacketKind.GovernedTrigger,
            Flags = TransportPacketFlags.FrameBound,
            FrameIndex = 0,
            Payload = TransportPayloadCodec.EncodeTextPayload(
                recordId++,
                classificationCode: 100,
                relatedFrameIndex: 0,
                text: $"{attemptId}-capture-start")
        });

        foreach (var rawEvent in rawEvents)
        {
            var frameIndex = DeriveFrameIndex(rawEvent.RelativeMilliseconds, targetFps, maxFrameIndex);
            var timestamp = rawEvent.RelativeMilliseconds + 1;
            switch (rawEvent.Kind)
            {
                case "cursor-sample":
                    packets.Add(new TransportPacketSpec
                    {
                        PacketSequence = packetSequence++,
                        TimestampRelativeToSegment = timestamp,
                        WireClass = TransportWireClass.Short,
                        PacketKind = TransportPacketKind.CursorSample,
                        Flags = TransportPacketFlags.FrameBound,
                        FrameIndex = frameIndex,
                        Payload = TransportPayloadCodec.EncodeCursorSamplePayload(
                            rawEvent.SourceCursorX,
                            rawEvent.SourceCursorY,
                            rawEvent.SourceCursorX,
                            rawEvent.SourceCursorY,
                            rawEvent.PointerStatusFlags)
                    });
                    break;
                case "click":
                    clickOrdinalByFrameIndex.TryGetValue(frameIndex, out var clickOrdinal);
                    clickOrdinal += 1;
                    clickOrdinalByFrameIndex[frameIndex] = clickOrdinal;
                    packets.Add(new TransportPacketSpec
                    {
                        PacketSequence = packetSequence++,
                        TimestampRelativeToSegment = timestamp,
                        WireClass = TransportWireClass.Short,
                        PacketKind = TransportPacketKind.Click,
                        Flags = TransportPacketFlags.FrameBound,
                        FrameIndex = frameIndex,
                        Payload = TransportPayloadCodec.EncodeClickPayload(
                            rawEvent.SourceCursorX,
                            rawEvent.SourceCursorY,
                            rawEvent.SourceCursorX,
                            rawEvent.SourceCursorY,
                            rawEvent.ButtonId,
                            rawEvent.TransitionId,
                            rawEvent.ModifierFlags,
                            clickOrdinal)
                    });
                    break;
                case "keyboard":
                    packets.Add(new TransportPacketSpec
                    {
                        PacketSequence = packetSequence++,
                        TimestampRelativeToSegment = timestamp,
                        WireClass = TransportWireClass.Short,
                        PacketKind = TransportPacketKind.Keyboard,
                        Flags = TransportPacketFlags.FrameBound,
                        FrameIndex = frameIndex,
                        Payload = TransportPayloadCodec.EncodeKeyboardPayload(
                            rawEvent.KeyTransitionId,
                            rawEvent.KeyboardDeviceClass,
                            rawEvent.ModifierFlags,
                            rawEvent.KeyCode,
                            rawEvent.UnicodeScalar)
                    });
                    break;
                default:
                    throw new InvalidOperationException($"Unsupported raw operator-event kind: {rawEvent.Kind}.");
            }
        }

        packets.Add(new TransportPacketSpec
        {
            PacketSequence = packetSequence,
            TimestampRelativeToSegment = lastRelativeMilliseconds + 2,
            WireClass = TransportWireClass.Short,
            PacketKind = TransportPacketKind.GovernedTrigger,
            Flags = TransportPacketFlags.FrameBound,
            FrameIndex = maxFrameIndex,
            Payload = TransportPayloadCodec.EncodeTextPayload(
                recordId,
                classificationCode: 101,
                relatedFrameIndex: maxFrameIndex,
                text: $"{attemptId}-capture-stop")
        });

        return packets;
    }

    public static OperatorEventTransportReceipt CreateReceipt(
        CliOptions options,
        IReadOnlyList<RawOperatorEvent> rawEvents,
        TransportSegmentWriteResult writeResult,
        string relativeSegmentPath,
        string relativeCaptureBusPath,
        string relativeFixtureManifestPath,
        string relativeReceiptPath)
    {
        var cursorSampleCount = rawEvents.Count(entry => string.Equals(entry.Kind, "cursor-sample", StringComparison.Ordinal));
        var clickCount = rawEvents.Count(entry => string.Equals(entry.Kind, "click", StringComparison.Ordinal));
        var keyboardCount = rawEvents.Count(entry => string.Equals(entry.Kind, "keyboard", StringComparison.Ordinal));
        return new OperatorEventTransportReceipt
        {
            SchemaVersion = "operator-event-transport-receipt-v1",
            AttemptId = options.AttemptId,
            TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            TargetFps = options.TargetFps,
            CapturedFrameCount = options.CapturedFrameCount,
            SourceMonitorBoundsJson = options.SourceMonitorBoundsJson,
            EventLogPath = options.EventLogPath,
            OutputDirectory = Path.GetFullPath(options.OutputDirectory),
            SegmentPath = relativeSegmentPath,
            CaptureBusPath = relativeCaptureBusPath,
            FixtureManifestPath = relativeFixtureManifestPath,
            ReceiptPath = relativeReceiptPath,
            PacketCount = writeResult.Packets.Length,
            FirstPacketSequence = writeResult.Packets[0].PacketSequence,
            LastPacketSequence = writeResult.Packets[^1].PacketSequence,
            CursorSampleCount = cursorSampleCount,
            ClickCount = clickCount,
            KeyboardCount = keyboardCount,
            GovernedTriggerCount = 2
        };
    }

    private static ulong DeriveFrameIndex(ulong relativeMilliseconds, double targetFps, ulong maxFrameIndex)
    {
        var derived = (ulong)Math.Floor(relativeMilliseconds * targetFps / 1000d);
        return Math.Min(derived, maxFrameIndex);
    }
}

internal sealed record OperatorEventTransportReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string AttemptId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public double TargetFps { get; init; }
    public int CapturedFrameCount { get; init; }
    public string SourceMonitorBoundsJson { get; init; } = string.Empty;
    public string EventLogPath { get; init; } = string.Empty;
    public string OutputDirectory { get; init; } = string.Empty;
    public string SegmentPath { get; init; } = string.Empty;
    public string CaptureBusPath { get; init; } = string.Empty;
    public string FixtureManifestPath { get; init; } = string.Empty;
    public string ReceiptPath { get; init; } = string.Empty;
    public int PacketCount { get; init; }
    public ulong FirstPacketSequence { get; init; }
    public ulong LastPacketSequence { get; init; }
    public int CursorSampleCount { get; init; }
    public int ClickCount { get; init; }
    public int KeyboardCount { get; init; }
    public int GovernedTriggerCount { get; init; }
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
