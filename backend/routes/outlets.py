from flask import Blueprint, jsonify, request

from backend.database import get_session
from backend.intelligence import (
    build_business_review,
    compute_outlets_intelligence,
    get_checklist_for_outlet_type,
)
from backend.models import (
    BDM,
    BillingRecord,
    FollowUpAction,
    HistoricalVisit,
    Outlet,
    VisitSession,
)
from backend.verification import get_nearby_outlets

outlets_bp = Blueprint("outlets", __name__)


@outlets_bp.route("/api/outlets", methods=["GET"])
def list_outlets():
    bdm_code = request.args.get("bdm_code", "").strip() or None
    search = request.args.get("search", "").strip().lower()
    health = request.args.get("health", "").strip()
    priority_band = request.args.get("priority", "").strip()
    outlet_type = request.args.get("type", "").strip()
    trend = request.args.get("trend", "").strip()
    coords_filter = request.args.get("coords", "").strip()
    sort_by = request.args.get("sort", "priority").strip()
    limit = min(850, max(1, int(request.args.get("limit", 200))))
    offset = max(0, int(request.args.get("offset", 0)))

    session = get_session()
    try:
        items, ctx, weights = compute_outlets_intelligence(session, bdm_code=bdm_code)

        if search:
            items = [
                x for x in items
                if search in x["code"].lower()
                or search in x["name"].lower()
                or search in (x["territory"] or "").lower()
                or search in (x["owner_name"] or "").lower()
                or search in (x["town_raw"] or "").lower()
            ]
        if health and health != "all":
            items = [x for x in items if x["health"] == health]
        if priority_band and priority_band != "all":
            items = [x for x in items if x["priority_band"] == priority_band]
        if outlet_type and outlet_type != "all":
            items = [x for x in items if x["outlet_type"] == outlet_type]
        if trend and trend != "all":
            if trend == "declining":
                items = [x for x in items if x["billing_trend"] in ("down", "dropped")]
            else:
                items = [x for x in items if x["billing_trend"] == trend]
        if coords_filter == "missing":
            items = [x for x in items if not x["has_coordinates"]]
        elif coords_filter == "colocated":
            items = [x for x in items if x["nearby_outlet_count"] > 0]

        if sort_by == "name":
            items.sort(key=lambda x: x["name"].lower())
        elif sort_by == "billing_desc":
            items.sort(key=lambda x: -(x["last_available_value"] or -1))
        elif sort_by == "visit_gap":
            items.sort(key=lambda x: -(9999 if x["days_since_visit"] is None else x["days_since_visit"]))
        else:
            items.sort(key=lambda x: (-x["priority_score"], x["code"]))

        total = len(items)
        page_items = items[offset:offset + limit]
        return jsonify({
            "total": total,
            "offset": offset,
            "limit": limit,
            "outlets": page_items,
            "weights": weights,
            "dataset_context": {
                "months": ctx["months"],
                "latest_month": ctx["latest_month"],
                "prev_month": ctx["prev_month"],
                "reference_date": ctx["reference_date"].isoformat(),
            },
        })
    finally:
        session.close()


