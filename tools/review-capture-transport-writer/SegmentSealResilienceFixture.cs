using System.Text.Json;
using ViHistorySuite.ReviewCaptureTransport;

internal static class SegmentSealResilienceFixture
{
    private const string ReceiptSchemaVersion = "review-capture-transport-seal-resilience-receipt-v1";

    public static SegmentSealResilienceFixtureResult Write(string fixtureId, string outputDirectory)
    {
        var transportDirectory = Path.Combine(outputDirectory, "capture-transport");
        Directory.CreateDirectory(transportDirectory);

        var segmentWriter = new TransportSegmentWriter();
        var segmentReceipts = new List<TransportSealResilienceSegmentReceipt>();
        var segmentExpectations = new List<TransportFixtureSegmentExpectation>();
        var segmentPaths = new List<string>();

        ulong nextPacketSequence = 1;
        AppendSegment(
            classification: "authoritative-sealed",
            expectedAuthoritativeOutcome: "authoritative",
            expectedCorruptionClass: "none",
            segmentIndex: 0,
            fixtureId,
            outputDirectory,
            segmentWriter,
            nextPacketSequence,
            mutateSegmentAfterWrite: null,
            segmentReceipts,
            segmentExpectations,
            segmentPaths);
        nextPacketSequence += 2;

        AppendSegment(
            classification: "authoritative-sealed",
            expectedAuthoritativeOutcome: "authoritative",
            expectedCorruptionClass: "none",
            segmentIndex: 1,
            fixtureId,
            outputDirectory,
            segmentWriter,
            nextPacketSequence,
            mutateSegmentAfterWrite: null,
            segmentReceipts,
            segmentExpectations,
            segmentPaths);
        nextPacketSequence += 2;

        AppendSegment(
            classification: "interrupted-write",
            expectedAuthoritativeOutcome: "non-authoritative",
            expectedCorruptionClass: "missing-footer",
            segmentIndex: 2,
            fixtureId,
            outputDirectory,
            segmentWriter,
            nextPacketSequence,
            mutateSegmentAfterWrite: TruncateFooter,
            segmentReceipts,
            segmentExpectations,
            segmentPaths);
        nextPacketSequence += 2;

        AppendSegment(
            classification: "non-clean-seal",
            expectedAuthoritativeOutcome: "non-authoritative",
            expectedCorruptionClass: "trailing-bytes-after-footer",
            segmentIndex: 3,
            fixtureId,
            outputDirectory,
            segmentWriter,
            nextPacketSequence,
            mutateSegmentAfterWrite: AppendTrailingBytesAfterFooter,
            segmentReceipts,
            segmentExpectations,
            segmentPaths);

        var fixtureManifest = new TransportFixtureManifest
        {
            FixtureId = fixtureId,
            TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            ExpectedSegmentCount = segmentReceipts.Count,
            ExpectedPacketCount = segmentReceipts.Sum(segment => segment.ExpectedPacketCount),
            ExpectedFirstPacketSequence = segmentReceipts[0].ExpectedFirstPacketSequence,
            ExpectedLastPacketSequence = segmentReceipts[^1].ExpectedLastPacketSequence,
            ExpectedAuthoritativeOutcome = "mixed",
            ExpectedCorruptionClass = "mixed",
            ExpectedRolloverBoundaryPresent = false,
            SegmentPaths = segmentPaths.ToArray(),
            SegmentExpectations = segmentExpectations.ToArray()
        };

        const string relativeFixtureManifestPath = "fixture-manifest.json";
        var fixtureManifestPath = Path.Combine(outputDirectory, relativeFixtureManifestPath);
        File.WriteAllText(
            fixtureManifestPath,
            $"{JsonSerializer.Serialize(fixtureManifest, JsonOptions.Value)}{Environment.NewLine}");

        const string relativeReceiptPath = "transport-seal-resilience-receipt.json";
        var receiptPath = Path.Combine(outputDirectory, relativeReceiptPath);
        var receipt = new TransportSealResilienceReceipt
        {
            SchemaVersion = ReceiptSchemaVersion,
            FixtureId = fixtureId,
            TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            FixtureManifestPath = relativeFixtureManifestPath,
            SegmentCount = segmentReceipts.Count,
            PacketCount = segmentReceipts.Sum(segment => segment.ExpectedPacketCount),
            Segments = segmentReceipts.ToArray()
        };
        File.WriteAllText(
            receiptPath,
            $"{JsonSerializer.Serialize(receipt, JsonOptions.Value)}{Environment.NewLine}");

        return new SegmentSealResilienceFixtureResult
        {
            FixtureManifestPath = relativeFixtureManifestPath,
            ResilienceReceiptPath = relativeReceiptPath,
            Segments = segmentReceipts.ToArray()
        };
    }

