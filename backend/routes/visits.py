import json
from datetime import date, datetime, timezone

from flask import Blueprint, jsonify, request

from backend.config import DEFAULT_VERIFICATION_CONFIG
from backend.database import get_session
from backend.intelligence import get_checklist_for_outlet_type
from backend.models import (
    AppSetting,
    ChecklistResponse,
    FollowUpAction,
    HistoricalVisit,
    Outlet,
    PlannedBeat,
    VerificationEvidence,
    VisitSession,
)
from backend.verification import evaluate_verification, serialize_ambiguous

visits_bp = Blueprint("visits", __name__)


def _get_verification_config(session):
    setting = session.get(AppSetting, "verification_config")
    if not setting:
        return dict(DEFAULT_VERIFICATION_CONFIG)
    try:
        return json.loads(setting.value_json)
    except Exception:
        return dict(DEFAULT_VERIFICATION_CONFIG)


def _serialize_visit(session, vs: VisitSession):
    outlet = session.get(Outlet, vs.outlet_code)
    ev = vs.verification
    items = (
        session.query(ChecklistResponse)
        .filter(ChecklistResponse.visit_session_id == vs.id)
        .order_by(ChecklistResponse.order_index)
        .all()
    )
    ambiguous = []
    if ev and ev.ambiguous_outlets_json:
        try:
            ambiguous = json.loads(ev.ambiguous_outlets_json)
        except Exception:
            ambiguous = []

    return {
        "id": vs.id,
        "client_request_id": vs.client_request_id,
        "bdm_code": vs.bdm_code,
        "outlet_code": vs.outlet_code,
        "outlet_name": outlet.name if outlet else vs.outlet_code,
        "outlet_type": outlet.outlet_type if outlet else None,
        "territory": outlet.territory if outlet else None,
        "qr_token": outlet.qr_token if outlet else None,
        "status": vs.status,
        "started_at": vs.started_at.isoformat() if vs.started_at else None,
        "completed_at": vs.completed_at.isoformat() if vs.completed_at else None,
        "duration_mins": vs.duration_mins,
        "business_challenge": vs.business_challenge,
        "support_promised": vs.support_promised,
        "payment_collected": vs.payment_collected,
        "next_order_amount": vs.next_order_amount,
        "next_order_units": vs.next_order_units,
        "follow_up_date": vs.follow_up_date.isoformat() if vs.follow_up_date else None,
        "next_action": vs.next_action,
        "notes": vs.notes,
        "verification_status": vs.verification_status,
        "confirmation_method": vs.confirmation_method,
        "retailer_ack_name": vs.retailer_ack_name,
        "checklist": [
            {
                "id": c.id,
                "question_key": c.question_key,
                "question_text": c.question_text,
                "answer": c.answer,
                "note": c.note,
                "order_index": c.order_index,
            }
            for c in items
        ],
        "verification_evidence": (
            {
                "captured_lat": ev.captured_lat,
                "captured_lng": ev.captured_lng,
                "accuracy_m": ev.accuracy_m,
                "capture_timestamp": ev.capture_timestamp.isoformat() if ev.capture_timestamp else None,
                "gps_status": ev.gps_status,
                "outlet_lat_used": ev.outlet_lat_used,
                "outlet_lng_used": ev.outlet_lng_used,
                "outlet_coords_source": ev.outlet_coords_source,
                "distance_to_selected_m": ev.distance_to_selected_m,
                "nearest_other_outlet_code": ev.nearest_other_outlet_code,
                "nearest_other_distance_m": ev.nearest_other_distance_m,
                "ambiguous_outlets": ambiguous,
                "radius_threshold_m": ev.radius_threshold_m,
                "verification_status": ev.verification_status,
                "explanation": ev.explanation,
                "confirmation_method": ev.confirmation_method,
                "confirmed_at": ev.confirmed_at.isoformat() if ev.confirmed_at else None,
                "qr_or_ack_value": ev.qr_or_ack_value,
            }
            if ev
            else None
        ),
    }


