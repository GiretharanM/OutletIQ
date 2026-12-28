#!/usr/bin/env bash
set -e

echo "=== OutletIQ BDM Field Sales Copilot ==="

python3 -c "import flask, flask_cors, sqlalchemy, pandas, numpy" 2>/dev/null || {
  echo "Installing backend Python dependencies..."
  pip3 install -r backend/requirements.txt
}

if [ ! -d "frontend/node_modules" ]; then
  echo "Installing frontend packages..."
  (cd frontend && npm install)
fi

if [ ! -f "frontend/dist/index.html" ]; then
  echo "Building React production bundle..."
  (cd frontend && npm run build)
fi

echo "Starting OutletIQ (API + Web App) on http://localhost:5001 ..."
python3 -m backend.app