    private static void AppendSegment(
        string classification,
        string expectedAuthoritativeOutcome,
        string expectedCorruptionClass,
        int segmentIndex,
        string fixtureId,
        string outputDirectory,
        TransportSegmentWriter segmentWriter,
        ulong segmentStartPacketSequence,
        Action<string>? mutateSegmentAfterWrite,
        List<TransportSealResilienceSegmentReceipt> segmentReceipts,
        List<TransportFixtureSegmentExpectation> segmentExpectations,
        List<string> segmentPaths)
    {
        var packets = BuildSegmentPackets(fixtureId, segmentIndex, segmentStartPacketSequence);
        var relativeSegmentPath = Path.Combine("capture-transport", $"{fixtureId}-segment-{segmentIndex:0000}.tdms")
            .Replace('\\', '/');
        var absoluteSegmentPath = Path.Combine(outputDirectory, relativeSegmentPath);
        var writeResult = segmentWriter.WriteSegment(
            absoluteSegmentPath,
            ReviewCaptureTransportSchema.Current,
            (uint)segmentIndex,
            segmentStartPacketSequence,
            packets);
        mutateSegmentAfterWrite?.Invoke(absoluteSegmentPath);

        var segmentReceipt = new TransportSealResilienceSegmentReceipt
        {
            SegmentIndex = segmentIndex,
            SegmentPath = relativeSegmentPath,
            Classification = classification,
            ExpectedPacketCount = writeResult.Packets.Length,
            ExpectedFirstPacketSequence = writeResult.Packets[0].PacketSequence,
            ExpectedLastPacketSequence = writeResult.Packets[^1].PacketSequence,
            ExpectedAuthoritativeOutcome = expectedAuthoritativeOutcome,
            ExpectedCorruptionClass = expectedCorruptionClass
        };
        segmentReceipts.Add(segmentReceipt);
        segmentExpectations.Add(new TransportFixtureSegmentExpectation
        {
            SegmentPath = relativeSegmentPath,
            ExpectedPacketCount = segmentReceipt.ExpectedPacketCount,
            ExpectedFirstPacketSequence = segmentReceipt.ExpectedFirstPacketSequence,
            ExpectedLastPacketSequence = segmentReceipt.ExpectedLastPacketSequence,
            ExpectedAuthoritativeOutcome = segmentReceipt.ExpectedAuthoritativeOutcome,
            ExpectedCorruptionClass = segmentReceipt.ExpectedCorruptionClass
        });
        segmentPaths.Add(relativeSegmentPath);
    }

    private static IReadOnlyList<TransportPacketSpec> BuildSegmentPackets(
        string fixtureId,
        int segmentIndex,
        ulong segmentStartPacketSequence)
    {
        return segmentIndex switch
        {
            0 => BuildTextSegmentPackets(fixtureId, segmentStartPacketSequence),
            1 => BuildPointerSegmentPackets(segmentStartPacketSequence),
            2 => BuildFrameSegmentPackets(segmentStartPacketSequence),
            3 => BuildKeyboardSegmentPackets(fixtureId, segmentStartPacketSequence),
            _ => throw new ArgumentOutOfRangeException(nameof(segmentIndex))
        };
    }