@visits_bp.route("/api/visits/start", methods=["POST"])
def start_visit():
    data = request.get_json(silent=True) or {}
    bdm_code = (data.get("bdm_code") or "").strip()
    outlet_code = (data.get("outlet_code") or "").strip().upper()
    client_request_id = (data.get("client_request_id") or "").strip() or None
    captured_lat = data.get("latitude")
    captured_lng = data.get("longitude")
    accuracy_m = data.get("accuracy_m")
    gps_status = (data.get("gps_status") or "unavailable").strip()

    if not bdm_code or not outlet_code:
        return jsonify({"error": "bdm_code and outlet_code are required"}), 400

    session = get_session()
    try:
        # Idempotency guard against accidental double-clicks
        if client_request_id:
            dup = (
                session.query(VisitSession)
                .filter(VisitSession.client_request_id == client_request_id)
                .first()
            )
            if dup:
                return jsonify({"visit": _serialize_visit(session, dup), "deduplicated": True})

        outlet = session.get(Outlet, outlet_code)
        if not outlet:
            return jsonify({"error": f"Outlet '{outlet_code}' not found"}), 404

        try:
            captured_lat = float(captured_lat) if captured_lat is not None else None
            captured_lng = float(captured_lng) if captured_lng is not None else None
            accuracy_m = float(accuracy_m) if accuracy_m is not None else None
        except (TypeError, ValueError):
            captured_lat, captured_lng, accuracy_m = None, None, None
            gps_status = "unavailable"

        # Reuse active in-progress session for same BDM + outlet if started recently
        active_existing = (
            session.query(VisitSession)
            .filter(
                VisitSession.bdm_code == bdm_code,
                VisitSession.outlet_code == outlet_code,
                VisitSession.status == "in_progress",
            )
            .first()
        )
        if active_existing:
            return jsonify({"visit": _serialize_visit(session, active_existing), "resumed": True})

        all_coords = (
            session.query(Outlet)
            .filter(Outlet.territory == outlet.territory, Outlet.latitude.isnot(None))
            .all()
        )
        v_cfg = _get_verification_config(session)
        eval_res = evaluate_verification(
            selected_outlet=outlet,
            all_outlets_with_coords=all_coords,
            captured_lat=captured_lat,
            captured_lng=captured_lng,
            accuracy_m=accuracy_m,
            gps_status=gps_status,
            cfg=v_cfg,
        )

        vs = VisitSession(
            client_request_id=client_request_id,
            bdm_code=bdm_code,
            outlet_code=outlet_code,
            status="in_progress",
            started_at=datetime.now(timezone.utc),
            verification_status=eval_res["verification_status"],
            confirmation_method=eval_res["confirmation_method"],
        )
        session.add(vs)
        session.flush()

        ev = VerificationEvidence(
            visit_session_id=vs.id,
            captured_lat=eval_res["captured_lat"],
            captured_lng=eval_res["captured_lng"],
            accuracy_m=eval_res["accuracy_m"],
            capture_timestamp=eval_res["capture_timestamp"],
            gps_status=eval_res["gps_status"],
            outlet_lat_used=eval_res["outlet_lat_used"],
            outlet_lng_used=eval_res["outlet_lng_used"],
            outlet_coords_source=eval_res["outlet_coords_source"],
            distance_to_selected_m=eval_res["distance_to_selected_m"],
            nearest_other_outlet_code=eval_res["nearest_other_outlet_code"],
            nearest_other_distance_m=eval_res["nearest_other_distance_m"],
            ambiguous_outlets_json=serialize_ambiguous(eval_res["ambiguous_outlets"]),
            radius_threshold_m=eval_res["radius_threshold_m"],
            verification_status=eval_res["verification_status"],
            explanation=eval_res["explanation"],
            confirmation_method=eval_res["confirmation_method"],
        )
        session.add(ev)

        # Initialize <= 5 question checklist tailored to outlet type
        template = get_checklist_for_outlet_type(outlet.outlet_type)
        for idx, q in enumerate(template[:5]):
            session.add(ChecklistResponse(
                visit_session_id=vs.id,
                question_key=q["key"],
                question_text=q["text"],
                answer=None,
                note="",
                order_index=idx,
            ))

        # Update today's beat plan if outlet is queued
        beat = (
            session.query(PlannedBeat)
            .filter(
                PlannedBeat.bdm_code == bdm_code,
                PlannedBeat.outlet_code == outlet_code,
                PlannedBeat.plan_date == date.today(),
            )
            .first()
        )
        if beat and beat.status == "planned":
            beat.status = "in_progress"

        session.commit()
        return jsonify({"visit": _serialize_visit(session, vs)}), 201
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


