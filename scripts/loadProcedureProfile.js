#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const { expandPortableRootPlaceholder } = require('./expandPortableRootPlaceholder.js');
const { loadFixtureProfile, summarizeFixtureProfile } = require('./loadFixtureProfile.js');

const repoRoot = path.resolve(__dirname, '..');
const defaultViHistorySuiteWindowsHostReplayProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'windows-host-primary-monitor-replay.procedure-profile.json'
);
const defaultViHistorySuiteWindowsHostReviewCaptureProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'windows-host-review-capture.procedure-profile.json'
);
const defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'virtualbox-vm-guest-review-capture.procedure-profile.json'
);
const defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'virtualbox-vm-guest-kickoff.procedure-profile.json'
);
const defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'virtualbox-vm-guest-preparation.procedure-profile.json'
);
const defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'virtualbox-vm-guest-ready-from-zero.procedure-profile.json'
);
const defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath = path.join(
  repoRoot,
  'procedures',
  'vi-history-suite',
  'vmware-vm-guest-ready-from-zero.procedure-profile.json'
);

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Procedure profile requires ${label} to be one non-empty string.`);
  }

  return value.trim();
}

function requireBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new Error(`Procedure profile requires ${label} to be one boolean value.`);
  }

  return value;
}

function requireInteger(value, label, minimum = 0) {
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`Procedure profile requires ${label} to be one integer >= ${minimum}.`);
  }

  return value;
}

function requireHttpsUrl(value, label) {
  const candidate = requireNonEmptyString(value, label);
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch (error) {
    throw new Error(`Procedure profile requires ${label} to be one valid https URL.`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Procedure profile requires ${label} to use https.`);
  }

  return parsed.toString();
}

function resolveGuestPasswordFileDefault(value, label) {
  // A ${MPRR_GUEST_PASSWORD_FILE} default that cannot be derived on this host stays null; the
  // lanes that need it fail closed through requireGuestPasswordFile.
  const expanded = expandPortableRootPlaceholder(requireNonEmptyString(value, label), label);
  return expanded === null ? null : requireNonEmptyString(expanded, label);
}

function resolveRepoRelativePath(candidate, label) {
  const raw = requireNonEmptyString(candidate, label);
  if (path.isAbsolute(raw)) {
    return path.resolve(raw);
  }

  return path.resolve(repoRoot, raw);
}

function normalizeAcceptedReplaySources(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Procedure profile requires acceptedReplaySources to list at least one replay source.');
  }

  const supportedSources = new Set(['fixture-manifest', 'segment', 'synthetic-proof-receipt']);
  const normalized = values.map((value) => requireNonEmptyString(value, 'acceptedReplaySources[]'));
  for (const value of normalized) {
    if (!supportedSources.has(value)) {
      throw new Error(`Unsupported procedure replay source: ${value}.`);
    }
  }

  return [...new Set(normalized)];
}

function normalizeSupportedPhases(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error('Procedure profile requires supportedPhases to list at least one procedure phase.');
  }

  const supportedPhases = new Set(['start', 'stop']);
  const normalized = values.map((value) => requireNonEmptyString(value, 'supportedPhases[]'));
  for (const value of normalized) {
    if (!supportedPhases.has(value)) {
      throw new Error(`Unsupported procedure phase: ${value}.`);
    }
  }

  return [...new Set(normalized)];
}

function normalizeReplayProfile(base, payload) {
  const defaults = payload.defaults ?? {};

  return {
    ...base,
    acceptedReplaySources: normalizeAcceptedReplaySources(payload.acceptedReplaySources),
    defaults: {
      mode: requireNonEmptyString(defaults.mode, 'defaults.mode'),
      countdownSeconds: requireInteger(defaults.countdownSeconds, 'defaults.countdownSeconds', 3),
      vmProfileId: requireNonEmptyString(defaults.vmProfileId, 'defaults.vmProfileId'),
      vmName: requireNonEmptyString(defaults.vmName, 'defaults.vmName')
    }
  };
}

function normalizeCaptureDefaults(defaults) {
  return {
    targetFps: requireInteger(defaults.targetFps, 'defaults.targetFps', 1),
    stopReason: requireNonEmptyString(defaults.stopReason, 'defaults.stopReason'),
    stopWaitMs: requireInteger(defaults.stopWaitMs, 'defaults.stopWaitMs', 0)
  };
}

