#!/usr/bin/env node

const { spawnSync } = require('node:child_process');
const {
  runBootstrap,
  resolveVmrunCommand,
  resolveVmwareGuestSshTarget
} = require('./runInstalledRuntimeVmwareVmBootstrap.js');

// Provider adapter for the shared thin ready-from-zero core (WIN half of the mprr VMware port).
// The ONLY vmware-specific surface the provider-agnostic core needs: create the VM (cidata unattended
// install), resolve the guest SSH reachability target, and destroy the poisoned lineage. All external
// process/IO is dependency-injected so tests never touch a real vmrun / bootstrap.
const providerId = 'vmware';

function requireVmxPath(vm, label) {
  if (!vm || typeof vm.vmxPath !== 'string' || vm.vmxPath.trim().length === 0) {
    throw new Error(`vmware adapter ${label} requires a vm with a non-empty vmxPath.`);
  }
  return vm.vmxPath.trim();
}

async function createVm(input = {}, deps = {}) {
  const runBootstrapImpl = deps.runBootstrapImpl ?? runBootstrap;
  const receipt = await runBootstrapImpl(input, deps);
  const vmxPath = receipt?.result?.vmPaths?.vmxPath;
  if (typeof vmxPath !== 'string' || vmxPath.trim().length === 0) {
    throw new Error('vmware adapter createVm: bootstrap did not surface a vmx path.');
  }
  return {
    providerId,
    vmName: receipt?.options?.vmName ?? input?.vmName ?? null,
    vmxPath,
    vmDirectory: receipt?.result?.vmPaths?.vmDirectory ?? null,
    basefolder: receipt?.result?.vmPaths?.basefolder ?? null,
    bootstrap: receipt
  };
}

function resolveGuestSshTarget(vm, deps = {}) {
  const vmxPath = requireVmxPath(vm, 'resolveGuestSshTarget');
  const resolveImpl = deps.resolveVmwareGuestSshTargetImpl ?? resolveVmwareGuestSshTarget;
  return resolveImpl(vmxPath, { user: vm.guestUser, port: vm.sshPort }, deps);
}

function destroyVm(vm, deps = {}) {
  const vmxPath = requireVmxPath(vm, 'destroyVm');
  const resolveVmrunCommandImpl = deps.resolveVmrunCommandImpl ?? resolveVmrunCommand;
  const vmrunCommand = resolveVmrunCommandImpl(deps);
  if (!vmrunCommand) {
    throw new Error('vmrun is unavailable.');
  }

  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const actions = [];

  // Best-effort stop first; a not-running VM makes vmrun stop exit non-zero, which is not fatal here.
  const stop = spawnSyncImpl(vmrunCommand, ['-T', 'ws', 'stop', vmxPath, 'hard'], {
    encoding: 'utf8',
    shell: false
  });
  actions.push({ step: 'stop', status: stop.status ?? null });

  const del = spawnSyncImpl(vmrunCommand, ['-T', 'ws', 'deleteVM', vmxPath], {
    encoding: 'utf8',
    shell: false
  });
  if ((del.status ?? 1) !== 0) {
    const detail = String(del.stderr ?? del.stdout ?? '').trim();
    throw new Error(`vmrun deleteVM failed for ${vmxPath}${detail ? `: ${detail}` : '.'}`);
  }
  actions.push({ step: 'deleteVM', status: 0 });

  return { providerId, vmxPath, destroyed: true, actions };
}

module.exports = {
  providerId,
  createVm,
  resolveGuestSshTarget,
  destroyVm
};
