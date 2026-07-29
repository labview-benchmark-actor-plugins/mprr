#!/usr/bin/env node

'use strict';

// Shared thin ready-from-zero core for BOTH providers (co-designed WIN + LINUX; reconciled into one
// module at gitlab-push). Two layers in one file:
//   1. the SSH seam (LINUX half): withAskpass / sshExec / scpInto / waitForGuestReady / runGuestProvision
//      -- SSH_ASKPASS + setsid, the password stays in the 0600 credentialsFile and never transits argv;
//   2. the provider-agnostic orchestration (WIN half): pick the adapter off the procedureKind prefix,
//      create the VM, resolve its SSH target, build the guest contract, wait for the installed guest,
//      run the provision script(s), then retain the ready lineage or destroy the poisoned one.
// The orchestration defaults its SSH layer to the seam below; deps.*Impl still override it for the
// fail-closed DI tests (mprr contract) on both planes.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// ---------------------------------------------------------------------------------------------------
// SSH seam (LINUX half): the shared guest-ready detection + provisioning primitives. Both the
// VBox-native lane and the VMware lane reach the installed guest ONLY over SSH (they skip
// Guest-Additions / VMware-tools guestcontrol and seed via aux-ISO / cidata). The GuestContract is
// { vmName, sshHost, sshPort, guestUser, credentialsFile } (credentialsFile = a 0600 password file).
// ---------------------------------------------------------------------------------------------------

const GUEST_READY_MARKER = 'LBA_GUEST_READY';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

// Shared ssh options for both wait + provision.
function sshBaseArgs(contract) {
  return [
    '-p', String(contract.sshPort),
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'UserKnownHostsFile=/dev/null',
    '-o', 'ConnectTimeout=5',
    '-o', 'PreferredAuthentications=password',
    '-o', 'NumberOfPasswordPrompts=1'
  ];
}

// Write a short-lived askpass script that cats the 0600 credentials file, run `fn` with SSH_ASKPASS
// wired, then delete the askpass script. The password never transits argv.
function withAskpass(contract, fn, deps = {}) {
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  const unlinkSyncImpl = deps.unlinkSyncImpl ?? fs.unlinkSync;
  const tmpdirImpl = deps.tmpdirImpl ?? os.tmpdir;
  const askpassPath = path.join(
    tmpdirImpl(),
    `lba-askpass-${process.pid}-${Math.random().toString(16).slice(2)}.sh`
  );
  writeFileSyncImpl(
    askpassPath,
    `#!/bin/bash\ncat ${JSON.stringify(contract.credentialsFile)}\n`,
    { mode: 0o700 }
  );
  try {
    return fn(askpassPath);
  } finally {
    try { unlinkSyncImpl(askpassPath); } catch { /* best-effort */ }
  }
}

function askpassEnv(askpassPath) {
  return {
    ...process.env,
    DISPLAY: process.env.DISPLAY || ':0',
    SSH_ASKPASS: askpassPath,
    SSH_ASKPASS_REQUIRE: 'force'
  };
}

// Run a command in the guest over ssh (password via SSH_ASKPASS, detached via setsid).
function sshExec(contract, remoteCommand, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  return withAskpass(contract, (askpassPath) => {
    const args = ['-w', 'ssh', ...sshBaseArgs(contract), `${contract.guestUser}@${contract.sshHost}`, remoteCommand];
    const r = spawnSyncImpl('setsid', args, { encoding: 'utf8', env: askpassEnv(askpassPath) });
    return { status: r.status ?? 1, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') };
  }, deps);
}

// scp a local file into the guest (password via SSH_ASKPASS). Note: scp needs -P (capital) for the port.
function scpInto(contract, localPath, remotePath, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  return withAskpass(contract, (askpassPath) => {
    const args = [
      '-w', 'scp', '-P', String(contract.sshPort),
      '-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null',
      '-o', 'PreferredAuthentications=password', '-o', 'NumberOfPasswordPrompts=1',
      localPath, `${contract.guestUser}@${contract.sshHost}:${remotePath}`
    ];
    const r = spawnSyncImpl('setsid', args, { encoding: 'utf8', env: askpassEnv(askpassPath) });
    return { status: r.status ?? 1, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') };
  }, deps);
}

// Poll SSH as guestUser until the INSTALLED system answers. This deliberately auths as the CREATED
// user (not root/installer) because the subiquity installer runs its OWN sshd (a false-positive on
// the forwarded port); guestUser does not exist until install+reboot.
async function waitForGuestReady(contract, options = {}, deps = {}) {
  const intervalMs = options.intervalMs ?? 30000;
  const timeoutMs = options.timeoutMs ?? 40 * 60 * 1000;
  const sleepImpl = deps.sleepImpl ?? sleep;
  const sshExecImpl = deps.sshExecImpl ?? sshExec;
  const nowImpl = deps.nowImpl ?? Date.now;
  const probe = `echo ${GUEST_READY_MARKER}:$(hostname):$(lsb_release -ds 2>/dev/null)`;
  const deadline = nowImpl() + timeoutMs;
  let attempts = 0;
  while (nowImpl() <= deadline) {
    attempts += 1;
    const r = sshExecImpl(contract, probe, deps);
    if ((r.status ?? 1) === 0 && r.stdout.includes(`${GUEST_READY_MARKER}:`)) {
      return { ready: true, attempts, banner: r.stdout.trim() };
    }
    await sleepImpl(intervalMs);
  }
  return { ready: false, attempts, banner: null };
}

// Copy a provisioning script into the guest and run it (optionally as root via sudo -n). Provider-
// agnostic: the VBox lane -> native-linux-install-labview.sh; the VMware lane -> its equivalent.
function runGuestProvision(contract, options, deps = {}) {
  const localScript = options.localScript;
  const remoteScript = options.remoteScript ?? `/tmp/${path.basename(localScript)}`;
  const asRoot = options.asRoot ?? true;
  const scpImpl = deps.scpIntoImpl ?? scpInto;
  const sshExecImpl = deps.sshExecImpl ?? sshExec;

  const put = scpImpl(contract, localScript, remoteScript, deps);
  if ((put.status ?? 1) !== 0) {
    return { ok: false, phase: 'scp', ...put };
  }
  const runner = asRoot
    ? `chmod +x ${remoteScript} && sudo -n bash ${remoteScript}`
    : `chmod +x ${remoteScript} && bash ${remoteScript}`;
  const run = sshExecImpl(contract, runner, deps);
  return { ok: (run.status ?? 1) === 0, phase: 'run', ...run };
}

// ---------------------------------------------------------------------------------------------------
// Ready-from-zero orchestration (WIN half): one shape for both providers.
// ---------------------------------------------------------------------------------------------------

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
  if (providerId === 'virtualbox') {
    // eslint-disable-next-line global-require
    return require('./lba-vbox-native-adapter.js');
  }
  throw new Error(`No adapter registered for provider ${providerId}.`);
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

  // The SSH layer is the seam above; the core only orchestrates it. deps.*Impl override for DI tests.
  const waitForGuestReadyImpl = deps.waitForGuestReadyImpl ?? waitForGuestReady;
  const runGuestProvisionImpl = deps.runGuestProvisionImpl ?? runGuestProvision;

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
  // SSH seam (shared primitives -- the built-in default SSH layer)
  GUEST_READY_MARKER,
  sshBaseArgs,
  withAskpass,
  sshExec,
  scpInto,
  waitForGuestReady,
  runGuestProvision,
  // orchestration
  resolveProviderId,
  defaultResolveAdapter,
  buildGuestContract,
  runVmGuestReadyFromZeroThinCore
};
