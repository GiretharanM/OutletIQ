from datetime import date, datetime, timezone
from flask import Blueprint, jsonify, request

from backend.database import get_session
from backend.models import FollowUpAction, Outlet

followups_bp = Blueprint("followups", __name__)


@followups_bp.route("/api/followups", methods=["GET"])
def list_followups():
    bdm_code = request.args.get("bdm_code", "").strip() or None
    status = request.args.get("status", "all").strip()

    session = get_session()
    try:
        q = session.query(FollowUpAction)
        if bdm_code:
            q = q.filter(FollowUpAction.bdm_code == bdm_code)
        if status and status != "all":
            if status == "open":
                q = q.filter(FollowUpAction.status != "done")
            else:
                q = q.filter(FollowUpAction.status == status)

        rows = q.all()
        outlet_codes = list({r.outlet_code for r in rows})
        outlets_map = (
            {o.code: o for o in session.query(Outlet).filter(Outlet.code.in_(outlet_codes)).all()}
            if outlet_codes else {}
        )
        today = date.today()

        # Prioritize overdue / soonest due / open actions first
        def sort_key(r):
            status_rank = {"pending": 0, "in_progress": 1, "done": 2}.get(r.status, 3)
            due_rank = r.due_date.toordinal() if r.due_date else 9999999
            return (status_rank, due_rank, -r.id)

        rows.sort(key=sort_key)

        result = []
        for r in rows:
            o = outlets_map.get(r.outlet_code)
            is_overdue = bool(r.due_date and r.due_date < today and r.status != "done")
            result.append({
                "id": r.id,
                "visit_session_id": r.visit_session_id,
                "outlet_code": r.outlet_code,
                "outlet_name": o.name if o else r.outlet_code,
                "territory": o.territory if o else None,
                "bdm_code": r.bdm_code,
                "action_text": r.action_text,
                "support_promised": r.support_promised,
                "pending_collection": r.pending_collection,
                "next_order_follow_up": r.next_order_follow_up,
                "due_date": r.due_date.isoformat() if r.due_date else None,
                "is_overdue": is_overdue,
                "status": r.status,
                "update_note": r.update_note,
                "completed_at": r.completed_at.isoformat() if r.completed_at else None,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            })

        return jsonify({
            "followups": result,
            "summary": {
                "total": len(result),
                "pending": sum(1 for x in result if x["status"] == "pending"),
                "in_progress": sum(1 for x in result if x["status"] == "in_progress"),
                "done": sum(1 for x in result if x["status"] == "done"),
                "overdue": sum(1 for x in result if x["is_overdue"]),
            },
        })
    finally:
        session.close()


@followups_bp.route("/api/followups/<int:fu_id>", methods=["PATCH"])
def update_followup(fu_id):
    data = request.get_json(silent=True) or {}
    session = get_session()
    try:
        row = session.get(FollowUpAction, fu_id)
        if not row:
            return jsonify({"error": "Follow-up action not found"}), 404
        new_status = data.get("status")
        if new_status in ("pending", "in_progress", "done"):
            row.status = new_status
            row.completed_at = datetime.now(timezone.utc) if new_status == "done" else None
        if "update_note" in data:
            row.update_note = (data.get("update_note") or "").strip() or None
        if "due_date" in data:
            dd = (data.get("due_date") or "").strip()
            row.due_date = datetime.strptime(dd, "%Y-%m-%d").date() if dd else None
        session.commit()
        return jsonify({
            "id": row.id,
            "status": row.status,
            "update_note": row.update_note,
            "completed_at": row.completed_at.isoformat() if row.completed_at else None,
        })
    finally:
        session.close()
