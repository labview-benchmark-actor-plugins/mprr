#!/usr/bin/env node

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const {
  DEFAULT_GUEST_HOST,
  DEFAULT_OUTPUT_ROOT,
  DEFAULT_PORT,
  translateWindowsPathToWsl
} = require('./runInstalledRuntimeUbuntuAutoinstallSeed.js');

function usage() {
  return [
    'Usage:',
    '  node scripts/runInstalledRuntimeUbuntuAutoinstallSeedServer.js --seed-id <id> [--seed-root <path>] [--host-bind <address>] [--port <port>] [--guest-host <host>] [--receipt-path <path>] [--json]',
    '',
    `Default seed root: ${DEFAULT_OUTPUT_ROOT}`,
    `Default host bind: 127.0.0.1`,
    `Default port: ${DEFAULT_PORT}`,
    `Default guest host: ${DEFAULT_GUEST_HOST}`
  ].join('\n');
}

function requireValue(flag, value) {
  if (!value) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    seedId: null,
    seedRoot: DEFAULT_OUTPUT_ROOT,
    hostBind: '127.0.0.1',
    port: DEFAULT_PORT,
    guestHost: DEFAULT_GUEST_HOST,
    receiptPath: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (argument === '--json') {
      parsed.json = true;
      continue;
    }
    if (argument === '--seed-id') {
      parsed.seedId = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--seed-root') {
      parsed.seedRoot = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--host-bind') {
      parsed.hostBind = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--port') {
      parsed.port = Number.parseInt(requireValue(argument, argv[++index]), 10);
      continue;
    }
    if (argument === '--guest-host') {
      parsed.guestHost = requireValue(argument, argv[++index]);
      continue;
    }
    if (argument === '--receipt-path') {
      parsed.receiptPath = requireValue(argument, argv[++index]);
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  if (!parsed.seedId && !parsed.helpRequested) {
    throw new Error('--seed-id is required.');
  }
  if (!Number.isInteger(parsed.port) || parsed.port < 0 || parsed.port > 65535) {
    throw new Error(`Expected --port to be an integer between 0 and 65535, got ${parsed.port}.`);
  }

  return parsed;
}

function resolvePath(candidatePath) {
  if (!candidatePath) {
    return null;
  }
  return path.resolve(translateWindowsPathToWsl(candidatePath) ?? candidatePath);
}

function buildServerContext(options, deps = {}) {
  const seedRoot = resolvePath(options.seedRoot);
  const seedDir = path.join(seedRoot, options.seedId);
  const receiptPath = resolvePath(options.receiptPath ?? path.join(seedRoot, 'server-receipt.json'));
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const createServerImpl = deps.createServerImpl ?? http.createServer;

  const files = {
    userDataPath: path.join(seedDir, 'user-data'),
    autoinstallYamlPath: path.join(seedDir, 'autoinstall.yaml'),
    metaDataPath: path.join(seedDir, 'meta-data'),
    receiptPath: path.join(seedDir, 'seed-receipt.json'),
    kernelAppendPath: path.join(seedDir, 'kernel-append.txt')
  };

  function ensureSeedFiles() {
    for (const [label, filePath] of Object.entries(files)) {
      if (!existsSyncImpl(filePath)) {
        throw new Error(`Seed file is missing for ${label}: ${filePath}`);
      }
    }
  }

  function buildServerReceipt(listeningPort) {
    const guestSeedUrl = `http://${options.guestHost}:${listeningPort}/${options.seedId}/`;
    const desktopImportUrl = `${guestSeedUrl}autoinstall.yaml`;
    const kernelAppend = `autoinstall ds=nocloud-net;s=${guestSeedUrl}`;
    return {
      schemaVersion: 1,
      seedId: options.seedId,
      seedDir,
      port: listeningPort,
      guestSeedUrl,
      desktopImportUrl,
      kernelAppend
    };
  }

  function startServer() {
    ensureSeedFiles();

    return new Promise((resolve, reject) => {
      const server = createServerImpl((request, response) => {
        const method = request.method ?? 'GET';
        if (method !== 'GET' && method !== 'HEAD') {
          response.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
          response.end('method not allowed\n');
          return;
        }

        const requestPath = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
        const shouldSendBody = method !== 'HEAD';
        const send = (statusCode, headers, body = '') => {
          response.writeHead(statusCode, headers);
          if (shouldSendBody) {
            response.end(body);
          } else {
            response.end();
          }
        };

        if (requestPath === '/healthz') {
          send(200, { 'content-type': 'text/plain; charset=utf-8' }, 'ok\n');
          return;
        }

        const seedPrefix = `/${options.seedId}`;
        if (requestPath === `${seedPrefix}` || requestPath === `${seedPrefix}/`) {
          const indexBody = [
            `seed-id: ${options.seedId}`,
            'files:',
            '  - user-data',
            '  - autoinstall.yaml',
            '  - meta-data',
            '  - kernel-append.txt',
            '  - seed-receipt.json',
            ''
          ].join('\n');
          send(200, { 'content-type': 'text/plain; charset=utf-8' }, indexBody);
          return;
        }

        const routedFiles = {
          [`${seedPrefix}/user-data`]: { path: files.userDataPath, type: 'text/plain; charset=utf-8' },
          [`${seedPrefix}/autoinstall.yaml`]: { path: files.autoinstallYamlPath, type: 'text/yaml; charset=utf-8' },
          [`${seedPrefix}/meta-data`]: { path: files.metaDataPath, type: 'text/plain; charset=utf-8' },
          [`${seedPrefix}/kernel-append.txt`]: {
            path: files.kernelAppendPath,
            type: 'text/plain; charset=utf-8'
          },
          [`${seedPrefix}/seed-receipt.json`]: {
            path: files.receiptPath,
            type: 'application/json; charset=utf-8'
          }
        };

        const routed = routedFiles[requestPath];
        if (!routed) {
          send(404, { 'content-type': 'text/plain; charset=utf-8' }, 'not found\n');
          return;
        }
        const body = String(readFileSyncImpl(routed.path, 'utf8'));
        send(200, { 'content-type': routed.type }, body);
      });

      server.once('error', reject);
      server.listen(options.port, options.hostBind, () => {
        server.removeListener('error', reject);
        const address = server.address();
        const listeningPort =
          typeof address === 'object' && address && typeof address.port === 'number'
            ? address.port
            : options.port;
        const receipt = buildServerReceipt(listeningPort);
        mkdirSyncImpl(path.dirname(receiptPath), { recursive: true });
        writeFileSyncImpl(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
        resolve({
          server,
          port: listeningPort,
          receiptPath,
          ...receipt
        });
      });
    });
  }

  return {
    seedDir,
    receiptPath,
    startServer
  };
}

async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.helpRequested) {
    process.stdout.write(`${usage()}\n`);
    return;
  }

  const context = buildServerContext(options);
  const started = await context.startServer();
  const receipt = {
    schemaVersion: started.schemaVersion,
    seedId: started.seedId,
    seedDir: started.seedDir,
    port: started.port,
    guestSeedUrl: started.guestSeedUrl,
    desktopImportUrl: started.desktopImportUrl,
    kernelAppend: started.kernelAppend
  };

  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);

  const shutdown = () =>
    new Promise((resolve) => {
      started.server.close(() => resolve());
    });

  const terminate = async () => {
    try {
      await shutdown();
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGTERM', terminate);
  process.on('SIGINT', terminate);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  });
}

module.exports = {
  parseArgs,
  buildServerContext
};
