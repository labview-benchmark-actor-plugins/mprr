#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { expandPortableRootPlaceholder } = require('./expandPortableRootPlaceholder.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultViHistorySuiteFixtureProfilePath = path.join(
  repoRoot,
  'fixtures',
  'vi-history-suite.fixture-profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Fixture profile requires ${label} to be one non-empty string.`);
  }

  return value.trim();
}

function requireAbsoluteLinuxPath(value, label) {
  const resolved = path.resolve(
    requireNonEmptyString(expandPortableRootPlaceholder(value, label), label)
  );
  if (!path.isAbsolute(resolved)) {
    throw new Error(`Fixture profile requires ${label} to be one absolute path.`);
  }

  return resolved;
}

function resolveWindowsArtifactRoot(value, label) {
  // A placeholder whose Windows-side root cannot be derived stays null; see requireWindowsArtifactRoot.
  const expanded = expandPortableRootPlaceholder(requireNonEmptyString(value, label), label);
  return expanded === null ? null : requireNonEmptyString(expanded, label);
}

function requireWindowsArtifactRoot(profile) {
  const windowsArtifactRoot = profile?.artifactRoots?.windowsArtifactRoot;
  if (typeof windowsArtifactRoot !== 'string' || windowsArtifactRoot.trim().length === 0) {
    throw new Error(
      'Fixture profile requires artifactRoots.windowsArtifactRoot to be one non-empty string. ' +
        'Set MPRR_VHS_WINDOWS_ROOT, or set MPRR_VHS_ROOT to a /mnt/<drive>/... path.'
    );
  }

  return windowsArtifactRoot;
}

function requireHttpsUrl(value, label) {
  const candidate = requireNonEmptyString(value, label);
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch (error) {
    throw new Error(`Fixture profile requires ${label} to be one valid https URL.`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Fixture profile requires ${label} to use https.`);
  }

  return parsed.toString();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(`Fixture profile requires ${label} to be one boolean value.`);
  }

  return value;
}

function requirePositiveInteger(value, label) {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Fixture profile requires ${label} to be one integer >= 1.`);
  }

  return value;
}