function normalizeWindowsHostCaptureProfile(base, payload) {
  const defaults = payload.defaults ?? {};

  return {
    ...base,
    supportedPhases: normalizeSupportedPhases(payload.supportedPhases),
    defaults: normalizeCaptureDefaults(defaults)
  };
}

function normalizeVmGuestCaptureProfile(base, payload) {
  const defaults = payload.defaults ?? {};
  const guestPrerequisites = payload.guestPrerequisites ?? {};

  return {
    ...base,
    supportedPhases: normalizeSupportedPhases(payload.supportedPhases),
    defaults: {
      ...normalizeCaptureDefaults(defaults),
      vmProfileId: requireNonEmptyString(defaults.vmProfileId, 'defaults.vmProfileId'),
      vmName: requireNonEmptyString(defaults.vmName, 'defaults.vmName')
    },
    guestPrerequisites: {
      guestPlatformId: requireNonEmptyString(
        guestPrerequisites.guestPlatformId,
        'guestPrerequisites.guestPlatformId'
      ),
      vmProfileId: requireNonEmptyString(
        guestPrerequisites.vmProfileId,
        'guestPrerequisites.vmProfileId'
      ),
      vmName: requireNonEmptyString(guestPrerequisites.vmName, 'guestPrerequisites.vmName'),
      installedExtensionId: requireNonEmptyString(
        guestPrerequisites.installedExtensionId,
        'guestPrerequisites.installedExtensionId'
      ),
      readinessReceiptSchema: requireNonEmptyString(
        guestPrerequisites.readinessReceiptSchema,
        'guestPrerequisites.readinessReceiptSchema'
      )
    }
  };
}

function normalizeVmGuestKickoffProfile(base, payload) {
  const defaults = payload.defaults ?? {};

  return {
    ...base,
    defaults: {
      targetFps: requireInteger(defaults.targetFps, 'defaults.targetFps', 1),
      vmProfileId: requireNonEmptyString(defaults.vmProfileId, 'defaults.vmProfileId'),
      vmName: requireNonEmptyString(defaults.vmName, 'defaults.vmName'),
      seedPort: requireInteger(defaults.seedPort, 'defaults.seedPort', 1),
      guestHost: requireNonEmptyString(defaults.guestHost, 'defaults.guestHost'),
      guestPasswordFile: resolveGuestPasswordFileDefault(
        defaults.guestPasswordFile,
        'defaults.guestPasswordFile'
      )
    },
    guestKickoff: {
      guestPlatformId: requireNonEmptyString(
        payload.guestKickoff?.guestPlatformId,
        'guestKickoff.guestPlatformId'
      ),
      installedExtensionId: requireNonEmptyString(
        payload.guestKickoff?.installedExtensionId,
        'guestKickoff.installedExtensionId'
      ),
      reviewCaptureSurfaceId: requireNonEmptyString(
        payload.guestKickoff?.reviewCaptureSurfaceId,
        'guestKickoff.reviewCaptureSurfaceId'
      )
    }
  };
}

