import * as fs from 'node:fs';
import * as path from 'node:path';

import { describe, expect, it } from 'vitest';

describe('review capture validator dockerfile', () => {
  it('installs tesseract so stopwatch translation stays inside the containerized validation sink', () => {
    const dockerfile = fs.readFileSync(
      path.resolve(
        __dirname,
        '..',
        '..',
        'docker',
        'review-capture-validator',
        'Dockerfile'
      ),
      'utf8'
    );

    expect(dockerfile).toContain('tesseract-ocr');
    expect(dockerfile).toContain('ENTRYPOINT ["dotnet", "/app/ReviewCaptureValidator.dll"]');
  });
});
