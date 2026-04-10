import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

const validatorProject = path.resolve(
  __dirname,
  '..',
  '..',
  'tools',
  'review-capture-validator',
  'ReviewCaptureValidator.csproj'
);

const ffmpegPath = fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg';

const calibrationMarkers = [
  { id: 'top-left', role: 'top-left', left: 0.0, top: 0.0, width: 0.09, height: 0.1, color: 'DC1E1E' },
  { id: 'top-center', role: 'top-center', left: 0.455, top: 0.0, width: 0.09, height: 0.1, color: 'F58220' },
  { id: 'top-right', role: 'top-right', left: 0.91, top: 0.0, width: 0.09, height: 0.1, color: '18AA34' },
  { id: 'right-center', role: 'right-center', left: 0.91, top: 0.45, width: 0.09, height: 0.1, color: '18BCD8' },
  { id: 'bottom-right', role: 'bottom-right', left: 0.91, top: 0.9, width: 0.09, height: 0.1, color: 'ECD61F' },
  { id: 'bottom-center', role: 'bottom-center', left: 0.455, top: 0.9, width: 0.09, height: 0.1, color: 'BC40D6' },
  { id: 'bottom-left', role: 'bottom-left', left: 0.0, top: 0.9, width: 0.09, height: 0.1, color: '2D60E3' },
  { id: 'left-center', role: 'left-center', left: 0.0, top: 0.45, width: 0.09, height: 0.1, color: '7530C6' }
] as const;

function writeCalibrationMetadata(directory: string, width: number, height: number) {
  const metadataPath = path.join(directory, 'calibration-surface-metadata.json');
  fs.writeFileSync(
    metadataPath,
    `${JSON.stringify(
      {
        schemaVersion: 'review-capture-calibration-surface-v1',
        surfaceId: 'windows-host-primary-monitor-calibration-surface',
        screenBounds: {
          x: 0,
          y: 0,
          width,
          height
        },
        maximumColorDistance: 60,
        markers: calibrationMarkers.map((marker) => ({
          id: marker.id,
          role: marker.role,
          relativeLeft: marker.left,
          relativeTop: marker.top,
          relativeWidth: marker.width,
          relativeHeight: marker.height,
          expectedColorRgb: {
            r: Number.parseInt(marker.color.slice(0, 2), 16),
            g: Number.parseInt(marker.color.slice(2, 4), 16),
            b: Number.parseInt(marker.color.slice(4, 6), 16)
          }
        }))
      },
      null,
      2
    )}\n`
  );
  return metadataPath;
}

function createCalibrationPng(outputPath: string, width: number, height: number) {
  const drawBoxes = calibrationMarkers.map((marker) => {
    const left = Math.round(width * marker.left);
    const top = Math.round(height * marker.top);
    const markerWidth = Math.max(12, Math.round(width * marker.width));
    const markerHeight = Math.max(12, Math.round(height * marker.height));
    return `drawbox=x=${left}:y=${top}:w=${markerWidth}:h=${markerHeight}:color=0x${marker.color}:t=fill`;
  });

  const filter = [`color=c=white:s=${width}x${height}`, ...drawBoxes].join(',');
  const result = spawnSync(
    ffmpegPath,
    ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', filter, '-frames:v', '1', outputPath],
    {
      cwd: path.dirname(outputPath),
      encoding: 'utf8',
      shell: false
    }
  );

  expect(result.status, result.stderr || result.stdout).toBe(0);
}

describe('ReviewCaptureValidator calibration mode', () => {
  it('classifies a full calibration surface as authoritative and detects clipped-right failures', () => {
    const scratchDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), 'vihs-review-capture-calibration-')
    );
    const metadataPath = writeCalibrationMetadata(scratchDirectory, 400, 240);
    const calibrationImagePath = path.join(scratchDirectory, 'calibration-surface.png');
    createCalibrationPng(calibrationImagePath, 400, 240);

    const authoritativeResult = spawnSync(
      'dotnet',
      [
        'run',
        '--project',
        validatorProject,
        '--',
        '--calibration-metadata',
        metadataPath,
        '--calibration-image',
        calibrationImagePath,
        '--json'
      ],
      {
        cwd: scratchDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(authoritativeResult.status, authoritativeResult.stderr || authoritativeResult.stdout).toBe(0);
    const authoritativePayload = JSON.parse(authoritativeResult.stdout);
    expect(authoritativePayload.calibration.classification).toBe('full-frame-authoritative');
    expect(authoritativePayload.calibration.passed).toBe(true);
    expect(authoritativePayload.calibration.markerObservations).toHaveLength(8);

    const clippedRightImagePath = path.join(scratchDirectory, 'calibration-surface-clipped-right.png');
    const cropResult = spawnSync(
      ffmpegPath,
      [
        '-y',
        '-loglevel',
        'error',
        '-i',
        calibrationImagePath,
        '-vf',
        'crop=360:240:0:0',
        '-frames:v',
        '1',
        clippedRightImagePath
      ],
      {
        cwd: scratchDirectory,
        encoding: 'utf8',
        shell: false
      }
    );
    expect(cropResult.status, cropResult.stderr || cropResult.stdout).toBe(0);

    const clippedResult = spawnSync(
      'dotnet',
      [
        'run',
        '--project',
        validatorProject,
        '--',
        '--calibration-metadata',
        metadataPath,
        '--calibration-image',
        clippedRightImagePath
      ],
      {
        cwd: scratchDirectory,
        encoding: 'utf8',
        shell: false
      }
    );

    expect(clippedResult.status).not.toBe(0);
    expect(clippedResult.stderr).toContain('clipped-right');
    expect(clippedResult.stderr).toContain('geometry mismatch');
  });
});
