<#
.SYNOPSIS
    Prepares the dedicated Google Chrome profile and opens it for sign-in.
#>
param(
    [string]$ChromePath,
    [switch]$NoOpen
)

$ErrorActionPreference = 'Stop'
$profileRoot = Join-Path $env:LOCALAPPDATA 'AgenticBrowser\Chrome'
$profileDir = Join-Path $profileRoot 'agent'
$configPath = Join-Path $profileRoot 'profile.json'

if (-not $ChromePath -and (Test-Path -LiteralPath $configPath -PathType Leaf)) {
    $ChromePath = (Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json).executablePath
}

if (-not $ChromePath) {
    $registeredPaths = @('HKCU:', 'HKLM:') | ForEach-Object {
        $key = Get-Item -LiteralPath "$_\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" -ErrorAction SilentlyContinue
        if ($key) { $key.GetValue('') }
    }
    $standardPaths = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | Where-Object { $_ } | ForEach-Object {
        Join-Path $_ 'Google\Chrome\Application\chrome.exe'
    }
    $ChromePath = (@($registeredPaths) + @($standardPaths)) | Where-Object {
        $_ -and (Test-Path -LiteralPath $_ -PathType Leaf)
    } | Select-Object -First 1
}

if (-not $ChromePath -or -not (Test-Path -LiteralPath $ChromePath -PathType Leaf)) {
    throw 'Google Chrome was not found. Install Chrome or specify -ChromePath with the full path to chrome.exe.'
}
$chromeExe = Get-Item -LiteralPath $ChromePath
if ($chromeExe.Name -ine 'chrome.exe') { throw '-ChromePath must point to chrome.exe.' }

foreach ($path in @((Split-Path -Parent $profileRoot), $profileRoot, $profileDir)) {
    $directory = New-Item -ItemType Directory -Path $path -Force
    if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "The dedicated Chrome profile cannot use a linked directory: $path"
    }
}

$config = @{ executablePath = $chromeExe.FullName } | ConvertTo-Json -Compress
[IO.File]::WriteAllText($configPath, $config, [Text.UTF8Encoding]::new($false))

if (-not $NoOpen) {
    Start-Process -FilePath $chromeExe.FullName -ArgumentList @(
        "--user-data-dir=`"$profileDir`"", '--profile-directory=Default', '--no-first-run', '--new-window', 'about:blank'
    )
    Write-Host 'Sign in to the sites you need in this Chrome window, then close that window before starting the agent.'
}
Write-Output $profileDir
