import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  classifyRawOperatorEvents,
  governedEventWindowThresholds
} = require('../../scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js');

function buildEvent(overrides: Record<string, unknown>) {
  return {
    schemaVersion: 'windows-host-operator-event-v1',
    kind: 'cursor-sample',
    relativeMilliseconds: 0,
    sourceCursorX: 100,
    sourceCursorY: 100,
    pointerStatusFlags: 0,
    buttonId: 0,
    transitionId: 0,
    modifierFlags: 0,
    keyTransitionId: 0,
    keyboardDeviceClass: 0,
    keyCode: 0,
    unicodeScalar: 0,
    ...overrides
  };
}

describe('Windows zero-copy event-window classifier', () => {
  it('classifies one sustained mouse hold and emits one current-plus-next persist intent', () => {
    const classification = classifyRawOperatorEvents(
      [
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 0,
          buttonId: 1,
          transitionId: 1
        }),
        buildEvent({
          kind: 'cursor-sample',
          relativeMilliseconds: 40,
          sourceCursorX: 101,
          sourceCursorY: 100,
          pointerStatusFlags: 1
        }),
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 140,
          buttonId: 1,
          transitionId: 2,
          sourceCursorX: 101,
          sourceCursorY: 100
        })
      ],
      {
        attemptId: 'mprr-event-window-hold-smoke',
        blockDurationMilliseconds: 500
      }
    );

    expect(classification.thresholds.pointerDebounceMilliseconds).toBe(
      governedEventWindowThresholds.pointerDebounceMilliseconds
    );
    expect(classification.eventWindowCount).toBe(1);
    expect(classification.sustainedMouseDownCount).toBe(1);
    expect(classification.sustainedMouseDragCount).toBe(0);
    expect(classification.sustainedMouseDragWithKeystrokesCount).toBe(0);
    expect(classification.persistIntentCount).toBe(1);
    expect(classification.eventWindows).toMatchObject([
      {
        classification: 'sustained-mouse-down',
        buttonId: 1,
        startedAtRelativeMilliseconds: 0,
        endedAtRelativeMilliseconds: 140,
        quietWindowClosedAtRelativeMilliseconds: 215,
        currentBlockId: 0,
        reservedNextBlockId: 1,
        persistSetId: 'persist-set-000000-000001',
        keyboardTransitionCount: 0
      }
    ]);
    expect(classification.persistIntents).toMatchObject([
      {
        persistSetId: 'persist-set-000000-000001',
        currentBlockId: 0,
        reservedNextBlockId: 1,
        eventWindowIds: ['event-window-0001']
      }
    ]);
    expect(
      classification.eventWindowJournalEntries.map((entry: { entryKind: string }) => entry.entryKind)
    ).toEqual([
      'event-window-created',
      'persist-intent-created',
      'event-window-completed'
    ]);
  });

  it('classifies one sustained drag with keyboard transitions using the governed thresholds', () => {
    const classification = classifyRawOperatorEvents(
      [
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 0,
          buttonId: 1,
          transitionId: 1
        }),
        buildEvent({
          kind: 'cursor-sample',
          relativeMilliseconds: 60,
          sourceCursorX: 103,
          sourceCursorY: 103,
          pointerStatusFlags: 1
        }),
        buildEvent({
          kind: 'cursor-sample',
          relativeMilliseconds: 130,
          sourceCursorX: 108,
          sourceCursorY: 100,
          pointerStatusFlags: 1
        }),
        buildEvent({
          kind: 'keyboard',
          relativeMilliseconds: 150,
          keyTransitionId: 1,
          keyboardDeviceClass: 1,
          keyCode: 65,
          unicodeScalar: 65
        }),
        buildEvent({
          kind: 'keyboard',
          relativeMilliseconds: 170,
          keyTransitionId: 2,
          keyboardDeviceClass: 1,
          keyCode: 65,
          unicodeScalar: 65
        }),
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 220,
          buttonId: 1,
          transitionId: 2,
          sourceCursorX: 108,
          sourceCursorY: 100
        })
      ],
      {
        attemptId: 'mprr-event-window-drag-keys-smoke',
        blockDurationMilliseconds: 500
      }
    );

    expect(classification.eventWindowCount).toBe(1);
    expect(classification.sustainedMouseDownCount).toBe(0);
    expect(classification.sustainedMouseDragCount).toBe(0);
    expect(classification.sustainedMouseDragWithKeystrokesCount).toBe(1);
    expect(classification.eventWindows).toMatchObject([
      {
        classification: 'sustained-mouse-drag-with-keystrokes',
        startedAtRelativeMilliseconds: 0,
        endedAtRelativeMilliseconds: 220,
        quietWindowClosedAtRelativeMilliseconds: 295,
        currentBlockId: 0,
        reservedNextBlockId: 1,
        keyboardTransitionCount: 2
      }
    ]);
    expect(classification.eventWindows[0].maxDragDistancePixels).toBeGreaterThanOrEqual(6);
    expect(classification.eventWindows[0].keyboardTransitions).toMatchObject([
      { relativeMilliseconds: 150, keyTransitionId: 1, keyCode: 65, unicodeScalar: 65 },
      { relativeMilliseconds: 170, keyTransitionId: 2, keyCode: 65, unicodeScalar: 65 }
    ]);
    expect(classification.actionLogEntries).toMatchObject([
      {
        actionKind: 'sustained-mouse-drag-with-keystrokes',
        persistSetId: 'persist-set-000000-000001'
      }
    ]);
  });

  it('debounces one short pointer sequence and does not classify it as one sustained event', () => {
    const classification = classifyRawOperatorEvents(
      [
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 0,
          buttonId: 1,
          transitionId: 1
        }),
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 30,
          buttonId: 1,
          transitionId: 2
        })
      ],
      {
        attemptId: 'mprr-event-window-debounce-smoke',
        blockDurationMilliseconds: 500
      }
    );

    expect(classification.eventWindowCount).toBe(0);
    expect(classification.debouncedPointerSequenceCount).toBe(1);
    expect(classification.discardedUnsustainedPointerSequenceCount).toBe(0);
    expect(classification.persistIntentCount).toBe(0);
    expect(classification.eventWindowJournalEntries).toMatchObject([
      {
        entryKind: 'pointer-session-debounced',
        durationMilliseconds: 30
      }
    ]);
  });
});
