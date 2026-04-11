#!/usr/bin/env node

const fs = require('node:fs');
const path = require('node:path');

const governedEventWindowThresholds = Object.freeze({
  pointerDebounceMilliseconds: 50,
  sustainedHoldThresholdMilliseconds: 100,
  dragThresholdPixels: 6,
  quietWindowMilliseconds: 75,
  blockDurationMilliseconds: 45_000
});

function readJsonLines(filePath) {
  return fs
    .readFileSync(filePath, 'utf8')
    .replace(/^\uFEFF/, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function toFiniteInteger(value, fallback = 0) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  return fallback;
}

function loadRawOperatorEvents(eventLogPath) {
  const absolutePath = path.resolve(eventLogPath);
  if (!fs.existsSync(absolutePath)) {
    throw new Error(`Raw operator-event log is missing at ${absolutePath}.`);
  }

  return readJsonLines(absolutePath).map((entry, index) => ({
    schemaVersion: String(entry.schemaVersion ?? ''),
    kind: String(entry.kind ?? ''),
    relativeMilliseconds: toFiniteInteger(entry.relativeMilliseconds),
    sourceCursorX: toFiniteInteger(entry.sourceCursorX),
    sourceCursorY: toFiniteInteger(entry.sourceCursorY),
    pointerStatusFlags: toFiniteInteger(entry.pointerStatusFlags),
    buttonId: toFiniteInteger(entry.buttonId),
    transitionId: toFiniteInteger(entry.transitionId),
    modifierFlags: toFiniteInteger(entry.modifierFlags),
    keyTransitionId: toFiniteInteger(entry.keyTransitionId),
    keyboardDeviceClass: toFiniteInteger(entry.keyboardDeviceClass),
    keyCode: toFiniteInteger(entry.keyCode),
    unicodeScalar: toFiniteInteger(entry.unicodeScalar),
    ordinal: index
  }));
}

function normalizeOptions(options = {}) {
  return {
    pointerDebounceMilliseconds:
      options.pointerDebounceMilliseconds ?? governedEventWindowThresholds.pointerDebounceMilliseconds,
    sustainedHoldThresholdMilliseconds:
      options.sustainedHoldThresholdMilliseconds
      ?? governedEventWindowThresholds.sustainedHoldThresholdMilliseconds,
    dragThresholdPixels:
      options.dragThresholdPixels ?? governedEventWindowThresholds.dragThresholdPixels,
    quietWindowMilliseconds:
      options.quietWindowMilliseconds ?? governedEventWindowThresholds.quietWindowMilliseconds,
    blockDurationMilliseconds:
      options.blockDurationMilliseconds ?? governedEventWindowThresholds.blockDurationMilliseconds,
    attemptId: options.attemptId ?? 'mprr-windows-zero-copy-event-window-classifier'
  };
}

function buildEventWindowId(ordinal) {
  return `event-window-${String(ordinal).padStart(4, '0')}`;
}

function buildPersistSetId(currentBlockId, reservedNextBlockId) {
  return `persist-set-${String(currentBlockId).padStart(6, '0')}-${String(reservedNextBlockId).padStart(6, '0')}`;
}

function calculateDistancePixels(anchorX, anchorY, cursorX, cursorY) {
  const dx = cursorX - anchorX;
  const dy = cursorY - anchorY;
  return Math.sqrt((dx * dx) + (dy * dy));
}

function sortRawEvents(rawEvents) {
  return [...rawEvents].sort((left, right) => {
    if (left.relativeMilliseconds !== right.relativeMilliseconds) {
      return left.relativeMilliseconds - right.relativeMilliseconds;
    }

    return toFiniteInteger(left.ordinal) - toFiniteInteger(right.ordinal);
  });
}

function classifyRawOperatorEvents(rawEvents, options = {}) {
  const resolvedOptions = normalizeOptions(options);
  const orderedEvents = sortRawEvents(rawEvents);
  const activeSessionsByButton = new Map();
  const persistIntentByKey = new Map();
  const eventWindows = [];
  const eventWindowJournalEntries = [];
  const actionLogEntries = [];

  const counters = {
    pointerSessionCount: 0,
    debouncedPointerSequenceCount: 0,
    discardedUnsustainedPointerSequenceCount: 0,
    sustainedMouseDownCount: 0,
    sustainedMouseDragCount: 0,
    sustainedMouseDragWithKeystrokesCount: 0
  };

  function finalizeSession(session, finalizedAtMilliseconds) {
    if (!session || session.finalized) {
      return;
    }

    session.finalized = true;
    activeSessionsByButton.delete(session.buttonId);

    const endedAtMilliseconds =
      session.releasedAtMilliseconds
      ?? session.lastEventMilliseconds
      ?? session.startedAtMilliseconds;
    const quietWindowClosedAtMilliseconds = finalizedAtMilliseconds;
    const durationMilliseconds = Math.max(0, endedAtMilliseconds - session.startedAtMilliseconds);

    if (durationMilliseconds < resolvedOptions.pointerDebounceMilliseconds) {
      counters.debouncedPointerSequenceCount += 1;
      eventWindowJournalEntries.push({
        schemaVersion: 'mprr-windows-zero-copy-event-window-journal-v1',
        entryKind: 'pointer-session-debounced',
        buttonId: session.buttonId,
        startedAtRelativeMilliseconds: session.startedAtMilliseconds,
        endedAtRelativeMilliseconds: endedAtMilliseconds,
        durationMilliseconds
      });
      return;
    }

    if (durationMilliseconds < resolvedOptions.sustainedHoldThresholdMilliseconds) {
      counters.discardedUnsustainedPointerSequenceCount += 1;
      eventWindowJournalEntries.push({
        schemaVersion: 'mprr-windows-zero-copy-event-window-journal-v1',
        entryKind: 'pointer-session-discarded-unsustained',
        buttonId: session.buttonId,
        startedAtRelativeMilliseconds: session.startedAtMilliseconds,
        endedAtRelativeMilliseconds: endedAtMilliseconds,
        durationMilliseconds
      });
      return;
    }

    const maxDragDistancePixels = Number(session.maxDragDistancePixels.toFixed(3));
    let classification = 'sustained-mouse-down';
    if (maxDragDistancePixels >= resolvedOptions.dragThresholdPixels) {
      classification = session.keyboardTransitions.length > 0
        ? 'sustained-mouse-drag-with-keystrokes'
        : 'sustained-mouse-drag';
    }

    switch (classification) {
      case 'sustained-mouse-down':
        counters.sustainedMouseDownCount += 1;
        break;
      case 'sustained-mouse-drag':
        counters.sustainedMouseDragCount += 1;
        break;
      case 'sustained-mouse-drag-with-keystrokes':
        counters.sustainedMouseDragWithKeystrokesCount += 1;
        break;
      default:
        break;
    }

    const currentBlockId = Math.floor(
      session.startedAtMilliseconds / resolvedOptions.blockDurationMilliseconds
    );
    const reservedNextBlockId = currentBlockId + 1;
    const persistSetKey = `${currentBlockId}:${reservedNextBlockId}`;
    let persistIntent = persistIntentByKey.get(persistSetKey);
    const persistIntentCreated = !persistIntent;
    if (!persistIntent) {
      persistIntent = {
        persistSetId: buildPersistSetId(currentBlockId, reservedNextBlockId),
        persistenceIntent: 'pin-current-and-reserve-next',
        blockDurationMilliseconds: resolvedOptions.blockDurationMilliseconds,
        currentBlockId,
        reservedNextBlockId,
        eventWindowIds: []
      };
      persistIntentByKey.set(persistSetKey, persistIntent);
    }

    counters.pointerSessionCount += 1;
    const eventWindowId = buildEventWindowId(counters.pointerSessionCount);
    persistIntent.eventWindowIds.push(eventWindowId);

    const eventWindow = {
      schemaVersion: 'mprr-windows-zero-copy-event-window-v1',
      eventWindowId,
      eventSource: 'operator',
      classification,
      buttonId: session.buttonId,
      startedAtRelativeMilliseconds: session.startedAtMilliseconds,
      endedAtRelativeMilliseconds: endedAtMilliseconds,
      quietWindowClosedAtRelativeMilliseconds: quietWindowClosedAtMilliseconds,
      durationMilliseconds,
      pointerAnchor: {
        x: session.anchorX,
        y: session.anchorY
      },
      pointerEnd: {
        x: session.lastCursorX,
        y: session.lastCursorY
      },
      maxDragDistancePixels,
      cursorSampleCount: session.cursorSampleCount,
      keyboardTransitionCount: session.keyboardTransitions.length,
      modifierFlagsAtPress: session.modifierFlagsAtPress,
      persistSetId: persistIntent.persistSetId,
      currentBlockId,
      reservedNextBlockId,
      keyboardTransitions: session.keyboardTransitions
    };

    eventWindows.push(eventWindow);
    eventWindowJournalEntries.push({
      schemaVersion: 'mprr-windows-zero-copy-event-window-journal-v1',
      entryKind: 'event-window-created',
      eventWindowId,
      classification,
      buttonId: session.buttonId,
      startedAtRelativeMilliseconds: session.startedAtMilliseconds,
      currentBlockId,
      reservedNextBlockId
    });
    eventWindowJournalEntries.push({
      schemaVersion: 'mprr-windows-zero-copy-event-window-journal-v1',
      entryKind: persistIntentCreated ? 'persist-intent-created' : 'persist-intent-reused',
      eventWindowId,
      persistSetId: persistIntent.persistSetId,
      currentBlockId,
      reservedNextBlockId,
      relatedEventWindowIds: [...persistIntent.eventWindowIds]
    });
    eventWindowJournalEntries.push({
      schemaVersion: 'mprr-windows-zero-copy-event-window-journal-v1',
      entryKind: 'event-window-completed',
      eventWindowId,
      classification,
      endedAtRelativeMilliseconds: endedAtMilliseconds,
      quietWindowClosedAtRelativeMilliseconds: quietWindowClosedAtMilliseconds,
      keyboardTransitionCount: session.keyboardTransitions.length,
      maxDragDistancePixels
    });

    actionLogEntries.push({
      schemaVersion: 'mprr-windows-zero-copy-action-log-v1',
      actionId: `action-${String(actionLogEntries.length + 1).padStart(4, '0')}`,
      eventWindowId,
      actionKind: classification,
      buttonId: session.buttonId,
      startedAtRelativeMilliseconds: session.startedAtMilliseconds,
      endedAtRelativeMilliseconds: endedAtMilliseconds,
      quietWindowClosedAtRelativeMilliseconds: quietWindowClosedAtMilliseconds,
      pointerAnchor: {
        x: session.anchorX,
        y: session.anchorY
      },
      pointerEnd: {
        x: session.lastCursorX,
        y: session.lastCursorY
      },
      maxDragDistancePixels,
      keyboardTransitions: session.keyboardTransitions,
      persistSetId: persistIntent.persistSetId
    });
  }

  function finalizeReadySessions(currentRelativeMilliseconds) {
    for (const session of [...activeSessionsByButton.values()]) {
      if (
        session.releasedAtMilliseconds !== null
        && session.quietWindowClosedAtMilliseconds <= currentRelativeMilliseconds
      ) {
        finalizeSession(session, session.quietWindowClosedAtMilliseconds);
      }
    }
  }

  for (const event of orderedEvents) {
    finalizeReadySessions(event.relativeMilliseconds);

    if (event.kind === 'click') {
      if (event.transitionId === 1) {
        const existing = activeSessionsByButton.get(event.buttonId);
        if (existing) {
          finalizeSession(existing, Math.max(
            existing.quietWindowClosedAtMilliseconds ?? event.relativeMilliseconds,
            event.relativeMilliseconds
          ));
        }

        activeSessionsByButton.set(event.buttonId, {
          buttonId: event.buttonId,
          startedAtMilliseconds: event.relativeMilliseconds,
          releasedAtMilliseconds: null,
          quietWindowClosedAtMilliseconds: null,
          anchorX: event.sourceCursorX,
          anchorY: event.sourceCursorY,
          lastCursorX: event.sourceCursorX,
          lastCursorY: event.sourceCursorY,
          maxDragDistancePixels: 0,
          cursorSampleCount: 0,
          keyboardTransitions: [],
          modifierFlagsAtPress: event.modifierFlags,
          lastEventMilliseconds: event.relativeMilliseconds,
          finalized: false
        });
      } else if (event.transitionId === 2) {
        const session = activeSessionsByButton.get(event.buttonId);
        if (!session) {
          continue;
        }

        session.releasedAtMilliseconds = event.relativeMilliseconds;
        session.quietWindowClosedAtMilliseconds =
          event.relativeMilliseconds + resolvedOptions.quietWindowMilliseconds;
        session.lastCursorX = event.sourceCursorX;
        session.lastCursorY = event.sourceCursorY;
        session.lastEventMilliseconds = event.relativeMilliseconds;
      }

      continue;
    }

    if (event.kind === 'cursor-sample') {
      for (const session of activeSessionsByButton.values()) {
        if (session.releasedAtMilliseconds !== null) {
          continue;
        }

        session.lastCursorX = event.sourceCursorX;
        session.lastCursorY = event.sourceCursorY;
        session.lastEventMilliseconds = event.relativeMilliseconds;
        session.cursorSampleCount += 1;
        session.maxDragDistancePixels = Math.max(
          session.maxDragDistancePixels,
          calculateDistancePixels(
            session.anchorX,
            session.anchorY,
            event.sourceCursorX,
            event.sourceCursorY
          )
        );
      }
      continue;
    }

    if (event.kind === 'keyboard') {
      for (const session of activeSessionsByButton.values()) {
        const withinQuietWindow = session.releasedAtMilliseconds !== null
          && event.relativeMilliseconds <= session.quietWindowClosedAtMilliseconds;
        if (session.releasedAtMilliseconds === null || withinQuietWindow) {
          session.keyboardTransitions.push({
            relativeMilliseconds: event.relativeMilliseconds,
            keyTransitionId: event.keyTransitionId,
            keyCode: event.keyCode,
            unicodeScalar: event.unicodeScalar,
            modifierFlags: event.modifierFlags
          });
          session.lastEventMilliseconds = event.relativeMilliseconds;
        }
      }
    }
  }

  for (const session of [...activeSessionsByButton.values()]) {
    if (session.releasedAtMilliseconds === null) {
      session.releasedAtMilliseconds = session.lastEventMilliseconds;
      session.quietWindowClosedAtMilliseconds =
        session.lastEventMilliseconds + resolvedOptions.quietWindowMilliseconds;
    }
    finalizeSession(session, session.quietWindowClosedAtMilliseconds);
  }

  const persistIntents = [...persistIntentByKey.values()].map((entry) => ({
    schemaVersion: 'mprr-windows-zero-copy-persisted-range-intents-v1',
    ...entry,
    eventWindowIds: [...entry.eventWindowIds]
  }));

  return {
    schemaVersion: 'mprr-windows-zero-copy-event-window-classifier-receipt-v1',
    attemptId: resolvedOptions.attemptId,
    thresholds: {
      pointerDebounceMilliseconds: resolvedOptions.pointerDebounceMilliseconds,
      sustainedHoldThresholdMilliseconds: resolvedOptions.sustainedHoldThresholdMilliseconds,
      dragThresholdPixels: resolvedOptions.dragThresholdPixels,
      quietWindowMilliseconds: resolvedOptions.quietWindowMilliseconds,
      blockDurationMilliseconds: resolvedOptions.blockDurationMilliseconds
    },
    rawEventCount: orderedEvents.length,
    eventWindowCount: eventWindows.length,
    sustainedMouseDownCount: counters.sustainedMouseDownCount,
    sustainedMouseDragCount: counters.sustainedMouseDragCount,
    sustainedMouseDragWithKeystrokesCount: counters.sustainedMouseDragWithKeystrokesCount,
    debouncedPointerSequenceCount: counters.debouncedPointerSequenceCount,
    discardedUnsustainedPointerSequenceCount: counters.discardedUnsustainedPointerSequenceCount,
    persistIntentCount: persistIntents.length,
    sharedPersistIntentCount: persistIntents.filter((entry) => entry.eventWindowIds.length > 1).length,
    eventWindows,
    persistIntents,
    eventWindowJournalEntries,
    actionLogEntries
  };
}

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function writeJsonLines(filePath, entries) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const payload = entries.map((entry) => JSON.stringify(entry)).join('\n');
  fs.writeFileSync(filePath, payload ? `${payload}\n` : '', 'utf8');
}

