import * as fs from 'node:fs';
import { EventEmitter } from 'node:events';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require('../../scripts/runVirtualBoxVmGuestReadyFromZeroAutonomousDriver.js') as {
  cleanupPriorVmGuestReadyAttemptRuntimes: (
    options: Record<string, unknown>,
    deps?: Record<string, unknown>
  ) => Record<string, unknown>;
  runVirtualBoxVmGuestReadyFromZeroAutonomousDriver: (
    argv?: string[],
    deps?: Record<string, unknown>
  ) => Promise<Record<string, unknown>>;
};

function writeJson(filePath: string, value: Record<string, unknown>) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeCmdline(procRoot: string, processId: number, commandLine: string[]) {
  const cmdlinePath = path.join(procRoot, String(processId), 'cmdline');
  fs.mkdirSync(path.dirname(cmdlinePath), { recursive: true });
  fs.writeFileSync(cmdlinePath, `${commandLine.join('\u0000')}\u0000`, 'utf8');
}

describe('runVirtualBoxVmGuestReadyFromZeroAutonomousDriver script', () => {
  it('stops prior retained runtimes and frees the stale seed-server process before a new attempt starts', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-autonomous-driver-cleanup-'));
    const kickoffAttemptRoot = path.join(tempRoot, 'guest-kickoff-attempts');
    const procRoot = path.join(tempRoot, 'proc');
    const priorAttemptId = 'vihs-vm-guest-ready-from-zero-prior';
    const priorAttemptRoot = path.join(kickoffAttemptRoot, priorAttemptId);
    const reviewCaptureSessionPath = path.join(priorAttemptRoot, 'kickoff', 'review-capture-session.json');
    const captureFinalReceiptPath = path.join(priorAttemptRoot, 'full-attempt', 'review-capture-final.json');
    const operatorSessionPath = path.join(
      priorAttemptRoot,
      'full-attempt',
      'operator-event-recorder-session.json'
    );
    const seedServerReceiptPath = path.join(
      priorAttemptRoot,
      'kickoff',
      'autoinstall-seed-server-receipt.json'
    );

    writeJson(reviewCaptureSessionPath, {
      attemptId: priorAttemptId,
      processId: 111,
      finalReceiptPath: captureFinalReceiptPath
    });
    writeJson(operatorSessionPath, {
      attemptId: priorAttemptId,
      processId: 222,
      captureSessionReceiptPath: reviewCaptureSessionPath,
      finalReceiptPath: path.join(priorAttemptRoot, 'full-attempt', 'operator-event-recorder-final.json')
    });
    writeJson(seedServerReceiptPath, {
      seedId: `${priorAttemptId}-seed`,
      port: 3080
    });

    writeCmdline(procRoot, 111, [
      'dotnet',
      'ReviewCaptureEngine.dll',
      '--attempt-id',
      priorAttemptId
    ]);
    writeCmdline(procRoot, 222, [
      'powershell.exe',
      'recordWindowsHostOperatorEvents.ps1',
      priorAttemptId
    ]);
    writeCmdline(procRoot, 333, [
      'node',
      'runInstalledRuntimeUbuntuAutoinstallSeedServer.js',
      '--receipt-path',
      seedServerReceiptPath
    ]);

    const stoppedReviewCapture: Array<Record<string, unknown>> = [];
    const stoppedOperatorRecorder: Array<Record<string, unknown>> = [];
    const terminatedProcessIds: number[] = [];

    const receipt = script.cleanupPriorVmGuestReadyAttemptRuntimes(
      {
        kickoffAttemptRoot,
        excludeAttemptId: 'vihs-vm-guest-ready-from-zero-current'
      },
      {
        procRoot,
        stopVmAttemptReviewCaptureImpl: (options: Record<string, unknown>) => {
          stoppedReviewCapture.push(options);
          writeJson(captureFinalReceiptPath, {
            authorityStatus: 'authoritative'
          });
          fs.rmSync(path.join(procRoot, '111'), { recursive: true, force: true });
          return {
            authorityStatus: 'authoritative',
            finalReceiptPath: captureFinalReceiptPath
          };
        },
        stopVmAttemptOperatorEventRecorderImpl: (options: Record<string, unknown>) => {
          stoppedOperatorRecorder.push(options);
          fs.rmSync(path.join(procRoot, '222'), { recursive: true, force: true });
          return {
            authorityStatus: 'authoritative',
            finalReceiptPath: path.join(
              priorAttemptRoot,
              'full-attempt',
              'operator-event-recorder',
              'operator-event-recorder-final.json'
            )
          };
        },
        killImpl: (processId: number) => {
          terminatedProcessIds.push(processId);
        }
      }
    ) as {
      attempts: Array<Record<string, unknown>>;
    };

    expect(stoppedReviewCapture).toHaveLength(1);
    expect(stoppedReviewCapture[0]).toMatchObject({
      sessionReceiptPath: reviewCaptureSessionPath
    });
    expect(stoppedOperatorRecorder).toHaveLength(1);
    expect(stoppedOperatorRecorder[0]).toMatchObject({
      sessionReceiptPath: operatorSessionPath,
      captureFinalReceiptPath
    });
    expect(terminatedProcessIds).toEqual([333]);
    expect(receipt.attempts).toHaveLength(1);
    expect(receipt.attempts[0]).toMatchObject({
      attemptId: priorAttemptId
    });
  });

  it('ignores the current attempt when cleaning prior runtimes', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-autonomous-driver-current-'));
    const kickoffAttemptRoot = path.join(tempRoot, 'guest-kickoff-attempts');
    const procRoot = path.join(tempRoot, 'proc');
    const currentAttemptId = 'vihs-vm-guest-ready-from-zero-current';
    const currentAttemptRoot = path.join(kickoffAttemptRoot, currentAttemptId);

    writeJson(path.join(currentAttemptRoot, 'kickoff', 'review-capture-session.json'), {
      attemptId: currentAttemptId,
      processId: 444,
      finalReceiptPath: path.join(currentAttemptRoot, 'full-attempt', 'review-capture-final.json')
    });
    writeCmdline(procRoot, 444, [
      'dotnet',
      'ReviewCaptureEngine.dll',
      '--attempt-id',
      currentAttemptId
    ]);

    const receipt = script.cleanupPriorVmGuestReadyAttemptRuntimes(
      {
        kickoffAttemptRoot,
        excludeAttemptId: currentAttemptId
      },
      {
        procRoot,
        stopVmAttemptReviewCaptureImpl: () => {
          throw new Error('should not stop the current attempt');
        }
      }
    ) as {
      attempts: Array<Record<string, unknown>>;
    };

    expect(receipt.attempts).toEqual([]);
  });

  it('force-terminates a lingering review-capture engine when stop sealing times out', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-autonomous-driver-lingering-'));
    const kickoffAttemptRoot = path.join(tempRoot, 'guest-kickoff-attempts');
    const procRoot = path.join(tempRoot, 'proc');
    const priorAttemptId = 'vihs-vm-guest-ready-from-zero-lingering';
    const priorAttemptRoot = path.join(kickoffAttemptRoot, priorAttemptId);
    const reviewCaptureSessionPath = path.join(priorAttemptRoot, 'kickoff', 'review-capture-session.json');

    writeJson(reviewCaptureSessionPath, {
      attemptId: priorAttemptId,
      processId: 555,
      finalReceiptPath: path.join(priorAttemptRoot, 'full-attempt', 'review-capture-final.json')
    });
    writeCmdline(procRoot, 555, [
      'dotnet',
      'ReviewCaptureEngine.dll',
      '--attempt-id',
      priorAttemptId
    ]);

    const terminatedProcessIds: number[] = [];

    const receipt = script.cleanupPriorVmGuestReadyAttemptRuntimes(
      {
        kickoffAttemptRoot,
        excludeAttemptId: null
      },
      {
        procRoot,
        stopVmAttemptReviewCaptureImpl: () => ({
          authorityStatus: 'non-authoritative',
          finalStatus: 'poisoned',
          finalReceiptPath: path.join(priorAttemptRoot, 'full-attempt', 'review-capture-final.json')
        }),
        killImpl: (processId: number) => {
          terminatedProcessIds.push(processId);
        }
      }
    ) as {
      attempts: Array<Record<string, unknown>>;
    };

    expect(terminatedProcessIds).toEqual([555]);
    expect(receipt.attempts).toHaveLength(1);
    expect(receipt.attempts[0]).toMatchObject({
      attemptId: priorAttemptId,
      reviewCaptureTermination: {
        status: 'terminated',
        processId: 555
      }
    });
  });

  it('passes the resolved attempt id through to the child lane process', async () => {
    const spawned: Array<{ command: string; args: string[] }> = [];
    const stdout = new EventEmitter();
    const stderr = new EventEmitter();
    const child = new EventEmitter() as EventEmitter & {
      stdout: EventEmitter;
      stderr: EventEmitter;
    };
    child.stdout = stdout;
    child.stderr = stderr;

    const receipt = await script.runVirtualBoxVmGuestReadyFromZeroAutonomousDriver(
      ['--procedure-profile', '/tmp/procedure-profile.json', '--json'],
      {
        parseProcedureArgsImpl: () => ({
          helpRequested: false,
          json: true,
          procedureProfilePath: '/tmp/procedure-profile.json'
        }),
        resolveEffectiveOptionsImpl: () => ({
          attemptId: 'vihs-vm-guest-ready-from-zero-driver-test',
          outputDirectory: '/tmp/driver-output',
          files: {
            receiptPath: '/tmp/driver-output/virtualbox-vm-guest-ready-from-zero-receipt.json'
          },
          procedureProfile: {
            fixtureArtifactRoots: {
              vmGuestKickoffAttemptRoot: '/tmp/guest-kickoff-attempts'
            }
          }
        }),
        requestVmAttemptOperatorControlActionImpl: () => ({ status: 'requested' }),
        cleanupReviewCaptureHostSurfaceWindowsImpl: () => ({ cleanedAtUtc: '2026-04-13T08:00:00.000Z' }),
        cleanupPriorVmGuestReadyAttemptRuntimesImpl: () => ({ attempts: [] }),
        existsSyncImpl: () => false,
        spawnImpl: (command: string, args: string[]) => {
          spawned.push({ command, args });
          queueMicrotask(() => {
            child.emit('exit', 0, null);
          });
          return child;
        }
      }
    );

    expect(spawned).toHaveLength(1);
    expect(spawned[0].args).toContain('--attempt-id');
    expect(spawned[0].args).toContain('vihs-vm-guest-ready-from-zero-driver-test');
    expect(receipt).toMatchObject({
      attemptId: 'vihs-vm-guest-ready-from-zero-driver-test',
      status: 'completed'
    });
  });
});