    private static IReadOnlyList<TransportPacketSpec> BuildTextSegmentPackets(
        string fixtureId,
        ulong segmentStartPacketSequence)
    {
        const ulong frameIndex = 0;
        return
        [
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence,
                TimestampRelativeToSegment = 1_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.OperatorAnnotation,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeTextPayload(
                    1,
                    10,
                    frameIndex,
                    $"{fixtureId}-segment-0000-annotation")
            },
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence + 1,
                TimestampRelativeToSegment = 2_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.GovernedTrigger,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeTextPayload(
                    2,
                    30,
                    frameIndex,
                    $"{fixtureId}-segment-0000-trigger")
            }
        ];
    }

    private static IReadOnlyList<TransportPacketSpec> BuildPointerSegmentPackets(ulong segmentStartPacketSequence)
    {
        const ulong frameIndex = 1;
        return
        [
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence,
                TimestampRelativeToSegment = 1_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.CursorSample,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeCursorSamplePayload(
                    720,
                    410,
                    688,
                    394,
                    0x0000_0001)
            },
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence + 1,
                TimestampRelativeToSegment = 2_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.Click,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeClickPayload(
                    720,
                    410,
                    688,
                    394,
                    1,
                    1,
                    0,
                    1)
            }
        ];
    }

    private static IReadOnlyList<TransportPacketSpec> BuildFrameSegmentPackets(ulong segmentStartPacketSequence)
    {
        const ulong frameIndex = 2;
        return
        [
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence,
                TimestampRelativeToSegment = 1_000,
                WireClass = TransportWireClass.Long,
                PacketKind = TransportPacketKind.FrameImage,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameImagePayload(
                    320,
                    240,
                    1,
                    0,
                    "INTERRUPT"u8.ToArray())
            },
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence + 1,
                TimestampRelativeToSegment = 2_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.FrameEnd,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameEndPayload(
                    (byte)(FrameEndFrameFlags.AuthoritativeImage | FrameEndFrameFlags.CalibrationMatched),
                    FrameEndClickFlags.LeftTransition,
                    FrameEndKeyFlags.KeyDown,
                    732,
                    418,
                    700,
                    402,
                    0x0000_0049,
                    0x0000_0049)
            }
        ];
    }

    private static IReadOnlyList<TransportPacketSpec> BuildKeyboardSegmentPackets(
        string fixtureId,
        ulong segmentStartPacketSequence)
    {
        const ulong frameIndex = 3;
        return
        [
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence,
                TimestampRelativeToSegment = 1_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.Keyboard,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeKeyboardPayload(
                    1,
                    1,
                    0,
                    0x0000_004e,
                    0x0000_004e)
            },
            new TransportPacketSpec
            {
                PacketSequence = segmentStartPacketSequence + 1,
                TimestampRelativeToSegment = 2_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.OperatorAnnotation,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeTextPayload(
                    4,
                    10,
                    frameIndex,
                    $"{fixtureId}-segment-0003-tail")
            }
        ];
    }

    private static void TruncateFooter(string segmentPath)
    {
        using var stream = new FileStream(segmentPath, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        stream.SetLength(stream.Length - TransportBinaryLayout.SegmentFooterByteLength);
    }

    private static void AppendTrailingBytesAfterFooter(string segmentPath)
    {
        using var stream = new FileStream(segmentPath, FileMode.Open, FileAccess.Write, FileShare.None);
        stream.Seek(0, SeekOrigin.End);
        stream.Write("DIRT"u8);
    }
}

internal sealed record SegmentSealResilienceFixtureResult
{
    public string FixtureManifestPath { get; init; } = string.Empty;
    public string ResilienceReceiptPath { get; init; } = string.Empty;
    public TransportSealResilienceSegmentReceipt[] Segments { get; init; } = Array.Empty<TransportSealResilienceSegmentReceipt>();
}

internal sealed record TransportSealResilienceReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string FixtureId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public string FixtureManifestPath { get; init; } = string.Empty;
    public int SegmentCount { get; init; }
    public int PacketCount { get; init; }
    public TransportSealResilienceSegmentReceipt[] Segments { get; init; } = Array.Empty<TransportSealResilienceSegmentReceipt>();
}

internal sealed record TransportSealResilienceSegmentReceipt
{
    public int SegmentIndex { get; init; }
    public string SegmentPath { get; init; } = string.Empty;
    public string Classification { get; init; } = string.Empty;
    public int ExpectedPacketCount { get; init; }
    public ulong ExpectedFirstPacketSequence { get; init; }
    public ulong ExpectedLastPacketSequence { get; init; }
    public string ExpectedAuthoritativeOutcome { get; init; } = "authoritative";
    public string ExpectedCorruptionClass { get; init; } = "none";
}