def _get_outlet_bundle(session, outlet_code):
    outlet = session.get(Outlet, outlet_code)
    if not outlet:
        return None
    items, ctx, weights = compute_outlets_intelligence(session, bdm_code=outlet.assigned_bdm_code)
    intel = next((x for x in items if x["code"] == outlet_code), None)
    if not intel:
        return None

    bdm = session.get(BDM, outlet.assigned_bdm_code)

    # Full 6-month billing series (preserving explicit null vs zero!)
    b_rows = (
        session.query(BillingRecord)
        .filter(BillingRecord.outlet_code == outlet_code)
        .order_by(BillingRecord.month)
        .all()
    )
    b_map = {b.month: b for b in b_rows}
    billing_history = []
    for m in ctx["months"]:
        rec = b_map.get(m)
        billing_history.append({
            "month": m,
            "has_record": rec is not None,
            "units": rec.units if rec is not None else None,
            "value": rec.value if rec is not None else None,
            "is_explicit_zero": rec is not None and rec.value == 0,
        })

    # Recent historical visits (CSV)
    hist_visits = (
        session.query(HistoricalVisit)
        .filter(HistoricalVisit.outlet_code == outlet_code)
        .order_by(HistoricalVisit.visit_date.desc(), HistoricalVisit.visit_id.desc())
        .limit(15)
        .all()
    )
    total_hist_count = (
        session.query(HistoricalVisit)
        .filter(HistoricalVisit.outlet_code == outlet_code)
        .count()
    )

    # Newly completed app visits
    new_visits = (
        session.query(VisitSession)
        .filter(VisitSession.outlet_code == outlet_code)
        .order_by(VisitSession.started_at.desc())
        .limit(15)
        .all()
    )

    # Open follow-ups
    followups = (
        session.query(FollowUpAction)
        .filter(FollowUpAction.outlet_code == outlet_code)
        .order_by(FollowUpAction.created_at.desc())
        .all()
    )

    # Nearby outlets within 50m (for honest ambiguity disclosure)
    all_coords = (
        session.query(Outlet)
        .filter(Outlet.territory == outlet.territory, Outlet.latitude.isnot(None))
        .all()
    )
    nearby = get_nearby_outlets(outlet, all_coords, threshold_m=50.0)

    # Review copilot
    review = build_business_review(intel, billing_history, hist_visits)
    checklist = get_checklist_for_outlet_type(outlet.outlet_type)

    return {
        "outlet": intel,
        "bdm": {
            "code": bdm.code,
            "name": bdm.name,
            "territory": bdm.territory,
            "phone": bdm.phone_clean,
        } if bdm else None,
        "billing_history": billing_history,
        "outstanding_dues_note": (
            "Outstanding dues / ledger balances are not included in the supplied CSV datasets. "
            "BDMs can record collections made during a visit."
        ),
        "historical_visit_total": total_hist_count,
        "visit_frequency_per_month": round(total_hist_count / 3.0, 1),  # 3-month historical log
        "historical_visits": [
            {
                "visit_id": v.visit_id,
                "bdm_code": v.bdm_code,
                "bdm_name": v.bdm_name_raw,
                "visit_date": v.visit_date.isoformat(),
                "check_in_time": v.check_in_time,
                "duration_mins": v.duration_mins,
                "purpose": v.purpose_clean or v.purpose_raw or "Unspecified",
                "remarks": v.remarks_raw,
                "is_cross_territory": v.is_cross_territory,
                "is_same_day_repeat": v.is_same_day_repeat,
                "source": "historical_csv",
            }
            for v in hist_visits
        ],
        "new_visits": [
            {
                "id": nv.id,
                "bdm_code": nv.bdm_code,
                "status": nv.status,
                "started_at": nv.started_at.isoformat(),
                "completed_at": nv.completed_at.isoformat() if nv.completed_at else None,
                "duration_mins": nv.duration_mins,
                "verification_status": nv.verification_status,
                "confirmation_method": nv.confirmation_method,
                "business_challenge": nv.business_challenge,
                "payment_collected": nv.payment_collected,
                "next_order_amount": nv.next_order_amount,
                "next_order_units": nv.next_order_units,
                "next_action": nv.next_action,
                "notes": nv.notes,
                "source": "verified_app",
            }
            for nv in new_visits
        ],
        "followups": [
            {
                "id": f.id,
                "action_text": f.action_text,
                "support_promised": f.support_promised,
                "pending_collection": f.pending_collection,
                "next_order_follow_up": f.next_order_follow_up,
                "due_date": f.due_date.isoformat() if f.due_date else None,
                "status": f.status,
            }
            for f in followups
        ],
        "nearby_outlets": nearby,
        "business_review": review,
        "checklist_template": checklist,
        "weights": weights,
        "dataset_context": {
            "months": ctx["months"],
            "latest_month": ctx["latest_month"],
            "prev_month": ctx["prev_month"],
            "reference_date": ctx["reference_date"].isoformat(),
        },
    }


@outlets_bp.route("/api/outlets/<outlet_code>", methods=["GET"])
def get_outlet_detail(outlet_code):
    session = get_session()
    try:
        bundle = _get_outlet_bundle(session, outlet_code.strip().upper())
        if not bundle:
            return jsonify({"error": f"Outlet '{outlet_code}' not found"}), 404
        return jsonify(bundle)
    finally:
        session.close()


@outlets_bp.route("/api/outlets/<outlet_code>/review", methods=["GET"])
def get_outlet_review(outlet_code):
    session = get_session()
    try:
        bundle = _get_outlet_bundle(session, outlet_code.strip().upper())
        if not bundle:
            return jsonify({"error": f"Outlet '{outlet_code}' not found"}), 404
        return jsonify({
            "outlet_code": outlet_code.strip().upper(),
            "business_review": bundle["business_review"],
            "checklist_template": bundle["checklist_template"],
            "priority_reasons": bundle["outlet"]["priority_reasons"],
        })
    finally:
        session.close()


@outlets_bp.route("/api/outlets/<outlet_code>/coordinates", methods=["PUT"])
def update_outlet_coordinates(outlet_code):
    data = request.get_json(silent=True) or {}
    lat = data.get("latitude")
    lng = data.get("longitude")
    try:
        lat = float(lat)
        lng = float(lng)
    except (TypeError, ValueError):
        return jsonify({"error": "Valid numeric latitude and longitude are required"}), 400

    if not (-90 <= lat <= 90 and -180 <= lng <= 180):
        return jsonify({"error": "Coordinates out of valid latitude/longitude bounds"}), 400

    session = get_session()
    try:
        outlet = session.get(Outlet, outlet_code.strip().upper())
        if not outlet:
            return jsonify({"error": "Outlet not found"}), 404
        outlet.latitude = lat
        outlet.longitude = lng
        outlet.coords_source = "configured"
        session.commit()
        return jsonify({
            "code": outlet.code,
            "latitude": outlet.latitude,
            "longitude": outlet.longitude,
            "coords_source": outlet.coords_source,
        })
    finally:
        session.close()
