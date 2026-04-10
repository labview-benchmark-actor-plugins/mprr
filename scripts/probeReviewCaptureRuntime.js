#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

function getUsage() {
  return [
    'Usage: node scripts/probeReviewCaptureRuntime.js [--json] [--help]',
    '',
    'Resolve the governed Linux and Windows FFmpeg surfaces needed by the review-capture engine.',
    '',
    'Resolution order:',
    '  1. explicit environment overrides',
    '  2. platform PATH / where.exe',
    '  3. Windows winget package scan',
    '',
    'Environment overrides:',
    '  VIHS_LINUX_FFMPEG',
    '  VIHS_WINDOWS_FFMPEG'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false
  };

  for (const argument of argv) {
    if (argument === '--help' || argument === '-h') {
      parsed.helpRequested = true;
      continue;
    }

    if (argument === '--json') {
      parsed.json = true;
      continue;
    }

    throw new Error(`Unknown argument: ${argument}\n\n${getUsage()}`);
  }

  return parsed;
}

function run(command, args, spawnImpl = spawnSync, cwd = process.cwd()) {
  const result = spawnImpl(command, args, {
    cwd,
    encoding: 'utf8',
    shell: false
  });

  return {
    status: result.status ?? 1,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim()
  };
}

function assertExistingPath(candidate, label) {
  const normalized = candidate.trim();
  if (!normalized) {
    throw new Error(`${label} is empty.`);
  }

  if (
    normalized.startsWith('C:\\') ||
    normalized.startsWith('D:\\') ||
    normalized.startsWith('\\\\')
  ) {
    return normalized;
  }

  const absolute = path.resolve(normalized);
  if (!fs.existsSync(absolute)) {
    throw new Error(`${label} does not exist at ${absolute}.`);
  }
  return absolute;
}

function resolveLinuxFfmpeg(env = process.env, spawnImpl = spawnSync) {
  if (env.VIHS_LINUX_FFMPEG) {
    return {
      path: assertExistingPath(env.VIHS_LINUX_FFMPEG, 'VIHS_LINUX_FFMPEG'),
      source: 'env'
    };
  }

  const probe = run('bash', ['-lc', 'command -v ffmpeg'], spawnImpl);
  if (probe.status !== 0 || !probe.stdout) {
    throw new Error(`Linux ffmpeg probe failed closed: ${probe.stderr || 'ffmpeg not found on PATH.'}`);
  }

  return {
    path: probe.stdout.split(/\r?\n/)[0].trim(),
    source: 'path'
  };
}

function resolveWindowsFfmpeg(env = process.env, spawnImpl = spawnSync) {
  if (env.VIHS_WINDOWS_FFMPEG) {
    return {
      path: assertExistingPath(env.VIHS_WINDOWS_FFMPEG, 'VIHS_WINDOWS_FFMPEG'),
      source: 'env'
    };
  }

  const whereProbe = run('where.exe', ['ffmpeg'], spawnImpl);
  if (whereProbe.status === 0 && whereProbe.stdout) {
    return {
      path: whereProbe.stdout.split(/\r?\n/)[0].trim(),
      source: 'where.exe'
    };
  }

  const wingetProbe = run(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      '$paths = Get-ChildItem -Path "$env:LOCALAPPDATA\\Microsoft\\WinGet\\Packages" -Recurse -Filter ffmpeg.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName; if ($paths) { $paths | Sort-Object | Select-Object -Last 1 }'
    ],
    spawnImpl,
    '/mnt/c'
  );

  if (wingetProbe.status === 0 && wingetProbe.stdout) {
    return {
      path: wingetProbe.stdout.split(/\r?\n/).filter(Boolean).at(-1),
      source: 'winget-package'
    };
  }

  throw new Error(
    `Windows ffmpeg probe failed closed: ${whereProbe.stderr || wingetProbe.stderr || 'ffmpeg not found via where.exe or winget package scan.'}`
  );
}

function probeReviewCaptureRuntime(deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const env = deps.env ?? process.env;

  const linuxFfmpeg = resolveLinuxFfmpeg(env, spawnImpl);
  const windowsFfmpeg = resolveWindowsFfmpeg(env, spawnImpl);

  return {
    linuxFfmpeg,
    windowsFfmpeg
  };
}

function main(argv = process.argv.slice(2), deps = {}) {
  const parsed = parseArgs(argv);
  const stdout = deps.stdout ?? process.stdout;

  if (parsed.helpRequested) {
    stdout.write(`${getUsage()}\n`);
    return;
  }

  const summary = probeReviewCaptureRuntime(deps);
  if (parsed.json) {
    stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
    return;
  }

  stdout.write(
    `[review-capture-runtime] linux=${summary.linuxFfmpeg.path} (${summary.linuxFfmpeg.source}) windows=${summary.windowsFfmpeg.path} (${summary.windowsFfmpeg.source})\n`
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  getUsage,
  parseArgs,
  probeReviewCaptureRuntime,
  resolveLinuxFfmpeg,
  resolveWindowsFfmpeg
};
