#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

function readJsonIfExists(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return null;
  }

  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function parseCompleteJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function parseLeadingJsonObject(text) {
  const trimmed = String(text ?? '').trimStart();
  if (!trimmed.startsWith('{')) {
    return null;
  }

  let depth = 0;
  let inString = false;
  let escaping = false;

  for (let index = 0; index < trimmed.length; index += 1) {
    const current = trimmed[index];
    if (escaping) {
      escaping = false;
      continue;
    }

    if (inString) {
      if (current === '\\') {
        escaping = true;
      } else if (current === '"') {
        inString = false;
      }
      continue;
    }

    if (current === '"') {
      inString = true;
      continue;
    }

    if (current === '{') {
      depth += 1;
      continue;
    }

    if (current === '}') {
      depth -= 1;
      if (depth === 0) {
        return parseCompleteJson(trimmed.slice(0, index + 1));
      }
    }
  }

  return null;
}

function parseEngineSummaryWithSource(stdoutLogPath) {
  if (!stdoutLogPath || !fs.existsSync(stdoutLogPath)) {
    return { summary: null, source: null };
  }

  const stdout = fs.readFileSync(stdoutLogPath, 'utf8').trim();
  if (!stdout) {
    return { summary: null, source: null };
  }

  const parsed = parseCompleteJson(stdout);
  if (parsed) {
    return { summary: parsed, source: 'stdout-log' };
  }

  const leadingObject = parseLeadingJsonObject(stdout);
  if (leadingObject) {
    return { summary: leadingObject, source: 'stdout-log-leading-object' };
  }

  return { summary: null, source: null };
}

function firstNonNull(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null) {
      return value;
    }
  }
  return null;
}

function buildEngineSummaryArtifacts({
  manifestPath,
  attemptSummaryPath,
  expectedVideoPath
}) {
  const attemptSummary = readJsonIfExists(attemptSummaryPath);
  const resolvedManifestPath = firstNonNull(manifestPath, null);
  const manifest = readJsonIfExists(resolvedManifestPath);
  if (!attemptSummary && !manifest) {
    return null;
  }

  const frames = Array.isArray(manifest?.frames) ? manifest.frames : [];
  const firstFrame = frames[0] ?? null;
  const lastFrame = frames.length > 0 ? frames[frames.length - 1] : null;
  const diagnostics = manifest?.frameLedgerDiagnostics ?? {};
  const bufferTelemetry = firstNonNull(
    attemptSummary?.bufferTelemetry,
    manifest?.bufferTelemetry
  );
  const outputDirectory = resolvedManifestPath ? path.dirname(resolvedManifestPath) : null;

  return {
    outputDirectory,
    manifestPath: resolvedManifestPath,
    attemptSummaryPath: firstNonNull(attemptSummaryPath, null),
    frameLedgerPath: null,
    tailIndexPath: null,
    setupProfilePath: firstNonNull(
      attemptSummary?.setupProfile?.path,
      manifest?.setupProfile?.path
    ),
    frameCount: firstNonNull(
      attemptSummary?.frameCount,
      Array.isArray(manifest?.frames) ? manifest.frames.length : null
    ),
    firstFramePath: firstNonNull(firstFrame?.imagePath, null),
    lastRelativeMilliseconds: firstNonNull(lastFrame?.relativeMilliseconds, null),
    stagingMode: firstNonNull(bufferTelemetry?.stagingMode, null),
    authorityStatus: firstNonNull(
      attemptSummary?.authorityStatus,
      diagnostics?.authorityStatus
    ),
    authoritativeFrameCount: firstNonNull(diagnostics?.authoritativeFrameCount, null),
    nonAuthoritativeFrameCount: firstNonNull(diagnostics?.nonAuthoritativeFrameCount, null),
    diagnosticOnlyFrameCount: firstNonNull(diagnostics?.diagnosticOnlyFrameCount, null),
    firstNonAuthoritativeFrameIndex: firstNonNull(
      diagnostics?.firstNonAuthoritativeFrameIndex,
      null
    ),
    firstDiagnosticOnlyFrameIndex: firstNonNull(
      diagnostics?.firstDiagnosticOnlyFrameIndex,
      null
    ),
    videoPath: firstNonNull(
      expectedVideoPath && fs.existsSync(expectedVideoPath) ? expectedVideoPath : null,
      expectedVideoPath
    ),
    captureMode: firstNonNull(attemptSummary?.captureMode, manifest?.captureMode),
    bufferTelemetry
  };
}

