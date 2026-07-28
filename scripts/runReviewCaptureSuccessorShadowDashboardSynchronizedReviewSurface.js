#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const {
  defaultSuccessorShadowDashboardSynchronizedReviewProfilePath,
  loadSuccessorShadowDashboardSynchronizedReviewProfile
} = require('./loadSuccessorShadowDashboardSynchronizedReviewProfile.js');
const {
  runSuccessorShadowDashboardWindowsShell
} = require('./runReviewCaptureSuccessorShadowDashboardWindowsShell.js');

const expectedReceiptSchema =
  'mprr-successor-shadow-dashboard-synchronized-review-receipt-v1';
const expectedSurfaceContractSchema =
  'mprr-successor-shadow-dashboard-synchronized-review-contract-v1';
const expectedSurfaceStateSchema =
  'mprr-successor-shadow-dashboard-synchronized-review-state-v1';
const {
  resolvePortableSelfTestSurfaceRoot
} = require('./resolvePortableSelfTestSurfaceRoot.js');
const defaultOutputRoot = resolvePortableSelfTestSurfaceRoot(
  '/mnt/e/MPRR/review-capture-self-test-surface/successor-shadow-dashboard-synchronized-review-surface'
);

function getUsage() {
  return [
    'Usage: node scripts/runReviewCaptureSuccessorShadowDashboardSynchronizedReviewSurface.js [--profile-path <path>] [--artifact-root <path>] [--packet-timestamp <timestamp>] [--output-dir <path>] [--json] [--help]',
    '',
    'Retain the sealed-only synchronized review surface for successor shadow dashboard navigation.'
  ].join('\n');
}

function parseArgs(argv) {
  const parsed = {
    helpRequested: false,
    json: false,
    profilePath: defaultSuccessorShadowDashboardSynchronizedReviewProfilePath,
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
    `successor-shadow-dashboard-synchronized-review-${timestampForPath()}`
  );
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, ''));
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toHtmlRelative(baseDirectory, targetPath) {
  return path.relative(baseDirectory, targetPath).split(path.sep).join('/');
}

function assertReceipt(receipt, requirement, label) {
  if (receipt.authoritativeOutcome !== 'authoritative') {
    throw new Error(`${label} requires authoritative outcome.`);
  }
  if (!Array.isArray(receipt.governingRequirements) || !receipt.governingRequirements.includes(requirement)) {
    throw new Error(`${label} requires governing requirement ${requirement}.`);
  }
}

function buildSynchronizedPoints(profile, surfaceDirectory, shellReceipt, shellState, timepointResolution) {
  const runtimeManifestPath = timepointResolution.canonicalDataset.runtimeManifestPath;
  const runtimeManifest = readJson(runtimeManifestPath);
  const shadowDirectory = timepointResolution.canonicalDataset.shadowDirectory;
  const packetDerivedImagesDirectory = path.join(
    surfaceDirectory,
    profile.outputContract.packetDerivedImagesDirectoryName
  );
  fs.mkdirSync(packetDerivedImagesDirectory, { recursive: true });

  const points = [];
  for (const segment of runtimeManifest.segments) {
    const shortArtifactPath = path.join(shadowDirectory, segment.shortArtifactRelativePath);
    const longArtifactPath = path.join(shadowDirectory, segment.longArtifactRelativePath);
    const shortArtifact = readJson(shortArtifactPath);
    const longArtifact = readJson(longArtifactPath);
    const frameStarts = shortArtifact.packets.filter((packet) => packet.packetKind === 'frame-start');

    for (const frameStart of frameStarts) {
      const longPacket = longArtifact.packets.find(
        (packet) => packet.packetKind === 'frame-payload' && packet.frameId === frameStart.frameId
      );
      if (!longPacket) {
        throw new Error(
          `Synchronized review surface could not resolve long packet for frame ${frameStart.frameId}.`
        );
      }

      const pointId = `${segment.segmentId}-${frameStart.frameId}`;
      const packetDerivedImagePath = path.join(packetDerivedImagesDirectory, `${pointId}.png`);
      fs.writeFileSync(packetDerivedImagePath, Buffer.from(longPacket.payloadBytesBase64, 'base64'));

      points.push({
        pointId,
        segmentId: segment.segmentId,
        segmentOrdinal: segment.segmentOrdinal,
        frameId: frameStart.frameId,
        frameOrdinal: frameStart.frameOrdinal,
        benchmarkPacketTimestamp: frameStart.packetTimestamp,
        selectedPacketTimestamp: longPacket.packetTimestamp,
        metricValue:
          frameStart.payload?.metrics?.[profile.synchronizedSurface.graphMetricField] ?? null,
        samplingStatus: frameStart.payload?.samplingStatus ?? null,
        metrics: frameStart.payload?.metrics ?? null,
        packetDerivedImagePath,
        screenshotFallbackPath: path.join(shadowDirectory, segment.screenshotFallbackRelativePath),
        screenshotFallbackPacketTimestamp: segment.screenshotFallbackPacketTimestamp,
        sameSegment: true,
        samePacketTimestamp: longPacket.packetTimestamp === segment.screenshotFallbackPacketTimestamp
      });
    }
  }

  if (points.length === 0) {
    throw new Error('Synchronized review surface requires at least one synchronized timepoint.');
  }

  const selectedPoint =
    points.find((point) => point.selectedPacketTimestamp === shellState.datasetSummary.selectedPacketTimestamp)
    ?? points[0];

  return {
    points,
    selectedPointId: selectedPoint.pointId,
    graphMetricField: profile.synchronizedSurface.graphMetricField,
    artifactRoot: shellReceipt.artifactRoot,
    authorityPresentation: shellReceipt.authorityPresentation
  };
}

