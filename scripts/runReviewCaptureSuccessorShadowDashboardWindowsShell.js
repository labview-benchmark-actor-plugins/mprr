#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowDashboardWindowsShellProfilePath,
  loadSuccessorShadowDashboardWindowsShellProfile
} = require('./loadSuccessorShadowDashboardWindowsShellProfile.js');
const {
  runSuccessorShadowDashboardDatasetContract
} = require('./runReviewCaptureSuccessorShadowDashboardDatasetContract.js');
const {
  runSuccessorShadowDashboardTimepointResolver
} = require('./runReviewCaptureSuccessorShadowDashboardTimepointResolver.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-dashboard-windows-shell-receipt-v1';
const expectedShellContractSchema =
  'mprr-successor-shadow-dashboard-shell-contract-v1';
const expectedShellStateSchema =
  'mprr-successor-shadow-dashboard-shell-state-v1';
const {
  resolvePortableSelfTestSurfaceRoot
} = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot(
  '/mnt/e/MPRR/review-capture-self-test-surface/successor-shadow-dashboard-windows-shell'
);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowDashboardWindowsShell.js [--profile-path <path>] [--artifact-root <path>] [--packet-timestamp <timestamp>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the sealed-only Windows-local dashboard shell for successor shadow review.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowDashboardWindowsShellProfilePath,
    artifactRoot: null,
    packetTimestamp: null,
    outputDir: null
  };

  for (let index = 0; index < argv.length; index += 1) {
    const current = argv[index];
    const requireValue = (flag) => {
      const candidate = argv[index + 1];
      if (!candidate || candidate.startsWith('--')) {
        throw new Error(`Missing value for ${flag}.\n\n${getUsage()}`);
      }

      index += 1;
      return candidate;
    };

    if (current === '--help' || current === '-h') {
      parsed.helpRequested = true;
      continue;
    }
    if (current === '--json') {
      parsed.json = true;
      continue;
    }
    if (current === '--profile-path') {
      parsed.profilePath = path.resolve(requireValue('--profile-path'));
      continue;
    }
    if (current === '--artifact-root') {
      parsed.artifactRoot = path.resolve(requireValue('--artifact-root'));
      continue;
    }
    if (current === '--packet-timestamp') {
      parsed.packetTimestamp = requireValue('--packet-timestamp');
      continue;
    }
    if (current === '--output-dir') {
      parsed.outputDir = path.resolve(requireValue('--output-dir'));
      continue;
    }

    throw new Error(`Unknown argument: ${current}\n\n${getUsage()}`);
  }

  return parsed;
}

function timestampForPath(date = new Date()) {
  return date.toISOString().replace(/[:]/g, '').replace(/\.\d{3}Z$/, 'z').replace(/-/g, '');
}

