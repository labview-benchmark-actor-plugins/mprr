param(
    [Parameter(Mandatory = $true)]
    [string]$OutputPath,
    [Parameter(Mandatory = $false)]
    [string]$PathRolesJson = '{}'
)

function Convert-DriveType {
    param(
        [Parameter(Mandatory = $true)]
        [uint32]$DriveType
    )

    switch ($DriveType) {
        2 { return 'removable' }
        3 { return 'fixed' }
        4 { return 'network' }
        5 { return 'optical' }
        6 { return 'ram-disk' }
        default { return 'unknown' }
    }
}

$pathRoles = @{}
if (-not [string]::IsNullOrWhiteSpace($PathRolesJson)) {
    try {
        $parsedPathRoles = $PathRolesJson | ConvertFrom-Json
        foreach ($property in $parsedPathRoles.PSObject.Properties) {
            if (-not [string]::IsNullOrWhiteSpace([string]$property.Value)) {
                $pathRoles[$property.Name] = [string]$property.Value
            }
        }
    }
    catch {
        throw "PathRolesJson must be valid JSON: $($_.Exception.Message)"
    }
}

$computerSystem = Get-CimInstance Win32_ComputerSystem
$operatingSystem = Get-CimInstance Win32_OperatingSystem
$processors = @(Get-CimInstance Win32_Processor)
$logicalDisks = @(Get-CimInstance Win32_LogicalDisk)
$physicalDisks = @(Get-PhysicalDisk -ErrorAction SilentlyContinue)
$systemDriveLetter = $env:SystemDrive.TrimEnd(':').ToUpperInvariant()

$observedPathRoles = @()
$observedDriveLetters = New-Object 'System.Collections.Generic.HashSet[string]' ([System.StringComparer]::OrdinalIgnoreCase)
[void]$observedDriveLetters.Add($systemDriveLetter)

foreach ($entry in $pathRoles.GetEnumerator()) {
    $candidatePath = [string]$entry.Value
    $driveLetter = $null
    if ($candidatePath -match '^([A-Za-z]):') {
        $driveLetter = $Matches[1].ToUpperInvariant()
        [void]$observedDriveLetters.Add($driveLetter)
    }

    $observedPathRoles += [pscustomobject]@{
        role = $entry.Key
        path = $candidatePath
        driveLetter = $driveLetter
    }
}

$storageVolumes = @()
foreach ($driveLetter in @($observedDriveLetters)) {
    $deviceId = "${driveLetter}:"
    $logicalDisk = @($logicalDisks | Where-Object { $_.DeviceID -eq $deviceId } | Select-Object -First 1)[0]
    if (-not $logicalDisk) {
        continue
    }

    $partition = @(Get-Partition -DriveLetter $driveLetter -ErrorAction SilentlyContinue | Select-Object -First 1)[0]
    $disk = if ($partition) { @(Get-Disk -Number $partition.DiskNumber -ErrorAction SilentlyContinue | Select-Object -First 1)[0] } else { $null }
    $physicalDisk = $null
    if ($disk -and $physicalDisks.Count -gt 0) {
        $physicalDisk = @(
            $physicalDisks | Where-Object {
                (($_.DeviceId -as [string]) -eq ($disk.Number -as [string])) -or
                ($_.FriendlyName -and $_.FriendlyName -eq $disk.FriendlyName)
            } | Select-Object -First 1
        )[0]
    }

    $storageVolumes += [pscustomobject]@{
        driveLetter = $driveLetter
        deviceId = $deviceId
        roles = @($observedPathRoles | Where-Object { $_.driveLetter -eq $driveLetter } | ForEach-Object { $_.role })
        driveType = Convert-DriveType -DriveType $logicalDisk.DriveType
        fileSystem = $logicalDisk.FileSystem
        volumeName = $logicalDisk.VolumeName
        sizeBytes = if ($logicalDisk.Size) { [int64]$logicalDisk.Size } else { $null }
        freeSpaceBytes = if ($logicalDisk.FreeSpace) { [int64]$logicalDisk.FreeSpace } else { $null }
        busType = if ($disk) { [string]$disk.BusType } elseif ($physicalDisk) { [string]$physicalDisk.BusType } else { $null }
        mediaType = if ($physicalDisk) { [string]$physicalDisk.MediaType } else { $null }
        diskFriendlyName = if ($disk) { [string]$disk.FriendlyName } else { $null }
        isSystemDrive = ($driveLetter -eq $systemDriveLetter)
    }
}

$payload = [pscustomobject]@{
    schemaVersion = 'review-capture-setup-profile-v1'
    capturedAtUtc = [DateTimeOffset]::UtcNow.ToString('o')
    hostPlatform = 'windows-host-with-wsl-controller'
    computerSystem = @{
        name = $computerSystem.Name
        manufacturer = $computerSystem.Manufacturer
        model = $computerSystem.Model
    }
    operatingSystem = @{
        caption = $operatingSystem.Caption
        version = $operatingSystem.Version
        buildNumber = $operatingSystem.BuildNumber
        osArchitecture = $operatingSystem.OSArchitecture
    }
    processors = @(
        $processors | ForEach-Object {
            @{
                name = $_.Name
                manufacturer = $_.Manufacturer
                numberOfCores = $_.NumberOfCores
                numberOfLogicalProcessors = $_.NumberOfLogicalProcessors
                maxClockSpeedMHz = $_.MaxClockSpeed
            }
        }
    )
    memory = @{
        totalPhysicalMemoryBytes = if ($computerSystem.TotalPhysicalMemory) { [int64]$computerSystem.TotalPhysicalMemory } else { $null }
    }
    observedPathRoles = $observedPathRoles
    storageVolumes = $storageVolumes
}

$outputDirectory = Split-Path -Parent $OutputPath
if (-not [string]::IsNullOrWhiteSpace($outputDirectory) -and -not (Test-Path -LiteralPath $outputDirectory)) {
    [void](New-Item -ItemType Directory -Path $outputDirectory -Force)
}

$payload | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $OutputPath -Encoding UTF8
$payload | ConvertTo-Json -Depth 8
