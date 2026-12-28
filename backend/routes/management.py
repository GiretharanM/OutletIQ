from collections import Counter, defaultdict

from flask import Blueprint, jsonify
from sqlalchemy import func

from backend.database import get_session
from backend.intelligence import compute_outlets_intelligence
from backend.models import (
    BDM,
    BillingRecord,
    FollowUpAction,
    HistoricalVisit,
    VisitSession,
)

management_bp = Blueprint("management", __name__)


@management_bp.route("/api/management/overview", methods=["GET"])
def management_overview():
    session = get_session()
    try:
        items, ctx, weights = compute_outlets_intelligence(session)
        bdms = session.query(BDM).order_by(BDM.code).all()
        bdm_map = {b.code: b for b in bdms}

        # Monthly billing trend across all outlets
        monthly_rows = (
            session.query(
                BillingRecord.month,
                func.count(BillingRecord.id).filter(BillingRecord.value > 0),
                func.sum(BillingRecord.value),
                func.sum(BillingRecord.units),
            )
            .group_by(BillingRecord.month)
            .order_by(BillingRecord.month)
            .all()
        )
        billing_trends = [
            {
                "month": m,
                "active_outlets": int(cnt or 0),
                "total_value": float(val or 0),
                "total_units": int(units or 0),
            }
            for m, cnt, val, units in monthly_rows
        ]

        # Newly completed app visits (strictly separated from historical CSV!)
        completed_visits = (
            session.query(VisitSession)
            .filter(VisitSession.status == "completed")
            .all()
        )
        hist_visit_counts = dict(
            session.query(HistoricalVisit.bdm_code, func.count(HistoricalVisit.visit_id))
            .group_by(HistoricalVisit.bdm_code)
            .all()
        )
        total_hist_visits = sum(hist_visit_counts.values())

        verification_counts = Counter(v.verification_status for v in completed_visits)
        new_visits_by_bdm = defaultdict(list)
        for v in completed_visits:
            new_visits_by_bdm[v.bdm_code].append(v)

        # Follow-ups
        followups = session.query(FollowUpAction).all()
        fu_done = sum(1 for f in followups if f.status == "done")
        fu_by_bdm = defaultdict(lambda: {"total": 0, "done": 0})
        for f in followups:
            fu_by_bdm[f.bdm_code]["total"] += 1
            if f.status == "done":
                fu_by_bdm[f.bdm_code]["done"] += 1

        # Group outlets by BDM / Territory
        outlets_by_bdm = defaultdict(list)
        for it in items:
            outlets_by_bdm[it["assigned_bdm_code"]].append(it)

        territory_stats = []
        for b in bdms:
            olist = outlets_by_bdm.get(b.code, [])
            active = sum(1 for x in olist if (x["latest_value"] or 0) > 0)
            inactive = sum(1 for x in olist if x["health"] == "Inactive")
            at_risk = sum(1 for x in olist if x["health"] == "At Risk")
            healthy = sum(1 for x in olist if x["health"] == "Healthy")
            high_p = sum(1 for x in olist if x["priority_band"] == "High")
            colocated = sum(1 for x in olist if x["nearby_outlet_count"] > 0)
            missing_coords = sum(1 for x in olist if not x["has_coordinates"])
            latest_billing_val = sum((x["latest_value"] or 0) for x in olist)

            nv = new_visits_by_bdm.get(b.code, [])
            nv_verified = sum(1 for v in nv if v.verification_status == "Verified")
            inactive_covered_new = len({
                v.outlet_code for v in nv
                if any(x["code"] == v.outlet_code and x["health"] == "Inactive" for x in olist)
            })
            high_p_covered_new = len({
                v.outlet_code for v in nv
                if any(x["code"] == v.outlet_code and x["priority_band"] == "High" for x in olist)
            })

            territory_stats.append({
                "bdm_code": b.code,
                "bdm_name": b.name,
                "territory": b.territory,
                "total_outlets": len(olist),
                "active_billing": active,
                "inactive_outlets": inactive,
                "at_risk_outlets": at_risk,
                "healthy_outlets": healthy,
                "high_priority_outlets": high_p,
                "colocated_outlets": colocated,
                "missing_coords": missing_coords,
                "latest_billing_value": round(latest_billing_val, 0),
                "historical_visits_total": hist_visit_counts.get(b.code, 0),
                "new_visits_completed": len(nv),
                "new_visits_verified": nv_verified,
                "inactive_covered_new": inactive_covered_new,
                "high_priority_covered_new": high_p_covered_new,
                "followups_total": fu_by_bdm[b.code]["total"],
                "followups_done": fu_by_bdm[b.code]["done"],
            })

        total_outlets = len(items)
        total_active = sum(1 for x in items if (x["latest_value"] or 0) > 0)
        total_inactive = sum(1 for x in items if x["health"] == "Inactive")
        total_high_p = sum(1 for x in items if x["priority_band"] == "High")
        inactive_codes = {x["code"] for x in items if x["health"] == "Inactive"}
        high_p_codes = {x["code"] for x in items if x["priority_band"] == "High"}
        visited_new_codes = {v.outlet_code for v in completed_visits}

        return jsonify({
            "dataset_context": {
                "months": ctx["months"],
                "latest_month": ctx["latest_month"],
                "prev_month": ctx["prev_month"],
                "reference_date": ctx["reference_date"].isoformat(),
            },
            "weights": weights,
            "summary": {
                "total_bdms": len(bdms),
                "total_outlets": total_outlets,
                "active_billing_outlets": total_active,
                "inactive_outlets": total_inactive,
                "at_risk_outlets": sum(1 for x in items if x["health"] == "At Risk"),
                "healthy_outlets": sum(1 for x in items if x["health"] == "Healthy"),
                "insufficient_data_outlets": sum(1 for x in items if x["health"] == "New or Insufficient Data"),
                "high_priority_outlets": total_high_p,
                "colocated_outlets": sum(1 for x in items if x["nearby_outlet_count"] > 0),
                "missing_coords_outlets": sum(1 for x in items if not x["has_coordinates"]),
                "historical_visits_total": total_hist_visits,
                "new_visits_completed": len(completed_visits),
                "new_visits_verified": verification_counts.get("Verified", 0),
                "inactive_covered_by_new_visits": len(visited_new_codes & inactive_codes),
                "high_priority_covered_by_new_visits": len(visited_new_codes & high_p_codes),
                "followups_total": len(followups),
                "followups_done": fu_done,
            },
            "verification_breakdown": [
                {"status": s, "count": verification_counts.get(s, 0)}
                for s in [
                    "Verified",
                    "Location Ambiguous",
                    "Outside Expected Location",
                    "GPS Unavailable",
                    "Pending Verification",
                ]
            ],
            "billing_trends": billing_trends,
            "territory_stats": territory_stats,
        })
    finally:
        session.close()
