import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const readerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-reader',
  'ReviewCaptureTransportReader.csproj'
);

const writerProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-transport-writer',
  'ReviewCaptureTransportWriter.csproj'
);

function encodeTextPayload(recordId: number, classificationCode: number, relatedFrameIndex: bigint, text: string) {
  const textBytes = Buffer.from(text.normalize('NFC'), 'utf8');
  const payload = Buffer.alloc(20 + textBytes.length);
  payload.writeUInt32LE(recordId, 0);
  payload.writeUInt32LE(classificationCode, 4);
  payload.writeBigUInt64LE(relatedFrameIndex, 8);
  payload.writeUInt32LE(textBytes.length, 16);
  textBytes.copy(payload, 20);
  return payload;
}

function writePacket(
  packetSequence: bigint,
  timestampRelativeToSegment: bigint,
  wireClassCode: number,
  packetKindCode: number,
  flags: number,
  frameIndex: bigint,
  payload: Buffer
) {
  const payloadSha256 = crypto.createHash('sha256').update(payload).digest();
  const header = Buffer.alloc(72);
  header.write('VPKT0001', 0, 'ascii');
  header.writeBigUInt64LE(packetSequence, 8);
  header.writeBigUInt64LE(timestampRelativeToSegment, 16);
  header.writeUInt8(wireClassCode, 24);
  header.writeUInt8(packetKindCode, 25);
  header.writeUInt16LE(flags, 26);
  header.writeBigUInt64LE(frameIndex, 28);
  header.writeUInt32LE(payload.length, 36);
  payloadSha256.copy(header, 40);
  return Buffer.concat([header, payload]);
}

function writeHandcraftedSegment(directory: string, schemaVersionRaw = 0x0001_0000) {
  const annotationPayload = encodeTextPayload(1, 10, 0n, 'operator note');
  const triggerPayload = encodeTextPayload(2, 30, 0n, 'governed trigger');
  const packets = [
    writePacket(1n, 1_000n, 1, 6, 1, 0n, annotationPayload),
    writePacket(2n, 2_000n, 1, 8, 1, 0n, triggerPayload)
  ];
  const packetPayloadDigest = crypto
    .createHash('sha256')
    .update(Buffer.concat([annotationPayload, triggerPayload]))
    .digest();

  const header = Buffer.alloc(24);
  header.write('VHTRSEG1', 0, 'ascii');
  header.writeUInt32LE(schemaVersionRaw, 8);
  header.writeUInt32LE(0, 12);
  header.writeBigUInt64LE(1n, 16);

  const footer = Buffer.alloc(48);
  footer.write('VHTREND1', 0, 'ascii');
  footer.writeBigUInt64LE(2n, 8);
  packetPayloadDigest.copy(footer, 16);

  const segmentPath = path.join(directory, 'handcrafted-segment-0000.tdms');
  fs.writeFileSync(segmentPath, Buffer.concat([header, ...packets, footer]));

  const fixtureManifestPath = path.join(directory, 'fixture-manifest.json');
  fs.writeFileSync(
    fixtureManifestPath,
    `${JSON.stringify(
      {
        fixtureId: 'handcrafted-text-trigger-fixture',
        transportSchemaId: '1.0',
        expectedSegmentCount: 1,
        expectedPacketCount: 2,
        expectedFirstPacketSequence: 1,
        expectedLastPacketSequence: 2,
        expectedAuthoritativeOutcome: 'authoritative',
        expectedCorruptionClass: 'none',
        expectedRolloverBoundaryPresent: false,
        segmentPaths: ['handcrafted-segment-0000.tdms']
      },
      null,
      2
    )}\n`,
    'utf8'
  );

  return { segmentPath, fixtureManifestPath };
}

function writeSinglePacketSegment(
  directory: string,
  packetKindCode: number,
  payload: Buffer,
  options?: {
    wireClassCode?: number;
    flags?: number;
    frameIndex?: bigint;
  }
) {
  const packet = writePacket(
    1n,
    1_000n,
    options?.wireClassCode ?? 1,
    packetKindCode,
    options?.flags ?? 1,
    options?.frameIndex ?? 0n,
    payload
  );
  const packetPayloadDigest = crypto.createHash('sha256').update(payload).digest();

  const header = Buffer.alloc(24);
  header.write('VHTRSEG1', 0, 'ascii');
  header.writeUInt32LE(0x0001_0000, 8);
  header.writeUInt32LE(0, 12);
  header.writeBigUInt64LE(1n, 16);

  const footer = Buffer.alloc(48);
  footer.write('VHTREND1', 0, 'ascii');
  footer.writeBigUInt64LE(1n, 8);
  packetPayloadDigest.copy(footer, 16);

  const segmentPath = path.join(directory, 'single-packet-segment-0000.tdms');
  fs.writeFileSync(segmentPath, Buffer.concat([header, packet, footer]));
  return segmentPath;
}

function overwriteByte(filePath: string, offset: number, value: number) {
  const bytes = fs.readFileSync(filePath);
  bytes[offset] = value;
  fs.writeFileSync(filePath, bytes);
}

