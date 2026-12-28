from datetime import date, datetime
from flask import Blueprint, jsonify, request
from sqlalchemy import func

from backend.database import get_session
from backend.intelligence import compute_outlets_intelligence, get_dataset_context
from backend.models import (
    BDM,
    DataQualityLog,
    FollowUpAction,
    HistoricalVisit,
    Outlet,
    PlannedBeat,
    VisitSession,
)

bdms_bp = Blueprint("bdms", __name__)


@bdms_bp.route("/api/bdms", methods=["GET"])
def list_bdms():
    session = get_session()
    try:
        bdms = session.query(BDM).order_by(BDM.code).all()
        ctx = get_dataset_context(session)
        items, _, _ = compute_outlets_intelligence(session)
        by_bdm = {}
        for it in items:
            by_bdm.setdefault(it["assigned_bdm_code"], []).append(it)

        result = []
        for b in bdms:
            assigned = by_bdm.get(b.code, [])
            active = sum(1 for x in assigned if (x["latest_value"] or 0) > 0)
            high_p = sum(1 for x in assigned if x["priority_band"] == "High")
            result.append({
                "code": b.code,
                "name": b.name,
                "territory": b.territory,
                "phone": b.phone_clean,
                "has_phone_issue": b.has_phone_issue,
                "joined_date": b.joined_date.isoformat() if b.joined_date else None,
                "total_outlets": len(assigned),
                "active_billing_outlets": active,
                "high_priority_outlets": high_p,
            })
        return jsonify({
            "bdms": result,
            "dataset_context": {
                "months": ctx["months"],
                "latest_month": ctx["latest_month"],
                "prev_month": ctx["prev_month"],
                "reference_date": ctx["reference_date"].isoformat(),
            },
        })
    finally:
        session.close()