function normalizeVmGuestPreparationProfile(base, payload) {
  const defaults = payload.defaults ?? {};
  const guestPreparation = payload.guestPreparation ?? {};
  const enforceRepoTargetAndRightClickProof =
    guestPreparation.enforceRepoTargetAndRightClickProof === undefined
      ? false
      : requireBoolean(
          guestPreparation.enforceRepoTargetAndRightClickProof,
          'guestPreparation.enforceRepoTargetAndRightClickProof'
        );
  const governedRepoUrl =
    guestPreparation.governedRepoUrl === undefined
      ? null
      : requireHttpsUrl(guestPreparation.governedRepoUrl, 'guestPreparation.governedRepoUrl');
  const governedRepoLocalPath =
    guestPreparation.governedRepoLocalPath === undefined
      ? null
      : requireNonEmptyString(
          guestPreparation.governedRepoLocalPath,
          'guestPreparation.governedRepoLocalPath'
        );
  const governedViTargetPath =
    guestPreparation.governedViTargetPath === undefined
      ? null
      : requireNonEmptyString(
          guestPreparation.governedViTargetPath,
          'guestPreparation.governedViTargetPath'
        );
  const governedExplorerCommandLabel =
    guestPreparation.governedExplorerCommandLabel === undefined
      ? null
      : requireNonEmptyString(
          guestPreparation.governedExplorerCommandLabel,
          'guestPreparation.governedExplorerCommandLabel'
        );

  if (enforceRepoTargetAndRightClickProof) {
    if (!governedRepoUrl) {
      throw new Error(
        'Procedure profile requires guestPreparation.governedRepoUrl when enforceRepoTargetAndRightClickProof is true.'
      );
    }
    if (!governedRepoLocalPath) {
      throw new Error(
        'Procedure profile requires guestPreparation.governedRepoLocalPath when enforceRepoTargetAndRightClickProof is true.'
      );
    }
    if (!governedViTargetPath) {
      throw new Error(
        'Procedure profile requires guestPreparation.governedViTargetPath when enforceRepoTargetAndRightClickProof is true.'
      );
    }
    if (!governedExplorerCommandLabel) {
      throw new Error(
        'Procedure profile requires guestPreparation.governedExplorerCommandLabel when enforceRepoTargetAndRightClickProof is true.'
      );
    }
  }

  return {
    ...base,
    defaults: {
      vmProfileId: requireNonEmptyString(defaults.vmProfileId, 'defaults.vmProfileId'),
      vmName: requireNonEmptyString(defaults.vmName, 'defaults.vmName'),
      waitTimeoutMs: requireInteger(defaults.waitTimeoutMs, 'defaults.waitTimeoutMs', 1),
      pollIntervalMs: requireInteger(defaults.pollIntervalMs, 'defaults.pollIntervalMs', 1),
      installTimeoutMs: requireInteger(defaults.installTimeoutMs, 'defaults.installTimeoutMs', 1)
    },
    guestPreparation: {
      guestPlatformId: requireNonEmptyString(
        guestPreparation.guestPlatformId,
        'guestPreparation.guestPlatformId'
      ),
      vmProfileId: requireNonEmptyString(
        guestPreparation.vmProfileId,
        'guestPreparation.vmProfileId'
      ),
      vmName: requireNonEmptyString(guestPreparation.vmName, 'guestPreparation.vmName'),
      installedExtensionId: requireNonEmptyString(
        guestPreparation.installedExtensionId,
        'guestPreparation.installedExtensionId'
      ),
      readinessReceiptSchema: requireNonEmptyString(
        guestPreparation.readinessReceiptSchema,
        'guestPreparation.readinessReceiptSchema'
      ),
      extensionMarketplaceItemName: requireNonEmptyString(
        guestPreparation.extensionMarketplaceItemName,
        'guestPreparation.extensionMarketplaceItemName'
      ),
      extensionMarketplaceUrl: requireHttpsUrl(
        guestPreparation.extensionMarketplaceUrl,
        'guestPreparation.extensionMarketplaceUrl'
      ),
      readyProcedureProfilePath: resolveRepoRelativePath(
        guestPreparation.readyProcedureProfilePath,
        'guestPreparation.readyProcedureProfilePath'
      ),
      codeInstallChannel: requireNonEmptyString(
        guestPreparation.codeInstallChannel,
        'guestPreparation.codeInstallChannel'
      ),
      enforceRepoTargetAndRightClickProof,
      governedRepoUrl,
      governedRepoLocalPath,
      governedViTargetPath,
      governedExplorerCommandLabel
    }
  };
}

