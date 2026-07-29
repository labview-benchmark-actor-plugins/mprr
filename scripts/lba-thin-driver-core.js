#!/usr/bin/env node
//
// lba-thin-driver-core.js  (LOCAL WIP -- native-Linux mprr port / thin-driver co-design)
//
// Provider-AGNOSTIC core for the from-zero thin driver, shared by the VBox-native
// lane and the VMware lane. Both lanes skip Guest-Additions / VMware-tools guestcontrol
// and use a local seed (aux-ISO / cidata), so the ONLY way into the installed guest is
// SSH -- for BOTH providers. This module owns the SSH-based guest-ready detection and
// provisioning; the provider-specific bootstrap only has to return a GuestContract.
//
// GuestContract (returned by each provider bootstrap):
//   { vmName, sshHost, sshPort, guestUser, credentialsFile }
//     credentialsFile: path to a 0600 file containing ONLY the guest password.
//
// Secrets: the password is never taken as a string arg -- it stays in the 0600 file and
// is fed to ssh via SSH_ASKPASS (works without sshpass, which is often absent + needs sudo).
//
// Dependency-injection (deps.*Impl) throughout for fail-closed unit tests (mprr contract).

'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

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

// Write a short-lived askpass script that cats the 0600 credentials file, run `fn`
// with SSH_ASKPASS wired, then delete the askpass script. The password never transits argv.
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

// scp a local file into the guest (password via SSH_ASKPASS).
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

// Poll SSH as guestUser until the INSTALLED system answers. This deliberately auths as
// the CREATED user (not root/installer) because the subiquity installer runs its OWN sshd
// (a false-positive on the forwarded port); guestUser does not exist until install+reboot.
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

// Copy a provisioning script into the guest and run it (optionally as root via sudo).
// Provider-agnostic: VBox lane -> native-linux-install-labview.sh; VMware lane -> its equivalent.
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

module.exports = {
  GUEST_READY_MARKER,
  sshBaseArgs,
  withAskpass,
  sshExec,
  scpInto,
  waitForGuestReady,
  runGuestProvision
};

// Minimal CLI: `node lba-thin-driver-core.js wait <vmName> <host> <port> <user> <credFile>`
if (require.main === module) {
  (async () => {
    const [cmd, vmName, sshHost, sshPort, guestUser, credentialsFile] = process.argv.slice(2);
    const contract = { vmName, sshHost, sshPort: Number(sshPort), guestUser, credentialsFile };
    if (cmd === 'wait') {
      const res = await waitForGuestReady(contract, { intervalMs: 15000, timeoutMs: 45 * 60 * 1000 });
      console.log(JSON.stringify(res));
      process.exit(res.ready ? 0 : 1);
    } else {
      console.error('usage: node lba-thin-driver-core.js wait <vmName> <host> <port> <user> <credFile>');
      process.exit(2);
    }
  })();
}
