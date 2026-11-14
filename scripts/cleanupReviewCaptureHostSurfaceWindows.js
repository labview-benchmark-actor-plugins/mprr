#!/usr/bin/env node

const { spawnSync } = require('node:child_process');

const defaultTitlePrefixes = [
  'MPRR Live Progress',
  'MPRR Operator Control',
  'VIHS Review Capture Stopwatch',
  'MPRR Self-Test Surface'
];

function escapePowerShellString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function buildCleanupCommand(titlePrefixes = defaultTitlePrefixes) {
  const titleList = `@(${titlePrefixes.map(escapePowerShellString).join(',')})`;
  return [
    `$titlePrefixes = ${titleList};`,
    '$killed = @();',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 });',
    'foreach ($proc in $procs) {',
    '  $title = [string]$proc.MainWindowTitle;',
    '  if (-not $title) { continue }',
    '  $matched = $false;',
    '  foreach ($prefix in $titlePrefixes) {',
    '    if ($title.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {',
    '      $matched = $true;',
    '      break;',
    '    }',
    '  }',
    '  if (-not $matched) { continue }',
    '  try {',
    '    Stop-Process -Id $proc.Id -Force -ErrorAction Stop;',
    '    $killed += [pscustomobject]@{ processName = $proc.ProcessName; processId = $proc.Id; title = $title };',
    '  } catch {}',
    '}',
    '[pscustomobject]@{',
    "  schemaVersion = 'review-capture-host-surface-cleanup-v1';",
    '  cleanedAtUtc = [DateTime]::UtcNow.ToString("o");',
    `  titlePrefixes = ${titleList};`,
    '  killed = @($killed);',
    '} | ConvertTo-Json -Compress'
  ].join(' ');
}

function cleanupReviewCaptureHostSurfaceWindows(deps = {}) {
  const spawnImpl = deps.spawnImpl ?? spawnSync;
  const titlePrefixes = deps.titlePrefixes ?? defaultTitlePrefixes;
  const result = spawnImpl(
    'powershell.exe',
    ['-NoProfile', '-Command', buildCleanupCommand(titlePrefixes)],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  if ((result.status ?? 1) !== 0) {
    const stderr = String(result.stderr ?? '').trim();
    const stdout = String(result.stdout ?? '').trim();
    throw new Error(stderr || stdout || 'Failed to clean up governed Windows host surfaces.');
  }

  return JSON.parse(String(result.stdout ?? '').trim());
}

function main() {
  const receipt = cleanupReviewCaptureHostSurfaceWindows();
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
  return receipt;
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
  buildCleanupCommand,
  cleanupReviewCaptureHostSurfaceWindows,
  defaultTitlePrefixes,
  main
};
