import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildLocalProofReceipt,
  evaluateProviderRun,
  parseArgs,
  parseKeyValueLines,
  runViHistorySuiteCliProviderSelectionLocalProof
} = require('../../scripts/runViHistorySuiteCliProviderSelectionLocalProof.js');

function makeTempRoot(prefix: string) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('runViHistorySuiteCliProviderSelectionLocalProof script', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails closed without a source root', () => {
    vi.stubEnv('MPRR_VIHS_SOURCE_ROOT', '');
    expect(() => parseArgs(['--skip-npm-ci'])).toThrow(
      'No vi-history-suite source root: pass --source-root or set MPRR_VIHS_SOURCE_ROOT.'
    );
  });

  it('fails closed before running any command when no receipt path is given or derivable', () => {
    vi.stubEnv('MPRR_VIHS_LOCAL_PROVIDER_PROOF_RECEIPT', '');
    const sourceRoot = makeTempRoot('mprr-vihs-local-proof-no-receipt-path-');
    fs.mkdirSync(path.join(sourceRoot, '.git'));
    const runCommandImpl = vi.fn();

    expect(() =>
      runViHistorySuiteCliProviderSelectionLocalProof(parseArgs(['--source-root', sourceRoot]), {
        runCommandImpl,
        resolveWindowsUserProfileImpl: () => ({ profilePath: null, failure: 'no Windows host' })
      })
    ).toThrow(
      'No local provider-proof receipt path: pass --output-path or set MPRR_VIHS_LOCAL_PROVIDER_PROOF_RECEIPT.'
    );
    expect(runCommandImpl).not.toHaveBeenCalled();
  });

  it('parses explicit local proof runner arguments', () => {
    const parsed = parseArgs([
      '--source-root',
      '/tmp/vihs-source',
      '--output-path',
      '/tmp/vihs-proof.json',
      '--settings-file',
      '/tmp/settings.json',
      '--skip-compile',
      '--skip-npm-ci',
      '--json'
    ]);
    expect(parsed.sourceRoot).toBe(path.resolve('/tmp/vihs-source'));
    expect(parsed.outputPath).toBe(path.resolve('/tmp/vihs-proof.json'));
    expect(parsed.settingsFilePath).toBe(path.resolve('/tmp/settings.json'));
    expect(parsed.skipCompile).toBe(true);
    expect(parsed.skipNpmCi).toBe(true);
    expect(parsed.json).toBe(true);
  });

  it('parses key/value lines from CLI output', () => {
    expect(
      parseKeyValueLines(
        [
          'Validated /tmp/settings.json',
          'viHistorySuite.runtimeProvider=host',
          'runtimeValidationOutcome=blocked',
          'runtimeBlockedReason=labview-exe-not-found'
        ].join('\n')
      )
    ).toEqual({
      'viHistorySuite.runtimeProvider': 'host',
      runtimeValidationOutcome: 'blocked',
      runtimeBlockedReason: 'labview-exe-not-found'
    });
  });

  it('classifies provider run as passed when persisted provider and validation facts are present', () => {
    const result = evaluateProviderRun(
      'docker',
      { status: 0, stdout: 'ok', stderr: '' },
      {
        status: 0,
        stdout: [
          'viHistorySuite.runtimeProvider=docker',
          'runtimeValidationOutcome=blocked',
          'runtimeProvider=unavailable',
          'runtimeBlockedReason=docker-provider-unavailable'
        ].join('\n'),
        stderr: ''
      }
    );
    expect(result.status).toBe('passed');
    expect(result.failedChecks).toEqual([]);
    expect(result.persistedProvider).toBe('docker');
    expect(result.runtimeValidationOutcome).toBe('blocked');
  });

  it('fails provider run when persisted provider does not match request', () => {
    const result = evaluateProviderRun(
      'host',
      { status: 0, stdout: 'ok', stderr: '' },
      {
        status: 0,
        stdout: [
          'viHistorySuite.runtimeProvider=docker',
          'runtimeValidationOutcome=ready',
          'runtimeProvider=windows-container'
        ].join('\n'),
        stderr: ''
      }
    );
    expect(result.status).toBe('failed');
    expect(result.failedChecks).toContain('providerPersisted');
  });

  it('builds a passed local proof receipt from governed command output', () => {
    const sourceRoot = makeTempRoot('mprr-vihs-local-proof-pass-');
    fs.mkdirSync(path.join(sourceRoot, '.git'));
    fs.mkdirSync(path.join(sourceRoot, 'out', 'tooling'), { recursive: true });
    fs.writeFileSync(path.join(sourceRoot, 'out', 'tooling', 'localRuntimeSettingsCli.js'), '// stub\n', 'utf8');

    const settingsFilePath = path.join(sourceRoot, 'tmp-settings.json');
    const runCommandImpl = vi
      .fn()
      .mockReturnValueOnce({ status: 0, stdout: 'Updated host', stderr: '' })
      .mockReturnValueOnce({
        status: 0,
        stdout: [
          'viHistorySuite.runtimeProvider=host',
          'runtimeValidationOutcome=blocked',
          'runtimeProvider=unavailable',
          'runtimeBlockedReason=labview-exe-not-found'
        ].join('\n'),
        stderr: ''
      })
      .mockReturnValueOnce({ status: 0, stdout: 'Updated docker', stderr: '' })
      .mockReturnValueOnce({
        status: 0,
        stdout: [
          'viHistorySuite.runtimeProvider=docker',
          'runtimeValidationOutcome=blocked',
          'runtimeProvider=unavailable',
          'runtimeBlockedReason=docker-provider-unavailable'
        ].join('\n'),
        stderr: ''
      });

    const parsed = parseArgs([
      '--source-root',
      sourceRoot,
      '--settings-file',
      settingsFilePath,
      '--skip-compile',
      '--skip-npm-ci'
    ]);

    const receipt = buildLocalProofReceipt(parsed, {
      now: new Date('2026-04-14T12:30:00.000Z'),
      runCommandImpl
    });

    expect(receipt.status).toBe('passed');
    expect(receipt.classification).toBe('host-and-docker-provider-switch-proven');
    expect(receipt.hostProvider.status).toBe('passed');
    expect(receipt.dockerProvider.status).toBe('passed');
    expect(runCommandImpl).toHaveBeenCalledTimes(4);
    expect(fs.existsSync(settingsFilePath)).toBe(true);
  });

  it('fails closed when compile fails', () => {
    const sourceRoot = makeTempRoot('mprr-vihs-local-proof-compile-fail-');
    fs.mkdirSync(path.join(sourceRoot, '.git'));
    const runCommandImpl = vi.fn().mockReturnValue({ status: 1, stdout: '', stderr: 'compile error' });

    const parsed = parseArgs(['--source-root', sourceRoot, '--skip-npm-ci']);
    const receipt = buildLocalProofReceipt(parsed, {
      now: new Date('2026-04-14T12:31:00.000Z'),
      runCommandImpl
    });

    expect(receipt.status).toBe('failed');
    expect(receipt.classification).toBe('compile-failed');
  });
});