@bdms_bp.route("/api/dashboard", methods=["GET"])
def bdm_dashboard():
    bdm_code = request.args.get("bdm_code", "").strip()
    if not bdm_code:
        return jsonify({"error": "bdm_code is required"}), 400

    session = get_session()
    try:
        bdm = session.get(BDM, bdm_code)
        if not bdm:
            return jsonify({"error": f"BDM '{bdm_code}' not found"}), 404

        items, ctx, weights = compute_outlets_intelligence(session, bdm_code=bdm_code)
        latest_m = ctx["latest_month"]
        today = date.today()

        total_assigned = len(items)
        active_billing = sum(1 for x in items if (x["latest_value"] or 0) > 0)
        inactive_outlets = sum(1 for x in items if x["health"] == "Inactive")
        declining_outlets = sum(
            1 for x in items
            if x["billing_trend"] in ("down", "dropped")
        )
        at_risk_outlets = sum(1 for x in items if x["health"] == "At Risk")
        insufficient_data_outlets = sum(1 for x in items if x["health"] == "New or Insufficient Data")

        # Historical visits in latest available dataset month
        hist_month_visits = 0
        if latest_m:
            y, m = int(latest_m[:4]), int(latest_m[5:7])
            start_m = date(y, m, 1)
            end_m = date(y + (1 if m == 12 else 0), 1 if m == 12 else m + 1, 1)
            hist_month_visits = (
                session.query(func.count(HistoricalVisit.visit_id))
                .filter(
                    HistoricalVisit.bdm_code == bdm_code,
                    HistoricalVisit.visit_date >= start_m,
                    HistoricalVisit.visit_date < end_m,
                )
                .scalar()
                or 0
            )

        # Newly recorded app visits (all-time & this real calendar month)
        new_visits_total = (
            session.query(func.count(VisitSession.id))
            .filter(VisitSession.bdm_code == bdm_code, VisitSession.status == "completed")
            .scalar()
            or 0
        )
        in_progress_visit = (
            session.query(VisitSession)
            .filter(VisitSession.bdm_code == bdm_code, VisitSession.status == "in_progress")
            .order_by(VisitSession.started_at.desc())
            .first()
        )

        # Today's planned beats
        planned_rows = (
            session.query(PlannedBeat)
            .filter(PlannedBeat.bdm_code == bdm_code, PlannedBeat.plan_date == today)
            .order_by(PlannedBeat.sort_order, PlannedBeat.id)
            .all()
        )
        planned_completed = sum(1 for p in planned_rows if p.status == "completed")

        # Pending follow-ups
        pending_followups = (
            session.query(func.count(FollowUpAction.id))
            .filter(FollowUpAction.bdm_code == bdm_code, FollowUpAction.status != "done")
            .scalar()
            or 0
        )

        # Suggested top outlets for today (high priority)
        top_outlets = items[:12]

        return jsonify({
            "bdm": {
                "code": bdm.code,
                "name": bdm.name,
                "territory": bdm.territory,
                "phone": bdm.phone_clean,
                "has_phone_issue": bdm.has_phone_issue,
            },
            "dataset_context": {
                "months": ctx["months"],
                "latest_month": ctx["latest_month"],
                "prev_month": ctx["prev_month"],
                "reference_date": ctx["reference_date"].isoformat(),
            },
            "metrics": {
                "total_assigned": total_assigned,
                "active_billing": active_billing,
                "inactive_outlets": inactive_outlets,
                "declining_outlets": declining_outlets,
                "at_risk_outlets": at_risk_outlets,
                "insufficient_data_outlets": insufficient_data_outlets,
                "historical_visits_latest_month": hist_month_visits,
                "new_verified_visits": new_visits_total,
                "planned_visits_today": len(planned_rows),
                "planned_completed_today": planned_completed,
                "pending_followups": pending_followups,
            },
            "active_visit": (
                {
                    "id": in_progress_visit.id,
                    "outlet_code": in_progress_visit.outlet_code,
                    "started_at": in_progress_visit.started_at.isoformat(),
                    "verification_status": in_progress_visit.verification_status,
                }
                if in_progress_visit
                else None
            ),
            "weights": weights,
            "priority_outlets": top_outlets,
            "all_outlet_summary": {
                "high": sum(1 for x in items if x["priority_band"] == "High"),
                "medium": sum(1 for x in items if x["priority_band"] == "Medium"),
                "low": sum(1 for x in items if x["priority_band"] == "Low"),
            },
        })
    finally:
        session.close()


@bdms_bp.route("/api/beat-plan", methods=["GET"])
def get_beat_plan():
    bdm_code = request.args.get("bdm_code", "").strip()
    plan_date_str = request.args.get("plan_date", "").strip()
    plan_date = datetime.strptime(plan_date_str, "%Y-%m-%d").date() if plan_date_str else date.today()
    if not bdm_code:
        return jsonify({"error": "bdm_code is required"}), 400

    session = get_session()
    try:
        items, ctx, _ = compute_outlets_intelligence(session, bdm_code=bdm_code)
        item_map = {x["code"]: x for x in items}
        rows = (
            session.query(PlannedBeat)
            .filter(PlannedBeat.bdm_code == bdm_code, PlannedBeat.plan_date == plan_date)
            .order_by(PlannedBeat.sort_order, PlannedBeat.id)
            .all()
        )
        planned = []
        planned_codes = set()
        for r in rows:
            planned_codes.add(r.outlet_code)
            oi = item_map.get(r.outlet_code)
            if oi:
                planned.append({
                    "id": r.id,
                    "sort_order": r.sort_order,
                    "status": r.status,
                    "plan_date": r.plan_date.isoformat(),
                    "outlet": oi,
                })
        suggested = [x for x in items if x["code"] not in planned_codes][:15]
        return jsonify({
            "plan_date": plan_date.isoformat(),
            "planned": planned,
            "suggested": suggested,
            "latest_month": ctx["latest_month"],
        })
    finally:
        session.close()


