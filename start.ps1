param(
    [switch]$Dev
)

$ErrorActionPreference = "Stop"
Write-Host "=== OutletIQ BDM Field Sales Copilot ===" -ForegroundColor Cyan

# Ensure Python deps
Write-Host "Checking Python dependencies..." -ForegroundColor Yellow
python -c "import flask, flask_cors, sqlalchemy, pandas, numpy" 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host "Installing backend Python dependencies..." -ForegroundColor Yellow
    pip install -r backend/requirements.txt
}

# Build frontend if needed
if (-not (Test-Path "frontend/node_modules")) {
    Write-Host "Installing frontend packages..." -ForegroundColor Yellow
    Push-Location frontend
    npm install
    Pop-Location
}

if ($Dev) {
    Write-Host "Starting backend on http://localhost:5001 and Vite dev server on http://localhost:5173..." -ForegroundColor Green
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$PWD'; python -m backend.app"
    Push-Location frontend
    npm run dev
    Pop-Location
} else {
    if (-not (Test-Path "frontend/dist/index.html")) {
        Write-Host "Building React production bundle..." -ForegroundColor Yellow
        Push-Location frontend
        npm run build
        Pop-Location
    }
    Write-Host "Starting OutletIQ (API + Web App) on http://localhost:5001 ..." -ForegroundColor Green
    Write-Host "Open http://localhost:5001 in your browser. Press Ctrl+C to stop." -ForegroundColor Cyan
    python -m backend.app
}