@visits_bp.route("/api/visits/<int:visit_id>", methods=["GET"])
def get_visit(visit_id):
    session = get_session()
    try:
        vs = session.get(VisitSession, visit_id)
        if not vs:
            return jsonify({"error": "Visit session not found"}), 404
        return jsonify({"visit": _serialize_visit(session, vs)})
    finally:
        session.close()


@visits_bp.route("/api/visits/<int:visit_id>/verify", methods=["POST"])
def update_visit_verification(visit_id):
    """
    Either re-run GPS capture or record an additional outlet confirmation
    (outlet QR token or retailer acknowledgement).
    Preserves original GPS evidence honestly.
    """
    data = request.get_json(silent=True) or {}
    session = get_session()
    try:
        vs = session.get(VisitSession, visit_id)
        if not vs:
            return jsonify({"error": "Visit session not found"}), 404
        outlet = session.get(Outlet, vs.outlet_code)
        ev = vs.verification

        # Re-check GPS if supplied
        if data.get("action") == "recapture_gps":
            captured_lat = data.get("latitude")
            captured_lng = data.get("longitude")
            accuracy_m = data.get("accuracy_m")
            gps_status = (data.get("gps_status") or "unavailable").strip()
            try:
                captured_lat = float(captured_lat) if captured_lat is not None else None
                captured_lng = float(captured_lng) if captured_lng is not None else None
                accuracy_m = float(accuracy_m) if accuracy_m is not None else None
            except (TypeError, ValueError):
                captured_lat, captured_lng, accuracy_m = None, None, None
                gps_status = "unavailable"

            all_coords = (
                session.query(Outlet)
                .filter(Outlet.territory == outlet.territory, Outlet.latitude.isnot(None))
                .all()
            )
            eval_res = evaluate_verification(
                selected_outlet=outlet,
                all_outlets_with_coords=all_coords,
                captured_lat=captured_lat,
                captured_lng=captured_lng,
                accuracy_m=accuracy_m,
                gps_status=gps_status,
                cfg=_get_verification_config(session),
            )
            ev.captured_lat = eval_res["captured_lat"]
            ev.captured_lng = eval_res["captured_lng"]
            ev.accuracy_m = eval_res["accuracy_m"]
            ev.capture_timestamp = eval_res["capture_timestamp"]
            ev.gps_status = eval_res["gps_status"]
            ev.outlet_lat_used = eval_res["outlet_lat_used"]
            ev.outlet_lng_used = eval_res["outlet_lng_used"]
            ev.outlet_coords_source = eval_res["outlet_coords_source"]
            ev.distance_to_selected_m = eval_res["distance_to_selected_m"]
            ev.nearest_other_outlet_code = eval_res["nearest_other_outlet_code"]
            ev.nearest_other_distance_m = eval_res["nearest_other_distance_m"]
            ev.ambiguous_outlets_json = serialize_ambiguous(eval_res["ambiguous_outlets"])
            ev.radius_threshold_m = eval_res["radius_threshold_m"]
            ev.verification_status = eval_res["verification_status"]
            ev.explanation = eval_res["explanation"]
            ev.confirmation_method = eval_res["confirmation_method"]
            vs.verification_status = eval_res["verification_status"]
            vs.confirmation_method = eval_res["confirmation_method"]
            session.commit()
            return jsonify({"visit": _serialize_visit(session, vs)})

        # Confirm via outlet-specific QR token
        if data.get("action") == "confirm_qr":
            code = (data.get("qr_code") or "").strip().upper()
            if not code:
                return jsonify({"error": "Please enter or scan the outlet QR confirmation code."}), 400
            if code != outlet.qr_token.upper():
                return jsonify({"error": f"Code does not match outlet {outlet.code}."}), 400
            now = datetime.now(timezone.utc)
            ev.confirmation_method = "qr_code"
            ev.confirmed_at = now
            ev.qr_or_ack_value = code
            ev.verification_status = "Verified"
            ev.explanation = (
                f"{ev.explanation} | Subsequently confirmed via outlet QR token ({code}) at {now.strftime('%H:%M UTC')}."
            )
            vs.verification_status = "Verified"
            vs.confirmation_method = "qr_code"
            vs.retailer_ack_code = code
            session.commit()
            return jsonify({"visit": _serialize_visit(session, vs)})

        # Record retailer acknowledgement (honest: notes confirmation without overwriting GPS ambiguity!)
        if data.get("action") == "retailer_ack":
            ack_name = (data.get("retailer_name") or "").strip()
            if not ack_name:
                return jsonify({"error": "Retailer / staff name is required."}), 400
            now = datetime.now(timezone.utc)
            ev.confirmation_method = "retailer_ack"
            ev.confirmed_at = now
            ev.qr_or_ack_value = ack_name
            vs.retailer_ack_name = ack_name
            vs.confirmation_method = "retailer_ack"
            # Preserve honest status if GPS was ambiguous or unavailable; upgrade Pending Verification only with explicit QR
            if ev.verification_status == "Pending Verification":
                ev.explanation = (
                    f"{ev.explanation} | Retailer acknowledgement recorded: {ack_name} (QR confirmation recommended for full verification)."
                )
            else:
                ev.explanation = (
                    f"{ev.explanation} | Retailer acknowledgement recorded: {ack_name}."
                )
            session.commit()
            return jsonify({"visit": _serialize_visit(session, vs)})

        return jsonify({"error": "Unsupported verification action"}), 400
    finally:
        session.close()


