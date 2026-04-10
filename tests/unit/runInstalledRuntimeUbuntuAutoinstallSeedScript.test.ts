import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  parseArgs,
  generateAutoinstallSeed,
  resolvePasswordHash
} = require('../../scripts/runInstalledRuntimeUbuntuAutoinstallSeed.js');

describe('runInstalledRuntimeUbuntuAutoinstallSeed script', () => {
  it('builds the retained NoCloud seed bundle from a password hash file', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-seed-bundle-'));
    const passwordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(passwordFile, '$6$deterministic$hashvalue\n', 'utf8');

    const result = generateAutoinstallSeed(
      parseArgs([
        '--output-root',
        tempRoot,
        '--seed-id',
        'attempt-seed',
        '--password-file',
        passwordFile,
        '--hostname',
        'attempt-seed.local'
      ])
    );

    expect(result.receipt.seedId).toBe('attempt-seed');
    expect(result.receipt.guestSeedUrl).toBe('http://10.0.2.2:3080/attempt-seed/');
    expect(result.receipt.desktopImportUrl).toBe(
      'http://10.0.2.2:3080/attempt-seed/autoinstall.yaml'
    );
    expect(result.receipt.kernelAppend).toBe(
      'autoinstall ds=nocloud-net;s=http://10.0.2.2:3080/attempt-seed/'
    );
    expect(fs.existsSync(result.receipt.files.userDataPath)).toBe(true);
    expect(fs.existsSync(result.receipt.files.autoinstallYamlPath)).toBe(true);
    expect(fs.existsSync(result.receipt.files.metaDataPath)).toBe(true);
    expect(fs.existsSync(result.receipt.files.kernelAppendPath)).toBe(true);
    expect(fs.existsSync(result.receipt.files.receiptPath)).toBe(true);

    const userData = fs.readFileSync(result.receipt.files.userDataPath, 'utf8');
    const autoinstallYaml = fs.readFileSync(result.receipt.files.autoinstallYamlPath, 'utf8');
    const metaData = fs.readFileSync(result.receipt.files.metaDataPath, 'utf8');
    expect(userData).toContain('#cloud-config');
    expect(userData).toContain('username: vihs');
    expect(userData).toContain("password: '$6$deterministic$hashvalue'");
    expect(userData).toContain('/usr/local/sbin/vihs-install-vboxadd.sh');
    expect(userData).toBe(autoinstallYaml);
    expect(metaData).toContain('instance-id: attempt-seed');
    expect(metaData).toContain('local-hostname: attempt-seed.local');
  });

  it('hashes plaintext passwords when needed', () => {
    const passwordHash = resolvePasswordHash(
      parseArgs(['--seed-id', 'attempt-seed', '--password', 'plain-text-secret']),
      {
        spawnSyncImpl: () => ({
          status: 0,
          stdout: '$6$derived$hashvalue\n',
          stderr: ''
        })
      }
    );

    expect(passwordHash).toBe('$6$derived$hashvalue');
  });
});
