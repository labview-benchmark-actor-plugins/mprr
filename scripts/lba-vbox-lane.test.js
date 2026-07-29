#!/usr/bin/env node
//
// lba-vbox-lane.test.js  (native-Linux mprr port / thin-driver co-design)
//
// Standalone deterministic DI unit test for the LINUX contributions to the shared thin core:
// the SSH seam (now in runVmGuestReadyFromZeroThinCore.js) + the virtualbox-native adapter
// (lba-vbox-native-adapter.js) + the shared registry dispatch. NO real ssh / scp / vmrun /
// VBoxManage -- every boundary is injected. Mirrors the mprr fail-closed test contract.
// Run: node scripts/lba-vbox-lane.test.js

'use strict';

const assert = require('node:assert');
const core = require('./runVmGuestReadyFromZeroThinCore.js');
const vbox = require('./lba-vbox-native-adapter.js');

let pass = 0;
let fail = 0;
function test(name, fn) {
  try { fn(); console.log('PASS', name); pass += 1; }
  catch (e) { console.error('FAIL', name, '--', e.message); fail += 1; }
}
async function testAsync(name, fn) {
  try { await fn(); console.log('PASS', name); pass += 1; }
  catch (e) { console.error('FAIL', name, '--', e.message); fail += 1; }
}

const contract = { vmName: 'vm', sshHost: '127.0.0.1', sshPort: 2222, guestUser: 'actor', credentialsFile: '/tmp/cred' };
const noFsDeps = { writeFileSyncImpl: () => {}, unlinkSyncImpl: () => {}, tmpdirImpl: () => '/tmp' };