function buildEngineSummary(options) {
  const parsed = parseEngineSummaryWithSource(options.stdoutLogPath);
  const manifestPath = firstNonNull(parsed.summary?.manifestPath, options.manifestPath);
  const attemptSummaryPath = firstNonNull(
    parsed.summary?.attemptSummaryPath,
    options.attemptSummaryPath
  );
  const artifactSummary = buildEngineSummaryArtifacts({
    manifestPath,
    attemptSummaryPath,
    expectedVideoPath: options.expectedVideoPath
  });

  if (!parsed.summary && !artifactSummary) {
    return {
      engineSummary: null,
      engineSummarySource: null
    };
  }

  if (!parsed.summary) {
    return {
      engineSummary: artifactSummary,
      engineSummarySource: artifactSummary ? 'retained-artifacts' : null
    };
  }

  return {
    engineSummary: {
      ...artifactSummary,
      ...parsed.summary,
      manifestPath: firstNonNull(parsed.summary?.manifestPath, artifactSummary?.manifestPath),
      attemptSummaryPath: firstNonNull(
        parsed.summary?.attemptSummaryPath,
        artifactSummary?.attemptSummaryPath
      ),
      setupProfilePath: firstNonNull(
        parsed.summary?.setupProfilePath,
        artifactSummary?.setupProfilePath
      ),
      frameCount: firstNonNull(parsed.summary?.frameCount, artifactSummary?.frameCount),
      firstFramePath: firstNonNull(parsed.summary?.firstFramePath, artifactSummary?.firstFramePath),
      lastRelativeMilliseconds: firstNonNull(
        parsed.summary?.lastRelativeMilliseconds,
        artifactSummary?.lastRelativeMilliseconds
      ),
      stagingMode: firstNonNull(parsed.summary?.stagingMode, artifactSummary?.stagingMode),
      authorityStatus: firstNonNull(parsed.summary?.authorityStatus, artifactSummary?.authorityStatus),
      authoritativeFrameCount: firstNonNull(
        parsed.summary?.authoritativeFrameCount,
        artifactSummary?.authoritativeFrameCount
      ),
      nonAuthoritativeFrameCount: firstNonNull(
        parsed.summary?.nonAuthoritativeFrameCount,
        artifactSummary?.nonAuthoritativeFrameCount
      ),
      diagnosticOnlyFrameCount: firstNonNull(
        parsed.summary?.diagnosticOnlyFrameCount,
        artifactSummary?.diagnosticOnlyFrameCount
      ),
      firstNonAuthoritativeFrameIndex: firstNonNull(
        parsed.summary?.firstNonAuthoritativeFrameIndex,
        artifactSummary?.firstNonAuthoritativeFrameIndex
      ),
      firstDiagnosticOnlyFrameIndex: firstNonNull(
        parsed.summary?.firstDiagnosticOnlyFrameIndex,
        artifactSummary?.firstDiagnosticOnlyFrameIndex
      ),
      videoPath: firstNonNull(parsed.summary?.videoPath, artifactSummary?.videoPath),
      captureMode: firstNonNull(parsed.summary?.captureMode, artifactSummary?.captureMode),
      bufferTelemetry: firstNonNull(parsed.summary?.bufferTelemetry, artifactSummary?.bufferTelemetry)
    },
    engineSummarySource: parsed.source
  };
}

function parseEngineSummary(stdoutLogPath) {
  return parseEngineSummaryWithSource(stdoutLogPath).summary;
}

module.exports = {
  buildEngineSummary,
  parseEngineSummary,
  parseEngineSummaryWithSource
};
