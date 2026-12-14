<#
.SYNOPSIS
    Starts the Chrome-only Agentic Browser server and prints its API base URL.
#>
param(
    [ValidateRange(1024, 65535)]
    [int]$Port = 3778
)

$ErrorActionPreference = 'Stop'
$baseUrl = "http://127.0.0.1:$Port"
$repoRoot = Split-Path -Parent $PSScriptRoot
$entryPoint = Join-Path $repoRoot 'dist\index.js'
$profileRoot = Join-Path $env:LOCALAPPDATA 'AgenticBrowser\Chrome'
$stdout = Join-Path $profileRoot "server-$Port.log"
$stderr = Join-Path $profileRoot "server-$Port-error.log"

function Get-ChromeHealth {
    try {
        Invoke-RestMethod -Uri "$baseUrl/api/v1/health" -TimeoutSec 2
    } catch {
        $null
    }
}

$mutex = [Threading.Mutex]::new($false, "Local\AgenticBrowser-Chrome-$Port")
$locked = $false
try {
    try {
        $locked = $mutex.WaitOne([TimeSpan]::FromSeconds(45))
    } catch [Threading.AbandonedMutexException] {
        $locked = $true
    }
    if (-not $locked) { throw "Another launcher is still starting the Chrome server on port $Port." }

    $health = Get-ChromeHealth
    if ($health -and ($health.ok -ne $true -or $health.engine -ne 'chrome')) {
        throw "Port $Port is already used by another server. Use -Port with a free port."
    }

    if (-not $health) {
        if (-not (Test-Path -LiteralPath $entryPoint -PathType Leaf)) {
            throw 'The Agentic Browser build is missing. Run pnpm run build from the repository first.'
        }
        if (-not (Test-Path -LiteralPath (Join-Path $profileRoot 'profile.json') -PathType Leaf)) {
            throw 'Run New-AgentChromeProfile.ps1 to set up the dedicated Chrome profile first.'
        }

        $previousEngine = $env:BROWSER_ENGINE
        $previousPort = $env:PORT
        try {
            $env:BROWSER_ENGINE = 'chrome'
            $env:PORT = "$Port"
            $node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
            $server = Start-Process -FilePath $node -ArgumentList "`"$entryPoint`"" -WorkingDirectory $repoRoot `
                -WindowStyle Hidden -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru
        } finally {
            $env:BROWSER_ENGINE = $previousEngine
            $env:PORT = $previousPort
        }

        $deadline = [DateTime]::UtcNow.AddSeconds(35)
        do {
            Start-Sleep -Milliseconds 250
            if ($server.HasExited) {
                throw "Chrome server exited. Close the profile setup window if open. See $stdout and $stderr."
            }
            $health = Get-ChromeHealth
        } until ($health -or [DateTime]::UtcNow -ge $deadline)

        if (-not $health -or $health.engine -ne 'chrome' -or -not $health.ready) {
            throw "Chrome server did not become ready on port $Port. See $stdout and $stderr."
        }
    } elseif (-not $health.ready) {
        # The server is still running after its visible Chrome window was closed.
        $browser = Invoke-RestMethod -Uri "$baseUrl/api/v1/browsers" -Method Post -ContentType 'application/json' `
            -Body '{"ownerId":"system","engine":"chrome","headless":false}' -TimeoutSec 30
        $page = @{ browserId = $browser.browserId; pageUrl = 'about:blank' } | ConvertTo-Json -Compress
        Invoke-RestMethod -Uri "$baseUrl/api/v1/browsers/pages" -Method Post `
            -ContentType 'application/json' -Body $page -TimeoutSec 15 | Out-Null
    }

    $env:AGENTIC_BROWSER_URL = $baseUrl
    Write-Output $baseUrl
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
