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
  it('parses explicit source-root and output-path arguments', () => {
    const parsed = parseArgs(['--source-root', '/tmp/vihs', '--output-path', '/tmp/proof.json', '--json']);
    expect(parsed.sourceRoot).toBe(path.resolve('/tmp/vihs'));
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
    fs.writeFileSync(
      path.join(root, 'src', 'cli.ts'),
      'export const providerFlag = "--provider"; export const modes = ["docker", "host"];\n',
      'utf8'
    );
    fs.writeFileSync(
      path.join(root, 'tests', 'provider-selection.test.ts'),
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
    expect(receipt.evidence.contractFiles).toEqual(
      expect.arrayContaining(['src/cli.ts', 'tests/provider-selection.test.ts'])
    );
    expect(receipt.evidence.proofFiles).toEqual(['tests/provider-selection.test.ts']);
    expect(fs.existsSync(outputPath)).toBe(true);
  });
});