(async () => {
  test('sshBaseArgs carries the password-auth + no-hostkey options', () => {
    const a = core.sshBaseArgs(contract);
    assert.ok(a.includes('PreferredAuthentications=password'));
    assert.ok(a.includes('StrictHostKeyChecking=no'));
    assert.ok(a.includes('UserKnownHostsFile=/dev/null'));
    assert.deepEqual(a.slice(0, 2), ['-p', '2222']);
  });

  test('sshExec spawns setsid -w ssh with target + command + askpass env', () => {
    let cmd; let args; let env;
    const deps = { ...noFsDeps, spawnSyncImpl: (c, a, o) => { cmd = c; args = a; env = o.env; return { status: 0, stdout: 'ok', stderr: '' }; } };
    const r = core.sshExec(contract, 'echo hi', deps);
    assert.equal(cmd, 'setsid');
    assert.deepEqual(args.slice(0, 2), ['-w', 'ssh']);
    assert.ok(args.includes('actor@127.0.0.1'));
    assert.equal(args[args.length - 1], 'echo hi');
    assert.equal(env.SSH_ASKPASS_REQUIRE, 'force');
    assert.ok(env.SSH_ASKPASS);
    assert.equal(r.status, 0);
    assert.equal(r.stdout, 'ok');
  });

  test('scpInto spawns setsid -w scp with -P port + target path', () => {
    let args;
    const deps = { ...noFsDeps, spawnSyncImpl: (c, a) => { args = a; return { status: 0, stdout: '', stderr: '' }; } };
    core.scpInto(contract, '/local/x.sh', '/tmp/x.sh', deps);
    assert.deepEqual(args.slice(0, 2), ['-w', 'scp']);
    assert.ok(args.includes('-P') && args.includes('2222'));
    assert.ok(args.includes('/local/x.sh'));
    assert.ok(args.includes('actor@127.0.0.1:/tmp/x.sh'));
  });

  test('withAskpass writes a 0700 askpass then unlinks it', () => {
    let wrote; let unlinked; let mode;
    const deps = {
      writeFileSyncImpl: (p, body, opts) => { wrote = p; mode = opts && opts.mode; assert.ok(body.includes('cat')); },
      unlinkSyncImpl: (p) => { unlinked = p; }, tmpdirImpl: () => '/tmp'
    };
    const ret = core.withAskpass(contract, (ap) => { assert.equal(ap, wrote); return 'inner'; }, deps);
    assert.equal(ret, 'inner');
    assert.equal(mode, 0o700);
    assert.equal(unlinked, wrote);
  });

  await testAsync('waitForGuestReady polls until the installed-system marker, returns attempts', async () => {
    let n = 0;
    const deps = {
      sleepImpl: () => Promise.resolve(), nowImpl: () => 0,
      sshExecImpl: () => { n += 1; return n < 3 ? { status: 255, stdout: '', stderr: 'refused' } : { status: 0, stdout: 'LBA_GUEST_READY:lba-labview:Ubuntu 24.04.4 LTS', stderr: '' }; }
    };
    const res = await core.waitForGuestReady(contract, { intervalMs: 0, timeoutMs: 100000 }, deps);
    assert.equal(res.ready, true);
    assert.equal(res.attempts, 3);
    assert.ok(res.banner.includes('LBA_GUEST_READY'));
  });

  await testAsync('waitForGuestReady is fail-closed on timeout (installer sshd never satisfies the created-user auth)', async () => {
    let t = 0;
    const deps = { sleepImpl: () => Promise.resolve(), nowImpl: () => (t += 40000), sshExecImpl: () => ({ status: 255, stdout: 'installer-banner', stderr: '' }) };
    const res = await core.waitForGuestReady(contract, { intervalMs: 0, timeoutMs: 100000 }, deps);
    assert.equal(res.ready, false);
    assert.equal(res.banner, null);
  });

  test('runGuestProvision does scp-then-run and is fail-closed when scp fails', () => {
    const ok = core.runGuestProvision(contract, { localScript: '/x.sh' }, { scpIntoImpl: () => ({ status: 0 }), sshExecImpl: () => ({ status: 0, stdout: 'done' }) });
    assert.equal(ok.ok, true);
    assert.equal(ok.phase, 'run');
    const bad = core.runGuestProvision(contract, { localScript: '/x.sh' }, { scpIntoImpl: () => ({ status: 1, stderr: 'scp fail' }), sshExecImpl: () => { throw new Error('must not run after scp failure'); } });
    assert.equal(bad.ok, false);
    assert.equal(bad.phase, 'scp');
  });

  // --- virtualbox-native adapter ---
  test('adapter resolveGuestSshTarget = NAT-forwarded loopback', () => {
    assert.deepEqual(vbox.resolveGuestSshTarget({ sshPort: 2222, guestUser: 'actor' }), { host: '127.0.0.1', port: 2222, user: 'actor' });
  });

  test('adapter createVm returns a contract-shaped handle from the bootstrap receipt', () => {
    const deps = { spawnSyncImpl: () => ({ status: 0, stdout: '', stderr: '' }), readFileSyncImpl: () => JSON.stringify({ credentialsFile: '/base/vm/.vm-credentials' }), bootstrapPath: '/x' };
    const vm = vbox.createVm({ vmName: 'vm', basefolder: '/base', guestUser: 'actor', sshPort: 2222 }, deps);
    assert.equal(vm.provider, 'virtualbox-native');
    assert.equal(vm.providerId, 'virtualbox');
    assert.equal(vm.credentialsFile, '/base/vm/.vm-credentials');
    assert.equal(vm.guestUser, 'actor');
    assert.equal(vm.sshPort, 2222);
  });

  test('adapter createVm is fail-closed when the bootstrap exits non-zero', () => {
    const deps = { spawnSyncImpl: () => ({ status: 1, stderr: 'boom' }), readFileSyncImpl: () => '{}', bootstrapPath: '/x' };
    assert.throws(() => vbox.createVm({ vmName: 'vm', basefolder: '/base' }, deps), /createVm failed/);
  });

  test('adapter destroyVm powers off then unregisters+deletes', () => {
    const subcmds = [];
    const deps = { spawnSyncImpl: (c, a) => { subcmds.push(a[0]); return { status: 0 }; }, vboxmanage: 'VBoxManage' };
    const r = vbox.destroyVm({ vmName: 'vm' }, deps);
    assert.deepEqual(subcmds, ['controlvm', 'unregistervm']);
    assert.equal(r.destroyed, true);
    assert.equal(r.providerId, 'virtualbox');
  });

  test('adapter destroyVm is fail-closed when unregister exits non-zero', () => {
    const deps = { spawnSyncImpl: (c, a) => (a[0] === 'unregistervm' ? { status: 1, stderr: 'locked' } : { status: 0 }), vboxmanage: 'VBoxManage' };
    assert.throws(() => vbox.destroyVm({ vmName: 'vm' }, deps), /destroyVm failed/);
  });

  // --- shared registry: defaultResolveAdapter + resolveProviderId dispatch by procedureKind prefix ---
  test('defaultResolveAdapter maps virtualbox -> vbox adapter, vmware -> vmware adapter, else throws', () => {
    const vboxAd = core.defaultResolveAdapter('virtualbox');
    assert.equal(typeof vboxAd.createVm, 'function');
    assert.equal(typeof vboxAd.resolveGuestSshTarget, 'function');
    assert.equal(typeof vboxAd.destroyVm, 'function');
    assert.equal(vboxAd.provider, 'virtualbox-native');
    const vmwareAd = core.defaultResolveAdapter('vmware');
    assert.equal(typeof vmwareAd.createVm, 'function');
    assert.equal(typeof vmwareAd.resolveGuestSshTarget, 'function');
    assert.equal(typeof vmwareAd.destroyVm, 'function');
    assert.throws(() => core.defaultResolveAdapter('parallels'), /No adapter registered/);
  });

  test('resolveProviderId maps the procedureKind prefix to the providerId', () => {
    assert.equal(core.resolveProviderId('virtualbox-vm-guest-ready-from-zero'), 'virtualbox');
    assert.equal(core.resolveProviderId('vmware-vm-guest-ready-from-zero'), 'vmware');
    assert.throws(() => core.resolveProviderId('parallels-x'), /Unsupported procedureKind/);
  });

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})();
