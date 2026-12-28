import os
from pathlib import Path
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS

from backend.data_loader import load_csv_data
from backend.database import SessionLocal
from backend.routes.bdms import bdms_bp
from backend.routes.followups import followups_bp
from backend.routes.management import management_bp
from backend.routes.outlets import outlets_bp
from backend.routes.settings import settings_bp
from backend.routes.visits import visits_bp

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


def create_app():
    app = Flask(__name__)
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    # Automatically initialize DB and import CSVs if empty
    with app.app_context():
        load_csv_data(force=False)

    app.register_blueprint(bdms_bp)
    app.register_blueprint(outlets_bp)
    app.register_blueprint(visits_bp)
    app.register_blueprint(followups_bp)
    app.register_blueprint(management_bp)
    app.register_blueprint(settings_bp)

    @app.route("/api/health", methods=["GET"])
    def health():
        return jsonify({"status": "ok", "service": "OutletIQ BDM Copilot API"})

    @app.teardown_appcontext
    def remove_session(_exc=None):
        SessionLocal.remove()

    # Serve built React app in single-server production mode if dist exists
    if FRONTEND_DIST.exists():
        @app.route("/", defaults={"path": ""})
        @app.route("/<path:path>")
        def serve_spa(path):
            target = FRONTEND_DIST / path
            if path and target.exists() and target.is_file():
                return send_from_directory(FRONTEND_DIST, path)
            return send_from_directory(FRONTEND_DIST, "index.html")

    @app.errorhandler(404)
    def handle_404(e):
        return jsonify({"error": "Not found"}), 404

    @app.errorhandler(500)
    def handle_500(e):
        return jsonify({"error": "Internal server error"}), 500

    return app


app = create_app()

if __name__ == "__main__":
    port = int(os.getenv("PORT", "5001"))
    debug = os.getenv("FLASK_DEBUG", "0") == "1"
    app.run(host="0.0.0.0", port=port, debug=debug)
