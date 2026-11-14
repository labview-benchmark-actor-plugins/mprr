using System.Text.Json;
using ViHistorySuite.ReviewCaptureTransport;

internal static class SegmentRolloverBoundaryFixture
{
    private const string ReceiptSchemaVersion = "review-capture-transport-rollover-receipt-v1";
    private const long LogicalRolloverBoundaryBytes = 4L * 1024 * 1024 * 1024;
    private const long ForcedFixtureBoundaryBytes = 430;

    public static SegmentRolloverBoundaryFixtureResult Write(string fixtureId, string outputDirectory)
    {
        var packets = BuildPackets();
        var segments = SplitIntoSegments(packets, ForcedFixtureBoundaryBytes);
        if (segments.Count < 2)
        {
            throw new InvalidOperationException("The rollover fixture did not split into multiple retained segments.");
        }

        var transportDirectory = Path.Combine(outputDirectory, "capture-transport");
        Directory.CreateDirectory(transportDirectory);
        var writer = new TransportSegmentWriter();
        var writeResults = new List<TransportSegmentWriteResult>(segments.Count);
        var segmentReceipts = new List<TransportRolloverSegmentReceipt>(segments.Count);
        var segmentExpectations = new List<TransportFixtureSegmentExpectation>(segments.Count);
        var captureBusEntries = new List<TransportCaptureBusEntry>();

        for (var index = 0; index < segments.Count; index += 1)
        {
            var relativeSegmentPath =
                Path.Combine("capture-transport", $"{fixtureId}-segment-{index:0000}.tdms").Replace('\\', '/');
            var absoluteSegmentPath = Path.Combine(outputDirectory, relativeSegmentPath);
            var segmentPackets = segments[index];
            var writeResult = writer.WriteSegment(
                absoluteSegmentPath,
                ReviewCaptureTransportSchema.Current,
                (uint)index,
                segmentPackets[0].PacketSequence,
                segmentPackets);
            writeResults.Add(writeResult);
            captureBusEntries.AddRange(
                writeResult.CaptureBusEntries.Select(
                    entry => entry with
                    {
                        SourceSegmentPath = relativeSegmentPath
                    }));

            var segmentBytes = new FileInfo(absoluteSegmentPath).Length;
            var receipt = new TransportRolloverSegmentReceipt
            {
                SegmentIndex = index,
                SegmentPath = relativeSegmentPath,
                SegmentStartPacketSequence = writeResult.SegmentStartPacketSequence,
                FirstPacketSequence = writeResult.Packets[0].PacketSequence,
                LastPacketSequence = writeResult.Packets[^1].PacketSequence,
                PacketCount = writeResult.Packets.Length,
                FirstTimestampRelativeToSegment = writeResult.Packets[0].TimestampRelativeToSegment,
                LastTimestampRelativeToSegment = writeResult.Packets[^1].TimestampRelativeToSegment,
                RetainedSegmentByteCount = segmentBytes,
                RetainedPayloadByteCount = writeResult.Packets.Sum(packet => (long)packet.PayloadLength)
            };
            segmentReceipts.Add(receipt);
            segmentExpectations.Add(new TransportFixtureSegmentExpectation
            {
                SegmentPath = relativeSegmentPath,
                ExpectedPacketCount = receipt.PacketCount,
                ExpectedFirstPacketSequence = receipt.FirstPacketSequence,
                ExpectedLastPacketSequence = receipt.LastPacketSequence,
                ExpectedAuthoritativeOutcome = "authoritative",
                ExpectedCorruptionClass = "none"
            });
        }

        const string relativeCaptureBusPath = "capture-bus.jsonl";
        File.WriteAllLines(
            Path.Combine(outputDirectory, relativeCaptureBusPath),
            captureBusEntries
                .OrderBy(entry => entry.PacketSequence)
                .Select(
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
                            sourceSegmentPath = entry.SourceSegmentPath
                        },
                        JsonOptions.JsonLines)));

        const string relativeFixtureManifestPath = "fixture-manifest.json";
        var manifest = new TransportFixtureManifest
        {
            FixtureId = fixtureId,
            TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            ExpectedSegmentCount = segmentReceipts.Count,
            ExpectedPacketCount = packets.Count,
            ExpectedFirstPacketSequence = packets[0].PacketSequence,
            ExpectedLastPacketSequence = packets[^1].PacketSequence,
            ExpectedAuthoritativeOutcome = "authoritative",
            ExpectedCorruptionClass = "none",
            ExpectedRolloverBoundaryPresent = true,
            SegmentPaths = segmentReceipts.Select(segment => segment.SegmentPath).ToArray(),
            SegmentExpectations = segmentExpectations.ToArray()
        };
        File.WriteAllText(
            Path.Combine(outputDirectory, relativeFixtureManifestPath),
            $"{JsonSerializer.Serialize(manifest, JsonOptions.Value)}{Environment.NewLine}");

        const string relativeReceiptPath = "transport-rollover-receipt.json";
        var rolloverReceipt = new TransportRolloverReceipt
        {
            SchemaVersion = ReceiptSchemaVersion,
            FixtureId = fixtureId,
            TransportSchemaId = ReviewCaptureTransportSchema.Current.ToString(),
            LogicalRolloverBoundaryBytes = LogicalRolloverBoundaryBytes,
            ForcedFixtureBoundaryBytes = ForcedFixtureBoundaryBytes,
            RolloverBoundaryPresent = true,
            FixtureManifestPath = relativeFixtureManifestPath,
            CaptureBusPath = relativeCaptureBusPath,
            SegmentCount = segmentReceipts.Count,
            PacketCount = packets.Count,
            Segments = segmentReceipts.ToArray()
        };
        File.WriteAllText(
            Path.Combine(outputDirectory, relativeReceiptPath),
            $"{JsonSerializer.Serialize(rolloverReceipt, JsonOptions.Value)}{Environment.NewLine}");

        return new SegmentRolloverBoundaryFixtureResult
        {
            CaptureBusPath = relativeCaptureBusPath,
            FixtureManifestPath = relativeFixtureManifestPath,
            RolloverReceiptPath = relativeReceiptPath,
            Segments = segmentReceipts.ToArray()
        };
    }

    private static IReadOnlyList<TransportPacketSpec> BuildPackets()
    {
        var packets = new List<TransportPacketSpec>();
        ulong packetSequence = 1;
        for (ulong frameIndex = 0; frameIndex < 2; frameIndex += 1)
        {
            packets.Add(new TransportPacketSpec
            {
                PacketSequence = packetSequence++,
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
                    CreateFramePayloadBody(frameIndex))
            });
            packets.Add(new TransportPacketSpec
            {
                PacketSequence = packetSequence++,
                TimestampRelativeToSegment = 2_000,
                WireClass = TransportWireClass.Short,
                PacketKind = TransportPacketKind.FrameEnd,
                Flags = TransportPacketFlags.FrameBound,
                FrameIndex = frameIndex,
                Payload = TransportPayloadCodec.EncodeFrameEndPayload(
                    (byte)(FrameEndFrameFlags.AuthoritativeImage | FrameEndFrameFlags.CalibrationMatched),
                    FrameEndClickFlags.LeftTransition,
                    (byte)(FrameEndKeyFlags.KeyDown | FrameEndKeyFlags.UnicodeScalarRetained),
                    640 + (int)(frameIndex * 10),
                    360 + (int)(frameIndex * 10),
                    608 + (int)(frameIndex * 10),
                    344 + (int)(frameIndex * 10),
                    0x0000_0052,
                    0x0000_0052)
            });
        }

        return packets;
    }

    private static List<IReadOnlyList<TransportPacketSpec>> SplitIntoSegments(
        IReadOnlyList<TransportPacketSpec> packets,
        long forcedFixtureBoundaryBytes)
    {
        var segments = new List<IReadOnlyList<TransportPacketSpec>>();
        var current = new List<TransportPacketSpec>();
        long currentBytes = TransportBinaryLayout.SegmentHeaderByteLength + TransportBinaryLayout.SegmentFooterByteLength;

        foreach (var packet in packets)
        {
            long packetBytes = TransportBinaryLayout.PacketHeaderByteLength + packet.Payload.Length;
            if (current.Count > 0 && currentBytes + packetBytes > forcedFixtureBoundaryBytes)
            {
                segments.Add(current.ToArray());
                current = new List<TransportPacketSpec>();
                currentBytes = TransportBinaryLayout.SegmentHeaderByteLength + TransportBinaryLayout.SegmentFooterByteLength;
            }

            current.Add(packet);
            currentBytes += packetBytes;
        }

        if (current.Count > 0)
        {
            segments.Add(current.ToArray());
        }

        return segments;
    }

    private static byte[] CreateFramePayloadBody(ulong frameIndex)
    {
        var bytes = new byte[128];
        for (var index = 0; index < bytes.Length; index += 1)
        {
            bytes[index] = (byte)((index + (int)(frameIndex * 17)) % 251);
        }

        return bytes;
    }
}