function classifyRawOperatorEventLog(eventLogPath, outputDirectory, options = {}) {
  const resolvedOutputDirectory = path.resolve(outputDirectory);
  const classification = classifyRawOperatorEvents(
    loadRawOperatorEvents(eventLogPath),
    options
  );

  const eventWindowJournalPath = path.join(resolvedOutputDirectory, 'event-window-journal.jsonl');
  const actionLogPath = path.join(resolvedOutputDirectory, 'action-log.jsonl');
  const persistedRangeIntentsPath = path.join(resolvedOutputDirectory, 'persisted-range-intents.json');
  const classifierReceiptPath = path.join(
    resolvedOutputDirectory,
    'event-window-classifier-receipt.json'
  );

  writeJsonLines(eventWindowJournalPath, classification.eventWindowJournalEntries);
  writeJsonLines(actionLogPath, classification.actionLogEntries);
  writeJson(persistedRangeIntentsPath, {
    schemaVersion: 'mprr-windows-zero-copy-persisted-range-intents-v1',
    attemptId: classification.attemptId,
    persistIntentCount: classification.persistIntentCount,
    persistIntents: classification.persistIntents
  });
  writeJson(classifierReceiptPath, {
    schemaVersion: classification.schemaVersion,
    attemptId: classification.attemptId,
    thresholds: classification.thresholds,
    rawEventCount: classification.rawEventCount,
    eventWindowCount: classification.eventWindowCount,
    sustainedMouseDownCount: classification.sustainedMouseDownCount,
    sustainedMouseDragCount: classification.sustainedMouseDragCount,
    sustainedMouseDragWithKeystrokesCount: classification.sustainedMouseDragWithKeystrokesCount,
    debouncedPointerSequenceCount: classification.debouncedPointerSequenceCount,
    discardedUnsustainedPointerSequenceCount: classification.discardedUnsustainedPointerSequenceCount,
    persistIntentCount: classification.persistIntentCount,
    sharedPersistIntentCount: classification.sharedPersistIntentCount,
    eventWindowJournalPath: path.basename(eventWindowJournalPath),
    actionLogPath: path.basename(actionLogPath),
    persistedRangeIntentsPath: path.basename(persistedRangeIntentsPath)
  });

  return {
    schemaVersion: classification.schemaVersion,
    attemptId: classification.attemptId,
    thresholds: classification.thresholds,
    rawEventCount: classification.rawEventCount,
    eventWindowCount: classification.eventWindowCount,
    sustainedMouseDownCount: classification.sustainedMouseDownCount,
    sustainedMouseDragCount: classification.sustainedMouseDragCount,
    sustainedMouseDragWithKeystrokesCount: classification.sustainedMouseDragWithKeystrokesCount,
    debouncedPointerSequenceCount: classification.debouncedPointerSequenceCount,
    discardedUnsustainedPointerSequenceCount: classification.discardedUnsustainedPointerSequenceCount,
    persistIntentCount: classification.persistIntentCount,
    sharedPersistIntentCount: classification.sharedPersistIntentCount,
    eventWindowJournalPath,
    actionLogPath,
    persistedRangeIntentsPath,
    classifierReceiptPath
  };
}

module.exports = {
  classifyRawOperatorEventLog,
  classifyRawOperatorEvents,
  governedEventWindowThresholds,
  loadRawOperatorEvents
};