function resolveOutputDirectory(parsed) {
  if (parsed.outputDir) {
    return parsed.outputDir;
  }

  return path.join(
    defaultOutputRoot,
    `successor-shadow-dashboard-windows-shell-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function relativeForHtml(baseDirectory, targetPath) {
  return path.relative(baseDirectory, targetPath).split(path.sep).join('/');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function assertReceipt(receipt, requirement, label) {
  if (receipt.authoritativeOutcome !== 'authoritative') {
    throw new Error(`${label} requires authoritative outcome.`);
  }
  if (!Array.isArray(receipt.governingRequirements) || !receipt.governingRequirements.includes(requirement)) {
    throw new Error(`${label} requires governing requirement ${requirement}.`);
  }
}

function buildShellContract(profile, outputDirectory, datasetReceipt, timepointReceipt, timepointResolutionPath) {
  return {
    schemaVersion: expectedShellContractSchema,
    shellBoundary: {
      hostPlatform: profile.dashboardBoundary.hostPlatform,
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      shellMode: profile.shellPresentation.shellMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    sourceContracts: {
      datasetReceiptPath: path.join(
        datasetReceipt.outputDirectory,
        'successor-shadow-dashboard-dataset-contract-receipt.json'
      ),
      timepointResolverReceiptPath: path.join(
        timepointReceipt.outputDirectory,
        'successor-shadow-dashboard-timepoint-resolver-receipt.json'
      ),
      timepointResolutionPath
    },
    artifactRoot: datasetReceipt.artifactRoot,
    authorityPresentation: timepointReceipt.authorityPresentation
  };
}

function buildShellState(profile, datasetReceipt, timepointReceipt, timepointResolution) {
  return {
    schemaVersion: expectedShellStateSchema,
    shellTitle: profile.shellPresentation.shellTitle,
    shellMode: profile.shellPresentation.shellMode,
    artifactRoot: datasetReceipt.artifactRoot,
    readOnlyBoundary: {
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace,
      showReadOnlyWorkstationBoundary:
        profile.shellPresentation.showReadOnlyWorkstationBoundary
    },
    authorityPresentation: {
      authoritativeAttemptClassification:
        timepointReceipt.authorityPresentation.authoritativeAttemptClassification,
      requiredAuthoritativeSurfaces:
        timepointReceipt.authorityPresentation.requiredAuthoritativeSurfaces,
      shadowPromotionAllowed: timepointReceipt.authorityPresentation.shadowPromotionAllowed,
      surfaceAuthorityFloorExplicitly:
        profile.shellPresentation.surfaceAuthorityFloorExplicitly,
      keepGovernedCaptureFloorExplicit:
        profile.shellPresentation.keepGovernedCaptureFloorExplicit
    },
    datasetSummary: {
      attemptId: timepointReceipt.resolvedTimepoint.attemptId,
      segmentId: timepointReceipt.resolvedTimepoint.segmentId,
      selectedPacketTimestamp: timepointReceipt.resolvedTimepoint.selectedPacketTimestamp,
      benchmarkOverlayPacketTimestamp:
        timepointReceipt.resolvedTimepoint.benchmarkOverlayPacketTimestamp
    },
    timepointSummary: {
      selectedPacketTimestamp: timepointResolution.selection.selectedPacketTimestamp,
      resolvedSegmentId: timepointResolution.resolvedSegment.segmentId,
      packetDerivedImagePath: timepointResolution.packetDerivedImage.packetDerivedImagePath,
      screenshotFallbackPath: timepointResolution.screenshotFallback.screenshotFallbackPath,
      benchmarkOverlay: timepointResolution.benchmarkOverlay
    }
  };
}

function renderShellHtml(outputDirectory, shellState, shellContract, timepointResolution) {
  const packetImageRelativePath = relativeForHtml(
    outputDirectory,
    timepointResolution.packetDerivedImage.packetDerivedImagePath
  );
  const screenshotFallbackRelativePath = relativeForHtml(
    outputDirectory,
    timepointResolution.screenshotFallback.screenshotFallbackPath
  );
  const artifactRootRelativePath = relativeForHtml(
    outputDirectory,
    shellState.artifactRoot.path
  );
  const shellStateRelativePath = relativeForHtml(
    outputDirectory,
    path.join(outputDirectory, 'successor-shadow-dashboard-shell-state.json')
  );
  const shellContractRelativePath = relativeForHtml(
    outputDirectory,
    path.join(outputDirectory, 'successor-shadow-dashboard-shell.contract.json')
  );
  const resolutionRelativePath = relativeForHtml(
    outputDirectory,
    path.join(outputDirectory, 'timepoint-resolver', 'successor-shadow-dashboard-timepoint-resolution.json')
  );

  const requiredSurfaces = shellState.authorityPresentation.requiredAuthoritativeSurfaces
    .map((surface) => `<li>${escapeHtml(surface)}</li>`)
    .join('');
  const metrics = Object.entries(shellState.timepointSummary.benchmarkOverlay.metrics ?? {})
    .map(
      ([key, value]) =>
        `<div class="metric"><span class="metric-key">${escapeHtml(key)}</span><span class="metric-value">${escapeHtml(value)}</span></div>`
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(shellState.shellTitle)}</title>
  <style>
    :root {
      --bg: #f4efe6;
      --panel: rgba(255, 252, 247, 0.92);
      --ink: #1f1c18;
      --muted: #675b4f;
      --accent: #9a3412;
      --accent-soft: #fed7aa;
      --line: rgba(61, 41, 20, 0.14);
      --shadow: 0 24px 60px rgba(61, 41, 20, 0.14);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(circle at top left, rgba(245, 158, 11, 0.18), transparent 32%),
        radial-gradient(circle at bottom right, rgba(217, 119, 6, 0.12), transparent 28%),
        linear-gradient(160deg, #f8f4ed 0%, #efe2cf 100%);
      color: var(--ink);
      font-family: "Trebuchet MS", "Segoe UI", sans-serif;
    }
    .shell {
      width: min(1200px, calc(100vw - 32px));
      margin: 24px auto;
      display: grid;
      gap: 18px;
    }
    .hero, .panel {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 24px;
      box-shadow: var(--shadow);
      backdrop-filter: blur(8px);
    }
    .hero {
      padding: 28px;
      display: grid;
      gap: 14px;
    }
    .eyebrow {
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--muted);
      font-size: 12px;
    }
    .headline {
      margin: 0;
      font-family: Georgia, "Times New Roman", serif;
      font-size: clamp(30px, 4vw, 48px);
      line-height: 1;
    }
    .subhead {
      margin: 0;
      max-width: 68ch;
      color: var(--muted);
      line-height: 1.5;
    }
    .badge-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .badge {
      border-radius: 999px;
      padding: 9px 14px;
      border: 1px solid rgba(154, 52, 18, 0.18);
      background: rgba(255, 237, 213, 0.72);
      color: var(--accent);
      font-size: 13px;
      font-weight: 700;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 18px;
    }
    .panel {
      padding: 22px;
    }
    h2 {
      margin: 0 0 14px;
      font-size: 20px;
      font-family: Georgia, "Times New Roman", serif;
    }
    .muted {
      color: var(--muted);
    }
    .kv {
      display: grid;
      gap: 10px;
    }
    .kv-line {
      display: flex;
      justify-content: space-between;
      gap: 14px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--line);
    }
    .kv-key {
      color: var(--muted);
    }
    .mono {
      font-family: "Consolas", "Courier New", monospace;
      word-break: break-all;
    }
    ul {
      margin: 0;
      padding-left: 18px;
    }
    .evidence-links {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 14px;
    }
    .evidence-links a {
      text-decoration: none;
      color: var(--accent);
      border-bottom: 1px solid rgba(154, 52, 18, 0.26);
      padding-bottom: 2px;
    }
    .image-wrap {
      display: grid;
      gap: 12px;
    }
    .image-wrap img {
      width: 100%;
      max-width: 260px;
      border-radius: 18px;
      border: 1px solid var(--line);
      background: #fff;
      padding: 10px;
    }
    .metrics {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    }
    .metric {
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 12px;
      background: rgba(255, 255, 255, 0.55);
    }
    .metric-key {
      display: block;
      color: var(--muted);
      font-size: 12px;
      margin-bottom: 6px;
    }
    .metric-value {
      font-weight: 700;
    }
  </style>
</head>
<body>
  <main class="shell">
    <section class="hero">
      <div class="eyebrow">Windows Local Sealed Review</div>
      <h1 class="headline">${escapeHtml(shellState.shellTitle)}</h1>
      <p class="subhead">
        This shell stays read-only, keeps the current governed capture floor explicit, and opens one sealed retained successor shadow dataset without mutating the attempt root.
      </p>
      <div class="badge-row">
        <span class="badge">Authority Floor: ${escapeHtml(shellState.authorityPresentation.authoritativeAttemptClassification)}</span>
        <span class="badge">Consumer Mode: ${escapeHtml(shellState.readOnlyBoundary.consumerMode)}</span>
        <span class="badge">Shell Mode: ${escapeHtml(shellState.shellMode)}</span>
        <span class="badge">Shadow Promotion Allowed: ${escapeHtml(shellState.authorityPresentation.shadowPromotionAllowed)}</span>
      </div>
    </section>

    <section class="grid">
      <article class="panel">
        <h2>Authority Floor</h2>
        <p class="muted">The governed capture floor remains explicit. Successor shadow artifacts stay below that floor in this shell.</p>
        <ul>${requiredSurfaces}</ul>
      </article>

      <article class="panel">
        <h2>Dataset Boundary</h2>
        <div class="kv">
          <div class="kv-line"><span class="kv-key">Artifact Root</span><span class="mono">${escapeHtml(artifactRootRelativePath)}</span></div>
          <div class="kv-line"><span class="kv-key">Attempt</span><span class="mono">${escapeHtml(shellState.datasetSummary.attemptId)}</span></div>
          <div class="kv-line"><span class="kv-key">Segment</span><span class="mono">${escapeHtml(shellState.datasetSummary.segmentId)}</span></div>
          <div class="kv-line"><span class="kv-key">Selected Packet</span><span class="mono">${escapeHtml(shellState.datasetSummary.selectedPacketTimestamp)}</span></div>
        </div>
      </article>

      <article class="panel">
        <h2>Read-Only Boundary</h2>
        <div class="kv">
          <div class="kv-line"><span class="kv-key">Review Mode</span><span>${escapeHtml(shellState.readOnlyBoundary.reviewMode)}</span></div>
          <div class="kv-line"><span class="kv-key">Write Back</span><span>${escapeHtml(shellState.readOnlyBoundary.mutatesRetainedAttemptArtifactsInPlace)}</span></div>
          <div class="kv-line"><span class="kv-key">Benchmark Packet</span><span class="mono">${escapeHtml(shellState.datasetSummary.benchmarkOverlayPacketTimestamp)}</span></div>
        </div>
        <div class="evidence-links">
          <a href="${escapeHtml(shellStateRelativePath)}">Shell State JSON</a>
          <a href="${escapeHtml(shellContractRelativePath)}">Shell Contract JSON</a>
          <a href="${escapeHtml(resolutionRelativePath)}">Timepoint Resolution JSON</a>
        </div>
      </article>
    </section>

    <section class="grid">
      <article class="panel image-wrap">
        <h2>Packet-Derived Image</h2>
        <img src="${escapeHtml(packetImageRelativePath)}" alt="Packet-derived image preview">
        <div class="kv">
          <div class="kv-line"><span class="kv-key">Screenshot Fallback</span><span class="mono">${escapeHtml(screenshotFallbackRelativePath)}</span></div>
          <div class="kv-line"><span class="kv-key">Selected Packet</span><span class="mono">${escapeHtml(shellState.timepointSummary.selectedPacketTimestamp)}</span></div>
        </div>
      </article>

      <article class="panel">
        <h2>Benchmark Overlay</h2>
        <p class="muted">This shell surfaces the retained benchmark overlay for the same sealed segment and leaves synchronized graph/image interaction to the next slice.</p>
        <div class="metrics">${metrics}</div>
      </article>
    </section>
  </main>
</body>
</html>
`;
}

function runSuccessorShadowDashboardWindowsShell(parsed) {
  const profile = loadSuccessorShadowDashboardWindowsShellProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const timepointOutputDirectory = path.join(
    outputDirectory,
    profile.shellArtifacts.timepointResolverDirectoryName
  );
  let timepointReceipt = null;
  let canonicalArtifactRoot = parsed.artifactRoot;

  if (!canonicalArtifactRoot) {
    timepointReceipt = runSuccessorShadowDashboardTimepointResolver({
      artifactRoot: null,
      packetTimestamp: parsed.packetTimestamp,
      outputDir: timepointOutputDirectory
    });
    assertReceipt(
      timepointReceipt,
      profile.sourceRequirements.requiredTimepointRequirement,
      'Dashboard Windows shell'
    );
    canonicalArtifactRoot = timepointReceipt.artifactRoot.path;
  }

  const datasetOutputDirectory = path.join(
    outputDirectory,
    profile.shellArtifacts.datasetContractDirectoryName
  );
  const datasetReceipt = runSuccessorShadowDashboardDatasetContract({
    artifactRoot: canonicalArtifactRoot,
    outputDir: datasetOutputDirectory
  });
  assertReceipt(
    datasetReceipt,
    profile.sourceRequirements.requiredDatasetRequirement,
    'Dashboard Windows shell'
  );

  if (!timepointReceipt) {
    timepointReceipt = runSuccessorShadowDashboardTimepointResolver({
      artifactRoot: datasetReceipt.artifactRoot.path,
      packetTimestamp: parsed.packetTimestamp,
      outputDir: timepointOutputDirectory
    });
    assertReceipt(
      timepointReceipt,
      profile.sourceRequirements.requiredTimepointRequirement,
      'Dashboard Windows shell'
    );
  }

  if (timepointReceipt.artifactRoot.path !== datasetReceipt.artifactRoot.path) {
    throw new Error('Dashboard Windows shell requires the dataset contract and timepoint resolver to use the same artifact root.');
  }
  if (
    datasetReceipt.dashboardBoundary?.mutatesRetainedAttemptArtifactsInPlace !== false
    || timepointReceipt.authorityPresentation?.shadowPromotionAllowed !== false
  ) {
    throw new Error('Dashboard Windows shell requires read-only sealed review with shadow promotion disabled.');
  }

  const timepointResolutionPath = path.join(
    timepointOutputDirectory,
    'successor-shadow-dashboard-timepoint-resolution.json'
  );
  const timepointResolution = readJson(timepointResolutionPath);
  const shellContractPath = path.join(
    outputDirectory,
    profile.shellArtifacts.shellContractFileName
  );
  const shellStatePath = path.join(outputDirectory, profile.shellArtifacts.shellStateFileName);
  const shellHtmlPath = path.join(outputDirectory, profile.shellArtifacts.shellHtmlFileName);
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.shellArtifacts.retainedProfileFileName
  );

  const shellContract = buildShellContract(
    profile,
    outputDirectory,
    datasetReceipt,
    timepointReceipt,
    timepointResolutionPath
  );
  const shellState = buildShellState(profile, datasetReceipt, timepointReceipt, timepointResolution);

  writeJson(shellContractPath, shellContract);
  writeJson(shellStatePath, shellState);
  writeJson(retainedProfilePath, profile);
  fs.writeFileSync(shellHtmlPath, renderShellHtml(outputDirectory, shellState, shellContract, timepointResolution), 'utf8');

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-174'],
    governingAdrs: profile.sourceRequirements.requiredAdrs,
    retainedProfilePath,
    shellArtifacts: {
      shellContractPath,
      shellStatePath,
      shellHtmlPath
    },
    sourceArtifacts: {
      datasetReceiptPath: shellContract.sourceContracts.datasetReceiptPath,
      timepointResolverReceiptPath: shellContract.sourceContracts.timepointResolverReceiptPath,
      timepointResolutionPath
    },
    artifactRoot: datasetReceipt.artifactRoot,
    shellBoundary: {
      hostPlatform: profile.dashboardBoundary.hostPlatform,
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      shellMode: profile.shellPresentation.shellMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    authorityPresentation: shellState.authorityPresentation,
    resolvedTimepoint: shellState.datasetSummary
  };

  const receiptPath = path.join(outputDirectory, profile.shellArtifacts.receiptFileName);
  writeJson(receiptPath, receipt);
  return receipt;
}

function main() {
  try {
    const parsed = parseArgs(process.argv.slice(2));
    if (parsed.helpRequested) {
      process.stdout.write(`${getUsage()}\n`);
      process.exit(0);
    }

    const receipt = runSuccessorShadowDashboardWindowsShell(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow dashboard Windows shell at ${receipt.outputDirectory}\n`
      );
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  expectedReceiptSchema,
  expectedShellContractSchema,
  expectedShellStateSchema,
  parseArgs,
  runSuccessorShadowDashboardWindowsShell
};