@bdms_bp.route("/api/beat-plan", methods=["POST"])
def add_to_beat_plan():
    data = request.get_json(silent=True) or {}
    bdm_code = (data.get("bdm_code") or "").strip()
    outlet_code = (data.get("outlet_code") or "").strip()
    plan_date_str = (data.get("plan_date") or "").strip()
    plan_date = datetime.strptime(plan_date_str, "%Y-%m-%d").date() if plan_date_str else date.today()

    if not bdm_code or not outlet_code:
        return jsonify({"error": "bdm_code and outlet_code are required"}), 400

    session = get_session()
    try:
        outlet = session.get(Outlet, outlet_code)
        if not outlet:
            return jsonify({"error": "Outlet not found"}), 404

        existing = (
            session.query(PlannedBeat)
            .filter(
                PlannedBeat.bdm_code == bdm_code,
                PlannedBeat.outlet_code == outlet_code,
                PlannedBeat.plan_date == plan_date,
            )
            .first()
        )
        if existing:
            return jsonify({"id": existing.id, "status": existing.status, "duplicate": True})

        max_order = (
            session.query(func.max(PlannedBeat.sort_order))
            .filter(PlannedBeat.bdm_code == bdm_code, PlannedBeat.plan_date == plan_date)
            .scalar()
            or 0
        )
        row = PlannedBeat(
            bdm_code=bdm_code,
            outlet_code=outlet_code,
            plan_date=plan_date,
            sort_order=max_order + 1,
            status="planned",
        )
        session.add(row)
        session.commit()
        return jsonify({"id": row.id, "status": row.status, "sort_order": row.sort_order}), 201
    finally:
        session.close()


@bdms_bp.route("/api/beat-plan/auto-fill", methods=["POST"])
def auto_fill_beat_plan():
    data = request.get_json(silent=True) or {}
    bdm_code = (data.get("bdm_code") or "").strip()
    count = max(1, min(12, int(data.get("count", 6))))
    plan_date = date.today()
    if not bdm_code:
        return jsonify({"error": "bdm_code is required"}), 400

    session = get_session()
    try:
        items, _, _ = compute_outlets_intelligence(session, bdm_code=bdm_code)
        existing_codes = {
            r[0]
            for r in session.query(PlannedBeat.outlet_code)
            .filter(PlannedBeat.bdm_code == bdm_code, PlannedBeat.plan_date == plan_date)
            .all()
        }
        max_order = (
            session.query(func.max(PlannedBeat.sort_order))
            .filter(PlannedBeat.bdm_code == bdm_code, PlannedBeat.plan_date == plan_date)
            .scalar()
            or 0
        )
        added = 0
        for oi in items:
            if oi["code"] in existing_codes:
                continue
            max_order += 1
            session.add(PlannedBeat(
                bdm_code=bdm_code,
                outlet_code=oi["code"],
                plan_date=plan_date,
                sort_order=max_order,
                status="planned",
            ))
            added += 1
            if added >= count:
                break
        session.commit()
        return jsonify({"added": added, "plan_date": plan_date.isoformat()})
    finally:
        session.close()


@bdms_bp.route("/api/beat-plan/<int:beat_id>", methods=["DELETE"])
def remove_from_beat_plan(beat_id):
    session = get_session()
    try:
        row = session.get(PlannedBeat, beat_id)
        if not row:
            return jsonify({"error": "Beat plan entry not found"}), 404
        session.delete(row)
        session.commit()
        return jsonify({"deleted": True})
    finally:
        session.close()


@bdms_bp.route("/api/data-quality", methods=["GET"])
def data_quality():
    session = get_session()
    try:
        logs = session.query(DataQualityLog).order_by(DataQualityLog.id).all()
        return jsonify({
            "logs": [
                {
                    "id": l.id,
                    "dataset": l.dataset,
                    "metric": l.metric,
                    "count": l.count,
                    "details": l.details,
                    "imported_at": l.imported_at.isoformat() if l.imported_at else None,
                }
                for l in logs
            ]
        })
    finally:
        session.close()
