import { describe, expect, it } from 'vitest';

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const {
  writeOperatorControlRequest,
  consumeOperatorControlRequest
} = require('../../scripts/vmOperatorControlState.js');

describe('vmOperatorControl action journal', () => {
  it('retains durable start stop and abort evidence after request consumption', () => {
    const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mprr-vm-operator-action-journal-'));
    const controlRoot = path.join(tempRoot, 'operator-control', 'requests');
    const startRequestPath = path.join(controlRoot, 'start-request.json');
    const stopRequestPath = path.join(controlRoot, 'stop-request.json');
    const abortRequestPath = path.join(controlRoot, 'abort-request.json');
    const actionJournalPath = path.join(
      tempRoot,
      'operator-control',
      'vm-operator-control-action-journal.jsonl'
    );

    writeOperatorControlRequest(
      startRequestPath,
      'start',
      'target-monitor-start-control',
      'Operator accepted start.'
    );
    writeOperatorControlRequest(
      stopRequestPath,
      'stop',
      'off-target-stop-control',
      'Operator requested stop.'
    );
    writeOperatorControlRequest(
      abortRequestPath,
      'abort',
      'emergency-abort-hotkey',
      'Operator requested abort.'
    );

    consumeOperatorControlRequest(startRequestPath);
    consumeOperatorControlRequest(stopRequestPath);
    consumeOperatorControlRequest(abortRequestPath);

    const journalEntries = String(fs.readFileSync(actionJournalPath, 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));

    expect(journalEntries).toHaveLength(3);
    expect(journalEntries.map((entry) => entry.requestType)).toEqual(['start', 'stop', 'abort']);
    expect(journalEntries[0]).toMatchObject({
      schemaVersion: 'vm-operator-control-action-journal-entry-v1',
      sourceControlId: 'target-monitor-start-control'
    });
    expect(journalEntries[1]).toMatchObject({
      sourceControlId: 'off-target-stop-control'
    });
    expect(journalEntries[2]).toMatchObject({
      sourceControlId: 'emergency-abort-hotkey'
    });
  });
});
