#!/usr/bin/env node

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const {
  translateAnyPathToWindows
} = require('./runInstalledRuntimeVirtualBoxVmBootstrap.js');

function resolveVirtualBoxVmCommand(deps = {}) {
  if (process.env.VIHS_VIRTUALBOXVM_COMMAND) {
    return process.env.VIHS_VIRTUALBOXVM_COMMAND;
  }

  const existsSyncImpl = deps.existsSyncImpl ?? fs.existsSync;
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const absoluteCandidates = [
    '/mnt/c/Program Files/Oracle/VirtualBox/VirtualBoxVM.exe',
    'C:\\Program Files\\Oracle\\VirtualBox\\VirtualBoxVM.exe'
  ];

  for (const candidate of absoluteCandidates) {
    const candidateWsl = candidate.startsWith('/mnt/')
      ? candidate
      : candidate.replace(/^([A-Za-z]):\\/, (_, drive) => `/mnt/${drive.toLowerCase()}/`).replace(/\\/g, '/');
    if (existsSyncImpl(candidateWsl)) {
      return candidate;
    }
  }

  const whereProbe = spawnSyncImpl('where.exe', ['VirtualBoxVM.exe'], {
    encoding: 'utf8',
    shell: false
  });
  if ((whereProbe.status ?? 1) === 0) {
    const firstMatch = String(whereProbe.stdout ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (firstMatch) {
      return firstMatch;
    }
  }

  return null;
}

function resolvePowerShellCommand(deps = {}) {
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const candidates = [
    process.env.VIHS_POWERSHELL_COMMAND,
    '/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
    'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
    'powershell.exe',
    'pwsh.exe'
  ].filter(Boolean);

  for (const candidate of candidates) {
    const probe = spawnSyncImpl(candidate, ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'], {
      encoding: 'utf8',
      shell: false
    });
    if ((probe.status ?? 1) === 0) {
      return candidate;
    }
  }

  return null;
}

function spawnPowerShellScript(command, scriptContent, scriptArgs = [], deps = {}) {
  const writeFileSyncImpl = deps.writeFileSyncImpl ?? fs.writeFileSync;
  const unlinkSyncImpl = deps.unlinkSyncImpl ?? fs.unlinkSync;
  const spawnSyncImpl = deps.spawnSyncImpl ?? spawnSync;
  const translateAnyPathToWindowsImpl = deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;

  const tempScriptPath = path.join(
    os.tmpdir(),
    `mprr-vbox-host-${Date.now()}-${Math.random().toString(16).slice(2)}.ps1`
  );
  writeFileSyncImpl(tempScriptPath, scriptContent, 'utf8');

  const windowsScriptPath = translateAnyPathToWindowsImpl(tempScriptPath, deps);
  if (!windowsScriptPath) {
    try {
      unlinkSyncImpl(tempScriptPath);
    } catch {}
    throw new Error(`Unable to translate PowerShell script path to a Windows path: ${tempScriptPath}`);
  }

  const result = spawnSyncImpl(
    command,
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', windowsScriptPath, ...scriptArgs],
    {
      cwd: '/mnt/c',
      encoding: 'utf8',
      shell: false
    }
  );

  try {
    unlinkSyncImpl(tempScriptPath);
  } catch {}

  return {
    command,
    args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', windowsScriptPath, ...scriptArgs],
    status: result.status ?? 1,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim()
  };
}

