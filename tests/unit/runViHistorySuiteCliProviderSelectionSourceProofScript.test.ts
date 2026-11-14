import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  classifySourceProof,
  parseArgs,
  runViHistorySuiteCliProviderSelectionSourceProof
} = require('../../scripts/runViHistorySuiteCliProviderSelectionSourceProof.js');

function makeTempRoot(prefix: string) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('runViHistorySuiteCliProviderSelectionSourceProof script', () => {
  it('parses explicit source-root, local-proof, and output-path arguments', () => {
    const parsed = parseArgs([
      '--source-root',
      '/tmp/vihs',
      '--require-local-proof',
      '--local-proof-receipt',
      '/tmp/local-proof.json',
      '--output-path',
      '/tmp/proof.json',
      '--json'
    ]);
    expect(parsed.sourceRoot).toBe(path.resolve('/tmp/vihs'));
    expect(parsed.requireLocalProof).toBe(true);
    expect(parsed.localProofReceiptPath).toBe(path.resolve('/tmp/local-proof.json'));
    expect(parsed.outputPath).toBe(path.resolve('/tmp/proof.json'));
    expect(parsed.json).toBe(true);
  });

  it('fails closed when the source root is missing', () => {
    const parsed = parseArgs(['--source-root', path.join(os.tmpdir(), 'vihs-source-missing-never-created')]);
    const receipt = classifySourceProof(parsed, new Date('2026-04-14T12:00:00.000Z'));
    expect(receipt.status).toBe('failed');
    expect(receipt.classification).toBe('source-root-missing');
  });

  it('fails closed when the source root is not represented as a git repo', () => {
    const root = makeTempRoot('mprr-vihs-provider-not-git-');
    const parsed = parseArgs(['--source-root', root]);
    const receipt = classifySourceProof(parsed, new Date('2026-04-14T12:05:00.000Z'));
    expect(receipt.status).toBe('failed');
    expect(receipt.classification).toBe('source-root-not-git');
  });

  it('fails closed when provider-selection contract evidence is missing', () => {
    const root = makeTempRoot('mprr-vihs-provider-no-contract-');
    fs.mkdirSync(path.join(root, '.git'));
    fs.writeFileSync(path.join(root, 'README.md'), '# No provider contract here\n', 'utf8');
    const parsed = parseArgs(['--source-root', root]);
    const receipt = classifySourceProof(parsed, new Date('2026-04-14T12:10:00.000Z'));
    expect(receipt.status).toBe('failed');
    expect(receipt.classification).toBe('provider-selection-contract-missing');
  });

  it('fails closed when contract evidence exists without proof tests', () => {
    const root = makeTempRoot('mprr-vihs-provider-no-proof-');
    fs.mkdirSync(path.join(root, '.git'));
    fs.mkdirSync(path.join(root, 'src'));
    fs.writeFileSync(
      path.join(root, 'src', 'cli.ts'),
      'const provider = "--provider"; const docker = "docker"; const host = "host";\n',
      'utf8'
    );
    const parsed = parseArgs(['--source-root', root]);
    const receipt = classifySourceProof(parsed, new Date('2026-04-14T12:15:00.000Z'));
    expect(receipt.status).toBe('failed');
    expect(receipt.classification).toBe('provider-selection-proof-missing');
    expect(receipt.evidence.contractFiles).toEqual(['src/cli.ts']);
  });

  it('passes when both contract and proof-test evidence are present and writes a receipt', () => {
    const root = makeTempRoot('mprr-vihs-provider-pass-');
    fs.mkdirSync(path.join(root, '.git'));
    fs.mkdirSync(path.join(root, 'src'));
    fs.mkdirSync(path.join(root, 'tests'));
    fs.mkdirSync(path.join(root, 'tests', 'unit'));
    fs.writeFileSync(
      path.join(root, 'src', 'cli.ts'),
      'export const providerFlag = "--provider"; export const modes = ["docker", "host"];\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'tests', 'unit', 'provider-selection.test.ts'),
      'it("supports provider", () => { expect(["--provider docker", "--provider host"]).toBeDefined(); });\n',
      'utf8'
    );

    const outputPath = path.join(root, 'artifacts', 'provider-selection-proof.json');
    const parsed = parseArgs(['--source-root', root, '--output-path', outputPath]);
    const receipt = runViHistorySuiteCliProviderSelectionSourceProof(parsed, {
      now: new Date('2026-04-14T12:20:00.000Z')
    });

    expect(receipt.status).toBe('passed');
    expect(receipt.classification).toBe('provider-selection-proven');
    expect(receipt.evidence.contractFiles).toEqual(['src/cli.ts']);
    expect(receipt.evidence.proofFiles).toEqual(['tests/unit/provider-selection.test.ts']);
    expect(receipt.localProof.status).toBe('not-required');
    expect(fs.existsSync(outputPath)).toBe(true);
  });

  it('fails closed when strict local proof is required but missing', () => {
    const root = makeTempRoot('mprr-vihs-provider-local-proof-missing-');
    fs.mkdirSync(path.join(root, '.git'));
    fs.mkdirSync(path.join(root, 'src'));
    fs.mkdirSync(path.join(root, 'tests'));
    fs.mkdirSync(path.join(root, 'tests', 'integration'));
    fs.writeFileSync(
      path.join(root, 'src', 'cli.ts'),
      'export const providerFlag = "--provider"; export const modes = ["docker", "host"];\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'tests', 'integration', 'provider-selection.integration.test.ts'),
      'it("supports provider", () => { expect(["--provider docker", "--provider host"]).toBeDefined(); });\n',
      'utf8'
    );

    const missingLocalProofPath = path.join(root, 'proof', 'latest.json');
    const parsed = parseArgs([
      '--source-root',
      root,
      '--require-local-proof',
      '--local-proof-receipt',
      missingLocalProofPath
    ]);
    const receipt = classifySourceProof(parsed, new Date('2026-04-14T12:22:00.000Z'));

    expect(receipt.status).toBe('failed');
    expect(receipt.classification).toBe('provider-selection-local-proof-missing');
    expect(receipt.localProof).toEqual({
      required: true,
      path: path.resolve(missingLocalProofPath),
      exists: false,
      status: 'missing'
    });
  });

  it('passes strict local proof mode when host and docker proof statuses are passed', () => {
    const root = makeTempRoot('mprr-vihs-provider-local-proof-pass-');
    fs.mkdirSync(path.join(root, '.git'));
    fs.mkdirSync(path.join(root, 'src'));
    fs.mkdirSync(path.join(root, 'tests'));
    fs.mkdirSync(path.join(root, 'tests', 'unit'));
    fs.writeFileSync(
      path.join(root, 'src', 'cli.ts'),
      'export const providerFlag = "--provider"; export const modes = ["docker", "host"];\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'tests', 'unit', 'provider-selection.test.ts'),
      'it("supports provider", () => { expect(["--provider docker", "--provider host"]).toBeDefined(); });\n',
      'utf8'
    );

    const localProofPath = path.join(root, 'proof', 'latest.json');
    fs.mkdirSync(path.dirname(localProofPath), { recursive: true });
    fs.writeFileSync(
      localProofPath,
      JSON.stringify(
        {
          schemaVersion: 'vihs-runtime-provider-cli-local-proof-v1',
          hostProvider: { status: 'passed' },
          dockerProvider: { status: 'passed' }
        },
        null,
        2
      ),
      'utf8'
    );

    const parsed = parseArgs([
      '--source-root',
      root,
      '--require-local-proof',
      '--local-proof-receipt',
      localProofPath
    ]);
    const receipt = classifySourceProof(parsed, new Date('2026-04-14T12:23:00.000Z'));

    expect(receipt.status).toBe('passed');
    expect(receipt.classification).toBe('provider-selection-proven');
    expect(receipt.localProof.status).toBe('passed');
  });
});
