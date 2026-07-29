#!/usr/bin/env node

// Provider-agnostic thin ready-from-zero orchestration (WIN half of the mprr VMware port, co-designed
// with LINUX). One shape for both providers: select a provider adapter off the procedureKind prefix,
// create the VM, resolve its SSH reachability target, build the shared guest contract, wait for the
// installed guest to answer over SSH, run the guest provision script(s), then retain the ready lineage
// or destroy the poisoned one.
//
// This module CONSUMES the shared SSH layer (LINUX's waitForGuestReady / runGuestProvision) via
// dependency injection -- it does NOT re-implement the SSH_ASKPASS / setsid mechanics. The two core
// files reconcile into one shared module at gitlab-push time; until then the injected fakes mirror
// LINUX's exact return shapes so the DI tests stay byte-aligned.

function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`runVmGuestReadyFromZeroThinCore requires ${label} to be one non-empty string.`);
  }
  return value.trim();
}

// Provider is chosen off the procedureKind prefix (vmware- | virtualbox-), never branched on inside the
// orchestration body -- only the registry lookup + the adapter's three methods differ per provider.
function resolveProviderId(procedureKind) {
  const kind = requireNonEmptyString(procedureKind, 'options.procedureKind');
  if (kind.startsWith('vmware-')) {
    return 'vmware';
  }
  if (kind.startsWith('virtualbox-')) {
    return 'virtualbox';
  }
  throw new Error(`Unsupported procedureKind for provider selection: ${kind}.`);
}

function defaultResolveAdapter(providerId) {
  if (providerId === 'vmware') {
    // eslint-disable-next-line global-require
    return require('./vmwareVmGuestReadyFromZeroAdapter.js');
  }
  // The virtualbox-native adapter (LINUX) drops into this same registry at reconcile time.
  throw new Error(
    `No adapter registered for provider ${providerId} (virtualbox-native lands at gitlab-push reconcile).`
  );
}

// The shared contract every SSH primitive consumes. resolveGuestSshTarget's {host,port,user} maps to
// {sshHost,sshPort,guestUser}; vmName + the 0600 credentialsFile path complete it.
function buildGuestContract(vm, sshTarget, credentialsFile) {
  const sshHost = requireNonEmptyString(sshTarget?.host, 'sshTarget.host');
  const guestUser = requireNonEmptyString(sshTarget?.user, 'sshTarget.user');
  const sshPort =
    Number.isInteger(sshTarget?.port) && sshTarget.port > 0 ? sshTarget.port : 22;
  return {
    vmName: vm?.vmName ?? null,
    sshHost,
    sshPort,
    guestUser,
    credentialsFile
  };
}

function summarizeVm(vm) {
  return {
    providerId: vm?.providerId ?? null,
    vmName: vm?.vmName ?? null,
    vmxPath: vm?.vmxPath ?? null
  };
}

async function runVmGuestReadyFromZeroThinCore(options = {}, deps = {}) {
  const procedureKind = requireNonEmptyString(options.procedureKind, 'options.procedureKind');
  const providerId = resolveProviderId(procedureKind);
  const credentialsFile = requireNonEmptyString(options.credentialsFile, 'options.credentialsFile');

  const resolveAdapterImpl = deps.resolveAdapterImpl ?? defaultResolveAdapter;
  const adapter = resolveAdapterImpl(providerId, deps);
  if (
    !adapter ||
    typeof adapter.createVm !== 'function' ||
    typeof adapter.resolveGuestSshTarget !== 'function' ||
    typeof adapter.destroyVm !== 'function'
  ) {
    throw new Error(
      `Adapter for provider ${providerId} must expose createVm/resolveGuestSshTarget/destroyVm.`
    );
  }

  // The SSH layer is LINUX's; the core only orchestrates it. Fail closed if it was not injected.
  const waitForGuestReadyImpl = deps.waitForGuestReadyImpl;
  const runGuestProvisionImpl = deps.runGuestProvisionImpl;
  if (typeof waitForGuestReadyImpl !== 'function' || typeof runGuestProvisionImpl !== 'function') {
    throw new Error(
      'runVmGuestReadyFromZeroThinCore requires waitForGuestReadyImpl + runGuestProvisionImpl (shared SSH layer) via deps.'
    );
  }

  // Operator start-gate (provider-agnostic). Optional hook; awaited before any VM is created.
  if (typeof deps.requestOperatorStartImpl === 'function') {
    await deps.requestOperatorStartImpl(options, deps);
  }

  const vm = await adapter.createVm(options.createInput ?? {}, deps);
  const stages = [{ stage: 'createVm', ok: true, vmName: vm?.vmName ?? null }];

  const finishFailure = async (phase, detail) => {
    let destroyed = false;
    if (options.retainOnFailure !== true) {
      try {
        await adapter.destroyVm(vm, deps);
        destroyed = true;
        stages.push({ stage: 'destroyVm', ok: true });
      } catch (destroyError) {
        stages.push({
          stage: 'destroyVm',
          ok: false,
          error: String(destroyError?.message ?? destroyError)
        });
      }
    }
    const error = new Error(`Ready-from-zero failed at ${phase}: ${detail}`);
    error.receipt = {
      providerId,
      ready: false,
      phase,
      retained: options.retainOnFailure === true,
      destroyed,
      vm: summarizeVm(vm),
      stages
    };
    throw error;
  };

  let sshTarget;
  try {
    sshTarget = adapter.resolveGuestSshTarget(vm, deps);
  } catch (targetError) {
    return finishFailure('resolveGuestSshTarget', String(targetError?.message ?? targetError));
  }
  stages.push({ stage: 'resolveGuestSshTarget', ok: true });

  const contract = buildGuestContract(vm, sshTarget, credentialsFile);

  const readiness = await waitForGuestReadyImpl(contract, options.waitOptions ?? {}, deps);
  if (!readiness || readiness.ready !== true) {
    return finishFailure(
      'waitForGuestReady',
      `guest not reachable after ${readiness?.attempts ?? '?'} attempts`
    );
  }
  stages.push({ stage: 'waitForGuestReady', ok: true, attempts: readiness.attempts ?? null });

  const provisionScripts = Array.isArray(options.provisionScripts) ? options.provisionScripts : [];
  const provisionResults = [];
  for (const spec of provisionScripts) {
    const result = await runGuestProvisionImpl(contract, spec, deps);
    provisionResults.push({
      localScript: spec?.localScript ?? null,
      ok: result?.ok === true,
      phase: result?.phase ?? null,
      status: result?.status ?? null
    });
    if (!result || result.ok !== true) {
      return finishFailure(
        'runGuestProvision',
        `provision script ${spec?.localScript ?? '<unknown>'} failed (${result?.phase ?? 'run'}, status ${result?.status ?? '?'})`
      );
    }
  }
  stages.push({ stage: 'runGuestProvision', ok: true, scripts: provisionResults.length });

  return {
    providerId,
    ready: true,
    retained: true,
    vm: summarizeVm(vm),
    // Contract carries the credentials FILE PATH only -- never the secret content.
    contract: { ...contract },
    sshTarget: { host: sshTarget.host, port: sshTarget.port, user: sshTarget.user },
    readiness: {
      ready: true,
      attempts: readiness.attempts ?? null,
      banner: readiness.banner ?? null
    },
    provisionResults,
    stages
  };
}

module.exports = {
  resolveProviderId,
  buildGuestContract,
  runVmGuestReadyFromZeroThinCore
};
