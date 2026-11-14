import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..', '..');

function git(args: string[], input?: string): string {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', input, maxBuffer: 64 * 1024 * 1024 });
}

function trackedFiles(): string[] {
  return git(['ls-files', '-z']).split('\0').filter(Boolean);
}

function isExecutableScript(relativePath: string): boolean {
  if (relativePath.endsWith('.sh')) {
    return true;
  }
  const descriptor = fs.openSync(path.join(repoRoot, relativePath), 'r');
  try {
    const head = Buffer.alloc(2);
    return fs.readSync(descriptor, head, 0, 2, 0) === 2 && head.toString('latin1') === '#!';
  } finally {
    fs.closeSync(descriptor);
  }
}

// `git check-attr -z` emits path, attribute, value triples separated by NUL.
function eolAttributes(paths: string[]): Map<string, string> {
  const fields = git(['check-attr', '-z', '--stdin', 'eol'], `${paths.join('\0')}\0`).split('\0');
  const result = new Map<string, string>();
  for (let index = 0; index + 2 < fields.length; index += 3) {
    result.set(fields[index], fields[index + 2]);
  }
  return result;
}

describe('LF checkout for executable scripts (TEST-UNIT-144)', () => {
  it('pins every tracked shell or shebang script to LF at checkout', () => {
    const scripts = trackedFiles().filter(isExecutableScript);
    expect(scripts.length).toBeGreaterThan(0);
    const attributes = eolAttributes(scripts);
    const unpinned = scripts.filter((script) => attributes.get(script) !== 'lf');
    expect(unpinned).toEqual([]);
  });

  it('stores no tracked text file with CRLF in the index', () => {
    const crlf = git(['ls-files', '--eol'])
      .split('\n')
      .filter((line) => line.startsWith('i/crlf') || line.startsWith('i/mixed'));
    expect(crlf).toEqual([]);
  });
});