@visits_bp.route("/api/visits/<int:visit_id>/checklist", methods=["PUT"])
def save_visit_checklist(visit_id):
    data = request.get_json(silent=True) or {}
    items = data.get("items") or []
    if len(items) > 5:
        return jsonify({"error": "Checklist cannot exceed 5 items."}), 400

    session = get_session()
    try:
        vs = session.get(VisitSession, visit_id)
        if not vs:
            return jsonify({"error": "Visit session not found"}), 404
        existing = {
            c.question_key: c
            for c in session.query(ChecklistResponse)
            .filter(ChecklistResponse.visit_session_id == visit_id)
            .all()
        }
        for payload in items:
            key = (payload.get("question_key") or "").strip()
            if key in existing:
                row = existing[key]
                ans = payload.get("answer")
                if ans in ("yes", "no", "na", None, ""):
                    row.answer = ans or None
                if "note" in payload:
                    row.note = (payload.get("note") or "").strip()
        session.commit()
        return jsonify({"visit": _serialize_visit(session, vs)})
    finally:
        session.close()


@visits_bp.route("/api/visits/<int:visit_id>/complete", methods=["POST"])
def complete_visit(visit_id):
    data = request.get_json(silent=True) or {}
    session = get_session()
    try:
        vs = session.get(VisitSession, visit_id)
        if not vs:
            return jsonify({"error": "Visit session not found"}), 404
        if vs.status == "completed":
            return jsonify({"visit": _serialize_visit(session, vs), "already_completed": True})

        now = datetime.now(timezone.utc)
        vs.status = "completed"
        vs.completed_at = now
        started = vs.started_at
        if started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        vs.duration_mins = max(1, int(round((now - started).total_seconds() / 60.0)))

        vs.business_challenge = (data.get("business_challenge") or "").strip() or None
        vs.support_promised = (data.get("support_promised") or "").strip() or None
        vs.next_action = (data.get("next_action") or "").strip() or None
        vs.notes = (data.get("notes") or "").strip() or None

        def _num(val, cast=float):
            if val is None or val == "":
                return None
            try:
                v = cast(val)
                return v if v >= 0 else None
            except (TypeError, ValueError):
                return None

        vs.payment_collected = _num(data.get("payment_collected"), float)
        vs.next_order_amount = _num(data.get("next_order_amount"), float)
        vs.next_order_units = _num(data.get("next_order_units"), int)

        fu_date_str = (data.get("follow_up_date") or "").strip()
        if fu_date_str:
            try:
                vs.follow_up_date = datetime.strptime(fu_date_str, "%Y-%m-%d").date()
            except ValueError:
                vs.follow_up_date = None

        # Also save any checklist updates sent in the same completion payload
        if isinstance(data.get("checklist"), list):
            existing = {
                c.question_key: c
                for c in session.query(ChecklistResponse)
                .filter(ChecklistResponse.visit_session_id == visit_id)
                .all()
            }
            for payload in data["checklist"][:5]:
                key = (payload.get("question_key") or "").strip()
                if key in existing:
                    ans = payload.get("answer")
                    if ans in ("yes", "no", "na", None, ""):
                        existing[key].answer = ans or None
                    if "note" in payload:
                        existing[key].note = (payload.get("note") or "").strip()

        # Automatically create a follow-up record if any action/support/order/date is recorded
        if vs.next_action or vs.support_promised or vs.follow_up_date or vs.next_order_amount or vs.next_order_units:
            action_text = vs.next_action or (
                f"Follow up on promised order ({vs.next_order_units or ''} units)".strip()
                if (vs.next_order_amount or vs.next_order_units)
                else "Follow up on agreed visit support"
            )
            order_summary = None
            if vs.next_order_amount or vs.next_order_units:
                parts = []
                if vs.next_order_units:
                    parts.append(f"{vs.next_order_units} units")
                if vs.next_order_amount:
                    parts.append(f"₹{vs.next_order_amount:,.0f}")
                order_summary = " / ".join(parts)

            pending_coll = _num(data.get("pending_collection"), float)
            session.add(FollowUpAction(
                visit_session_id=vs.id,
                outlet_code=vs.outlet_code,
                bdm_code=vs.bdm_code,
                action_text=action_text,
                support_promised=vs.support_promised,
                pending_collection=pending_coll,
                next_order_follow_up=order_summary,
                due_date=vs.follow_up_date,
                status="pending",
            ))

        # Mark today's beat plan entry completed
        beat = (
            session.query(PlannedBeat)
            .filter(
                PlannedBeat.bdm_code == vs.bdm_code,
                PlannedBeat.outlet_code == vs.outlet_code,
                PlannedBeat.plan_date == date.today(),
            )
            .first()
        )
        if beat:
            beat.status = "completed"

        session.commit()
        return jsonify({"visit": _serialize_visit(session, vs)})
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


