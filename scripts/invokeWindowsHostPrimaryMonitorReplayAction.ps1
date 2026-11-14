param(
  [Parameter(Mandatory = $true)]
  [string]$DispatchKind,

  [int]$HostPrimaryMonitorX,

  [int]$HostPrimaryMonitorY,

  [int]$ButtonId,

  [int]$UnicodeScalar
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class WindowsHostReplayNative
{
    public const uint INPUT_MOUSE = 0;
    public const uint INPUT_KEYBOARD = 1;
    public const uint KEYEVENTF_KEYUP = 0x0002;
    public const uint KEYEVENTF_UNICODE = 0x0004;
    public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    public const uint MOUSEEVENTF_LEFTUP = 0x0004;
    public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;

    [StructLayout(LayoutKind.Sequential)]
    public struct INPUT
    {
        public uint type;
        public InputUnion U;
    }

    [StructLayout(LayoutKind.Explicit)]
    public struct InputUnion
    {
        [FieldOffset(0)]
        public MOUSEINPUT mi;

        [FieldOffset(0)]
        public KEYBDINPUT ki;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct MOUSEINPUT
    {
        public int dx;
        public int dy;
        public uint mouseData;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KEYBDINPUT
    {
        public ushort wVk;
        public ushort wScan;
        public uint dwFlags;
        public uint time;
        public UIntPtr dwExtraInfo;
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool SetCursorPos(int X, int Y);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
}
"@

function Invoke-CursorMove {
  param(
    [int]$X,
    [int]$Y
  )

  if (-not [WindowsHostReplayNative]::SetCursorPos($X, $Y)) {
    $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    throw "SetCursorPos failed with Win32 error $code."
  }
}

function Send-MouseClick {
  param(
    [int]$Button
  )

  $downFlag = 0
  $upFlag = 0
  switch ($Button) {
    1 {
      $downFlag = [WindowsHostReplayNative]::MOUSEEVENTF_LEFTDOWN
      $upFlag = [WindowsHostReplayNative]::MOUSEEVENTF_LEFTUP
    }
    2 {
      $downFlag = [WindowsHostReplayNative]::MOUSEEVENTF_MIDDLEDOWN
      $upFlag = [WindowsHostReplayNative]::MOUSEEVENTF_MIDDLEUP
    }
    3 {
      $downFlag = [WindowsHostReplayNative]::MOUSEEVENTF_RIGHTDOWN
      $upFlag = [WindowsHostReplayNative]::MOUSEEVENTF_RIGHTUP
    }
    default {
      throw "Unsupported ButtonId for Windows host replay: $Button"
    }
  }

  $inputs = @(
    [WindowsHostReplayNative+INPUT]@{
      type = [WindowsHostReplayNative]::INPUT_MOUSE
      U = [WindowsHostReplayNative+InputUnion]@{
        mi = [WindowsHostReplayNative+MOUSEINPUT]@{
          dx = 0
          dy = 0
          mouseData = 0
          dwFlags = $downFlag
          time = 0
          dwExtraInfo = [UIntPtr]::Zero
        }
      }
    },
    [WindowsHostReplayNative+INPUT]@{
      type = [WindowsHostReplayNative]::INPUT_MOUSE
      U = [WindowsHostReplayNative+InputUnion]@{
        mi = [WindowsHostReplayNative+MOUSEINPUT]@{
          dx = 0
          dy = 0
          mouseData = 0
          dwFlags = $upFlag
          time = 0
          dwExtraInfo = [UIntPtr]::Zero
        }
      }
    }
  )

  $sent = [WindowsHostReplayNative]::SendInput([uint32]$inputs.Length, $inputs, [Runtime.InteropServices.Marshal]::SizeOf([type][WindowsHostReplayNative+INPUT]))
  if ($sent -ne $inputs.Length) {
    $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    throw "SendInput mouse click failed with Win32 error $code."
  }
}

function Send-KeyboardUnicodeScalar {
  param(
    [int]$Scalar
  )

  if ($Scalar -eq 9 -or $Scalar -eq 13) {
    $virtualKey = if ($Scalar -eq 9) { 0x09 } else { 0x0D }
    $inputs = @(
      [WindowsHostReplayNative+INPUT]@{
        type = [WindowsHostReplayNative]::INPUT_KEYBOARD
        U = [WindowsHostReplayNative+InputUnion]@{
          ki = [WindowsHostReplayNative+KEYBDINPUT]@{
            wVk = [uint16]$virtualKey
            wScan = 0
            dwFlags = 0
            time = 0
            dwExtraInfo = [UIntPtr]::Zero
          }
        }
      },
      [WindowsHostReplayNative+INPUT]@{
        type = [WindowsHostReplayNative]::INPUT_KEYBOARD
        U = [WindowsHostReplayNative+InputUnion]@{
          ki = [WindowsHostReplayNative+KEYBDINPUT]@{
            wVk = [uint16]$virtualKey
            wScan = 0
            dwFlags = [WindowsHostReplayNative]::KEYEVENTF_KEYUP
            time = 0
            dwExtraInfo = [UIntPtr]::Zero
          }
        }
      }
    )
  }
  elseif ($Scalar -ge 32 -and $Scalar -le 126) {
    $inputs = @(
      [WindowsHostReplayNative+INPUT]@{
        type = [WindowsHostReplayNative]::INPUT_KEYBOARD
        U = [WindowsHostReplayNative+InputUnion]@{
          ki = [WindowsHostReplayNative+KEYBDINPUT]@{
            wVk = 0
            wScan = [uint16]$Scalar
            dwFlags = [WindowsHostReplayNative]::KEYEVENTF_UNICODE
            time = 0
            dwExtraInfo = [UIntPtr]::Zero
          }
        }
      },
      [WindowsHostReplayNative+INPUT]@{
        type = [WindowsHostReplayNative]::INPUT_KEYBOARD
        U = [WindowsHostReplayNative+InputUnion]@{
          ki = [WindowsHostReplayNative+KEYBDINPUT]@{
            wVk = 0
            wScan = [uint16]$Scalar
            dwFlags = [WindowsHostReplayNative]::KEYEVENTF_UNICODE -bor [WindowsHostReplayNative]::KEYEVENTF_KEYUP
            time = 0
            dwExtraInfo = [UIntPtr]::Zero
          }
        }
      }
    )
  }
  else {
    throw "Unsupported UnicodeScalar for Windows host replay: $Scalar"
  }

  $sent = [WindowsHostReplayNative]::SendInput([uint32]$inputs.Length, $inputs, [Runtime.InteropServices.Marshal]::SizeOf([type][WindowsHostReplayNative+INPUT]))
  if ($sent -ne $inputs.Length) {
    $code = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    throw "SendInput keyboard event failed with Win32 error $code."
  }
}

$payload = [ordered]@{
  schemaVersion = 'windows-host-primary-monitor-replay-action-result-v1'
  dispatchKind = $DispatchKind
  executed = $true
}

switch ($DispatchKind) {
  'host-pointer-move' {
    Invoke-CursorMove -X $HostPrimaryMonitorX -Y $HostPrimaryMonitorY
    $payload.targetX = $HostPrimaryMonitorX
    $payload.targetY = $HostPrimaryMonitorY
  }
  'host-pointer-click' {
    Invoke-CursorMove -X $HostPrimaryMonitorX -Y $HostPrimaryMonitorY
    Send-MouseClick -Button $ButtonId
    $payload.targetX = $HostPrimaryMonitorX
    $payload.targetY = $HostPrimaryMonitorY
    $payload.buttonId = $ButtonId
  }
  'host-keyboard-input' {
    Send-KeyboardUnicodeScalar -Scalar $UnicodeScalar
    $payload.unicodeScalar = $UnicodeScalar
  }
  default {
    throw "Unsupported DispatchKind for Windows host replay: $DispatchKind"
  }
}

$payload | ConvertTo-Json -Compress
