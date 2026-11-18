#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowLiveTailWindowsShellProfilePath,
  loadSuccessorShadowLiveTailWindowsShellProfile
} = require('./loadSuccessorShadowLiveTailWindowsShellProfile.js');
const {
  runSuccessorShadowLiveTailTimepointStreamResolver
} = require('./runReviewCaptureSuccessorShadowLiveTailTimepointStreamResolver.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-live-tail-windows-shell-receipt-v1';
const expectedShellContractSchema =
  'mprr-successor-shadow-live-tail-windows-shell-contract-v1';
const expectedShellStateSchema =
  'mprr-successor-shadow-live-tail-windows-shell-state-v1';
const { resolvePortableSelfTestSurfaceRoot } = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot =
  resolvePortableSelfTestSurfaceRoot('successor-shadow-live-tail-windows-shell');

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowLiveTailWindowsShell.js [--profile-path <path>] [--artifact-root <path>] [--packet-timestamp <timestamp>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the advisory Windows-local live-tail shell for successor shadow dashboard review.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowLiveTailWindowsShellProfilePath,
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
    `successor-shadow-live-tail-windows-shell-${timestampForPath()}`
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

function sortStreamEntries(entries) {
  return [...entries].sort((left, right) =>
    String(left.selectedPacketTimestamp).localeCompare(String(right.selectedPacketTimestamp))
  );
}

function selectPoint(streamEntries, packetTimestamp) {
  if (!Array.isArray(streamEntries) || streamEntries.length === 0) {
    throw new Error('Live-tail Windows shell requires at least one resolved stream entry.');
  }

  if (!packetTimestamp) {
    return streamEntries[streamEntries.length - 1];
  }

  const selected = streamEntries.find((entry) => entry.selectedPacketTimestamp === packetTimestamp);
  if (!selected) {
    throw new Error(
      `Live-tail Windows shell could not resolve packet timestamp ${packetTimestamp} from the retained live-tail stream.`
    );
  }

  return selected;
}

function buildShellContract(profile, resolverReceipt, streamContractPath, streamStatePath) {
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
    sourceArtifacts: {
      streamResolverReceiptPath: path.join(
        resolverReceipt.outputDirectory,
        'successor-shadow-live-tail-timepoint-stream-resolver-receipt.json'
      ),
      streamContractPath,
      streamStatePath
    },
    artifactRoot: resolverReceipt.artifactRoot,
    authorityPresentation: resolverReceipt.authorityPresentation,
    synchronizedReview: {
      graphMetricField: profile.shellPresentation.graphMetricField,
      graphSelectionMode: profile.shellPresentation.graphSelectionMode,
      timestampNavigationMode: profile.shellPresentation.timestampNavigationMode,
      preserveOperatorSelectableTimepoint:
        profile.shellPresentation.preserveOperatorSelectableTimepoint
    }
  };
}

function buildShellState(profile, resolverReceipt, streamState, selectedPoint) {
  return {
    schemaVersion: expectedShellStateSchema,
    shellTitle: profile.shellPresentation.shellTitle,
    shellMode: profile.shellPresentation.shellMode,
    artifactRoot: resolverReceipt.artifactRoot,
    reviewBoundary: {
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    authorityPresentation: {
      authoritativeAttemptClassification:
        resolverReceipt.authorityPresentation.authoritativeAttemptClassification,
      requiredAuthoritativeSurfaces:
        resolverReceipt.authorityPresentation.requiredAuthoritativeSurfaces,
      shadowPromotionAllowed: resolverReceipt.authorityPresentation.shadowPromotionAllowed,
      surfaceAuthorityFloorExplicitly:
        profile.shellPresentation.surfaceAuthorityFloorExplicitly,
      keepGovernedCaptureFloorExplicit:
        profile.shellPresentation.keepGovernedCaptureFloorExplicit
    },
    graphMetricField: profile.shellPresentation.graphMetricField,
    selectedPointId: selectedPoint.streamPointId,
    selectedPacketTimestamp: selectedPoint.selectedPacketTimestamp,
    latestResolvedPacketTimestamp:
      resolverReceipt.streamSummary.latestResolvedPacketTimestamp,
    latestResolvedSegmentId: resolverReceipt.streamSummary.latestResolvedSegmentId,
    integratedSegmentCount: resolverReceipt.streamSummary.integratedSegmentCount,
    ignoredSegmentCount: resolverReceipt.streamSummary.ignoredSegmentCount,
    integrationOrder: streamState.integrationOrder,
    ignoredSegments: streamState.ignoredSegments,
    points: sortStreamEntries(streamState.streamEntries)
  };
}

function buildGraphSvg(points, selectedPointId, metricField) {
  const width = 760;
  const height = 220;
  const paddingX = 54;
  const paddingY = 24;
  const metricValues = points.map((point) => Number(point.metricValue ?? 0));
  const maxMetric = Math.max(...metricValues, 1);
  const minMetric = Math.min(...metricValues, 0);
  const span = Math.max(maxMetric - minMetric, 1);

  const xFor = (index) => {
    if (points.length === 1) {
      return width / 2;
    }

    return paddingX + (index * (width - (paddingX * 2))) / (points.length - 1);
  };
  const yFor = (value) => {
    const normalized = (Number(value ?? 0) - minMetric) / span;
    return height - paddingY - (normalized * (height - (paddingY * 2)));
  };

  const polyline = points
    .map((point, index) => `${xFor(index)},${yFor(point.metricValue)}`)
    .join(' ');
  const circles = points
    .map((point, index) => {
      const selected = point.streamPointId === selectedPointId;
      return [
        `<circle class="graph-point${selected ? ' selected' : ''}"`,
        ` data-point-id="${escapeHtml(point.streamPointId)}"`,
        ` cx="${xFor(index)}" cy="${yFor(point.metricValue)}" r="${selected ? 8 : 6}"></circle>`
      ].join('');
    })
    .join('');
  const labels = points
    .map(
      (point, index) =>
        `<text x="${xFor(index)}" y="${height - 8}" text-anchor="middle" class="graph-label">${escapeHtml(String(point.segmentOrdinal))}</text>`
    )
    .join('');

  return [
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(metricField)} history">`,
    `<line x1="${paddingX}" y1="${height - paddingY}" x2="${width - paddingX}" y2="${height - paddingY}" class="axis"></line>`,
    `<line x1="${paddingX}" y1="${paddingY}" x2="${paddingX}" y2="${height - paddingY}" class="axis"></line>`,
    `<polyline points="${polyline}" class="graph-line"></polyline>`,
    circles,
    labels,
    `<text x="${paddingX}" y="${paddingY - 6}" class="graph-axis-label">${escapeHtml(metricField)}</text>`,
    '</svg>'
  ].join('');
}

function renderShellHtml(outputDirectory, shellState, shellContract) {
  const selectedPoint = shellState.points.find(
    (point) => point.streamPointId === shellState.selectedPointId
  ) ?? shellState.points[0];
  const shellStateRelativePath = relativeForHtml(
    outputDirectory,
    path.join(outputDirectory, 'successor-shadow-live-tail-windows-shell-state.json')
  );
  const shellContractRelativePath = relativeForHtml(
    outputDirectory,
    path.join(outputDirectory, 'successor-shadow-live-tail-windows-shell.contract.json')
  );
  const streamStateRelativePath = relativeForHtml(
    outputDirectory,
    shellContract.sourceArtifacts.streamStatePath
  );
  const requiredSurfaces = shellState.authorityPresentation.requiredAuthoritativeSurfaces
    .map((surface) => `<li>${escapeHtml(surface)}</li>`)
    .join('');
  const timelineButtons = shellState.points
    .map(
      (point) =>
        `<button class="timeline-button${point.streamPointId === shellState.selectedPointId ? ' selected' : ''}" data-point-id="${escapeHtml(point.streamPointId)}">${escapeHtml(point.selectedPacketTimestamp)}</button>`
    )
    .join('');
  const graphSvg = buildGraphSvg(
    shellState.points,
    shellState.selectedPointId,
    shellState.graphMetricField
  );
  const browserPoints = shellState.points.map((point) => ({
    ...point,
    packetDerivedImagePath: relativeForHtml(outputDirectory, point.packetDerivedImagePath),
    screenshotFallbackPath: relativeForHtml(outputDirectory, point.screenshotFallbackPath)
  }));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(shellState.shellTitle)}</title>
  <style>
    :root {
      --bg: #f5efe5;
      --panel: rgba(255, 252, 247, 0.94);
      --ink: #1f1c18;
      --muted: #64594c;
      --accent: #0f766e;
      --accent-soft: rgba(15, 118, 110, 0.14);
      --accent-strong: #115e59;
      --warm: #9a3412;
      --line: rgba(61, 41, 20, 0.12);
      --shadow: 0 24px 60px rgba(61, 41, 20, 0.14);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(circle at top right, rgba(15, 118, 110, 0.15), transparent 30%),
        radial-gradient(circle at bottom left, rgba(217, 119, 6, 0.12), transparent 28%),
        linear-gradient(165deg, #faf6ef 0%, #e9decb 100%);
      color: var(--ink);
      font-family: "Trebuchet MS", "Segoe UI", sans-serif;
    }
    .page {
      width: min(1320px, calc(100vw - 32px));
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
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: var(--muted);
      font-size: 12px;
    }
    .headline {
      margin: 0;
      font-family: Georgia, "Times New Roman", serif;
      font-size: clamp(30px, 4vw, 50px);
      line-height: 1;
    }
    .subhead {
      margin: 0;
      max-width: 72ch;
      color: var(--muted);
      line-height: 1.5;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .badge {
      border-radius: 999px;
      padding: 9px 14px;
      border: 1px solid rgba(15, 118, 110, 0.2);
      background: var(--accent-soft);
      color: var(--accent);
      font-weight: 700;
      font-size: 13px;
    }
    .grid {
      display: grid;
      gap: 18px;
      grid-template-columns: 1.2fr 1fr;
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
    .authority-list {
      margin: 0;
      padding-left: 18px;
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
    .timeline {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .timeline-button {
      border: 1px solid rgba(15, 118, 110, 0.22);
      background: rgba(255, 255, 255, 0.72);
      color: var(--accent-strong);
      padding: 10px 14px;
      border-radius: 999px;
      font-weight: 700;
      cursor: pointer;
    }
    .timeline-button.selected {
      background: rgba(15, 118, 110, 0.14);
      box-shadow: inset 0 0 0 1px rgba(15, 118, 110, 0.14);
    }
    .chart-box {
      border: 1px solid var(--line);
      border-radius: 18px;
      padding: 16px;
      background: rgba(255, 255, 255, 0.62);
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
    }
    .axis {
      stroke: rgba(61, 41, 20, 0.22);
      stroke-width: 1.5;
    }
    .graph-line {
      fill: none;
      stroke: var(--accent);
      stroke-width: 4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .graph-point {
      fill: white;
      stroke: var(--accent);
      stroke-width: 3;
      cursor: pointer;
    }
    .graph-point.selected {
      fill: var(--accent);
    }
    .graph-label, .graph-axis-label {
      fill: var(--muted);
      font-size: 11px;
      font-family: "Trebuchet MS", "Segoe UI", sans-serif;
    }
    .evidence-grid {
      display: grid;
      gap: 18px;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
    }
    .image-card {
      display: grid;
      gap: 12px;
    }
    .image-card img {
      width: 100%;
      max-width: 320px;
      border-radius: 18px;
      border: 1px solid var(--line);
      background: white;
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
      background: rgba(255, 255, 255, 0.56);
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
    .links {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 12px;
    }
    .links a {
      text-decoration: none;
      color: var(--warm);
      border-bottom: 1px solid rgba(154, 52, 18, 0.24);
      padding-bottom: 2px;
    }
  </style>
</head>
<body>
  <main class="page">
    <section class="hero">
      <div class="eyebrow">Windows Local Live-Tail Review</div>
      <h1 class="headline">${escapeHtml(shellState.shellTitle)}</h1>
      <p class="subhead">
        This advisory shell stays read-only, keeps the governed capture floor explicit, and lets the operator switch coherent live-tail timepoints without reloading the page.
      </p>
      <div class="badges">
        <span class="badge">Authority Floor: ${escapeHtml(shellState.authorityPresentation.authoritativeAttemptClassification)}</span>
        <span class="badge">Consumer Mode: ${escapeHtml(shellState.reviewBoundary.consumerMode)}</span>
        <span class="badge">Review Mode: ${escapeHtml(shellState.reviewBoundary.reviewMode)}</span>
        <span class="badge">Integrated Segments: ${escapeHtml(shellState.integratedSegmentCount)}</span>
      </div>
    </section>

    <section class="grid">
      <article class="panel">
        <h2>Authority Floor</h2>
        <p class="muted">Live-tail review stays advisory. The current governed capture floor remains the only authoritative attempt classification.</p>
        <ul class="authority-list">${requiredSurfaces}</ul>
        <div class="links">
          <a href="${escapeHtml(shellStateRelativePath)}">Shell State JSON</a>
          <a href="${escapeHtml(shellContractRelativePath)}">Shell Contract JSON</a>
          <a href="${escapeHtml(streamStateRelativePath)}">Stream State JSON</a>
        </div>
      </article>

      <article class="panel">
        <h2>Current Selection</h2>
        <div class="kv">
          <div class="kv-line"><span class="kv-key">Selected Packet</span><span id="selected-packet" class="mono">${escapeHtml(selectedPoint.selectedPacketTimestamp)}</span></div>
          <div class="kv-line"><span class="kv-key">Segment</span><span id="selected-segment" class="mono">${escapeHtml(selectedPoint.segmentId)}</span></div>
          <div class="kv-line"><span class="kv-key">Benchmark Packet</span><span id="selected-benchmark" class="mono">${escapeHtml(selectedPoint.benchmarkPacketTimestamp)}</span></div>
          <div class="kv-line"><span class="kv-key">Sampling Status</span><span id="selected-sampling">${escapeHtml(selectedPoint.samplingStatus)}</span></div>
          <div class="kv-line"><span class="kv-key">Latest Resolved</span><span class="mono">${escapeHtml(shellState.latestResolvedPacketTimestamp)}</span></div>
        </div>
      </article>
    </section>

    <section class="panel">
      <h2>Benchmark Graph</h2>
      <p class="muted">Click a graph point or a packet timestamp button. The graph, packet-derived image, screenshot fallback, and metric cards update together without page reload.</p>
      <div class="chart-box">${graphSvg}</div>
      <div class="timeline">${timelineButtons}</div>
    </section>

    <section class="panel">
      <h2>Synchronized Review</h2>
      <div class="evidence-grid">
        <article class="image-card">
          <h3>Packet-Derived Image</h3>
          <img id="packet-derived-image" src="${escapeHtml(browserPoints.find((point) => point.streamPointId === shellState.selectedPointId).packetDerivedImagePath)}" alt="Packet-derived image preview">
          <div class="kv">
            <div class="kv-line"><span class="kv-key">Short Artifact</span><span id="short-artifact" class="mono">${escapeHtml(selectedPoint.shortArtifactPath)}</span></div>
            <div class="kv-line"><span class="kv-key">Long Artifact</span><span id="long-artifact" class="mono">${escapeHtml(selectedPoint.longArtifactPath)}</span></div>
          </div>
        </article>

        <article class="image-card">
          <h3>Screenshot Fallback</h3>
          <img id="screenshot-fallback-image" src="${escapeHtml(browserPoints.find((point) => point.streamPointId === shellState.selectedPointId).screenshotFallbackPath)}" alt="Screenshot fallback preview">
          <div class="kv">
            <div class="kv-line"><span class="kv-key">Fallback Packet</span><span id="fallback-packet" class="mono">${escapeHtml(selectedPoint.screenshotFallbackPacketTimestamp)}</span></div>
            <div class="kv-line"><span class="kv-key">Same Segment</span><span id="same-segment">${escapeHtml(selectedPoint.sameSegment)}</span></div>
          </div>
        </article>
      </div>
      <div class="metrics" id="metrics-grid"></div>
    </section>
  </main>
  <script>
    const points = ${JSON.stringify(browserPoints)};
    const selectedPointId = ${JSON.stringify(shellState.selectedPointId)};

    function metricMarkup(point) {
      return Object.entries(point.metrics || {})
        .map(([key, value]) => '<div class="metric"><span class="metric-key">' + key + '</span><span class="metric-value">' + value + '</span></div>')
        .join('');
    }

    function applyPointSelection(pointId) {
      const point = points.find((entry) => entry.streamPointId === pointId);
      if (!point) {
        return;
      }

      document.querySelectorAll('.timeline-button').forEach((button) => {
        button.classList.toggle('selected', button.dataset.pointId === pointId);
      });
      document.querySelectorAll('.graph-point').forEach((circle) => {
        circle.classList.toggle('selected', circle.dataset.pointId === pointId);
      });

      document.getElementById('selected-packet').textContent = point.selectedPacketTimestamp;
      document.getElementById('selected-segment').textContent = point.segmentId;
      document.getElementById('selected-benchmark').textContent = point.benchmarkPacketTimestamp;
      document.getElementById('selected-sampling').textContent = point.samplingStatus;
      document.getElementById('packet-derived-image').src = point.packetDerivedImagePath;
      document.getElementById('screenshot-fallback-image').src = point.screenshotFallbackPath;
      document.getElementById('fallback-packet').textContent = point.screenshotFallbackPacketTimestamp;
      document.getElementById('same-segment').textContent = String(point.sameSegment);
      document.getElementById('short-artifact').textContent = point.shortArtifactPath;
      document.getElementById('long-artifact').textContent = point.longArtifactPath;
      document.getElementById('metrics-grid').innerHTML = metricMarkup(point);
    }

    document.querySelectorAll('.timeline-button').forEach((button) => {
      button.addEventListener('click', () => applyPointSelection(button.dataset.pointId));
    });
    document.querySelectorAll('.graph-point').forEach((circle) => {
      circle.addEventListener('click', () => applyPointSelection(circle.dataset.pointId));
    });

    applyPointSelection(selectedPointId);
  </script>
</body>
</html>
`;
}

function runSuccessorShadowLiveTailWindowsShell(parsed) {
  const profile = loadSuccessorShadowLiveTailWindowsShellProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const resolverOutputDirectory = path.join(
    outputDirectory,
    profile.outputContract.resolverDirectoryName
  );
  const resolverReceipt = runSuccessorShadowLiveTailTimepointStreamResolver({
    artifactRoot: parsed.artifactRoot,
    outputDir: resolverOutputDirectory
  });
  assertReceipt(
    resolverReceipt,
    profile.sourceRequirements.requiredResolverRequirement,
    'Live-tail Windows shell'
  );

  const streamStatePath = path.join(
    resolverOutputDirectory,
    'successor-shadow-live-tail-timepoint-stream-state.json'
  );
  const streamContractPath = path.join(
    resolverOutputDirectory,
    'successor-shadow-live-tail-timepoint-stream-resolver.contract.json'
  );
  const streamState = readJson(streamStatePath);
  const selectedPoint = selectPoint(
    sortStreamEntries(streamState.streamEntries),
    parsed.packetTimestamp
  );

  if (
    resolverReceipt.authorityPresentation.authoritativeAttemptClassification
    !== 'governed-capture-floor-only'
  ) {
    throw new Error(
      'Live-tail Windows shell requires governed capture floor classification to remain explicit.'
    );
  }
  if (resolverReceipt.authorityPresentation.shadowPromotionAllowed !== false) {
    throw new Error(
      'Live-tail Windows shell requires shadow promotion to remain disabled.'
    );
  }

  const shellContractPath = path.join(
    outputDirectory,
    profile.outputContract.shellContractFileName
  );
  const shellStatePath = path.join(outputDirectory, profile.outputContract.shellStateFileName);
  const shellHtmlPath = path.join(outputDirectory, profile.outputContract.shellHtmlFileName);
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );

  const shellContract = buildShellContract(
    profile,
    resolverReceipt,
    streamContractPath,
    streamStatePath
  );
  const shellState = buildShellState(
    profile,
    resolverReceipt,
    streamState,
    selectedPoint
  );

  writeJson(shellContractPath, shellContract);
  writeJson(shellStatePath, shellState);
  writeJson(retainedProfilePath, profile);
  fs.writeFileSync(
    shellHtmlPath,
    renderShellHtml(outputDirectory, shellState, shellContract),
    'utf8'
  );

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-179'],
    governingAdrs: profile.sourceRequirements.requiredAdrs,
    retainedProfilePath,
    shellArtifacts: {
      shellContractPath,
      shellStatePath,
      shellHtmlPath
    },
    sourceArtifacts: {
      streamResolverReceiptPath: shellContract.sourceArtifacts.streamResolverReceiptPath,
      streamContractPath,
      streamStatePath
    },
    artifactRoot: resolverReceipt.artifactRoot,
    shellBoundary: {
      hostPlatform: profile.dashboardBoundary.hostPlatform,
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      shellMode: profile.shellPresentation.shellMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    authorityPresentation: shellState.authorityPresentation,
    synchronizedReview: {
      graphMetricField: profile.shellPresentation.graphMetricField,
      synchronizedPointCount: shellState.points.length,
      selectedPointId: shellState.selectedPointId,
      selectedPacketTimestamp: shellState.selectedPacketTimestamp
    }
  };

  const receiptPath = path.join(outputDirectory, profile.outputContract.receiptFileName);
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

    const receipt = runSuccessorShadowLiveTailWindowsShell(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow live-tail Windows shell at ${receipt.outputDirectory}\n`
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
  runSuccessorShadowLiveTailWindowsShell
};