function buildSurfaceContract(profile, shellReceipt, shellState, timepointResolution, surfaceStatePath) {
  return {
    schemaVersion: expectedSurfaceContractSchema,
    surfaceBoundary: {
      hostPlatform: profile.dashboardBoundary.hostPlatform,
      consumerMode: profile.dashboardBoundary.consumerMode,
      reviewMode: profile.dashboardBoundary.reviewMode,
      surfaceMode: profile.synchronizedSurface.surfaceMode,
      mutatesRetainedAttemptArtifactsInPlace:
        profile.dashboardBoundary.mutatesRetainedAttemptArtifactsInPlace
    },
    sourceArtifacts: {
      shellReceiptPath: path.join(
        path.dirname(shellReceipt.retainedProfilePath),
        'successor-shadow-dashboard-windows-shell-receipt.json'
      ),
      shellStatePath: path.join(
        path.dirname(shellReceipt.retainedProfilePath),
        'successor-shadow-dashboard-shell-state.json'
      ),
      timepointResolutionPath: shellReceipt.sourceArtifacts.timepointResolutionPath,
      synchronizedReviewStatePath: surfaceStatePath
    },
    authorityPresentation: shellState.authorityPresentation,
    artifactRoot: shellReceipt.artifactRoot,
    synchronizedSurface: {
      graphMetricField: profile.synchronizedSurface.graphMetricField,
      graphSelectionMode: profile.synchronizedSurface.graphSelectionMode,
      timestampNavigationMode: profile.synchronizedSurface.timestampNavigationMode,
      requireSameSegmentContext: profile.synchronizedSurface.requireSameSegmentContext
    }
  };
}

