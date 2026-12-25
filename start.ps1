# Builds the web app, starts Veyra Labs on http://localhost:5180 and opens it in your browser.
# -Port picks another port.
param([switch]$NoBrowser, [ValidateRange(1, 65535)][int]$Port)
$ErrorActionPreference = 'Stop'
foreach ($tool in 'dotnet', 'npm') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool was not found. See README.md for requirements." }
}
# An unreleased version has its own port and data (TestBuild.cs), so it can run beside the released one.
$test = (Get-Content "$PSScriptRoot/src/VeyraLabs.Api/VeyraLabs.Api.csproj" -Raw) -match '<Version>[^<]*-'
$usual = if ($test) { 5190 } else { 5180 }
function Test-Taken([int]$number) { [bool](Get-NetTCPConnection -LocalPort $number -State Listen -ErrorAction SilentlyContinue) }
$chosen = if ($Port) { $Port } else { $usual }
# A test version that was not told a port moves up past whatever already holds its own.
if ($test -and -not $Port) {
    while ($chosen -lt $usual + 20 -and (Test-Taken $chosen)) { $chosen++ }
}
if (Test-Taken $chosen) {
    Write-Host "Something is already listening on port $chosen. If it is Veyra Labs, open http://localhost:$chosen or stop it first. -Port picks another one." -ForegroundColor Yellow
    return
}
Push-Location "$PSScriptRoot/web"
try {
    # Install again when an update has changed the list of dependencies.
    $installed = 'node_modules/.package-lock.json'
    if (-not (Test-Path $installed) -or (Get-Item package-lock.json).LastWriteTime -gt (Get-Item $installed).LastWriteTime) {
        npm ci; if ($LASTEXITCODE) { throw 'npm ci failed.' }
    }
    npm run build; if ($LASTEXITCODE) { throw 'The web build failed.' }
}
finally { Pop-Location }
Push-Location "$PSScriptRoot/src/VeyraLabs.Api"
try {
    if ($test) { Write-Host "`nThis is a test version. Its data is in $env:LOCALAPPDATA\VeyraLabs-test-055b, copied from your real data the first time." -ForegroundColor Yellow }
    if ($chosen -ne $usual -and -not $Port) { Write-Host "`nPort $usual is in use, so this copy runs on port $chosen." -ForegroundColor Yellow }
    Write-Host "`nOpen http://localhost:$chosen  (Ctrl+C stops the server)`n" -ForegroundColor Cyan
    $options = @()
    if (-not $NoBrowser) { $options += '--OpenBrowser=true' }
    if ($chosen -ne $usual) { $options += "--urls=http://localhost:$chosen" }
    dotnet run -c Release -- @options
}
finally { Pop-Location }
