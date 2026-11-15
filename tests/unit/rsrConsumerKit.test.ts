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
    // Line-anchored patterns, so a commented-out include or setting does not count.
    const pipeline = fs.readFileSync(path.join(repoRoot, '.gitlab-ci.yml'), 'utf8');
    expect(pipeline).toMatch(/^include:\n(?: {2}- .*\n)*? {2}- local: \.gitlab\/repo-standards-review\.gitlab-ci\.yml$/m);
    const job = fs.readFileSync(path.join(repoRoot, '.gitlab', 'repo-standards-review.gitlab-ci.yml'), 'utf8');
    expect(job).toMatch(/^repo-standards-review-consumer-check:$/m);
    expect(job).toMatch(/^ {2}stage: verify$/m);
    expect(job).toMatch(/^ {2}inherit:\n {4}default: false$/m);
    expect(job).toMatch(/^ {4}- python3 \.repo-standards-review\/check_consumer\.py$/m);
  });

  it('checks out the kit files with LF through the kit rules', () => {
    // mprr's own `* text=auto eol=lf` would also give LF, so require the kit block itself to carry the rules.
    const attributes = fs.readFileSync(path.join(repoRoot, '.gitattributes'), 'utf8').split('\n');
    const closing = attributes.indexOf('# End of the repo-standards-review consumer-kit rules.');
    expect(closing).toBeGreaterThan(0);
    const kitRules = attributes.slice(0, closing);
    for (const rule of ['.repo-standards-review/** text eol=lf', '.repo-standards-review.json text eol=lf', '.cruft.json text eol=lf']) {
      expect(kitRules).toContain(rule);
    }
    const kitFiles = ['.repo-standards-review.json', '.cruft.json', '.repo-standards-review/check_consumer.py'];
    const resolved = execFileSync('git', ['check-attr', 'eol', '--', ...kitFiles], { cwd: repoRoot, encoding: 'utf8' });
    expect(resolved.trim().split('\n')).toEqual(kitFiles.map((file) => `${file}: eol: lf`));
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