function normalizeVmGuestReadyFromZeroProfile(base, payload) {
  const defaults = payload.defaults ?? {};
  const zeroLineageReady = payload.zeroLineageReady ?? {};

  return {
    ...base,
    defaults: {
      targetFps: requireInteger(defaults.targetFps, 'defaults.targetFps', 1),
      vmProfileId: requireNonEmptyString(defaults.vmProfileId, 'defaults.vmProfileId'),
      vmName: requireNonEmptyString(defaults.vmName, 'defaults.vmName'),
      seedPort: requireInteger(defaults.seedPort, 'defaults.seedPort', 1),
      guestHost: requireNonEmptyString(defaults.guestHost, 'defaults.guestHost'),
      guestPasswordFile: resolveGuestPasswordFileDefault(
        defaults.guestPasswordFile,
        'defaults.guestPasswordFile'
      ),
      waitTimeoutMs: requireInteger(defaults.waitTimeoutMs, 'defaults.waitTimeoutMs', 1),
      pollIntervalMs: requireInteger(defaults.pollIntervalMs, 'defaults.pollIntervalMs', 1),
      installTimeoutMs: requireInteger(defaults.installTimeoutMs, 'defaults.installTimeoutMs', 1)
    },
    zeroLineageReady: {
      guestPlatformId: requireNonEmptyString(
        zeroLineageReady.guestPlatformId,
        'zeroLineageReady.guestPlatformId'
      ),
      installedExtensionId: requireNonEmptyString(
        zeroLineageReady.installedExtensionId,
        'zeroLineageReady.installedExtensionId'
      ),
      kickoffProcedureProfilePath: resolveRepoRelativePath(
        zeroLineageReady.kickoffProcedureProfilePath,
        'zeroLineageReady.kickoffProcedureProfilePath'
      ),
      preparationProcedureProfilePath: resolveRepoRelativePath(
        zeroLineageReady.preparationProcedureProfilePath,
        'zeroLineageReady.preparationProcedureProfilePath'
      )
    }
  };
}

function normalizeProcedureProfile(payload, profilePath, deps = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Procedure profile root must be one JSON object.');
  }

  if (payload.schemaVersion !== 'mprr-procedure-profile-v1') {
    throw new Error(
      `Procedure profile requires schemaVersion mprr-procedure-profile-v1, got ${payload.schemaVersion ?? 'unknown'}.`
    );
  }

  const fixtureProfilePath = resolveRepoRelativePath(payload.fixtureProfilePath, 'fixtureProfilePath');
  const loadFixtureProfileImpl = deps.loadFixtureProfileImpl ?? loadFixtureProfile;
  const fixtureProfile = loadFixtureProfileImpl(fixtureProfilePath, deps);
  const fixtureId = requireNonEmptyString(payload.fixtureId, 'fixtureId');
  if (fixtureProfile.fixtureId !== fixtureId) {
    throw new Error(
      `Procedure profile fixture mismatch: procedure targets ${fixtureId}, but fixture profile targets ${fixtureProfile.fixtureId}.`
    );
  }

  const operatorWorkflow = payload.operatorWorkflow ?? {};
  const operatorControl = operatorWorkflow.operatorControl ?? null;
  const base = {
    profilePath,
    schemaVersion: payload.schemaVersion,
    procedureId: requireNonEmptyString(payload.procedureId, 'procedureId'),
    procedureLabel: requireNonEmptyString(payload.procedureLabel, 'procedureLabel'),
    procedureKind: requireNonEmptyString(payload.procedureKind, 'procedureKind'),
    description: requireNonEmptyString(payload.description, 'description'),
    fixtureId,
    fixtureProfilePath,
    fixture: summarizeFixtureProfile(fixtureProfile),
    fixtureArtifactRoots: fixtureProfile.artifactRoots,
    fixtureMonitorPolicy: fixtureProfile.monitorPolicy,
    fixtureLowerLayerSelfTestGate: fixtureProfile.lowerLayerSelfTestGate,
    attemptIdPrefix: requireNonEmptyString(payload.attemptIdPrefix, 'attemptIdPrefix'),
    requiresLowerLayerSelfTestGate: requireBoolean(
      payload.requiresLowerLayerSelfTestGate ?? false,
      'requiresLowerLayerSelfTestGate'
    ),
    operatorWorkflow: {
      canonicalLiveTarget: requireNonEmptyString(
        operatorWorkflow.canonicalLiveTarget,
        'operatorWorkflow.canonicalLiveTarget'
      ),
      operatorObservationSurface: requireNonEmptyString(
        operatorWorkflow.operatorObservationSurface,
        'operatorWorkflow.operatorObservationSurface'
      ),
      requiresSecondaryMonitorForObservation: requireBoolean(
        operatorWorkflow.requiresSecondaryMonitorForObservation,
        'operatorWorkflow.requiresSecondaryMonitorForObservation'
      ),
      operatorControl: operatorControl
        ? {
            requireStartGateBeforeKickoff: requireBoolean(
              operatorControl.requireStartGateBeforeKickoff,
              'operatorWorkflow.operatorControl.requireStartGateBeforeKickoff'
            ),
            countdownSeconds: requireInteger(
              operatorControl.countdownSeconds,
              'operatorWorkflow.operatorControl.countdownSeconds',
              3
            ),
            startAcceptanceTimeoutMs: requireInteger(
              operatorControl.startAcceptanceTimeoutMs,
              'operatorWorkflow.operatorControl.startAcceptanceTimeoutMs',
              1
            ),
            surfaceReadyTimeoutMs: requireInteger(
              operatorControl.surfaceReadyTimeoutMs,
              'operatorWorkflow.operatorControl.surfaceReadyTimeoutMs',
              1
            ),
            heartbeatStaleAfterMs: requireInteger(
              operatorControl.heartbeatStaleAfterMs,
              'operatorWorkflow.operatorControl.heartbeatStaleAfterMs',
              1
            ),
            targetMonitorControlId: requireNonEmptyString(
              operatorControl.targetMonitorControlId,
              'operatorWorkflow.operatorControl.targetMonitorControlId'
            ),
            offTargetStopControlId: requireNonEmptyString(
              operatorControl.offTargetStopControlId,
              'operatorWorkflow.operatorControl.offTargetStopControlId'
            ),
            emergencyAbortHotkey: requireNonEmptyString(
              operatorControl.emergencyAbortHotkey,
              'operatorWorkflow.operatorControl.emergencyAbortHotkey'
            )
          }
        : null
    }
  };

  switch (base.procedureKind) {
    case 'windows-host-primary-monitor-replay-attempt':
      return normalizeReplayProfile(base, payload);
    case 'windows-host-review-capture':
      return normalizeWindowsHostCaptureProfile(base, payload);
    case 'virtualbox-vm-guest-review-capture':
      return normalizeVmGuestCaptureProfile(base, payload);
    case 'virtualbox-vm-guest-kickoff':
      return normalizeVmGuestKickoffProfile(base, payload);
    case 'virtualbox-vm-guest-preparation':
      return normalizeVmGuestPreparationProfile(base, payload);
    case 'virtualbox-vm-guest-ready-from-zero':
    case 'vmware-vm-guest-ready-from-zero':
      return normalizeVmGuestReadyFromZeroProfile(base, payload);
    default:
      throw new Error(`Unsupported procedure kind in profile: ${base.procedureKind}.`);
  }
}