internal sealed record SegmentRolloverBoundaryFixtureResult
{
    public string CaptureBusPath { get; init; } = string.Empty;
    public string FixtureManifestPath { get; init; } = string.Empty;
    public string RolloverReceiptPath { get; init; } = string.Empty;
    public TransportRolloverSegmentReceipt[] Segments { get; init; } = Array.Empty<TransportRolloverSegmentReceipt>();
}

internal sealed record TransportRolloverReceipt
{
    public string SchemaVersion { get; init; } = string.Empty;
    public string FixtureId { get; init; } = string.Empty;
    public string TransportSchemaId { get; init; } = string.Empty;
    public long LogicalRolloverBoundaryBytes { get; init; }
    public long ForcedFixtureBoundaryBytes { get; init; }
    public bool RolloverBoundaryPresent { get; init; }
    public string FixtureManifestPath { get; init; } = string.Empty;
    public string CaptureBusPath { get; init; } = string.Empty;
    public int SegmentCount { get; init; }
    public int PacketCount { get; init; }
    public TransportRolloverSegmentReceipt[] Segments { get; init; } = Array.Empty<TransportRolloverSegmentReceipt>();
}

internal sealed record TransportRolloverSegmentReceipt
{
    public int SegmentIndex { get; init; }
    public string SegmentPath { get; init; } = string.Empty;
    public ulong SegmentStartPacketSequence { get; init; }
    public ulong FirstPacketSequence { get; init; }
    public ulong LastPacketSequence { get; init; }
    public int PacketCount { get; init; }
    public ulong FirstTimestampRelativeToSegment { get; init; }
    public ulong LastTimestampRelativeToSegment { get; init; }
    public long RetainedSegmentByteCount { get; init; }
    public long RetainedPayloadByteCount { get; init; }
}
