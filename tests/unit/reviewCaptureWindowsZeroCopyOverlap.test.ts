import { describe, expect, it } from 'vitest';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { classifyRawOperatorEvents } = require('../../scripts/reviewCaptureWindowsZeroCopyEventWindowClassifier.js');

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

describe('Windows zero-copy persisted-range intent overlap', () => {
  it('retains separate trigger identity while sharing one persist intent for the same current-plus-next block pair', () => {
    const classification = classifyRawOperatorEvents(
      [
        buildEvent({ kind: 'click', relativeMilliseconds: 0, buttonId: 1, transitionId: 1 }),
        buildEvent({
          kind: 'cursor-sample',
          relativeMilliseconds: 130,
          sourceCursorX: 108,
          sourceCursorY: 100,
          pointerStatusFlags: 1
        }),
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 160,
          buttonId: 1,
          transitionId: 2,
          sourceCursorX: 108,
          sourceCursorY: 100
        }),
        buildEvent({ kind: 'click', relativeMilliseconds: 220, buttonId: 1, transitionId: 1 }),
        buildEvent({
          kind: 'cursor-sample',
          relativeMilliseconds: 360,
          sourceCursorX: 109,
          sourceCursorY: 100,
          pointerStatusFlags: 1
        }),
        buildEvent({
          kind: 'click',
          relativeMilliseconds: 380,
          buttonId: 1,
          transitionId: 2,
          sourceCursorX: 109,
          sourceCursorY: 100
        })
      ],
      {
        attemptId: 'mprr-event-window-overlap-smoke',
        blockDurationMilliseconds: 500
      }
    );

    expect(classification.eventWindowCount).toBe(2);
    expect(classification.persistIntentCount).toBe(1);
    expect(classification.sharedPersistIntentCount).toBe(1);
    expect(classification.eventWindows.map((entry: { eventWindowId: string }) => entry.eventWindowId)).toEqual([
      'event-window-0001',
      'event-window-0002'
    ]);
    expect(classification.eventWindows).toMatchObject([
      {
        classification: 'sustained-mouse-drag',
        currentBlockId: 0,
        reservedNextBlockId: 1,
        persistSetId: 'persist-set-000000-000001'
      },
      {
        classification: 'sustained-mouse-drag',
        currentBlockId: 0,
        reservedNextBlockId: 1,
        persistSetId: 'persist-set-000000-000001'
      }
    ]);
    expect(classification.persistIntents).toMatchObject([
      {
        persistSetId: 'persist-set-000000-000001',
        currentBlockId: 0,
        reservedNextBlockId: 1,
        eventWindowIds: ['event-window-0001', 'event-window-0002']
      }
    ]);
    expect(
      classification.eventWindowJournalEntries
        .filter((entry: { entryKind: string }) => entry.entryKind === 'persist-intent-reused')
        .map((entry: { eventWindowId: string }) => entry.eventWindowId)
    ).toEqual(['event-window-0002']);
  });
});
