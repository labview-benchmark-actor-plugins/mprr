import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as http from 'node:http';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const seedScript = require('../../scripts/runInstalledRuntimeUbuntuAutoinstallSeed.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const serverScript = require('../../scripts/runInstalledRuntimeUbuntuAutoinstallSeedServer.js');

function httpGet(url: string): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.on('end', () => {
        resolve({
          statusCode: response.statusCode ?? 0,
          body: Buffer.concat(chunks).toString('utf8')
        });
      });
    });
    request.on('error', reject);
  });
}

describe('runInstalledRuntimeUbuntuAutoinstallSeedServer script', () => {
  it('serves the retained seed bundle and writes a server receipt', async () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vihs-seed-server-'));
    const passwordFile = path.join(tempRoot, 'vihs-password.txt');
    fs.writeFileSync(passwordFile, '$6$deterministic$hashvalue\n', 'utf8');

    const seedResult = seedScript.generateAutoinstallSeed(
      seedScript.parseArgs([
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

    const receiptPath = path.join(tempRoot, 'server-receipt.json');
    const context = serverScript.buildServerContext(
      serverScript.parseArgs([
        '--seed-root',
        tempRoot,
        '--seed-id',
        'attempt-seed',
        '--port',
        '0',
        '--receipt-path',
        receiptPath
      ])
    );

    const started = (await context.startServer()) as {
      server: http.Server;
      port: number;
      guestSeedUrl: string;
      desktopImportUrl: string;
      kernelAppend: string;
    };

    try {
      const healthz = await httpGet(`http://127.0.0.1:${started.port}/healthz`);
      const index = await httpGet(`http://127.0.0.1:${started.port}/attempt-seed/`);
      const userData = await httpGet(`http://127.0.0.1:${started.port}/attempt-seed/user-data`);
      const metaData = await httpGet(`http://127.0.0.1:${started.port}/attempt-seed/meta-data`);

      expect(healthz).toEqual({ statusCode: 200, body: 'ok\n' });
      expect(index.statusCode).toBe(200);
      expect(index.body).toContain('user-data');
      expect(userData.statusCode).toBe(200);
      expect(userData.body).toContain('#cloud-config');
      expect(metaData.statusCode).toBe(200);
      expect(metaData.body).toContain('instance-id: attempt-seed');
      expect(fs.existsSync(receiptPath)).toBe(true);

      const receipt = JSON.parse(fs.readFileSync(receiptPath, 'utf8')) as {
        seedId: string;
        port: number;
        guestSeedUrl: string;
      };
      expect(receipt.seedId).toBe('attempt-seed');
      expect(receipt.port).toBe(started.port);
      expect(receipt.guestSeedUrl).toBe(`http://10.0.2.2:${started.port}/attempt-seed/`);
      expect(started.kernelAppend).toBe(
        `autoinstall ds=nocloud-net;s=http://10.0.2.2:${started.port}/attempt-seed/`
      );
      expect(seedResult.receipt.files.receiptPath).toContain('seed-receipt.json');
    } finally {
      await new Promise<void>((resolve) => {
        started.server.close(() => resolve());
      });
    }
  });
});
