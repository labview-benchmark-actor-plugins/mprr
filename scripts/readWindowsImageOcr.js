#!/usr/bin/env node

const {
  translateAnyPathToWindows
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');
const {
  resolvePowerShellCommand,
  spawnPowerShellScript
} = require('./virtualBoxHostInterop.js');

function readWindowsImageOcr(imagePath, options = {}, deps = {}) {
  if (typeof deps.readWindowsImageOcrImpl === 'function') {
    return deps.readWindowsImageOcrImpl(imagePath, options);
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Windows OCR cannot run.');
  }

  const translateAnyPathToWindowsImpl = deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;
  const windowsImagePath = translateAnyPathToWindowsImpl(imagePath, deps) ?? imagePath;
  const cropRelativeJson = options.cropRelativeJson ? JSON.stringify(options.cropRelativeJson) : '';
  const scale = Number.isFinite(options.scale) && options.scale > 0 ? options.scale : 1;
  const script = [
    'param([string]$ImagePath, [string]$CropRelativeJson = "", [double]$Scale = 1)',
    'Add-Type -AssemblyName System.Runtime.WindowsRuntime',
    'Add-Type -AssemblyName System.Drawing',
    '$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]',
    '$null = [Windows.Storage.FileAccessMode, Windows.Storage, ContentType=WindowsRuntime]',
    '$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]',
    '$null = [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]',
    '$null = [Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]',
    '$null = [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]',
    'function Dispose-IfPresent([object]$Value) {',
    '  if ($null -ne $Value -and $Value -is [System.IDisposable]) {',
    '    $Value.Dispose()',
    '  }',
    '}',
    'function Await-Generic([object]$AsyncOp, [Type]$ResultType) {',
    "  $method = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1",
    '  $task = $method.MakeGenericMethod($ResultType).Invoke($null, @($AsyncOp))',
    '  $task.Wait()',
    '  return $task.Result',
    '}',
    'function Sanitize-Text([string]$Value) {',
    '  if ($null -eq $Value) {',
    '    return $null',
    '  }',
    "  return ($Value -replace '[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]', ' ')",
    '}',
    'function Build-PreparedImage([string]$SourcePath, [string]$CropRelativeJson, [double]$Scale) {',
    '  if ([string]::IsNullOrWhiteSpace($CropRelativeJson) -and $Scale -le 1) {',
    '    return $SourcePath',
    '  }',
    '  $sourceBitmap = $null',
    '  $croppedBitmap = $null',
    '  $scaledBitmap = $null',
    '  $graphics = $null',
    '  try {',
    '    $sourceBitmap = [System.Drawing.Bitmap]::new($SourcePath)',
    '    $cropX = 0',
    '    $cropY = 0',
    '    $cropWidth = $sourceBitmap.Width',
    '    $cropHeight = $sourceBitmap.Height',
    '    if (-not [string]::IsNullOrWhiteSpace($CropRelativeJson)) {',
    '      $crop = $CropRelativeJson | ConvertFrom-Json',
    '      $cropX = [int][Math]::Round([double]$crop.left * $sourceBitmap.Width)',
    '      $cropY = [int][Math]::Round([double]$crop.top * $sourceBitmap.Height)',
    '      $cropWidth = [int][Math]::Round([double]$crop.width * $sourceBitmap.Width)',
    '      $cropHeight = [int][Math]::Round([double]$crop.height * $sourceBitmap.Height)',
    '      if ($cropX -lt 0) { $cropX = 0 }',
    '      if ($cropY -lt 0) { $cropY = 0 }',
    '      if ($cropWidth -lt 1) { $cropWidth = 1 }',
    '      if ($cropHeight -lt 1) { $cropHeight = 1 }',
    '      if ($cropX + $cropWidth -gt $sourceBitmap.Width) { $cropWidth = $sourceBitmap.Width - $cropX }',
    '      if ($cropY + $cropHeight -gt $sourceBitmap.Height) { $cropHeight = $sourceBitmap.Height - $cropY }',
    '    }',
    '    $croppedBitmap = [System.Drawing.Bitmap]::new($cropWidth, $cropHeight)',
    '    $graphics = [System.Drawing.Graphics]::FromImage($croppedBitmap)',
    '    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '    $graphics.DrawImage($sourceBitmap, [System.Drawing.Rectangle]::new(0, 0, $cropWidth, $cropHeight), [System.Drawing.Rectangle]::new($cropX, $cropY, $cropWidth, $cropHeight), [System.Drawing.GraphicsUnit]::Pixel)',
    '    Dispose-IfPresent $graphics',
    '    $graphics = $null',
    '    $effectiveScale = if ($Scale -gt 1) { $Scale } else { 1 }',
    '    if ($effectiveScale -gt 1) {',
    '      $scaledWidth = [int][Math]::Max(1, [Math]::Round($cropWidth * $effectiveScale))',
    '      $scaledHeight = [int][Math]::Max(1, [Math]::Round($cropHeight * $effectiveScale))',
    '      $scaledBitmap = [System.Drawing.Bitmap]::new($scaledWidth, $scaledHeight)',
    '      $graphics = [System.Drawing.Graphics]::FromImage($scaledBitmap)',
    '      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic',
    '      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality',
    '      $graphics.DrawImage($croppedBitmap, [System.Drawing.Rectangle]::new(0, 0, $scaledWidth, $scaledHeight), [System.Drawing.Rectangle]::new(0, 0, $cropWidth, $cropHeight), [System.Drawing.GraphicsUnit]::Pixel)',
    '      Dispose-IfPresent $graphics',
    '      $graphics = $null',
    '    } else {',
    '      $scaledBitmap = $croppedBitmap',
    '      $croppedBitmap = $null',
    '    }',
    '    $preparedPath = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString() + ".png")',
    '    $scaledBitmap.Save($preparedPath, [System.Drawing.Imaging.ImageFormat]::Png)',
    '    return $preparedPath',
    '  } finally {',
    '    Dispose-IfPresent $graphics',
    '    Dispose-IfPresent $scaledBitmap',
    '    Dispose-IfPresent $croppedBitmap',
    '    Dispose-IfPresent $sourceBitmap',
    '  }',
    '}',
    '$preparedImagePath = Build-PreparedImage $ImagePath $CropRelativeJson $Scale',
    'try {',
    '$file = Await-Generic ([Windows.Storage.StorageFile]::GetFileFromPathAsync($preparedImagePath)) ([Windows.Storage.StorageFile])',
    '$stream = Await-Generic ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])',
    '$decoder = Await-Generic ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])',
    '$bitmap = Await-Generic ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])',
    '$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()',
    '$result = Await-Generic ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])',
    '$lines = @()',
    'foreach ($line in $result.Lines) {',
    '  $words = @()',
    '  foreach ($word in $line.Words) {',
    '    $rect = $word.BoundingRect',
    '    $words += @{',
    '      text = Sanitize-Text $word.Text',
    '      x = [double]$rect.X',
    '      y = [double]$rect.Y',
    '      width = [double]$rect.Width',
    '      height = [double]$rect.Height',
    '    }',
    '  }',
    '  $lineRect = if ($words.Count -gt 0) {',
    '    $minX = ($words | Measure-Object -Property x -Minimum).Minimum',
    '    $minY = ($words | Measure-Object -Property y -Minimum).Minimum',
    '    $maxX = ($words | ForEach-Object { $_.x + $_.width } | Measure-Object -Minimum -Maximum).Maximum',
    '    $maxY = ($words | ForEach-Object { $_.y + $_.height } | Measure-Object -Minimum -Maximum).Maximum',
    '    @{ x = [double]$minX; y = [double]$minY; width = [double]($maxX - $minX); height = [double]($maxY - $minY) }',
    '  } else {',
    '    $null',
    '  }',
    '  $lines += @{',
    '    text = Sanitize-Text $line.Text',
    '    bounds = $lineRect',
    '    words = $words',
    '  }',
    '}',
    '$payload = @{',
    '  text = Sanitize-Text $result.Text',
    '  width = [int]$bitmap.PixelWidth',
    '  height = [int]$bitmap.PixelHeight',
    '  lines = $lines',
    '}',
    '$json = $payload | ConvertTo-Json -Depth 8 -Compress',
    '[Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json))',
    '} finally {',
    '  if ($preparedImagePath -ne $ImagePath -and (Test-Path -LiteralPath $preparedImagePath)) {',
    '    Remove-Item -LiteralPath $preparedImagePath -Force -ErrorAction SilentlyContinue',
    '  }',
    '}'
  ].join('\n');

  const result = spawnPowerShellScript(
    powerShellCommand,
    script,
    [windowsImagePath, cropRelativeJson, String(scale)],
    deps
  );

  if ((result.status ?? 1) !== 0) {
    throw new Error(result.stderr || result.stdout || 'Windows OCR execution failed.');
  }

  try {
    return JSON.parse(Buffer.from(String(result.stdout ?? '').trim(), 'base64').toString('utf8'));
  } catch (error) {
    throw new Error(
      `Windows OCR returned unreadable data: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

module.exports = {
  readWindowsImageOcr
};
