<#
.SYNOPSIS
    One-shot local setup for the PortSync backend (Windows / PowerShell).

.DESCRIPTION
    1. Locates Python 3.12 (OR-Tools has no wheels for Python 3.15).
    2. Creates backend\.venv and installs requirements.txt.
    3. Ensures the local PostgreSQL 18 cluster on drive D: is running.
    4. Creates/verifies the portsync database (18 tables, 2 views, 14 indexes).
    5. Optionally starts the API on http://127.0.0.1:8000.

.PARAMETER Python
    Path to a Python 3.12 executable. Defaults to D:\Python\Python312\python.exe.

.PARAMETER PgBin
    PostgreSQL bin directory. Defaults to D:\PostgreSQL\18\bin.

.PARAMETER PgData
    PostgreSQL data directory. Defaults to D:\PostgreSQL\data.

.PARAMETER SkipInstall
    Reuse the existing virtual environment without reinstalling packages.

.PARAMETER NoStart
    Set up everything but do not start uvicorn.

.EXAMPLE
    .\setup.ps1
#>
[CmdletBinding()]
param(
    [string]$Python = "D:\Python\Python312\python.exe",
    [string]$PgBin = "D:\PostgreSQL\18\bin",
    [string]$PgData = "D:\PostgreSQL\data",
    [switch]$SkipInstall,
    [switch]$NoStart
)

$ErrorActionPreference = "Stop"
$Backend = Join-Path $PSScriptRoot "backend"
$Venv = Join-Path $Backend ".venv"
$VenvPython = Join-Path $Venv "Scripts\python.exe"
$EnvFile = Join-Path $Backend ".env"

function Write-Step([string]$Message) {
    Write-Host ""
    Write-Host "==> $Message" -ForegroundColor Cyan
}

# ---------------------------------------------------------------------------
# 1. Python 3.12
# ---------------------------------------------------------------------------
Write-Step "Checking Python 3.12"
if (-not (Test-Path $Python)) {
    $candidate = (Get-Command py -ErrorAction SilentlyContinue)
    if ($candidate) {
        $found = & py -3.12 -c "import sys; print(sys.executable)" 2>$null
        if ($LASTEXITCODE -eq 0 -and $found) { $Python = $found.Trim() }
    }
}
if (-not (Test-Path $Python)) {
    throw "Python 3.12 not found. Install it (e.g. to D:\Python\Python312) or pass -Python <path>."
}
$version = & $Python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')"
Write-Host "Using Python $version at $Python"
if ($version -ne "3.12") {
    Write-Warning "PortSync is verified on Python 3.12; $version may not have OR-Tools wheels."
}

# ---------------------------------------------------------------------------
# 2. Virtual environment + dependencies
# ---------------------------------------------------------------------------
Write-Step "Preparing virtual environment"
if (-not (Test-Path $VenvPython)) {
    & $Python -m venv $Venv
    if ($LASTEXITCODE -ne 0) { throw "Failed to create virtual environment." }
}
if (-not $SkipInstall) {
    & $VenvPython -m pip install --upgrade pip
    & $VenvPython -m pip install -r (Join-Path $Backend "requirements.txt")
    if ($LASTEXITCODE -ne 0) { throw "Dependency installation failed." }
} else {
    Write-Host "Skipping dependency installation (-SkipInstall)."
}

# ---------------------------------------------------------------------------
# 3. Local configuration
# ---------------------------------------------------------------------------
Write-Step "Checking .env"
if (-not (Test-Path $EnvFile)) {
    Copy-Item (Join-Path $Backend ".env.example") $EnvFile
    Write-Host "Created backend\.env from .env.example - edit DATABASE_URL and JWT_SECRET_KEY."
} else {
    Write-Host "backend\.env already exists; leaving it untouched."
}

# ---------------------------------------------------------------------------
# 4. PostgreSQL
# ---------------------------------------------------------------------------
Write-Step "Checking PostgreSQL"
$pgIsReady = Join-Path $PgBin "pg_isready.exe"
$pgCtl = Join-Path $PgBin "pg_ctl.exe"
if (-not (Test-Path $pgIsReady)) {
    throw "pg_isready.exe not found in $PgBin. Pass -PgBin <path>."
}
& $pgIsReady -h localhost -p 5432 *> $null
if ($LASTEXITCODE -ne 0) {
    if (-not (Test-Path $pgCtl)) { throw "pg_ctl.exe not found in $PgBin." }
    Write-Host "Starting PostgreSQL cluster at $PgData ..."
    & $pgCtl -D $PgData -l (Join-Path $PgData "server.log") start
    Start-Sleep -Seconds 3
    & $pgIsReady -h localhost -p 5432 *> $null
    if ($LASTEXITCODE -ne 0) { throw "PostgreSQL did not start. See $PgData\server.log." }
}
Write-Host "PostgreSQL is accepting connections on localhost:5432."

# ---------------------------------------------------------------------------
# 5. Database schema + seed
# ---------------------------------------------------------------------------
Write-Step "Initialising the portsync database"
Push-Location $Backend
try {
    $env:PYTHONPATH = $Backend
    & $VenvPython -m app.database.initialization
    if ($LASTEXITCODE -ne 0) { throw "Database initialisation failed." }
} finally {
    Pop-Location
}

# ---------------------------------------------------------------------------
# 6. Run
# ---------------------------------------------------------------------------
if ($NoStart) {
    Write-Step "Setup complete"
    Write-Host "Start the API with:"
    Write-Host "  cd `"$Backend`""
    Write-Host "  .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
    exit 0
}

Write-Step "Starting PortSync API on http://127.0.0.1:8000"
Write-Host "Docs:      http://127.0.0.1:8000/docs"
Write-Host "OpenAPI:   http://127.0.0.1:8000/openapi.json"
Write-Host "WebSocket: ws://127.0.0.1:8000/ws/portsync?token=<JWT>"
Write-Host "Press Ctrl+C to stop."
Push-Location $Backend
try {
    $env:PYTHONPATH = $Backend
    & $VenvPython -m uvicorn app.main:app --host 127.0.0.1 --port 8000
} finally {
    Pop-Location
}
