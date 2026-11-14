import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '..', '..');
const kitUrl = 'https://github.com/svelderrainruiz/repo-standards-review-consumer-kit';

function readJson(relativePath: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relativePath), 'utf8')) as Record<string, unknown>;
}

describe('RSR consumer kit (TEST-UNIT-145)', () => {
  it('pins one RSR release and links the kit release with the same tag', () => {
    const pin = readJson('.repo-standards-review.json');
    expect(pin.schema).toBe('rsr/consumer-pin@1');
    expect(pin.rsr_tag).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(pin.rsr_commit).toMatch(/^[0-9a-f]{40}$/);
    expect(pin.workbench_image).toMatch(/^registry\.gitlab\.com\/svelderrainruiz\/repo-standards-review\/assurance-workbench@sha256:[0-9a-f]{64}$/);

    const cruft = readJson('.cruft.json');
    expect(cruft.template).toBe(kitUrl);
    expect(cruft.checkout).toBe(pin.rsr_tag);
  });

  it('runs the consumer check in the verify stage without the npm defaults', () => {
    const pipeline = fs.readFileSync(path.join(repoRoot, '.gitlab-ci.yml'), 'utf8');
    expect(pipeline).toContain('  - local: .gitlab/repo-standards-review.gitlab-ci.yml');
    const job = fs.readFileSync(path.join(repoRoot, '.gitlab', 'repo-standards-review.gitlab-ci.yml'), 'utf8');
    expect(job).toContain('  stage: verify\n');
    expect(job).toMatch(/ {2}inherit:\n {4}default: false\n/);
    expect(job).toContain('python3 .repo-standards-review/check_consumer.py');
  });

  it('passes the vendored consumer check offline', () => {
    // CI runs the same check online, against the release manifest published for the pinned tag.
    const output = execFileSync('python3', ['.repo-standards-review/check_consumer.py', '--offline'], {
      cwd: repoRoot,
      encoding: 'utf8'
    });
    expect(output).toContain('PASS:');
  });
});