function renderSurfaceHtml(outputDirectory, shellState, synchronizedState, timestampNavigationMode) {
  const pointsJson = JSON.stringify(
    synchronizedState.points.map((point) => ({
      ...point,
      packetDerivedImagePath: toHtmlRelative(outputDirectory, point.packetDerivedImagePath),
      screenshotFallbackPath: toHtmlRelative(outputDirectory, point.screenshotFallbackPath)
    }))
  );
  const initialPointId = synchronizedState.selectedPointId;
  const verticalSliderScrubMode =
    timestampNavigationMode === 'vertical-slider-scrubs-timepoint';
  const pointsButtons = synchronizedState.points
    .map(
      (point) =>
        `<button class="timeline-button" data-point-id="${escapeHtml(point.pointId)}">${escapeHtml(point.selectedPacketTimestamp)}</button>`
    )
    .join('');
  const navigationInstruction = verticalSliderScrubMode
    ? 'Drag the vertical slider to scrub the benchmark timeline. The lower frame snaps to the nearest preceding frame-start.'
    : 'Click a point or a timestamp button. Both update the same selected sealed timepoint.';
  const scrubSliderMarkup = verticalSliderScrubMode
    ? `<div class="scrub-slider-row">
            <label class="scrub-slider-label" for="scrub-slider">Scrub</label>
            <input id="scrub-slider" class="scrub-slider" type="range" min="0" max="0" step="any" value="0" aria-label="Scrub benchmark timeline to the nearest preceding frame-start">
          </div>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(shellState.shellTitle)} · Synchronized Review</title>
  <style>
    :root {
      --bg: #f4efe6;
      --panel: rgba(255, 252, 247, 0.95);
      --ink: #1f1c18;
      --muted: #6b5f53;
      --accent: #0f766e;
      --accent-soft: rgba(15, 118, 110, 0.18);
      --warm: #9a3412;
      --line: rgba(61, 41, 20, 0.12);
      --shadow: 0 24px 60px rgba(61, 41, 20, 0.14);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(circle at top right, rgba(15, 118, 110, 0.16), transparent 30%),
        radial-gradient(circle at bottom left, rgba(217, 119, 6, 0.12), transparent 28%),
        linear-gradient(165deg, #faf6ef 0%, #ede1cd 100%);
      color: var(--ink);
      font-family: "Trebuchet MS", "Segoe UI", sans-serif;
    }
    .page {
      width: min(1280px, calc(100vw - 32px));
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
    .hero { padding: 28px; }
    .eyebrow {
      text-transform: uppercase;
      letter-spacing: 0.14em;
      color: var(--muted);
      font-size: 12px;
      margin-bottom: 10px;
    }
    .headline {
      margin: 0;
      font-family: Georgia, "Times New Roman", serif;
      font-size: clamp(30px, 4vw, 50px);
      line-height: 1;
    }
    .hero-copy {
      margin: 12px 0 0;
      max-width: 72ch;
      color: var(--muted);
      line-height: 1.5;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 16px;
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
      grid-template-columns: 1.25fr 1fr;
    }
    .panel { padding: 22px; }
    h2 {
      margin: 0 0 14px;
      font-size: 20px;
      font-family: Georgia, "Times New Roman", serif;
    }
    .muted { color: var(--muted); }
    .authority-list {
      margin: 0;
      padding-left: 18px;
    }
    .graph-wrap {
      display: grid;
      gap: 14px;
    }
    .chart-box {
      border: 1px solid var(--line);
      border-radius: 18px;
      background: rgba(255,255,255,0.66);
      padding: 14px;
      flex: 1 1 auto;
      min-width: 0;
    }
    .chart-row {
      display: flex;
      gap: 14px;
      align-items: stretch;
    }
    .scrub-slider-row {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      flex: 0 0 auto;
    }
    .scrub-slider {
      writing-mode: vertical-lr;
      direction: rtl;
      width: 24px;
      min-height: 200px;
      flex: 1 1 auto;
      cursor: pointer;
    }
    .scrub-slider-label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
    }
    .timeline {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .timeline-button {
      padding: 10px 12px;
      border-radius: 14px;
      border: 1px solid var(--line);
      background: rgba(255,255,255,0.78);
      cursor: pointer;
      color: var(--ink);
      font-weight: 700;
    }
    .timeline-button.is-selected {
      background: rgba(15,118,110,0.14);
      border-color: rgba(15,118,110,0.32);
      color: var(--accent);
    }
    .details {
      display: grid;
      gap: 18px;
    }
    .stack {
      display: grid;
      gap: 12px;
    }
    .image-pair {
      display: grid;
      gap: 14px;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    }
    .image-card img {
      width: 100%;
      border-radius: 18px;
      border: 1px solid var(--line);
      background: #fff;
      padding: 12px;
    }
    .label {
      display: block;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--muted);
      margin-bottom: 8px;
    }
    .kv {
      display: grid;
      gap: 10px;
    }
    .kv-line {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--line);
    }
    .mono {
      font-family: "Consolas", "Courier New", monospace;
      word-break: break-all;
    }
    .metrics {
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
    }
    .metric {
      padding: 12px;
      border-radius: 16px;
      border: 1px solid var(--line);
      background: rgba(255,255,255,0.7);
    }
    .metric-key {
      color: var(--muted);
      font-size: 12px;
      margin-bottom: 6px;
      display: block;
    }
    .metric-value {
      font-weight: 700;
    }
    .footnote {
      color: var(--muted);
      font-size: 13px;
    }
    @media (max-width: 960px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  </style>
</head>
<body>
  <main class="page">
    <section class="hero">
      <div class="eyebrow">Synchronized Sealed Review</div>
      <h1 class="headline">${escapeHtml(shellState.shellTitle)}</h1>
      <p class="hero-copy">
        One operator action now selects one coherent sealed timepoint. Benchmark graph navigation and packet timestamp navigation both drive the same packet-derived image, screenshot fallback cross-check, and retained segment context.
      </p>
      <div class="badges">
        <span class="badge">Authority Floor: ${escapeHtml(shellState.authorityPresentation.authoritativeAttemptClassification)}</span>
        <span class="badge">Review Mode: ${escapeHtml(shellState.readOnlyBoundary.reviewMode)}</span>
        <span class="badge">Surface: synchronized sealed review</span>
      </div>
    </section>

    <section class="grid">
      <article class="panel graph-wrap">
        <div>
          <h2>Benchmark Graph</h2>
          <p class="muted">${navigationInstruction}</p>
        </div>
        <div class="chart-row">
          ${scrubSliderMarkup}
          <div class="chart-box">
            <svg id="graph" viewBox="0 0 760 280" role="img" aria-label="Benchmark graph"></svg>
          </div>
        </div>
        <div class="timeline" id="timeline">${pointsButtons}</div>
        <p class="footnote">The graph uses ${escapeHtml(synchronizedState.graphMetricField)} as the navigation series. Other retained metrics stay synchronized in the details panel.</p>
      </article>

      <article class="panel">
        <h2>Authority Floor</h2>
        <p class="muted">The current governed capture floor remains explicit and successor shadow evidence stays advisory in this surface.</p>
        <ul class="authority-list">
          ${shellState.authorityPresentation.requiredAuthoritativeSurfaces.map((surface) => `<li>${escapeHtml(surface)}</li>`).join('')}
        </ul>
      </article>
    </section>

    <section class="panel details">
      <div class="stack">
        <h2>Selected Timepoint</h2>
        <div class="kv">
          <div class="kv-line"><span>Segment</span><span class="mono" id="selected-segment"></span></div>
          <div class="kv-line"><span>Packet Timestamp</span><span class="mono" id="selected-packet-timestamp"></span></div>
          <div class="kv-line"><span>Benchmark Timestamp</span><span class="mono" id="selected-benchmark-timestamp"></span></div>
          <div class="kv-line"><span>Screenshot Fallback Timestamp</span><span class="mono" id="selected-screenshot-timestamp"></span></div>
        </div>
      </div>

      <div class="image-pair">
        <div class="image-card">
          <span class="label">Packet-Derived Image</span>
          <img id="packet-image" alt="Packet-derived image preview">
        </div>
        <div class="image-card">
          <span class="label">Screenshot Fallback</span>
          <img id="screenshot-image" alt="Screenshot fallback preview">
        </div>
      </div>

      <div class="stack">
        <h2>Benchmark Metrics</h2>
        <div class="metrics" id="metrics"></div>
      </div>
    </section>
  </main>

  <script>
    const points = ${pointsJson};
    const selectedPointId = ${JSON.stringify(initialPointId)};
    const graphMetricField = ${JSON.stringify(synchronizedState.graphMetricField)};

    const graph = document.getElementById('graph');
    const timeline = document.getElementById('timeline');
    const packetImage = document.getElementById('packet-image');
    const screenshotImage = document.getElementById('screenshot-image');
    const selectedSegment = document.getElementById('selected-segment');
    const selectedPacketTimestamp = document.getElementById('selected-packet-timestamp');
    const selectedBenchmarkTimestamp = document.getElementById('selected-benchmark-timestamp');
    const selectedScreenshotTimestamp = document.getElementById('selected-screenshot-timestamp');
    const metrics = document.getElementById('metrics');
    const scrubSlider = document.getElementById('scrub-slider');

    let activePointId = selectedPointId;

    const benchmarkBaseMs = Math.min(
      ...points.map((point) => Date.parse(point.benchmarkPacketTimestamp))
    );
    function pointCentiseconds(point) {
      const ms = Date.parse(point.benchmarkPacketTimestamp);
      return Number.isNaN(ms) ? 0 : Math.round((ms - benchmarkBaseMs) / 10);
    }
    const scrubOrder = points
      .map((point, index) => ({ index, centiseconds: pointCentiseconds(point) }))
      .sort((a, b) => a.centiseconds - b.centiseconds);
    function nearestPrecedingPointId(targetCentiseconds) {
      let chosen = scrubOrder[0];
      for (const entry of scrubOrder) {
        if (entry.centiseconds <= targetCentiseconds) {
          chosen = entry;
        } else {
          break;
        }
      }
      return points[chosen.index].pointId;
    }

    function metricValue(point) {
      const value = point.metrics?.[graphMetricField];
      return typeof value === 'number' ? value : 0;
    }

    function drawGraph(selectedId) {
      const width = 760;
      const height = 280;
      const padding = 34;
      const values = points.map(metricValue);
      const maxValue = Math.max(...values, 1);
      const stepX = points.length > 1 ? (width - padding * 2) / (points.length - 1) : 0;

      const linePath = points.map((point, index) => {
        const x = padding + stepX * index;
        const y = height - padding - (metricValue(point) / maxValue) * (height - padding * 2);
        return (index === 0 ? 'M' : 'L') + ' ' + x + ' ' + y;
      }).join(' ');

      const circles = points.map((point, index) => {
        const x = padding + stepX * index;
        const y = height - padding - (metricValue(point) / maxValue) * (height - padding * 2);
        const active = point.pointId === selectedId;
        return '<g class="point" data-point-id="' + point.pointId + '">'
          + '<circle cx="' + x + '" cy="' + y + '" r="' + (active ? 8 : 6)
          + '" fill="' + (active ? '#0f766e' : '#9a3412')
          + '" stroke="#fff7ed" stroke-width="3"></circle>'
          + '<text x="' + x + '" y="' + (height - 10)
          + '" text-anchor="middle" font-size="11" fill="#6b5f53">' + (index + 1)
          + '</text></g>';
      }).join('');

      graph.innerHTML = [
        '<rect x="0" y="0" width="' + width + '" height="' + height + '" fill="transparent"></rect>',
        '<line x1="' + padding + '" y1="' + (height - padding) + '" x2="' + (width - padding) + '" y2="' + (height - padding) + '" stroke="rgba(31,28,24,0.18)" stroke-width="2"></line>',
        '<line x1="' + padding + '" y1="' + padding + '" x2="' + padding + '" y2="' + (height - padding) + '" stroke="rgba(31,28,24,0.18)" stroke-width="2"></line>',
        '<path d="' + linePath + '" fill="none" stroke="#0f766e" stroke-width="4" stroke-linecap="round"></path>',
        circles
      ].join('');

      graph.querySelectorAll('.point').forEach((node) => {
        node.addEventListener('click', () => selectPoint(node.dataset.pointId));
      });
    }

    function renderMetrics(point) {
      metrics.innerHTML = Object.entries(point.metrics ?? {}).map(([key, value]) =>
        '<div class="metric">'
        + '<span class="metric-key">' + key + '</span>'
        + '<span class="metric-value">' + value + '</span>'
        + '</div>'
      ).join('');
    }

    function selectPoint(pointId) {
      const point = points.find((candidate) => candidate.pointId === pointId) ?? points[0];
      selectedSegment.textContent = point.segmentId;
      selectedPacketTimestamp.textContent = point.selectedPacketTimestamp;
      selectedBenchmarkTimestamp.textContent = point.benchmarkPacketTimestamp;
      selectedScreenshotTimestamp.textContent = point.screenshotFallbackPacketTimestamp;
      packetImage.src = point.packetDerivedImagePath;
      screenshotImage.src = point.screenshotFallbackPath;
      renderMetrics(point);
      timeline.querySelectorAll('.timeline-button').forEach((button) => {
        button.classList.toggle('is-selected', button.dataset.pointId === point.pointId);
      });
      drawGraph(point.pointId);
      activePointId = point.pointId;
      if (scrubSlider) {
        scrubSlider.value = String(pointCentiseconds(point));
      }
    }

    timeline.querySelectorAll('.timeline-button').forEach((button) => {
      button.addEventListener('click', () => selectPoint(button.dataset.pointId));
    });

    if (scrubSlider && scrubOrder.length > 0) {
      scrubSlider.min = String(scrubOrder[0].centiseconds);
      scrubSlider.max = String(scrubOrder[scrubOrder.length - 1].centiseconds);
      scrubSlider.addEventListener('input', () => {
        selectPoint(nearestPrecedingPointId(parseFloat(scrubSlider.value)));
      });
      document.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
          return;
        }
        const activeCentiseconds = pointCentiseconds(
          points.find((candidate) => candidate.pointId === activePointId) ?? points[0]
        );
        let position = scrubOrder.findIndex((entry) => entry.centiseconds === activeCentiseconds);
        if (position < 0) {
          position = 0;
        }
        position += event.key === 'ArrowUp' ? 1 : -1;
        position = Math.max(0, Math.min(scrubOrder.length - 1, position));
        selectPoint(points[scrubOrder[position].index].pointId);
        event.preventDefault();
      });
    }

    selectPoint(selectedPointId);
  </script>
</body>
</html>
`;
}