function loadProcedureProfile(
  profilePath = defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
  deps = {}
) {
  const resolvedProfilePath = path.resolve(
    profilePath ?? defaultViHistorySuiteWindowsHostReplayProcedureProfilePath
  );
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  let payload;
  try {
    payload = JSON.parse(String(readFileSyncImpl(resolvedProfilePath, 'utf8')));
  } catch (error) {
    throw new Error(
      `Procedure profile could not be loaded from ${resolvedProfilePath}: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return normalizeProcedureProfile(payload, resolvedProfilePath, deps);
}

function summarizeProcedureProfile(profile) {
  return {
    procedureId: profile.procedureId,
    procedureLabel: profile.procedureLabel,
    procedureKind: profile.procedureKind,
    procedureProfilePath: profile.profilePath,
    fixtureId: profile.fixtureId,
    fixtureProfilePath: profile.fixtureProfilePath,
    attemptIdPrefix: profile.attemptIdPrefix,
    requiresLowerLayerSelfTestGate: profile.requiresLowerLayerSelfTestGate,
    canonicalLiveTarget: profile.operatorWorkflow.canonicalLiveTarget,
    operatorObservationSurface: profile.operatorWorkflow.operatorObservationSurface,
    requiresSecondaryMonitorForObservation:
      profile.operatorWorkflow.requiresSecondaryMonitorForObservation,
    requiresOperatorStartGate:
      profile.operatorWorkflow.operatorControl?.requireStartGateBeforeKickoff ?? false,
    operatorStartCountdownSeconds:
      profile.operatorWorkflow.operatorControl?.countdownSeconds ?? null
  };
}

module.exports = {
  defaultViHistorySuiteWindowsHostReplayProcedureProfilePath,
  defaultViHistorySuiteWindowsHostReviewCaptureProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestKickoffProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestPreparationProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestReadyFromZeroProcedureProfilePath,
  defaultViHistorySuiteVmwareVmGuestReadyFromZeroProcedureProfilePath,
  defaultViHistorySuiteVirtualBoxVmGuestReviewCaptureProcedureProfilePath,
  loadProcedureProfile,
  summarizeProcedureProfile
};
