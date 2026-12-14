<#
.SYNOPSIS
    Builds and installs (or updates) agent-browser-plugin into OpenAI Codex.
.DESCRIPTION
    Reuses install-plugin.ps1 to stage the plugin bundle inside a local Codex
    marketplace (~/.codex/local-marketplace), adds a .codex-plugin/plugin.json
    manifest and .agents/plugins/marketplace.json catalog, then registers the
    marketplace and installs the plugin via the official `codex plugin` CLI.
#>
param(
    [string]$MarketplaceRoot = (Join-Path $env:USERPROFILE ".codex\local-marketplace"),
    [string]$MarketplaceName = "agentic-browser-local",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$PluginName = "agent-browser-plugin"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$PluginDir = Join-Path $MarketplaceRoot "plugins\$PluginName"

# Windows PowerShell 5.1 writes a BOM with -Encoding UTF8, which Codex's JSON parser rejects
function Write-JsonNoBom([string]$Path, $Object) {
    $json = $Object | ConvertTo-Json -Depth 10
    [IO.File]::WriteAllText($Path, $json, (New-Object Text.UTF8Encoding($false)))
}

if (-not (Get-Command codex -ErrorAction SilentlyContinue)) {
    throw "'codex' CLI not found in PATH."
}

# 1. Stage plugin files (build, copy dist/ui/bin/skills, junction node_modules, add bin to PATH)
& (Join-Path $PSScriptRoot "install-plugin.ps1") -TargetDir $PluginDir -SkipBuild:$SkipBuild

# 2. Codex plugin manifest
$src = Get-Content (Join-Path $RepoRoot "plugin.json") -Raw | ConvertFrom-Json
$manifest = [ordered]@{
    name        = $PluginName
    version     = $src.version
    description = $src.description
    author      = @{ name = "Brykl" }
    repository  = "https://github.com/Brykl/agentic_browser"
    license     = "ISC"
    skills      = "./skills/"
    interface   = [ordered]@{
        displayName      = $src.displayName
        shortDescription = "Virtual browser with live UI and ab CLI"
        longDescription  = $src.description
        developerName    = "Brykl"
        category         = "Engineering"
        capabilities     = @("Interactive", "Read", "Write")
        defaultPrompt    = @($src.suggestedPrompts)
        logo             = "./assets/logo.svg"
        composerIcon     = "./assets/logo.svg"
        screenshots      = @()
    }
}
$manifestDir = Join-Path $PluginDir ".codex-plugin"
New-Item -ItemType Directory -Path $manifestDir -Force | Out-Null
Write-JsonNoBom (Join-Path $manifestDir "plugin.json") $manifest

# 3. Marketplace catalog
$catalog = [ordered]@{
    name    = $MarketplaceName
    plugins = @(
        [ordered]@{
            name     = $PluginName
            source   = @{ source = "local"; path = "./plugins/$PluginName" }
            policy   = @{ installation = "AVAILABLE"; authentication = "ON_USE" }
            category = "Engineering"
        }
    )
}
$catalogDir = Join-Path $MarketplaceRoot ".agents\plugins"
New-Item -ItemType Directory -Path $catalogDir -Force | Out-Null
Write-JsonNoBom (Join-Path $catalogDir "marketplace.json") $catalog

# 4. Register marketplace (idempotent) and install/refresh plugin
$known = codex plugin marketplace list 2>&1 | Out-String
if ($known -notmatch [regex]::Escape($MarketplaceName)) {
    codex plugin marketplace add $MarketplaceRoot
    if ($LASTEXITCODE -ne 0) { throw "codex plugin marketplace add failed ($LASTEXITCODE)" }
}
codex plugin add "$PluginName@$MarketplaceName"
if ($LASTEXITCODE -ne 0) { throw "codex plugin add failed ($LASTEXITCODE)" }

# 5. Codex copies the plugin into its cache without the node_modules junction; re-link it
$cacheRoot = Join-Path $env:USERPROFILE ".codex\plugins\cache\$MarketplaceName\$PluginName"
$nmSrc = Join-Path $RepoRoot "node_modules"
Get-ChildItem $cacheRoot -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    $nmDst = Join-Path $_.FullName "node_modules"
    if (-not (Test-Path $nmDst)) {
        New-Item -ItemType Junction -Path $nmDst -Target $nmSrc | Out-Null
    }
}

Write-Host "Codex plugin installed: $PluginName@$MarketplaceName (restart Codex to load it)"
