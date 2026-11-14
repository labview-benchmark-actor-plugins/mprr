param(
  [Parameter(Mandatory = $true)]
  [string]$EventLogPath,

  [Parameter(Mandatory = $true)]
  [string]$SummaryPath,

  [Parameter(Mandatory = $true)]
  [string]$StopFilePath,

  [Parameter(Mandatory = $true)]
  [string]$CaptureBoundsJson,

  [int]$PollIntervalMilliseconds = 25
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class OperatorEventRecorderNative
{
    [StructLayout(LayoutKind.Sequential)]
    public struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    public static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool GetKeyboardState(byte[] lpKeyState);

    [DllImport("user32.dll")]
    public static extern uint MapVirtualKey(uint uCode, uint uMapType);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int ToUnicode(
        uint wVirtKey,
        uint wScanCode,
        byte[] lpKeyState,
        StringBuilder pwszBuff,
        int cchBuff,
        uint wFlags);
}
"@

function Write-JsonLine {
  param(
    [System.IO.StreamWriter]$Writer,
    [hashtable]$Payload
  )

  $Writer.WriteLine(($Payload | ConvertTo-Json -Compress -Depth 8))
  $Writer.Flush()
}

function Test-KeyDown {
  param([int]$VirtualKey)

  return (([OperatorEventRecorderNative]::GetAsyncKeyState($VirtualKey) -band 0x8000) -ne 0)
}

function Get-ModifierFlags {
  $flags = 0
  if ((Test-KeyDown 0x10) -or (Test-KeyDown 0xA0) -or (Test-KeyDown 0xA1)) {
    $flags = $flags -bor 0x0001
  }
  if ((Test-KeyDown 0x11) -or (Test-KeyDown 0xA2) -or (Test-KeyDown 0xA3)) {
    $flags = $flags -bor 0x0002
  }
  if ((Test-KeyDown 0x12) -or (Test-KeyDown 0xA4) -or (Test-KeyDown 0xA5)) {
    $flags = $flags -bor 0x0004
  }
  if ((Test-KeyDown 0x5B) -or (Test-KeyDown 0x5C)) {
    $flags = $flags -bor 0x0008
  }

  return $flags
}

function Get-CursorPoint {
  $point = New-Object OperatorEventRecorderNative+POINT
  if (-not [OperatorEventRecorderNative]::GetCursorPos([ref]$point)) {
    throw 'GetCursorPos failed while recording operator events.'
  }

  return @{
    x = [int]$point.X
    y = [int]$point.Y
  }
}

function Test-PointInBounds {
  param(
    [hashtable]$Point,
    [pscustomobject]$Bounds
  )

  return (
    $Point.x -ge [int]$Bounds.x `
    -and $Point.x -lt ([int]$Bounds.x + [int]$Bounds.width) `
    -and $Point.y -ge [int]$Bounds.y `
    -and $Point.y -lt ([int]$Bounds.y + [int]$Bounds.height)
  )
}

function Get-ForegroundWindowCenter {
  $windowHandle = [OperatorEventRecorderNative]::GetForegroundWindow()
  if ($windowHandle -eq [IntPtr]::Zero) {
    return $null
  }

  $rect = New-Object OperatorEventRecorderNative+RECT
  if (-not [OperatorEventRecorderNative]::GetWindowRect($windowHandle, [ref]$rect)) {
    return $null
  }

  return @{
    x = [int](($rect.Left + $rect.Right) / 2)
    y = [int](($rect.Top + $rect.Bottom) / 2)
  }
}

function Get-UnicodeScalarForVirtualKey {
  param([int]$VirtualKey)

  if ($VirtualKey -eq 0x09) {
    return 9
  }
  if ($VirtualKey -eq 0x0D) {
    return 13
  }

  $keyboardState = New-Object 'System.Byte[]' 256
  [void][OperatorEventRecorderNative]::GetKeyboardState($keyboardState)
  $scanCode = [OperatorEventRecorderNative]::MapVirtualKey([uint32]$VirtualKey, 0)
  $buffer = New-Object System.Text.StringBuilder 8
  $translatedLength = [OperatorEventRecorderNative]::ToUnicode(
    [uint32]$VirtualKey,
    $scanCode,
    $keyboardState,
    $buffer,
    $buffer.Capacity,
    0
  )

  if ($translatedLength -gt 0) {
    return [int][char]$buffer.ToString()[0]
  }

  return 0
}

$captureBounds = $CaptureBoundsJson | ConvertFrom-Json
if (
  $null -eq $captureBounds `
  -or $null -eq $captureBounds.x `
  -or $null -eq $captureBounds.y `
  -or $null -eq $captureBounds.width `
  -or $null -eq $captureBounds.height
) {
  throw 'CaptureBoundsJson must resolve one object with x, y, width, and height.'
}

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $EventLogPath) | Out-Null
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $SummaryPath) | Out-Null
if (Test-Path $StopFilePath) {
  Remove-Item -Force $StopFilePath
}

$supportedVirtualKeys = @(
  0x09,
  0x0D,
  0x20
)
$supportedVirtualKeys += (0x30..0x39)
$supportedVirtualKeys += (0x41..0x5A)
$supportedVirtualKeys += (0xBA..0xC0)
$supportedVirtualKeys += (0xDB..0xDE)

$writer = [System.IO.StreamWriter]::new(
  $EventLogPath,
  $false,
  [System.Text.UTF8Encoding]::new($false)
)

$startedAt = [DateTimeOffset]::UtcNow
$stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
$previousCursor = Get-CursorPoint
$previousPointerInBounds = Test-PointInBounds -Point $previousCursor -Bounds $captureBounds
$buttonMap = @{
  1 = 0x01
  2 = 0x04
  3 = 0x02
}
$buttonState = @{}
foreach ($buttonId in $buttonMap.Keys) {
  $buttonState[$buttonId] = Test-KeyDown $buttonMap[$buttonId]
}

$keyboardState = @{}
foreach ($virtualKey in $supportedVirtualKeys) {
  $keyboardState[$virtualKey] = Test-KeyDown $virtualKey
}

$cursorSampleCount = 0
$clickCount = 0
$keyboardCount = 0
$unsupportedKeyboardEventCount = 0
$ignoredPointerOutOfBoundsCount = 0
$ignoredKeyboardOutsideBoundsCount = 0
$firstRelativeMilliseconds = $null
$lastRelativeMilliseconds = $null

try {
  while (-not (Test-Path $StopFilePath)) {
    $relativeMilliseconds = [int64]$stopwatch.ElapsedMilliseconds
    $cursor = Get-CursorPoint
    $pointerInBounds = Test-PointInBounds -Point $cursor -Bounds $captureBounds
    $pointerStatusFlags = 0
    if ($buttonState[1]) {
      $pointerStatusFlags = $pointerStatusFlags -bor 0x0001
    }
    if ($buttonState[2]) {
      $pointerStatusFlags = $pointerStatusFlags -bor 0x0002
    }
    if ($buttonState[3]) {
      $pointerStatusFlags = $pointerStatusFlags -bor 0x0004
    }

    if ($pointerInBounds) {
      if (
        (-not $previousPointerInBounds) `
        -or $cursor.x -ne $previousCursor.x `
        -or $cursor.y -ne $previousCursor.y
      ) {
        Write-JsonLine -Writer $writer -Payload ([ordered]@{
          schemaVersion = 'windows-host-operator-event-v1'
          kind = 'cursor-sample'
          relativeMilliseconds = $relativeMilliseconds
          sourceCursorX = $cursor.x
          sourceCursorY = $cursor.y
          pointerStatusFlags = $pointerStatusFlags
        })
        $cursorSampleCount += 1
        if ($null -eq $firstRelativeMilliseconds) {
          $firstRelativeMilliseconds = $relativeMilliseconds
        }
        $lastRelativeMilliseconds = $relativeMilliseconds
      }
    }
    elseif (
      $cursor.x -ne $previousCursor.x `
      -or $cursor.y -ne $previousCursor.y `
      -or $previousPointerInBounds
    ) {
      $ignoredPointerOutOfBoundsCount += 1
    }

    foreach ($buttonId in @(1, 2, 3)) {
      $virtualKey = $buttonMap[$buttonId]
      $wasDown = [bool]$buttonState[$buttonId]
      $isDown = Test-KeyDown $virtualKey
      if ($isDown -ne $wasDown) {
        $buttonState[$buttonId] = $isDown
        if ($pointerInBounds) {
          Write-JsonLine -Writer $writer -Payload ([ordered]@{
            schemaVersion = 'windows-host-operator-event-v1'
            kind = 'click'
            relativeMilliseconds = $relativeMilliseconds
            sourceCursorX = $cursor.x
            sourceCursorY = $cursor.y
            buttonId = $buttonId
            transitionId = if ($isDown) { 1 } else { 2 }
            modifierFlags = (Get-ModifierFlags)
          })
          $clickCount += 1
          if ($null -eq $firstRelativeMilliseconds) {
            $firstRelativeMilliseconds = $relativeMilliseconds
          }
          $lastRelativeMilliseconds = $relativeMilliseconds
        }
        else {
          $ignoredPointerOutOfBoundsCount += 1
        }
      }
    }

    $foregroundCenter = Get-ForegroundWindowCenter
    $keyboardInBounds = $null -ne $foregroundCenter -and (Test-PointInBounds -Point $foregroundCenter -Bounds $captureBounds)
    foreach ($virtualKey in $supportedVirtualKeys) {
      $wasDown = [bool]$keyboardState[$virtualKey]
      $isDown = Test-KeyDown $virtualKey
      if ($isDown -ne $wasDown) {
        $keyboardState[$virtualKey] = $isDown
        if (-not $keyboardInBounds) {
          $ignoredKeyboardOutsideBoundsCount += 1
          continue
        }

        $unicodeScalar = Get-UnicodeScalarForVirtualKey -VirtualKey $virtualKey
        if (
          $unicodeScalar -ne 9 `
          -and $unicodeScalar -ne 13 `
          -and ($unicodeScalar -lt 32 -or $unicodeScalar -gt 126)
        ) {
          $unsupportedKeyboardEventCount += 1
          continue
        }

        Write-JsonLine -Writer $writer -Payload ([ordered]@{
          schemaVersion = 'windows-host-operator-event-v1'
          kind = 'keyboard'
          relativeMilliseconds = $relativeMilliseconds
          keyTransitionId = if ($isDown) { 1 } else { 2 }
          keyboardDeviceClass = 1
          modifierFlags = (Get-ModifierFlags)
          keyCode = $virtualKey
          unicodeScalar = $unicodeScalar
        })
        $keyboardCount += 1
        if ($null -eq $firstRelativeMilliseconds) {
          $firstRelativeMilliseconds = $relativeMilliseconds
        }
        $lastRelativeMilliseconds = $relativeMilliseconds
      }
    }

    $previousCursor = $cursor
    $previousPointerInBounds = $pointerInBounds
    Start-Sleep -Milliseconds $PollIntervalMilliseconds
  }

  $stoppedAt = [DateTimeOffset]::UtcNow
  $summary = [ordered]@{
    schemaVersion = 'windows-host-operator-event-recorder-summary-v1'
    startedAtUtc = $startedAt.ToString('o')
    stoppedAtUtc = $stoppedAt.ToString('o')
    captureBounds = [ordered]@{
      x = [int]$captureBounds.x
      y = [int]$captureBounds.y
      width = [int]$captureBounds.width
      height = [int]$captureBounds.height
    }
    pollIntervalMs = $PollIntervalMilliseconds
    rawEventLogPath = $EventLogPath
    totalCapturedInputEventCount = $cursorSampleCount + $clickCount + $keyboardCount
    cursorSampleCount = $cursorSampleCount
    clickCount = $clickCount
    keyboardCount = $keyboardCount
    unsupportedKeyboardEventCount = $unsupportedKeyboardEventCount
    ignoredPointerOutOfBoundsCount = $ignoredPointerOutOfBoundsCount
    ignoredKeyboardOutsideBoundsCount = $ignoredKeyboardOutsideBoundsCount
    firstRelativeMilliseconds = $firstRelativeMilliseconds
    lastRelativeMilliseconds = $lastRelativeMilliseconds
  }

  $summary | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $SummaryPath -Encoding utf8
  $summary | ConvertTo-Json -Compress -Depth 8
}
finally {
  $writer.Dispose()
}