function runSuccessorShadowDashboardSynchronizedReviewSurface(parsed) {
  const profile = loadSuccessorShadowDashboardSynchronizedReviewProfile(parsed.profilePath);
  const outputDirectory = resolveOutputDirectory(parsed);
  fs.mkdirSync(outputDirectory, { recursive: true });

  const shellOutputDirectory = path.join(
    outputDirectory,
    profile.outputContract.windowsShellDirectoryName
  );
  const shellReceipt = runSuccessorShadowDashboardWindowsShell({
    artifactRoot: parsed.artifactRoot,
    packetTimestamp: parsed.packetTimestamp,
    outputDir: shellOutputDirectory
  });
  assertReceipt(
    shellReceipt,
    profile.sourceRequirements.requiredShellRequirement,
    'Synchronized review surface'
  );

  const shellStatePath = path.join(
    shellOutputDirectory,
    'successor-shadow-dashboard-shell-state.json'
  );
  const shellState = readJson(shellStatePath);
  const timepointResolution = readJson(shellReceipt.sourceArtifacts.timepointResolutionPath);
  const synchronizedState = buildSynchronizedPoints(
    profile,
    outputDirectory,
    shellReceipt,
    shellState,
    timepointResolution
  );
  const surfaceStatePath = path.join(outputDirectory, profile.outputContract.surfaceStateFileName);
  const surfaceContractPath = path.join(
    outputDirectory,
    profile.outputContract.surfaceContractFileName
  );
  const surfaceHtmlPath = path.join(outputDirectory, profile.outputContract.surfaceHtmlFileName);
  const retainedProfilePath = path.join(
    outputDirectory,
    profile.outputContract.retainedProfileFileName
  );

  const surfaceState = {
    schemaVersion: expectedSurfaceStateSchema,
    shellTitle: shellState.shellTitle,
    artifactRoot: shellReceipt.artifactRoot,
    authorityPresentation: shellState.authorityPresentation,
    graphMetricField: synchronizedState.graphMetricField,
    selectedPointId: synchronizedState.selectedPointId,
    points: synchronizedState.points
  };
  const surfaceContract = buildSurfaceContract(
    profile,
    shellReceipt,
    shellState,
    timepointResolution,
    surfaceStatePath
  );

  writeJson(surfaceStatePath, surfaceState);
  writeJson(surfaceContractPath, surfaceContract);
  writeJson(retainedProfilePath, profile);
  fs.writeFileSync(
    surfaceHtmlPath,
    renderSurfaceHtml(
      outputDirectory,
      shellState,
      synchronizedState,
      profile.synchronizedSurface.timestampNavigationMode
    ),
    'utf8'
  );

  const receipt = {
    schemaVersion: expectedReceiptSchema,
    generatedAtUtc: new Date().toISOString(),
    authoritativeOutcome: 'authoritative',
    outputDirectory,
    governingRequirements: ['MPRR-REQ-175'],
    governingAdrs: profile.sourceRequirements.requiredAdrs,
    retainedProfilePath,
    surfaceArtifacts: {
      surfaceContractPath,
      surfaceStatePath,
      surfaceHtmlPath
    },
    sourceArtifacts: {
      shellReceiptPath: surfaceContract.sourceArtifacts.shellReceiptPath,
      shellStatePath: surfaceContract.sourceArtifacts.shellStatePath,
      timepointResolutionPath: surfaceContract.sourceArtifacts.timepointResolutionPath
    },
    artifactRoot: shellReceipt.artifactRoot,
    synchronizedSurface: {
      graphMetricField: synchronizedState.graphMetricField,
      selectedPointId: synchronizedState.selectedPointId,
      synchronizedPointCount: synchronizedState.points.length,
      selectedPacketTimestamp:
        synchronizedState.points.find((point) => point.pointId === synchronizedState.selectedPointId)
          ?.selectedPacketTimestamp ?? null,
      selectedSegmentId:
        synchronizedState.points.find((point) => point.pointId === synchronizedState.selectedPointId)
          ?.segmentId ?? null
    },
    authorityPresentation: shellState.authorityPresentation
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

    const receipt = runSuccessorShadowDashboardSynchronizedReviewSurface(parsed);
    if (parsed.json) {
      process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
    } else {
      process.stdout.write(
        `Retained successor shadow dashboard synchronized review surface at ${receipt.outputDirectory}\n`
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
  expectedSurfaceContractSchema,
  expectedSurfaceStateSchema,
  parseArgs,
  runSuccessorShadowDashboardSynchronizedReviewSurface
};
