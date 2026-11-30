<#
.SYNOPSIS
    One-shot local setup for PortSync (Windows / PowerShell).

.DESCRIPTION
    1. Locates Python 3.12 (OR-Tools has no wheels for Python 3.15).
    2. Creates backend\.venv and installs requirements.txt.
    3. Ensures the local PostgreSQL 18 cluster on drive D: is running.
    4. Creates/verifies the portsync database (18 tables, 2 views, 14 indexes).
    5. Installs the frontend dependencies (skip with -SkipFrontend).
    6. Starts the API on http://127.0.0.1:8000 and the UI on http://127.0.0.1:5173.

.PARAMETER Python
    Path to a Python 3.12 executable. Defaults to D:\Python\Python312\python.exe.

.PARAMETER PgBin
    PostgreSQL bin directory. Defaults to D:\PostgreSQL\18\bin.

.PARAMETER PgData
    PostgreSQL data directory. Defaults to D:\PostgreSQL\data.

.PARAMETER SkipInstall
    Reuse the existing Python venv and frontend node_modules without reinstalling.

.PARAMETER SkipFrontend
    Backend only: do not install or start the React frontend.

.PARAMETER NoStart
    Set up everything but do not start uvicorn or Vite.

.EXAMPLE
    .\setup.ps1

.EXAMPLE
    .\setup.ps1 -NoStart
#>
[CmdletBinding()]
param(
    [string]$Python = "D:\Python\Python312\python.exe",
    [string]$PgBin = "D:\PostgreSQL\18\bin",
    [string]$PgData = "D:\PostgreSQL\data",
    [switch]$SkipInstall,
    [switch]$SkipFrontend,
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
# 6. Frontend dependencies
# ---------------------------------------------------------------------------
$Frontend = Join-Path $PSScriptRoot "frontend"
$Npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
$RunFrontend = (-not $SkipFrontend) -and (Test-Path (Join-Path $Frontend "package.json"))

if ($SkipFrontend) {
    Write-Step "Skipping frontend (-SkipFrontend)"
} elseif (-not $RunFrontend) {
    Write-Step "Frontend not found"
    Write-Host "No frontend\package.json found; only the API will be started."
} elseif (-not $Npm) {
    Write-Warning "npm.cmd was not found on PATH. Install Node.js 18+ and rerun, or pass -SkipFrontend."
    $RunFrontend = $false
} else {
    Write-Step "Preparing frontend dependencies"
    if ((-not $SkipInstall) -or (-not (Test-Path (Join-Path $Frontend "node_modules")))) {
        Push-Location $Frontend
        try {
            & $Npm.Source install
            if ($LASTEXITCODE -ne 0) { throw "Frontend dependency installation failed." }
        } finally {
            Pop-Location
        }
    } else {
        Write-Host "Skipping frontend dependency installation (-SkipInstall)."
    }
}

# ---------------------------------------------------------------------------
# 7. Run
# ---------------------------------------------------------------------------
if ($NoStart) {
    Write-Step "Setup complete"
    Write-Host "Start the API with:"
    Write-Host "  cd `"$Backend`""
    Write-Host "  .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
    if ($RunFrontend) {
        Write-Host ""
        Write-Host "Start the UI in a second terminal with:"
        Write-Host "  cd `"$Frontend`""
        Write-Host "  npm.cmd run dev"
    }
    exit 0
}

Write-Step "Starting PortSync API on http://127.0.0.1:8000"
Write-Host "API docs:  http://127.0.0.1:8000/docs"
Write-Host "OpenAPI:   http://127.0.0.1:8000/openapi.json"
Write-Host "WebSocket: ws://127.0.0.1:8000/ws/portsync?token=<JWT>"

$env:PYTHONPATH = $Backend
$apiProcess = Start-Process -FilePath $VenvPython `
    -ArgumentList @("-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000") `
    -WorkingDirectory $Backend -PassThru -NoNewWindow

try {
    if ($RunFrontend) {
        Write-Step "Starting PortSync UI on http://127.0.0.1:5173"
        Write-Host "Press Ctrl+C to stop the UI (the API is stopped as well)."
        Push-Location $Frontend
        try {
            & $Npm.Source run dev
        } finally {
            Pop-Location
        }
    } else {
        Write-Host "Press Ctrl+C to stop."
        Wait-Process -Id $apiProcess.Id
    }
} finally {
    if ($apiProcess -and -not $apiProcess.HasExited) {
        Stop-Process -Id $apiProcess.Id -Force -ErrorAction SilentlyContinue
    }
}