function parseJsonResult(result, label) {
  if ((result?.status ?? 1) !== 0) {
    throw new Error(
      `${label} failed: ${String(result?.stderr || result?.stdout || 'unknown error').trim()}`
    );
  }

  try {
    return JSON.parse(String(result.stdout ?? '').trim() || '{}');
  } catch (error) {
    throw new Error(
      `${label} returned unreadable JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function readHostWindowInfo(vmTitleLike, deps = {}) {
  if (typeof deps.readHostWindowInfoImpl === 'function') {
    return deps.readHostWindowInfoImpl(vmTitleLike);
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox window detection cannot run.');
  }

  const script = [
    'param([string]$VmTitleLike)',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type @"',
    'using System.Runtime.InteropServices;',
    'public static class Win32Dpi {',
    '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
    '}',
    '"@',
    '[Win32Dpi]::SetProcessDPIAware() | Out-Null',
    'Add-Type @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class Win32 {',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }',
    '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
    '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);',
    '}',
    '"@',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "VirtualBoxVM" -and $_.MainWindowHandle -ne 0 })',
    '$selectionMode = "title-match"',
    '$proc = $procs | Where-Object { $_.MainWindowTitle -like ("*" + $VmTitleLike + "*") } | Select-Object -First 1',
    'if (-not $proc) {',
    '  $primaryCandidates = @($procs | Where-Object { ([System.Windows.Forms.Screen]::FromHandle([IntPtr]$_.MainWindowHandle)).Primary })',
    '  if ($primaryCandidates.Count -eq 1) {',
    '    $proc = $primaryCandidates[0]',
    '    $selectionMode = "primary-window-fallback"',
    '  } elseif ($procs.Count -eq 1) {',
    '    $proc = $procs[0]',
    '    $selectionMode = "single-window-fallback"',
    '  }',
    '}',
    'if (-not $proc) { [pscustomobject]@{ Found = $false; TitleLike = $VmTitleLike; SelectionMode = "not-found" } | ConvertTo-Json -Compress; exit 0 }',
    '$h = [IntPtr]$proc.MainWindowHandle',
    '$screen = [System.Windows.Forms.Screen]::FromHandle($h)',
    '$wr = New-Object Win32+RECT',
    '$cr = New-Object Win32+RECT',
    '[Win32]::GetWindowRect($h, [ref]$wr) | Out-Null',
    '[Win32]::GetClientRect($h, [ref]$cr) | Out-Null',
    '$pt = New-Object Win32+POINT',
    '$pt.X = 0',
    '$pt.Y = 0',
    '[Win32]::ClientToScreen($h, [ref]$pt) | Out-Null',
    '[pscustomobject]@{',
    '  Found = $true',
    '  TitleLike = $VmTitleLike',
    '  SelectionMode = $selectionMode',
    '  Title = $proc.MainWindowTitle',
    '  Handle = $proc.MainWindowHandle',
    '  ScreenDeviceName = $screen.DeviceName',
    '  ScreenPrimary = $screen.Primary',
    '  ScreenX = $screen.Bounds.X',
    '  ScreenY = $screen.Bounds.Y',
    '  ScreenWidth = $screen.Bounds.Width',
    '  ScreenHeight = $screen.Bounds.Height',
    '  WindowLeft = $wr.Left',
    '  WindowTop = $wr.Top',
    '  WindowRight = $wr.Right',
    '  WindowBottom = $wr.Bottom',
    '  ClientLeftOnScreen = $pt.X',
    '  ClientTopOnScreen = $pt.Y',
    '  ClientWidth = $cr.Right - $cr.Left',
    '  ClientHeight = $cr.Bottom - $cr.Top',
    '} | ConvertTo-Json -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(powerShellCommand, script, ['-VmTitleLike', vmTitleLike], deps);
  return parseJsonResult(result, 'host-show-window-info');
}

function cleanupStaleVirtualBoxVmHelpWindows(deps = {}) {
  if (typeof deps.cleanupStaleVirtualBoxVmHelpWindowsImpl === 'function') {
    return deps.cleanupStaleVirtualBoxVmHelpWindowsImpl();
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox help-window cleanup cannot run.');
  }

  const script = [
    '$targets = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |',
    '  Where-Object { $_.Name -eq "VirtualBoxVM.exe" -and $_.CommandLine -like "*--help*" })',
    '$results = @()',
    'foreach ($target in $targets) {',
    '  $window = Get-Process -Id $target.ProcessId -ErrorAction SilentlyContinue',
    '  $mainWindowTitle = $null',
    '  $status = "not-running"',
    '  if ($window) {',
    '    $mainWindowTitle = $window.MainWindowTitle',
    '    try {',
    '      Stop-Process -Id $target.ProcessId -Force -ErrorAction Stop',
    '      $status = "terminated"',
    '    } catch {',
    '      $status = "termination-failed"',
    '    }',
    '  }',
    '  $results += [pscustomobject]@{',
    '    ProcessId = $target.ProcessId',
    '    Name = $target.Name',
    '    CommandLine = $target.CommandLine',
    '    MainWindowTitle = $mainWindowTitle',
    '    Status = $status',
    '  }',
    '}',
    '[pscustomobject]@{',
    '  CleanedCount = @($results | Where-Object { $_.Status -eq "terminated" }).Count',
    '  ExaminedCount = $targets.Count',
    '  Results = @($results)',
    '} | ConvertTo-Json -Depth 5 -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(powerShellCommand, script, [], deps);
  return parseJsonResult(result, 'host-cleanup-stale-virtualbox-help-windows');
}

function moveWindowToPrimary(vmTitleLike, deps = {}) {
  if (typeof deps.moveWindowToPrimaryImpl === 'function') {
    return deps.moveWindowToPrimaryImpl(vmTitleLike);
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox window normalization cannot run.');
  }

  const script = [
    'param([string]$VmTitleLike)',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type @"',
    'using System.Runtime.InteropServices;',
    'public static class Win32Dpi {',
    '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
    '}',
    '"@',
    '[Win32Dpi]::SetProcessDPIAware() | Out-Null',
    '$sig = @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class Win32 {',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }',
    '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
    '  [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);',
    '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);',
    '}',
    '"@',
    'Add-Type -TypeDefinition $sig',
    '$screen = [System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Primary } | Select-Object -First 1',
    'if (-not $screen) { throw "Primary monitor not found." }',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "VirtualBoxVM" -and $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -notlike "*Command Line Options*" })',
    '$proc = $procs | Where-Object { $_.MainWindowTitle -like ("*" + $VmTitleLike + "*") } | Select-Object -First 1',
    'if (-not $proc) { throw "VirtualBoxVM window not found for " + $VmTitleLike }',
    '$h = [IntPtr]$proc.MainWindowHandle',
    '[Win32]::ShowWindow($h, 3) | Out-Null',
    '$wr = New-Object Win32+RECT',
    '$cr = New-Object Win32+RECT',
    '$pt = New-Object Win32+POINT',
    '$pt.X = 0',
    '$pt.Y = 0',
    '[Win32]::GetWindowRect($h, [ref]$wr) | Out-Null',
    '[Win32]::GetClientRect($h, [ref]$cr) | Out-Null',
    '[Win32]::ClientToScreen($h, [ref]$pt) | Out-Null',
    '$clientWidth = $cr.Right - $cr.Left',
    '$clientHeight = $cr.Bottom - $cr.Top',
    '$frameLeft = $pt.X - $wr.Left',
    '$frameTop = $pt.Y - $wr.Top',
    '$frameRight = $wr.Right - ($pt.X + $clientWidth)',
    '$frameBottom = $wr.Bottom - ($pt.Y + $clientHeight)',
    '$targetX = $screen.Bounds.X - $frameLeft',
    '$targetY = $screen.Bounds.Y - $frameTop',
    '$targetWidth = $screen.Bounds.Width + $frameLeft + $frameRight',
    '$targetHeight = $screen.Bounds.Height + $frameTop + $frameBottom',
    '[Win32]::MoveWindow($h, $targetX, $targetY, $targetWidth, $targetHeight, $true) | Out-Null',
    '[Win32]::SetForegroundWindow($h) | Out-Null',
    'Start-Sleep -Milliseconds 200',
    '$wr = New-Object Win32+RECT',
    '$cr = New-Object Win32+RECT',
    '$pt = New-Object Win32+POINT',
    '$pt.X = 0',
    '$pt.Y = 0',
    '[Win32]::GetWindowRect($h, [ref]$wr) | Out-Null',
    '[Win32]::GetClientRect($h, [ref]$cr) | Out-Null',
    '[Win32]::ClientToScreen($h, [ref]$pt) | Out-Null',
    '[pscustomobject]@{',
    '  Title = $proc.MainWindowTitle',
    '  Id = $proc.Id',
    '  PrimaryX = $screen.Bounds.X',
    '  PrimaryY = $screen.Bounds.Y',
    '  PrimaryWidth = $screen.Bounds.Width',
    '  PrimaryHeight = $screen.Bounds.Height',
    '  TargetX = $targetX',
    '  TargetY = $targetY',
    '  TargetWidth = $targetWidth',
    '  TargetHeight = $targetHeight',
    '  WindowLeft = $wr.Left',
    '  WindowTop = $wr.Top',
    '  WindowRight = $wr.Right',
    '  WindowBottom = $wr.Bottom',
    '  ClientLeftOnScreen = $pt.X',
    '  ClientTopOnScreen = $pt.Y',
    '  ClientWidth = $cr.Right - $cr.Left',
    '  ClientHeight = $cr.Bottom - $cr.Top',
    '} | ConvertTo-Json -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(powerShellCommand, script, ['-VmTitleLike', vmTitleLike], deps);
  return parseJsonResult(result, 'host-move-window-to-primary');
}

function enforceVmWindowToPrimaryFullscreen(vmTitleLike, deps = {}) {
  if (typeof deps.enforceVmWindowToPrimaryFullscreenImpl === 'function') {
    return deps.enforceVmWindowToPrimaryFullscreenImpl(vmTitleLike);
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox fullscreen enforcement cannot run.');
  }

  const script = [
    'param([string]$VmTitleLike)',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type @"',
    'using System.Runtime.InteropServices;',
    'public static class Win32Dpi {',
    '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
    '}',
    '"@',
    '[Win32Dpi]::SetProcessDPIAware() | Out-Null',
    '$sig = @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class Win32 {',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }',
    '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
    '  public static readonly IntPtr HWND_TOP = new IntPtr(0);',
    '  public const UInt32 SWP_SHOWWINDOW = 0x0040;',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);',
    '  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, UInt32 uFlags);',
    '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);',
    '}',
    '"@',
    'Add-Type -TypeDefinition $sig',
    '$screen = [System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Primary } | Select-Object -First 1',
    'if (-not $screen) { throw "Primary monitor not found." }',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "VirtualBoxVM" -and $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -notlike "*Command Line Options*" })',
    '$proc = $procs | Where-Object { $_.MainWindowTitle -like ("*" + $VmTitleLike + "*") } | Select-Object -First 1',
    'if (-not $proc) { throw "VirtualBoxVM window not found for " + $VmTitleLike }',
    '$h = [IntPtr]$proc.MainWindowHandle',
    '[Win32]::ShowWindow($h, 3) | Out-Null',
    '[Win32]::SetWindowPos($h, [Win32]::HWND_TOP, $screen.Bounds.X, $screen.Bounds.Y, $screen.Bounds.Width, $screen.Bounds.Height, [Win32]::SWP_SHOWWINDOW) | Out-Null',
    '[Win32]::SetForegroundWindow($h) | Out-Null',
    'Start-Sleep -Milliseconds 200',
    '$wr = New-Object Win32+RECT',
    '$cr = New-Object Win32+RECT',
    '$pt = New-Object Win32+POINT',
    '$pt.X = 0',
    '$pt.Y = 0',
    '[Win32]::GetWindowRect($h, [ref]$wr) | Out-Null',
    '[Win32]::GetClientRect($h, [ref]$cr) | Out-Null',
    '[Win32]::ClientToScreen($h, [ref]$pt) | Out-Null',
    '[pscustomobject]@{',
    '  Title = $proc.MainWindowTitle',
    '  Id = $proc.Id',
    '  PrimaryX = $screen.Bounds.X',
    '  PrimaryY = $screen.Bounds.Y',
    '  PrimaryWidth = $screen.Bounds.Width',
    '  PrimaryHeight = $screen.Bounds.Height',
    '  WindowLeft = $wr.Left',
    '  WindowTop = $wr.Top',
    '  WindowRight = $wr.Right',
    '  WindowBottom = $wr.Bottom',
    '  ClientLeftOnScreen = $pt.X',
    '  ClientTopOnScreen = $pt.Y',
    '  ClientWidth = $cr.Right - $cr.Left',
    '  ClientHeight = $cr.Bottom - $cr.Top',
    '} | ConvertTo-Json -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(powerShellCommand, script, ['-VmTitleLike', vmTitleLike], deps);
  return parseJsonResult(result, 'host-enforce-window-to-primary-fullscreen');
}

function moveCursorToVmClientCenter(vmTitleLike, deps = {}) {
  if (typeof deps.moveCursorToVmClientCenterImpl === 'function') {
    return deps.moveCursorToVmClientCenterImpl(vmTitleLike);
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox cursor recenter cannot run.');
  }

  const script = [
    'param([string]$VmTitleLike)',
    'Add-Type @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class Win32 {',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }',
    '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
    '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
    '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);',
    '  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);',
    '}',
    '"@',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "VirtualBoxVM" -and $_.MainWindowHandle -ne 0 })',
    '$proc = $procs | Where-Object { $_.MainWindowTitle -like ("*" + $VmTitleLike + "*") } | Select-Object -First 1',
    'if (-not $proc) { throw "VirtualBoxVM window not found for " + $VmTitleLike }',
    '$h = [IntPtr]$proc.MainWindowHandle',
    '[Win32]::SetForegroundWindow($h) | Out-Null',
    '$cr = New-Object Win32+RECT',
    '$pt = New-Object Win32+POINT',
    '$pt.X = 0',
    '$pt.Y = 0',
    '[Win32]::GetClientRect($h, [ref]$cr) | Out-Null',
    '[Win32]::ClientToScreen($h, [ref]$pt) | Out-Null',
    '$clientWidth = $cr.Right - $cr.Left',
    '$clientHeight = $cr.Bottom - $cr.Top',
    '$centerX = $pt.X + [int][Math]::Floor($clientWidth / 2)',
    '$centerY = $pt.Y + [int][Math]::Floor($clientHeight / 2)',
    '[Win32]::SetCursorPos($centerX, $centerY) | Out-Null',
    '[pscustomobject]@{',
    '  Title = $proc.MainWindowTitle',
    '  Id = $proc.Id',
    '  ClientLeftOnScreen = $pt.X',
    '  ClientTopOnScreen = $pt.Y',
    '  ClientWidth = $clientWidth',
    '  ClientHeight = $clientHeight',
    '  CursorX = $centerX',
    '  CursorY = $centerY',
    '} | ConvertTo-Json -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(powerShellCommand, script, ['-VmTitleLike', vmTitleLike], deps);
  return parseJsonResult(result, 'host-move-cursor-to-vm-client-center');
}

function capturePrimaryMonitorScreenshot(vmTitleLike, outputPath, deps = {}) {
  if (typeof deps.capturePrimaryMonitorScreenshotImpl === 'function') {
    return deps.capturePrimaryMonitorScreenshotImpl(vmTitleLike, outputPath);
  }

  const mkdirSyncImpl = deps.mkdirSyncImpl ?? fs.mkdirSync;
  mkdirSyncImpl(path.dirname(outputPath), { recursive: true });

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox screenshot capture cannot run.');
  }

  const translateAnyPathToWindowsImpl = deps.translateAnyPathToWindowsImpl ?? translateAnyPathToWindows;
  const windowsOutputPath = translateAnyPathToWindowsImpl(outputPath, deps) ?? outputPath;
  const script = [
    'param([string]$VmTitleLike, [string]$OutputPath)',
    'Add-Type -AssemblyName System.Drawing',
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type @"',
    'using System.Runtime.InteropServices;',
    'public static class Win32Dpi {',
    '  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();',
    '}',
    '"@',
    '[Win32Dpi]::SetProcessDPIAware() | Out-Null',
    'Add-Type @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class Win32CapturePrimary {',
    '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }',
    '  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X; public int Y; }',
    '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);',
    '  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT point);',
    '}',
    '"@',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "VirtualBoxVM" -and $_.MainWindowHandle -ne 0 })',
    '$selectionMode = "title-match"',
    '$proc = $procs | Where-Object { $_.MainWindowTitle -like ("*" + $VmTitleLike + "*") } | Select-Object -First 1',
    'if (-not $proc) {',
    '  $primaryCandidates = @($procs | Where-Object { ([System.Windows.Forms.Screen]::FromHandle([IntPtr]$_.MainWindowHandle)).Primary })',
    '  if ($primaryCandidates.Count -eq 1) {',
    '    $proc = $primaryCandidates[0]',
    '    $selectionMode = "primary-window-fallback"',
    '  } elseif ($procs.Count -eq 1) {',
    '    $proc = $procs[0]',
    '    $selectionMode = "single-window-fallback"',
    '  }',
    '}',
    'if (-not $proc) { throw "VirtualBoxVM window not found for " + $VmTitleLike }',
    '$h = [IntPtr]$proc.MainWindowHandle',
    '$windowScreen = [System.Windows.Forms.Screen]::FromHandle($h)',
    'if (-not $windowScreen.Primary) { throw "VirtualBoxVM window is not on the primary monitor for " + $VmTitleLike }',
    '$primary = [System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Primary } | Select-Object -First 1',
    'if (-not $primary) { throw "Primary monitor not found." }',
    '$windowRect = New-Object Win32CapturePrimary+RECT',
    '$clientRect = New-Object Win32CapturePrimary+RECT',
    '$clientPoint = New-Object Win32CapturePrimary+POINT',
    '$clientPoint.X = 0',
    '$clientPoint.Y = 0',
    '[Win32CapturePrimary]::GetWindowRect($h, [ref]$windowRect) | Out-Null',
    '[Win32CapturePrimary]::GetClientRect($h, [ref]$clientRect) | Out-Null',
    '[Win32CapturePrimary]::ClientToScreen($h, [ref]$clientPoint) | Out-Null',
    '$bitmap = New-Object System.Drawing.Bitmap $primary.Bounds.Width, $primary.Bounds.Height',
    '$graphics = [System.Drawing.Graphics]::FromImage($bitmap)',
    'try {',
    '  $graphics.CopyFromScreen($primary.Bounds.X, $primary.Bounds.Y, 0, 0, $bitmap.Size)',
    '  $bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)',
    '} finally {',
    '  $graphics.Dispose()',
    '  $bitmap.Dispose()',
    '}',
    '[pscustomobject]@{',
    '  CaptureSurface = "primary-monitor"',
    '  Title = $proc.MainWindowTitle',
    '  TitleLike = $VmTitleLike',
    '  SelectionMode = $selectionMode',
    '  Handle = $proc.MainWindowHandle',
    '  ScreenDeviceName = $primary.DeviceName',
    '  ScreenPrimary = $primary.Primary',
    '  ScreenX = $primary.Bounds.X',
    '  ScreenY = $primary.Bounds.Y',
    '  ScreenWidth = $primary.Bounds.Width',
    '  ScreenHeight = $primary.Bounds.Height',
    '  WindowLeft = $windowRect.Left',
    '  WindowTop = $windowRect.Top',
    '  WindowRight = $windowRect.Right',
    '  WindowBottom = $windowRect.Bottom',
    '  ClientLeftOnScreen = $clientPoint.X',
    '  ClientTopOnScreen = $clientPoint.Y',
    '  ClientWidth = $clientRect.Right - $clientRect.Left',
    '  ClientHeight = $clientRect.Bottom - $clientRect.Top',
    '  OutputPath = $OutputPath',
    '} | ConvertTo-Json -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(
    powerShellCommand,
    script,
    ['-VmTitleLike', vmTitleLike, '-OutputPath', windowsOutputPath],
    deps
  );
  return parseJsonResult(result, 'host-capture-primary-monitor-screenshot');
}

function sendHostKeys(vmTitleLike, keys, deps = {}) {
  if (typeof deps.sendHostKeysImpl === 'function') {
    return deps.sendHostKeysImpl(vmTitleLike, keys);
  }

  const powerShellCommand = deps.powerShellCommand ?? resolvePowerShellCommand(deps);
  if (!powerShellCommand) {
    throw new Error('PowerShell is unavailable. Host-side VirtualBox key delivery cannot run.');
  }

  const script = [
    'param([string]$VmTitleLike, [string]$Keys)',
    'Add-Type -AssemblyName Microsoft.VisualBasic',
    'Add-Type -AssemblyName System.Windows.Forms',
    '$procs = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -eq "VirtualBoxVM" -and $_.MainWindowHandle -ne 0 })',
    '$proc = $procs | Where-Object { $_.MainWindowTitle -like ("*" + $VmTitleLike + "*") } | Select-Object -First 1',
    'if (-not $proc) { throw "VirtualBoxVM window not found for " + $VmTitleLike }',
    '[Microsoft.VisualBasic.Interaction]::AppActivate($proc.Id) | Out-Null',
    'Start-Sleep -Milliseconds 250',
    '[System.Windows.Forms.SendKeys]::SendWait($Keys)',
    '[pscustomobject]@{ Title = $proc.MainWindowTitle; Keys = $Keys } | ConvertTo-Json -Compress'
  ].join('\n');

  const result = spawnPowerShellScript(
    powerShellCommand,
    script,
    ['-VmTitleLike', vmTitleLike, '-Keys', keys],
    deps
  );
  return parseJsonResult(result, 'host-send-keys');
}

function launchVmFrontend(command, args, label, deps = {}) {
  if (typeof deps.launchVmFrontendImpl === 'function') {
    return deps.launchVmFrontendImpl(command, args, label);
  }

  const spawnImpl = deps.spawnImpl ?? spawn;
  let child;
  try {
    child = spawnImpl(command, args, {
      detached: true,
      stdio: 'ignore',
      shell: false
    });
  } catch (error) {
    throw new Error(
      `${label} failed: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  if (typeof child.unref === 'function') {
    child.unref();
  }

  return {
    command,
    args,
    status: 0,
    stdout: '',
    stderr: '',
    pid: child.pid ?? null,
    detached: true
  };
}

module.exports = {
  capturePrimaryMonitorScreenshot,
  cleanupStaleVirtualBoxVmHelpWindows,
  enforceVmWindowToPrimaryFullscreen,
  launchVmFrontend,
  moveCursorToVmClientCenter,
  moveWindowToPrimary,
  parseJsonResult,
  readHostWindowInfo,
  resolvePowerShellCommand,
  resolveVirtualBoxVmCommand,
  sendHostKeys,
  spawnPowerShellScript
};