@visits_bp.route("/api/visits/<int:visit_id>/cancel", methods=["POST"])
def cancel_visit(visit_id):
    session = get_session()
    try:
        vs = session.get(VisitSession, visit_id)
        if not vs:
            return jsonify({"error": "Visit session not found"}), 404
        if vs.status == "completed":
            return jsonify({"error": "Completed visits cannot be cancelled"}), 400
        vs.status = "cancelled"
        session.commit()
        return jsonify({"visit_id": vs.id, "status": "cancelled"})
    finally:
        session.close()


@visits_bp.route("/api/visits/history", methods=["GET"])
def visit_history():
    bdm_code = request.args.get("bdm_code", "").strip() or None
    source = request.args.get("source", "all").strip()  # all | new | historical
    limit = min(200, max(1, int(request.args.get("limit", 100))))

    session = get_session()
    try:
        new_list = []
        hist_list = []

        if source in ("all", "new"):
            q = session.query(VisitSession).filter(VisitSession.status == "completed")
            if bdm_code:
                q = q.filter(VisitSession.bdm_code == bdm_code)
            rows = q.order_by(VisitSession.completed_at.desc()).limit(limit).all()
            new_list = [_serialize_visit(session, r) for r in rows]

        if source in ("all", "historical"):
            q = session.query(HistoricalVisit)
            if bdm_code:
                q = q.filter(HistoricalVisit.bdm_code == bdm_code)
            rows = q.order_by(HistoricalVisit.visit_date.desc(), HistoricalVisit.visit_id.desc()).limit(limit).all()
            outlet_codes = list({r.outlet_code for r in rows})
            outlet_names = (
                dict(session.query(Outlet.code, Outlet.name).filter(Outlet.code.in_(outlet_codes)).all())
                if outlet_codes else {}
            )
            hist_list = [
                {
                    "visit_id": r.visit_id,
                    "bdm_code": r.bdm_code,
                    "bdm_name": r.bdm_name_raw,
                    "outlet_code": r.outlet_code,
                    "outlet_name": outlet_names.get(r.outlet_code, r.outlet_name_raw or r.outlet_code),
                    "visit_date": r.visit_date.isoformat(),
                    "check_in_time": r.check_in_time,
                    "duration_mins": r.duration_mins,
                    "purpose": r.purpose_clean or r.purpose_raw or "Unspecified",
                    "remarks": r.remarks_raw,
                    "is_cross_territory": r.is_cross_territory,
                    "is_same_day_repeat": r.is_same_day_repeat,
                    "verification_status": "Legacy (Unverified)",
                    "source": "historical_csv",
                }
                for r in rows
            ]

        return jsonify({
            "new_visits": new_list,
            "historical_visits": hist_list,
            "new_visit_count": len(new_list),
            "historical_visit_count_returned": len(hist_list),
        })
    finally:
        session.close()
