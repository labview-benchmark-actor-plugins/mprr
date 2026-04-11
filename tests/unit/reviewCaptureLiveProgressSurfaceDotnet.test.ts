import { describe, expect, it } from 'vitest';

import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

const projectPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-live-progress-surface',
  'ReviewCaptureLiveProgressSurface.csproj'
);
const assemblyPath = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-live-progress-surface',
  'bin',
  'Debug',
  'net8.0-windows',
  'ReviewCaptureLiveProgressSurface.dll'
);

describe('ReviewCaptureLiveProgressSurface dotnet project', () => {
  it('builds the governed WinForms progress surface', () => {
    const result = spawnSync('dotnet', ['build', projectPath, '-nologo'], {
      cwd: path.dirname(projectPath),
      encoding: 'utf8',
      shell: false
    });

    expect(result.status, result.stderr || result.stdout).toBe(0);
    expect(fs.existsSync(assemblyPath)).toBe(true);
  });
});