function normalizeFixtureProfile(payload, profilePath) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Fixture profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-fixture-profile-v1') {
    throw new Error(
      `Fixture profile requires schemaVersion mprr-fixture-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const artifactRoots = payload.artifactRoots ?? {};
  const governedPackageSources = payload.governedPackageSources ?? {};
  const replay = payload.replay ?? {};
  const monitorPolicy = payload.monitorPolicy ?? {};
  const lowerLayerSelfTestGate = payload.lowerLayerSelfTestGate ?? {};

  return {
    profilePath,
    schemaVersion: payload.schemaVersion,
    fixtureId: requireNonEmptyString(payload.fixtureId, 'fixtureId'),
    fixtureRepoSlug: requireNonEmptyString(payload.fixtureRepoSlug, 'fixtureRepoSlug'),
    fixtureRepoUrl: requireNonEmptyString(payload.fixtureRepoUrl, 'fixtureRepoUrl'),
    artifactRoots: {
      linuxArtifactRoot: requireAbsoluteLinuxPath(
        artifactRoots.linuxArtifactRoot,
        'artifactRoots.linuxArtifactRoot'
      ),
      windowsArtifactRoot: resolveWindowsArtifactRoot(
        artifactRoots.windowsArtifactRoot,
        'artifactRoots.windowsArtifactRoot'
      ),
      vmReviewCaptureRoot: requireAbsoluteLinuxPath(
        artifactRoots.vmReviewCaptureRoot,
        'artifactRoots.vmReviewCaptureRoot'
      ),
      vmAttemptReviewCaptureRoot: requireAbsoluteLinuxPath(
        artifactRoots.vmAttemptReviewCaptureRoot,
        'artifactRoots.vmAttemptReviewCaptureRoot'
      ),
      vmGuestKickoffAttemptRoot: requireAbsoluteLinuxPath(
        artifactRoots.vmGuestKickoffAttemptRoot,
        'artifactRoots.vmGuestKickoffAttemptRoot'
      ),
      vmGuestPreparationAttemptRoot: requireAbsoluteLinuxPath(
        artifactRoots.vmGuestPreparationAttemptRoot,
        'artifactRoots.vmGuestPreparationAttemptRoot'
      ),
      vmGuestReadyReceiptRoot: requireAbsoluteLinuxPath(
        artifactRoots.vmGuestReadyReceiptRoot,
        'artifactRoots.vmGuestReadyReceiptRoot'
      ),
      reviewCaptureStopwatchSurfaceRoot: requireAbsoluteLinuxPath(
        artifactRoots.reviewCaptureStopwatchSurfaceRoot,
        'artifactRoots.reviewCaptureStopwatchSurfaceRoot'
      ),
      reviewCaptureCalibrationSurfaceRoot: requireAbsoluteLinuxPath(
        artifactRoots.reviewCaptureCalibrationSurfaceRoot,
        'artifactRoots.reviewCaptureCalibrationSurfaceRoot'
      ),
      reviewCaptureBenchmarkRoot: requireAbsoluteLinuxPath(
        artifactRoots.reviewCaptureBenchmarkRoot,
        'artifactRoots.reviewCaptureBenchmarkRoot'
      ),
      dockerDiagnosticsRoot: requireAbsoluteLinuxPath(
        artifactRoots.dockerDiagnosticsRoot,
        'artifactRoots.dockerDiagnosticsRoot'
      ),
      vmAutoinstallSeedRoot: requireAbsoluteLinuxPath(
        artifactRoots.vmAutoinstallSeedRoot,
        'artifactRoots.vmAutoinstallSeedRoot'
      )
    },
    governedPackageSources: {
      viHistorySuiteMarketplaceItemName: requireNonEmptyString(
        governedPackageSources.viHistorySuiteMarketplaceItemName,
        'governedPackageSources.viHistorySuiteMarketplaceItemName'
      ),
      viHistorySuiteMarketplaceUrl: requireHttpsUrl(
        governedPackageSources.viHistorySuiteMarketplaceUrl,
        'governedPackageSources.viHistorySuiteMarketplaceUrl'
      )
    },
    replay: {
      syntheticProofRoot: requireAbsoluteLinuxPath(
        replay.syntheticProofRoot,
        'replay.syntheticProofRoot'
      ),
      hostGovernedControllerRoot: requireAbsoluteLinuxPath(
        replay.hostGovernedControllerRoot,
        'replay.hostGovernedControllerRoot'
      ),
      virtualBoxSharedFolderBridgeRoot: requireAbsoluteLinuxPath(
        replay.virtualBoxSharedFolderBridgeRoot,
        'replay.virtualBoxSharedFolderBridgeRoot'
      ),
      virtualBoxGuestReplayRoot: requireAbsoluteLinuxPath(
        replay.virtualBoxGuestReplayRoot,
        'replay.virtualBoxGuestReplayRoot'
      ),
      windowsHostReplayPlanRoot: requireAbsoluteLinuxPath(
        replay.windowsHostReplayPlanRoot,
        'replay.windowsHostReplayPlanRoot'
      ),
      windowsHostReplayRunRoot: requireAbsoluteLinuxPath(
        replay.windowsHostReplayRunRoot,
        'replay.windowsHostReplayRunRoot'
      ),
      windowsHostReplayAttemptRoot: requireAbsoluteLinuxPath(
        replay.windowsHostReplayAttemptRoot,
        'replay.windowsHostReplayAttemptRoot'
      )
    },
    monitorPolicy: {
      canonicalLiveTarget: requireNonEmptyString(
        monitorPolicy.canonicalLiveTarget,
        'monitorPolicy.canonicalLiveTarget'
      ),
      operatorObservationSurface: requireNonEmptyString(
        monitorPolicy.operatorObservationSurface,
        'monitorPolicy.operatorObservationSurface'
      ),
      requiresSecondaryMonitorForObservation: requireBoolean(
        monitorPolicy.requiresSecondaryMonitorForObservation,
        'monitorPolicy.requiresSecondaryMonitorForObservation'
      ),
      allowExplicitNonPrimaryOverride: requireBoolean(
        monitorPolicy.allowExplicitNonPrimaryOverride,
        'monitorPolicy.allowExplicitNonPrimaryOverride'
      )
    },
    lowerLayerSelfTestGate: {
      gateType: requireNonEmptyString(
        lowerLayerSelfTestGate.gateType,
        'lowerLayerSelfTestGate.gateType'
      ),
      requiredForFixtureProcedures: requireBoolean(
        lowerLayerSelfTestGate.requiredForFixtureProcedures,
        'lowerLayerSelfTestGate.requiredForFixtureProcedures'
      ),
      stressEvidenceRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.stressEvidenceRoot,
        'lowerLayerSelfTestGate.stressEvidenceRoot'
      ),
      liveCaptureRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.liveCaptureRoot,
        'lowerLayerSelfTestGate.liveCaptureRoot'
      ),
      operatorControlRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.operatorControlRoot,
        'lowerLayerSelfTestGate.operatorControlRoot'
      ),
      timingAuthorityRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.timingAuthorityRoot,
        'lowerLayerSelfTestGate.timingAuthorityRoot'
      ),
      triggerHandshakeRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.triggerHandshakeRoot,
        'lowerLayerSelfTestGate.triggerHandshakeRoot'
      ),
      bufferingEvidenceRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.bufferingEvidenceRoot,
        'lowerLayerSelfTestGate.bufferingEvidenceRoot'
      ),
      consolidationRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.consolidationRoot,
        'lowerLayerSelfTestGate.consolidationRoot'
      ),
      windowsZeroCopyProofRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.windowsZeroCopyProofRoot,
        'lowerLayerSelfTestGate.windowsZeroCopyProofRoot'
      ),
      windowsZeroCopyPressureRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.windowsZeroCopyPressureRoot,
        'lowerLayerSelfTestGate.windowsZeroCopyPressureRoot'
      ),
      fixtureGateReceiptRoot: requireAbsoluteLinuxPath(
        lowerLayerSelfTestGate.fixtureGateReceiptRoot,
        'lowerLayerSelfTestGate.fixtureGateReceiptRoot'
      ),
      maxAgeHours: requirePositiveInteger(
        Number(lowerLayerSelfTestGate.maxAgeHours),
        'lowerLayerSelfTestGate.maxAgeHours'
      )
    }
  };
}

function loadFixtureProfile(profilePath = defaultViHistorySuiteFixtureProfilePath, deps = {}) {
  const resolvedProfilePath = path.resolve(profilePath ?? defaultViHistorySuiteFixtureProfilePath);
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  let payload;
  try {
    payload = JSON.parse(String(readFileSyncImpl(resolvedProfilePath, 'utf8')));
  } catch (error) {
    throw new Error(
      `Fixture profile could not be loaded from ${resolvedProfilePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return normalizeFixtureProfile(payload, resolvedProfilePath);
}

function summarizeFixtureProfile(profile) {
  return {
    fixtureId: profile.fixtureId,
    fixtureRepoSlug: profile.fixtureRepoSlug,
    fixtureProfilePath: profile.profilePath,
    linuxArtifactRoot: profile.artifactRoots.linuxArtifactRoot,
    windowsArtifactRoot: profile.artifactRoots.windowsArtifactRoot,
    canonicalLiveTarget: profile.monitorPolicy.canonicalLiveTarget,
    operatorObservationSurface: profile.monitorPolicy.operatorObservationSurface,
    requiresSecondaryMonitorForObservation:
      profile.monitorPolicy.requiresSecondaryMonitorForObservation,
    allowExplicitNonPrimaryOverride: profile.monitorPolicy.allowExplicitNonPrimaryOverride,
    lowerLayerSelfTestGateRequired:
      profile.lowerLayerSelfTestGate.requiredForFixtureProcedures
  };
}

module.exports = {
  defaultViHistorySuiteFixtureProfilePath,
  loadFixtureProfile,
  requireWindowsArtifactRoot,
  summarizeFixtureProfile
};
