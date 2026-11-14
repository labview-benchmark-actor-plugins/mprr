import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  buildOperatorEventRecorderPaths,
  startVmAttemptOperatorEventRecorder
} = require('../../scripts/startVmAttemptOperatorEventRecorder.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { stopVmAttemptOperatorEventRecorder } = require('../../scripts/stopVmAttemptOperatorEventRecorder.js');

describe('VM attempt operator-event recorder scripts', () => {
  it('writes one detached running-session receipt for the host operator-event recorder', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-event-start-'));
    const outputDirectory = path.join(tempRoot, 'attempt-output');
    const sessionReceiptPath = path.join(tempRoot, 'session', 'operator-event-recorder-session.json');
    const spawnCalls: Array<{ command: string; args: string[] }> = [];

    const receipt = startVmAttemptOperatorEventRecorder(
      {
        attemptId: 'attempt-operator-123',
        outputDirectory,
        captureSessionReceiptPath: path.join(tempRoot, 'review-capture-session.json'),
        sessionReceiptPath,
        sourceMonitorBoundsJson: JSON.stringify({ x: 0, y: 0, width: 1280, height: 800 }),
        pollIntervalMs: 25
      },
      {
        now: new Date('2026-04-11T04:00:00.000Z'),
        translateLinuxPathToWindowsImpl: (candidatePath: string) =>
          `WIN:${candidatePath.replaceAll('/', '\\')}`,
        spawnImpl: (command: string, args: string[]) => {
          spawnCalls.push({ command, args });
          return { pid: 54321, unref() {} };
        }
      }
    );

    expect(receipt.processId).toBe(54321);
    expect(receipt.status).toBe('running');
    expect(receipt.outputDirectory).toBe(outputDirectory);
    expect(receipt.sourceMonitorBounds).toEqual({ x: 0, y: 0, width: 1280, height: 800 });
    expect(receipt.pollIntervalMs).toBe(25);
    expect(receipt.sessionReceiptPath).toBe(sessionReceiptPath);
    expect(fs.existsSync(sessionReceiptPath)).toBe(true);
    expect(spawnCalls).toHaveLength(1);
    expect(spawnCalls[0]?.command).toBe('powershell.exe');
    expect(spawnCalls[0]?.args).toContain('-File');
    expect(spawnCalls[0]?.args).toContain('-CaptureBoundsJson');
    expect(spawnCalls[0]?.args).toContain('{"x":0,"y":0,"width":1280,"height":800}');
    expect(spawnCalls[0]?.args).toContain('-PollIntervalMilliseconds');
    expect(spawnCalls[0]?.args).toContain('25');
  });

  it('retains one authoritative final receipt when recorder summary and transport packaging succeed', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-event-stop-'));
    const outputDirectory = path.join(tempRoot, 'attempt-output');
    const paths = buildOperatorEventRecorderPaths(outputDirectory);
    const sessionReceiptPath = path.join(tempRoot, 'operator-event-recorder-session.json');
    const captureSessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'review-capture-final.json');

    fs.mkdirSync(paths.recorderDirectory, { recursive: true });
    fs.writeFileSync(paths.rawEventLogPath, '{"kind":"cursor-sample"}\n', 'utf8');
    fs.writeFileSync(
      paths.summaryPath,
      `${JSON.stringify({
        schemaVersion: 'windows-host-operator-event-recorder-summary-v1',
        totalCapturedInputEventCount: 3,
        cursorSampleCount: 1,
        clickCount: 1,
        keyboardCount: 1,
        unsupportedKeyboardEventCount: 0
      })}\n`,
      'utf8'
    );
    fs.writeFileSync(
      sessionReceiptPath,
      `\ufeff${JSON.stringify({
        schemaVersion: 'vm-attempt-operator-event-recorder-session-v1',
        attemptId: 'attempt-operator-123',
        processId: 54321,
        outputDirectory,
        captureSessionReceiptPath,
        sourceMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
        pollIntervalMs: 25,
        rawEventLogPath: paths.rawEventLogPath,
        summaryPath: paths.summaryPath,
        stopFilePath: paths.stopFilePath,
        stdoutLogPath: paths.stdoutLogPath,
        stderrLogPath: paths.stderrLogPath,
        transportOutputDirectory: paths.transportOutputDirectory,
        expectedTransportReceiptPath: paths.transportReceiptPath,
        expectedClassifierReceiptPath: paths.classifierReceiptPath,
        expectedEventWindowJournalPath: paths.eventWindowJournalPath,
        expectedActionLogPath: paths.actionLogPath,
        expectedPersistedRangeIntentsPath: paths.persistedRangeIntentsPath,
        expectedFixtureManifestPath: paths.fixtureManifestPath,
        expectedCaptureBusPath: paths.captureBusPath,
        finalReceiptPath: paths.finalReceiptPath
      }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(
      captureSessionReceiptPath,
      `${JSON.stringify({
        targetFps: 12
      })}\n`,
      'utf8'
    );
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({
        authorityStatus: 'authoritative',
        finalStatus: 'sealed',
        frameCount: 48
      })}\n`,
      'utf8'
    );

    const receipt = stopVmAttemptOperatorEventRecorder(
      {
        sessionReceiptPath,
        captureSessionReceiptPath,
        captureFinalReceiptPath,
        reason: 'attempt-sealed',
        waitMs: 0
      },
      {
        isProcessRunningImpl: () => false,
        getProcessStateImpl: () => null,
        classifyRawOperatorEventLogImpl: () => ({
          classifierReceiptPath: paths.classifierReceiptPath,
          eventWindowJournalPath: paths.eventWindowJournalPath,
          actionLogPath: paths.actionLogPath,
          persistedRangeIntentsPath: paths.persistedRangeIntentsPath,
          eventWindowCount: 1,
          sustainedMouseDownCount: 0,
          sustainedMouseDragCount: 1,
          sustainedMouseDragWithKeystrokesCount: 0,
          persistIntentCount: 1,
          sharedPersistIntentCount: 0
        }),
        buildTransportRecorderAssemblyImpl: () => '/tmp/ReviewCaptureTransportRecorder.dll',
        spawnSyncImpl: () => ({
          status: 0,
          stdout: JSON.stringify({
            receiptPath: 'operator-event-transport-receipt.json',
            fixtureManifestPath: 'fixture-manifest.json',
            captureBusPath: 'capture-bus.jsonl',
            packetCount: 5,
            cursorSampleCount: 1,
            clickCount: 1,
            keyboardCount: 1,
            governedTriggerCount: 2
          }),
          stderr: ''
        })
      }
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(receipt.status).toBe('sealed');
    expect(receipt.classifier.eventWindowCount).toBe(1);
    expect(receipt.classifier.persistIntentCount).toBe(1);
    expect(receipt.transport.packetCount).toBe(5);
    expect(receipt.transport.governedTriggerCount).toBe(2);
    expect(receipt.summary.totalCapturedInputEventCount).toBe(3);
    expect(receipt.files.classifierReceiptPath).toBe(paths.classifierReceiptPath);
    expect(receipt.files.eventWindowJournalPath).toBe(paths.eventWindowJournalPath);
    expect(receipt.files.actionLogPath).toBe(paths.actionLogPath);
    expect(receipt.files.persistedRangeIntentsPath).toBe(paths.persistedRangeIntentsPath);
    expect(fs.existsSync(paths.finalReceiptPath)).toBe(true);
  });

  it('updates live progress with wait-budget detail and eta while recorder sealing is still running', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-operator-event-stop-progress-'));
    const outputDirectory = path.join(tempRoot, 'attempt-output');
    const paths = buildOperatorEventRecorderPaths(outputDirectory);
    const sessionReceiptPath = path.join(tempRoot, 'operator-event-recorder-session.json');
    const captureSessionReceiptPath = path.join(tempRoot, 'review-capture-session.json');
    const captureFinalReceiptPath = path.join(tempRoot, 'review-capture-final.json');
    const progressStatePath = path.join(outputDirectory, 'vm-live-progress-state.json');

    fs.mkdirSync(paths.recorderDirectory, { recursive: true });
    fs.writeFileSync(paths.rawEventLogPath, '{"kind":"cursor-sample"}\n', 'utf8');
    fs.writeFileSync(
      paths.summaryPath,
      `${JSON.stringify({
        schemaVersion: 'windows-host-operator-event-recorder-summary-v1',
        totalCapturedInputEventCount: 1,
        cursorSampleCount: 1,
        clickCount: 0,
        keyboardCount: 0,
        unsupportedKeyboardEventCount: 0
      })}\n`,
      'utf8'
    );
    fs.writeFileSync(
      sessionReceiptPath,
      `${JSON.stringify({
        schemaVersion: 'vm-attempt-operator-event-recorder-session-v1',
        attemptId: 'attempt-operator-progress-123',
        processId: 54321,
        outputDirectory,
        captureSessionReceiptPath,
        sourceMonitorBounds: { x: 0, y: 0, width: 1280, height: 800 },
        pollIntervalMs: 25,
        rawEventLogPath: paths.rawEventLogPath,
        summaryPath: paths.summaryPath,
        stopFilePath: paths.stopFilePath,
        stdoutLogPath: paths.stdoutLogPath,
        stderrLogPath: paths.stderrLogPath,
        transportOutputDirectory: paths.transportOutputDirectory,
        expectedTransportReceiptPath: paths.transportReceiptPath,
        expectedClassifierReceiptPath: paths.classifierReceiptPath,
        expectedEventWindowJournalPath: paths.eventWindowJournalPath,
        expectedActionLogPath: paths.actionLogPath,
        expectedPersistedRangeIntentsPath: paths.persistedRangeIntentsPath,
        expectedFixtureManifestPath: paths.fixtureManifestPath,
        expectedCaptureBusPath: paths.captureBusPath,
        finalReceiptPath: paths.finalReceiptPath,
        liveProgressStatePath: progressStatePath
      }, null, 2)}\n`,
      'utf8'
    );
    fs.writeFileSync(captureSessionReceiptPath, `${JSON.stringify({ targetFps: 12 })}\n`, 'utf8');
    fs.writeFileSync(
      captureFinalReceiptPath,
      `${JSON.stringify({
        authorityStatus: 'authoritative',
        finalStatus: 'sealed',
        frameCount: 24
      })}\n`,
      'utf8'
    );

    let nowMs = 1000;
    const progressSnapshots: any[] = [];
    const progressWrites: string[] = [];
    const receipt = stopVmAttemptOperatorEventRecorder(
      {
        sessionReceiptPath,
        captureSessionReceiptPath,
        captureFinalReceiptPath,
        reason: 'attempt-sealed',
        waitMs: 5000,
        progressStatePath,
        progressIntervalMs: 1000,
        progressOutput: {
          write: (value: string) => {
            progressWrites.push(value);
          }
        }
      },
      {
        nowMsImpl: () => nowMs,
        sleepImpl: () => {
          nowMs += 1000;
        },
        isProcessRunningImpl: () => nowMs < 3500,
        getProcessStateImpl: () => 'S',
        classifyRawOperatorEventLogImpl: () => ({
          classifierReceiptPath: paths.classifierReceiptPath,
          eventWindowJournalPath: paths.eventWindowJournalPath,
          actionLogPath: paths.actionLogPath,
          persistedRangeIntentsPath: paths.persistedRangeIntentsPath,
          eventWindowCount: 1,
          sustainedMouseDownCount: 1,
          sustainedMouseDragCount: 0,
          sustainedMouseDragWithKeystrokesCount: 0,
          persistIntentCount: 1,
          sharedPersistIntentCount: 0
        }),
        buildTransportRecorderAssemblyImpl: () => '/tmp/ReviewCaptureTransportRecorder.dll',
        spawnSyncImpl: () => ({
          status: 0,
          stdout: JSON.stringify({
            receiptPath: 'operator-event-transport-receipt.json',
            fixtureManifestPath: 'fixture-manifest.json',
            captureBusPath: 'capture-bus.jsonl',
            packetCount: 2,
            cursorSampleCount: 1,
            clickCount: 0,
            keyboardCount: 0,
            governedTriggerCount: 1
          }),
          stderr: ''
        }),
        writeFileSyncImpl: (filePath: string, value: string, encoding: BufferEncoding) => {
          fs.writeFileSync(filePath, value, encoding);
          if (filePath === progressStatePath) {
            progressSnapshots.push(JSON.parse(value));
          }
        }
      }
    );

    const runningSnapshot = progressSnapshots.find(
      (snapshot) =>
        snapshot.currentPhase?.id === 'operator-event-recorder-stop'
        && snapshot.currentPhase?.status === 'running'
        && typeof snapshot.currentPhase?.detail === 'string'
        && snapshot.currentPhase.detail.includes('eta<=')
        && Number(snapshot.currentPhase?.progressPercent ?? 0) > 0
    );

    expect(receipt.authorityStatus).toBe('authoritative');
    expect(runningSnapshot).toBeTruthy();
    expect(progressWrites.some((entry) => entry.includes('[operator-event-recorder-stop-progress]'))).toBe(
      true
    );
  });
});
