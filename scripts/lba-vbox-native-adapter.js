#!/usr/bin/env node
//
// lba-vbox-native-adapter.js  (LOCAL WIP -- native-Linux mprr port / thin-driver co-design)
//
// virtualbox-native provider adapter for the shared thin driver. Implements the
// co-designed adapter interface (WIN's shape):
//   { createVm(profile, deps), resolveGuestSshTarget(vm, deps) -> {host,port,user}, destroyVm(vm, deps) }
//
// createVm reuses the PROVEN native-linux-ubuntu-vm-bootstrap.sh (VBoxManage unattended +
// aux-ISO + --post-install-command openssh-server + --natpf1 ssh) and reads its 0600-cred
// receipt. resolveGuestSshTarget returns the NAT-forwarded loopback target (VBox NAT
// isolates the guest, unlike VMware NAT which is host-routable via vmrun getGuestIPAddress).
//
// Pairs with the shared core (runVmGuestReadyFromZeroThinCore.js): createVm result +
// resolveGuestSshTarget together form the GuestContract { vmName, sshHost, sshPort, guestUser,
// credentialsFile } that the core's waitForGuestReady / runGuestProvision seam consume.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const PROVIDER = 'virtualbox-native';
const BOOTSTRAP = path.join(__dirname, 'native-linux-ubuntu-vm-bootstrap.sh');
const DEFAULT_SSH_PORT = 2222;
const DEFAULT_GUEST_USER = 'actor';

// Create + start the VM by driving the proven bootstrap, then read its receipt.
// profile: { vmName, hostname?, guestUser?, basefolder?, iso?, sshPort?, vboxmanage? }
function createVm(profile, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const readFileSyncImpl = deps.readFileSyncImpl ?? fs.readFileSync;
  if (!profile || !profile.vmName) {
    throw new Error('virtualbox-native createVm requires profile.vmName');
  }
  const sshPort = profile.sshPort ?? DEFAULT_SSH_PORT;
  const guestUser = profile.guestUser ?? DEFAULT_GUEST_USER;
  const basefolder = profile.basefolder ?? process.env.LBA_VM_BASEFOLDER;

  const env = {
    ...process.env,
    LBA_VM_NAME: profile.vmName,
    LBA_VM_HOSTNAME: profile.hostname ?? profile.vmName,
    LBA_VM_USER: guestUser,
    LBA_SSH_PORT: String(sshPort),
    VIHS_VBOXMANAGE_COMMAND: profile.vboxmanage ?? process.env.VIHS_VBOXMANAGE_COMMAND ?? 'VBoxManage'
  };
  if (basefolder) env.LBA_VM_BASEFOLDER = basefolder;
  if (profile.iso) env.LBA_UBUNTU_ISO = profile.iso;

  const bootstrapPath = deps.bootstrapPath ?? BOOTSTRAP;
  const r = spawnSyncImpl('bash', [bootstrapPath], { encoding: 'utf8', env });
  if ((r.status ?? 1) !== 0) {
    throw new Error(`virtualbox-native createVm failed (status ${r.status}): ${(r.stderr || r.stdout || '').slice(-500)}`);
  }

  const resolvedBase = env.LBA_VM_BASEFOLDER;
  if (!resolvedBase) {
    throw new Error('virtualbox-native createVm: no basefolder (set profile.basefolder or LBA_VM_BASEFOLDER)');
  }
  const receiptPath = path.join(resolvedBase, profile.vmName, 'bootstrap-receipt.json');
  const receipt = JSON.parse(readFileSyncImpl(receiptPath, 'utf8'));
  return {
    // providerId matches the core registry key (resolveProviderId -> 'virtualbox'); provider keeps the
    // finer 'virtualbox-native' label. summarizeVm() in the core reads providerId.
    providerId: 'virtualbox',
    vmName: profile.vmName,
    provider: PROVIDER,
    sshPort,
    guestUser,
    credentialsFile: receipt.credentialsFile,
    receiptPath,
    receipt
  };
}

// VBox NAT: the guest is reachable only via the host port-forward (loopback). No runtime
// IP lookup (contrast VMware: vmrun getGuestIPAddress). Both collapse to {host,port,user}.
function resolveGuestSshTarget(vm, deps = {}) {
  return {
    host: '127.0.0.1',
    port: vm?.sshPort ?? DEFAULT_SSH_PORT,
    user: vm?.guestUser ?? DEFAULT_GUEST_USER
  };
}

// Power off (best-effort) then unregister + delete the VM + its disks. Throws on failure so the core's
// finishFailure try/catch records destroyVm as failed (matches the vmware adapter contract).
function destroyVm(vm, deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const vbox = deps.vboxmanage ?? process.env.VIHS_VBOXMANAGE_COMMAND ?? 'VBoxManage';
  spawnSyncImpl(vbox, ['controlvm', vm.vmName, 'poweroff'], { encoding: 'utf8' });
  const r = spawnSyncImpl(vbox, ['unregistervm', vm.vmName, '--delete'], { encoding: 'utf8' });
  if ((r.status ?? 1) !== 0) {
    const detail = String(r.stderr ?? r.stdout ?? '').trim();
    throw new Error(`virtualbox-native destroyVm failed for ${vm.vmName}${detail ? `: ${detail}` : '.'}`);
  }
  return { providerId: 'virtualbox', vmName: vm.vmName, destroyed: true };
}

module.exports = { provider: PROVIDER, createVm, resolveGuestSshTarget, destroyVm };
