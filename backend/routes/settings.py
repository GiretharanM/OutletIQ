import json
from flask import Blueprint, jsonify, request

from backend.config import DEFAULT_SCORING_WEIGHTS, DEFAULT_VERIFICATION_CONFIG
from backend.database import get_session
from backend.models import AppSetting

settings_bp = Blueprint("settings", __name__)


@settings_bp.route("/api/settings/weights", methods=["GET"])
def get_weights():
    session = get_session()
    try:
        s = session.get(AppSetting, "scoring_weights")
        weights = json.loads(s.value_json) if s else dict(DEFAULT_SCORING_WEIGHTS)
        v = session.get(AppSetting, "verification_config")
        v_cfg = json.loads(v.value_json) if v else dict(DEFAULT_VERIFICATION_CONFIG)
        return jsonify({"weights": weights, "verification_config": v_cfg})
    finally:
        session.close()


@settings_bp.route("/api/settings/weights", methods=["PUT"])
def update_weights():
    data = request.get_json(silent=True) or {}
    weights = {}
    for k in ("inactivity", "billing_decline", "visit_gap", "historical_potential"):
        try:
            val = float(data.get(k, DEFAULT_SCORING_WEIGHTS[k]))
            if val < 0 or val > 100:
                return jsonify({"error": f"Weight '{k}' must be between 0 and 100."}), 400
            weights[k] = round(val, 1)
        except (TypeError, ValueError):
            return jsonify({"error": f"Invalid numeric weight for '{k}'."}), 400

    if sum(weights.values()) <= 0:
        return jsonify({"error": "At least one weight must be greater than 0."}), 400

    session = get_session()
    try:
        row = session.get(AppSetting, "scoring_weights")
        if not row:
            row = AppSetting(key="scoring_weights", value_json=json.dumps(weights))
            session.add(row)
        else:
            row.value_json = json.dumps(weights)
        session.commit()
        return jsonify({"weights": weights, "total": sum(weights.values())})
    finally:
        session.close()