describe('ReviewCaptureTransportReader dotnet project', () => {
  it('decodes UTF-8 annotation and trigger payloads from a handcrafted fixture and validates the shared manifest', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-'));
    const { segmentPath, fixtureManifestPath } = writeHandcraftedSegment(directory);

    const result = spawnSync(
      'dotnet',
      [
        'run',
        '--project',
        readerProject,
        '--',
        '--segment',
        segmentPath,
        '--fixture-manifest',
        fixtureManifestPath,
        '--json'
      ],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status, result.stderr).toBe(0);
    const payload = JSON.parse(result.stdout);
    expect(payload.schemaVersion).toBe('1.0');
    expect(payload.packetCount).toBe(2);
    expect(payload.fixtureManifestValidation).toMatchObject({ passed: true });
    expect(payload.packets[0]).toMatchObject({
      packetSequence: 1,
      packetKind: 'operator-annotation'
    });
    expect(payload.packets[0]?.decodedText).toMatchObject({
      recordId: 1,
      classificationCode: 10,
      relatedFrameIndex: 0,
      text: 'operator note'
    });
    expect(payload.packets[1]).toMatchObject({
      packetSequence: 2,
      packetKind: 'governed-trigger'
    });
    expect(payload.packets[1]?.decodedText).toMatchObject({
      recordId: 2,
      classificationCode: 30,
      relatedFrameIndex: 0,
      text: 'governed trigger'
    });
  });

  it('fails closed on an unsupported transport schema major version', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-unknown-major-'));
    const { segmentPath } = writeHandcraftedSegment(directory, 0x0002_0000);

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unsupported transport schema major version 2');
  });

  it('classifies an unsupported transport schema minor version explicitly', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-unsupported-minor-'));
    const { segmentPath } = writeHandcraftedSegment(directory, 0x0001_0001);

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Unsupported transport schema minor version 1');
  });

  it('fails closed with explicit corruption classification on malformed packet magic', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-malformed-magic-'));
    const { segmentPath } = writeHandcraftedSegment(directory);

    overwriteByte(segmentPath, 24, 'X'.charCodeAt(0));

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('malformed-packet-magic:');
    expect(result.stderr).toContain('unknown packet magic');
  });

  it('fails closed with explicit corruption classification on truncated payload bytes', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-truncated-payload-'));
    const { segmentPath } = writeHandcraftedSegment(directory);

    fs.truncateSync(segmentPath, 106);

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('truncated-binary-field:');
    expect(result.stderr).toContain('Binary stream ended while reading payload body');
  });

  it('fails closed with explicit corruption classification on payload digest mismatch', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-payload-sha-'));
    const { segmentPath } = writeHandcraftedSegment(directory);

    overwriteByte(segmentPath, 116, 'x'.charCodeAt(0));

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('payload-sha256-mismatch:');
    expect(result.stderr).toContain('payload SHA-256 that does not match the packet payload bytes');
  });

  it('fails closed on malformed fixed-width cursor payload layouts', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-bad-cursor-payload-'));
    const segmentPath = writeSinglePacketSegment(directory, 3, Buffer.alloc(19));

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('malformed-packet-payload:');
    expect(result.stderr).toContain('cursor-sample payload length 19');
  });

  it('fails closed on non-zero keyboard reserved fields', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-keyboard-reserved-'));
    const keyboardPayload = Buffer.alloc(20);
    keyboardPayload.writeUInt8(1, 0);
    keyboardPayload.writeUInt8(1, 1);
    keyboardPayload.writeUInt16LE(0, 2);
    keyboardPayload.writeUInt32LE(0x41, 4);
    keyboardPayload.writeUInt32LE(0x41, 8);
    keyboardPayload.writeBigUInt64LE(1n, 12);
    const segmentPath = writeSinglePacketSegment(directory, 5, keyboardPayload);

    const result = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('keyboard-reserved-field-nonzero:');
    expect(result.stderr).toContain('non-zero reserved field in the keyboard payload');
  });

  it('validates a writer-emitted manifest without sharing an in-process assertion helper', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-writer-manifest-'));
    const writerResult = spawnSync(
      'dotnet',
      ['run', '--project', writerProject, '--', '--output-dir', directory, '--fixture-id', 'writer-manifest-v1'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(writerResult.status, writerResult.stderr).toBe(0);
    const summary = JSON.parse(writerResult.stdout);
    const segmentPath = path.join(directory, summary.segmentPath);
    const manifestPath = path.join(directory, 'fixture-manifest.json');

    const readerResult = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--fixture-manifest', manifestPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(readerResult.status, readerResult.stderr).toBe(0);
    const payload = JSON.parse(readerResult.stdout);
    expect(payload.packetCount).toBe(8);
    expect(payload.fixtureManifestValidation).toMatchObject({ passed: true });
  });

  it('fails closed when the shared fixture manifest names the wrong segment path', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-transport-reader-bad-manifest-path-'));
    const writerResult = spawnSync(
      'dotnet',
      ['run', '--project', writerProject, '--', '--output-dir', directory, '--fixture-id', 'writer-bad-manifest-path-v1'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(writerResult.status, writerResult.stderr).toBe(0);
    const summary = JSON.parse(writerResult.stdout);
    const segmentPath = path.join(directory, summary.segmentPath);
    const manifestPath = path.join(directory, 'fixture-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    manifest.segmentPaths = ['capture-transport/not-the-retained-segment.tdms'];
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

    const readerResult = spawnSync(
      'dotnet',
      ['run', '--project', readerProject, '--', '--segment', segmentPath, '--fixture-manifest', manifestPath, '--json'],
      {
        cwd: directory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(readerResult.status).toBe(1);
    expect(readerResult.stderr).toContain('fixture-manifest-mismatch:');
    expect(readerResult.stderr).toContain('does not match retained segment file');
  });
});
