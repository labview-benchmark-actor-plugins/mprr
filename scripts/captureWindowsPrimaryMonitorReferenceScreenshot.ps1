param(
    [Parameter(Mandatory = $true)]
    [string]$OutputPath,
    [Parameter(Mandatory = $false)]
    [string]$ReceiptPath,
    [Parameter(Mandatory = $false)]
    [string]$ScreenBoundsJson
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System.Runtime.InteropServices;
public static class Win32Dpi {
    [DllImport("user32.dll")]
    public static extern bool SetProcessDPIAware();
}
"@
[Win32Dpi]::SetProcessDPIAware() | Out-Null

if (-not [string]::IsNullOrWhiteSpace($ScreenBoundsJson)) {
    try {
        $parsedBounds = $ScreenBoundsJson | ConvertFrom-Json
    }
    catch {
        throw "ScreenBoundsJson could not be parsed: $($_.Exception.Message)"
    }

    $x = [int]$parsedBounds.x
    $y = [int]$parsedBounds.y
    $width = [int]$parsedBounds.width
    $height = [int]$parsedBounds.height
    if ($width -le 0 -or $height -le 0) {
        throw 'ScreenBoundsJson requires positive width and height.'
    }

    $screenBounds = New-Object System.Drawing.Rectangle($x, $y, $width, $height)
    $authority = 'independent-host-screenshot-explicit-monitor-bounds'
}
else {
    $screenBounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $authority = 'independent-host-screenshot-primary-monitor'
}

$bitmap = New-Object System.Drawing.Bitmap($screenBounds.Width, $screenBounds.Height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)

try {
    $graphics.CopyFromScreen(
        $screenBounds.X,
        $screenBounds.Y,
        0,
        0,
        $bitmap.Size
    )

    $outputDirectory = Split-Path -Parent $OutputPath
    if (-not [string]::IsNullOrWhiteSpace($outputDirectory) -and -not (Test-Path -LiteralPath $outputDirectory)) {
        [void](New-Item -ItemType Directory -Path $outputDirectory -Force)
    }

    $bitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
}
finally {
    $graphics.Dispose()
    $bitmap.Dispose()
}

$capturedAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
$sha256Algorithm = [System.Security.Cryptography.SHA256]::Create()
$sha256FileStream = [System.IO.File]::OpenRead($OutputPath)
try {
    $sha256Bytes = $sha256Algorithm.ComputeHash($sha256FileStream)
    $sha256 = ([System.BitConverter]::ToString($sha256Bytes)).Replace('-', '').ToLowerInvariant()
}
finally {
    $sha256FileStream.Dispose()
    $sha256Algorithm.Dispose()
}
$payload = [pscustomobject]@{
    schemaVersion = 'review-capture-authoritative-host-screenshot-v1'
    capturedAtUtc = $capturedAtUtc
    outputPath = $OutputPath
    sha256 = $sha256
    screenBounds = @{
        x = $screenBounds.X
        y = $screenBounds.Y
        width = $screenBounds.Width
        height = $screenBounds.Height
    }
    authority = $authority
}

if (-not [string]::IsNullOrWhiteSpace($ReceiptPath)) {
    $receiptDirectory = Split-Path -Parent $ReceiptPath
    if (-not [string]::IsNullOrWhiteSpace($receiptDirectory) -and -not (Test-Path -LiteralPath $receiptDirectory)) {
        [void](New-Item -ItemType Directory -Path $receiptDirectory -Force)
    }

    $payload | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $ReceiptPath -Encoding UTF8
}

$payload | ConvertTo-Json -Depth 6
