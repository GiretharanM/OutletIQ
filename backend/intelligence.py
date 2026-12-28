import json
from collections import defaultdict
from datetime import date

import numpy as np
from sqlalchemy import func

from backend.config import DEFAULT_SCORING_WEIGHTS
from backend.models import (
    AppSetting,
    BillingRecord,
    FollowUpAction,
    HistoricalVisit,
    Outlet,
    VisitSession,
)

# Short, practical INR formatter for server-generated business summaries
def fmt_inr(val):
    if val is None:
        return "N/A"
    abs_v = abs(val)
    sign = "-" if val < 0 else ""
    if abs_v >= 10000000:
        return f"{sign}₹{abs_v / 10000000:.2f}Cr"
    if abs_v >= 100000:
        return f"{sign}₹{abs_v / 100000:.2f}L"
    if abs_v >= 1000:
        return f"{sign}₹{abs_v / 1000:.1f}K"
    return f"{sign}₹{abs_v:,.0f}"


def get_scoring_weights(session):
    setting = session.get(AppSetting, "scoring_weights")
    if not setting:
        return dict(DEFAULT_SCORING_WEIGHTS)
    try:
        data = json.loads(setting.value_json)
        return {
            "inactivity": float(data.get("inactivity", DEFAULT_SCORING_WEIGHTS["inactivity"])),
            "billing_decline": float(data.get("billing_decline", DEFAULT_SCORING_WEIGHTS["billing_decline"])),
            "visit_gap": float(data.get("visit_gap", DEFAULT_SCORING_WEIGHTS["visit_gap"])),
            "historical_potential": float(data.get("historical_potential", DEFAULT_SCORING_WEIGHTS["historical_potential"])),
        }
    except Exception:
        return dict(DEFAULT_SCORING_WEIGHTS)


def get_dataset_context(session):
    """Derive actual available months and reference date from the database (never assume today)."""
    months = [
        r[0]
        for r in session.query(BillingRecord.month)
        .distinct()
        .order_by(BillingRecord.month)
        .all()
    ]
    latest_month = months[-1] if months else None
    prev_month = months[-2] if len(months) >= 2 else None

    max_hist_date = session.query(func.max(HistoricalVisit.visit_date)).scalar()
    reference_date = max_hist_date or date.today()
    return {
        "months": months,
        "latest_month": latest_month,
        "prev_month": prev_month,
        "reference_date": reference_date,
    }


def _classify_health(
    outlet,
    months,
    latest_month,
    prev_month,
    bill_map,
    mom_pct,
):
    """
    Transparent health classification:
    - Healthy: Regular billing and stable or growing performance.
    - At Risk: Recent billing decline, irregular purchasing, or explicit zero billing after active month.
    - Inactive: No positive billing in latest month despite historical activity (or master Dormant/Inactive).
    - New or Insufficient Data: Not enough historical information for confident classification.
    """
    records = {m: bill_map.get(m) for m in months}
    present_months = [m for m, r in records.items() if r is not None]
    positive_months = [m for m, r in records.items() if r is not None and r.value > 0]
    latest_rec = records.get(latest_month) if latest_month else None
    prev_rec = records.get(prev_month) if prev_month else None

    latest_val = latest_rec.value if latest_rec else None
    prev_val = prev_rec.value if prev_rec else None
    master_status = (outlet.status_clean or "").lower()

    # Zero billing records in the entire 6-month window
    if len(present_months) == 0:
        if master_status in ("dormant", "inactive", "hold"):
            return "Inactive", f"No billing records in the 6-month window and master status is '{outlet.status_clean}'."
        return (
            "New or Insufficient Data",
            "No billing records exist in the 6-month dataset (missing records are not assumed to be zero sales).",
        )

    # Has historical positive billing, but latest month has no positive billing
    if (latest_val is None or latest_val == 0) and len(positive_months) > 0:
        if latest_val == 0 and prev_val and prev_val > 0:
            return (
                "At Risk",
                f"Explicit ₹0 billed in {latest_month} after {fmt_inr(prev_val)} in {prev_month}. Urgent reactivation check needed.",
            )
        return (
            "Inactive",
            f"Billed in {len(positive_months)} of {len(months)} months historically, but no positive billing in {latest_month}.",
        )

    # Only 1 record total and it's only zero
    if len(positive_months) == 0:
        if master_status in ("dormant", "inactive", "hold"):
            return "Inactive", f"Only ₹0 billing record(s) found and master status is '{outlet.status_clean}'."
        return "New or Insufficient Data", "Only ₹0 billing records found; insufficient sales history."

    # Currently billing in latest_month (> 0)
    # Check irregular gaps
    indices = [months.index(m) for m in positive_months]
    has_gap = any(indices[i + 1] - indices[i] > 1 for i in range(len(indices) - 1))

    if mom_pct is not None and mom_pct <= -15.0:
        return "At Risk", f"Billing declined {abs(mom_pct):.0f}% vs {prev_month}."
    if latest_val and prev_val is None and has_gap:
        return "At Risk", f"Irregular purchasing pattern ({len(positive_months)} active of {len(months)} months)."
    if len(positive_months) < 2 and latest_month in positive_months:
        return "New or Insufficient Data", f"Only {len(positive_months)} active billing month ({latest_month}); need more history."
    if has_gap and len(positive_months) <= 3:
        return "At Risk", f"Irregular billing ({len(positive_months)} of {len(months)} months active)."

    return "Healthy", f"Active in {len(positive_months)} of {len(months)} months with stable or growing billing."


def _compute_priority(
    outlet,
    months,
    latest_month,
    prev_month,
    bill_map,
    days_since_visit,
    last_visit_remark,
    weights,
    potential_thresholds,
    health,
):
    """
    Transparent 0-100 rule-based Priority Score.
    Weights are configurable (default: 35 / 30 / 20 / 15).
    """
    w_inact = float(weights.get("inactivity", 35))
    w_decline = float(weights.get("billing_decline", 30))
    w_gap = float(weights.get("visit_gap", 20))
    w_pot = float(weights.get("historical_potential", 15))
    total_w = w_inact + w_decline + w_gap + w_pot
    scale = (100.0 / total_w) if total_w > 0 else 1.0

    latest_rec = bill_map.get(latest_month) if latest_month else None
    prev_rec = bill_map.get(prev_month) if prev_month else None
    latest_val = latest_rec.value if latest_rec else None
    prev_val = prev_rec.value if prev_rec else None

    positive_vals = [r.value for r in bill_map.values() if r.value > 0]
    positive_months = [m for m in months if m in bill_map and bill_map[m].value > 0]
    avg_pos_val = float(np.mean(positive_vals)) if positive_vals else 0.0
    peak_val = float(max(positive_vals)) if positive_vals else 0.0

    # MoM % change
    mom_pct = None
    if latest_val is not None and prev_val is not None and prev_val > 0:
        mom_pct = ((latest_val - prev_val) / prev_val) * 100.0

    # --- 1. Inactivity factor (0..1) ---
    reasons = []
    if len(positive_months) == 0:
        # Missing billing data is NOT assumed to be zero sales
        inact_ratio = 0.45 if (outlet.status_clean or "").lower() in ("dormant", "inactive", "hold") else 0.25
        reasons.append(
            "No billing data in the 6-month window — verify outlet status on visit (missing records are not treated as zero sales)."
        )
    elif latest_val is None or latest_val == 0:
        if prev_month in positive_months or len(positive_months) >= 3:
            inact_ratio = 1.0
            if latest_val == 0:
                reasons.append(
                    f"Billed regularly in prior months ({len(positive_months)} active) but recorded ₹0 in {latest_month}."
                )
            else:
                reasons.append(
                    f"Billed regularly in prior months ({len(positive_months)} active) but has no billing record in {latest_month}."
                )
        else:
            inact_ratio = 0.72
            reasons.append(
                f"Previously billed in {len(positive_months)} month(s) but no billing in {latest_month}."
            )
    else:
        inact_ratio = 0.0

    # --- 2. Billing decline factor (0..1) ---
    indices = [months.index(m) for m in positive_months]
    has_gap = len(indices) >= 2 and any(indices[i + 1] - indices[i] > 1 for i in range(len(indices) - 1))

    if prev_val and prev_val > 0 and (latest_val is None or latest_val == 0):
        decline_ratio = 1.0
        reasons.append(
            f"Stopped billing compared to {fmt_inr(prev_val)} in {prev_month}."
        )
    elif mom_pct is not None and mom_pct <= -50:
        decline_ratio = 1.0
        reasons.append(
            f"Severe billing drop of {abs(mom_pct):.0f}% ({fmt_inr(prev_val)} -> {fmt_inr(latest_val)})."
        )
    elif mom_pct is not None and mom_pct <= -30:
        decline_ratio = 0.75
        reasons.append(
            f"Billing declined {abs(mom_pct):.0f}% ({fmt_inr(prev_val)} -> {fmt_inr(latest_val)})."
        )
    elif mom_pct is not None and mom_pct <= -15:
        decline_ratio = 0.50
        reasons.append(
            f"Billing dipped {abs(mom_pct):.0f}% vs {prev_month} ({fmt_inr(prev_val)} -> {fmt_inr(latest_val)})."
        )
    elif mom_pct is not None and mom_pct < -5:
        decline_ratio = 0.25
        reasons.append(f"Slight decline of {abs(mom_pct):.0f}% vs {prev_month}.")
    elif has_gap:
        decline_ratio = 0.35
        reasons.append("Inconsistent purchasing pattern across the last 6 months.")
    else:
        decline_ratio = 0.0

    # --- 3. Visit gap factor (0..1) ---
    if days_since_visit is None:
        gap_ratio = 1.0
        reasons.append("No recorded visit found in the visit history.")
    elif days_since_visit > 45:
        gap_ratio = 1.0
        reasons.append(f"Long visit gap: {days_since_visit} days since last recorded visit.")
    elif days_since_visit > 21:
        gap_ratio = 0.70
        reasons.append(f"Not visited in {days_since_visit} days.")
    elif days_since_visit > 10:
        gap_ratio = 0.40
        reasons.append(f"Last visited {days_since_visit} days ago.")
    else:
        gap_ratio = 0.10

    # Boost explanation for unresolved remarks
    if last_visit_remark:
        rem_l = last_visit_remark.lower()
        if any(k in rem_l for k in ("collection pending", "will order", "shop closed", "owner not available", "margin")):
            reasons.append(f"Last visit remark requires follow-up: '{last_visit_remark}'.")
            gap_ratio = min(1.0, gap_ratio + 0.20)

    # --- 4. Historical sales potential factor (0..1) ---
    p75, p50, p25 = potential_thresholds
    if peak_val <= 0:
        pot_ratio = 0.0
    elif avg_pos_val >= p75:
        pot_ratio = 1.0
        reasons.append(f"High historical potential (avg {fmt_inr(avg_pos_val)}/active mo, peak {fmt_inr(peak_val)}).")
    elif avg_pos_val >= p50:
        pot_ratio = 0.72
    elif avg_pos_val >= p25:
        pot_ratio = 0.45
    else:
        pot_ratio = 0.20

    s_inact = round(inact_ratio * w_inact * scale, 1)
    s_decline = round(decline_ratio * w_decline * scale, 1)
    s_gap = round(gap_ratio * w_gap * scale, 1)
    s_pot = round(pot_ratio * w_pot * scale, 1)
    total_score = int(round(min(100.0, s_inact + s_decline + s_gap + s_pot)))

    if total_score >= 55:
        priority_band = "High"
    elif total_score >= 35:
        priority_band = "Medium"
    else:
        priority_band = "Low"

    if not reasons:
        reasons.append("Regular billing and recent visit recorded. Maintain relationship and explore upsell.")

    # Recommended next action
    if health == "Inactive" and len(positive_months) > 0:
        next_action = "Conduct reactivation visit: check stock, competitor pricing, and retailer concerns."
    elif health == "At Risk" and mom_pct is not None and mom_pct <= -15:
        next_action = "Review sales decline, fast-moving iPhone SKUs, and scheme competitiveness."
    elif last_visit_remark and "collection pending" in last_visit_remark.lower():
        next_action = "Follow up on pending collection and confirm next order schedule."
    elif last_visit_remark and "will order" in last_visit_remark.lower():
        next_action = "Close the promised order and verify stock availability."
    elif last_visit_remark and ("shop closed" in last_visit_remark.lower() or "owner not available" in last_visit_remark.lower()):
        next_action = "Re-attempt visit during peak store hours to meet the owner."
    elif days_since_visit is None:
        next_action = "Schedule first verification visit and validate outlet status & coordinates."
    elif health == "New or Insufficient Data":
        next_action = "Verify whether outlet is actively selling or onboarded without billing."
    elif health == "Healthy":
        next_action = "Routine relationship check, share latest offers, and capture next order."
    else:
        next_action = "Review store inventory, display norms, and upcoming order pipeline."

    primary_reason = reasons[0]
    summary_reason = f"{priority_band} Priority: {primary_reason}"

    return {
        "score": total_score,
        "priority_band": priority_band,
        "breakdown": {
            "inactivity": s_inact,
            "billing_decline": s_decline,
            "visit_gap": s_gap,
            "historical_potential": s_pot,
        },
        "weights_used": {
            "inactivity": w_inact,
            "billing_decline": w_decline,
            "visit_gap": w_gap,
            "historical_potential": w_pot,
        },
        "reasons": reasons,
        "headline_reason": summary_reason,
        "recommended_action": next_action,
        "mom_pct": round(mom_pct, 1) if mom_pct is not None else None,
        "avg_active_value": round(avg_pos_val, 0),
        "peak_value": round(peak_val, 0),
        "active_months_count": len(positive_months),
    }


def _compute_potential_thresholds(all_billing_by_outlet):
    avgs = []
    for bill_map in all_billing_by_outlet.values():
        vals = [r.value for r in bill_map.values() if r.value > 0]
        if vals:
            avgs.append(float(np.mean(vals)))
    if not avgs:
        return (800000.0, 400000.0, 200000.0)
    return (
        float(np.percentile(avgs, 75)),
        float(np.percentile(avgs, 50)),
        float(np.percentile(avgs, 25)),
    )


def compute_outlets_intelligence(session, bdm_code=None):
    """
    Compute full transparent analytics for all outlets (or a single BDM's outlets)
    using actual CSV + newly saved SQLite records.
    """
    ctx = get_dataset_context(session)
    months = ctx["months"]
    latest_month = ctx["latest_month"]
    prev_month = ctx["prev_month"]
    ref_date = ctx["reference_date"]
    weights = get_scoring_weights(session)

    # Load all billing (to compute accurate territory-wide potential percentiles)
    all_billing = session.query(BillingRecord).all()
    billing_by_outlet = defaultdict(dict)
    for b in all_billing:
        billing_by_outlet[b.outlet_code][b.month] = b

    potential_thresholds = _compute_potential_thresholds(billing_by_outlet)

    # Load outlets
    q = session.query(Outlet)
    if bdm_code:
        q = q.filter(Outlet.assigned_bdm_code == bdm_code)
    outlets = q.order_by(Outlet.code).all()
    outlet_codes = [o.code for o in outlets]

    # Latest historical visit per outlet
    hist_visits = (
        session.query(HistoricalVisit)
        .filter(HistoricalVisit.outlet_code.in_(outlet_codes))
        .order_by(HistoricalVisit.visit_date.desc(), HistoricalVisit.visit_id.desc())
        .all()
        if outlet_codes else []
    )
    last_hist_by_outlet = {}
    hist_count_by_outlet = defaultdict(int)
    cross_terr_by_outlet = defaultdict(int)
    for v in hist_visits:
        hist_count_by_outlet[v.outlet_code] += 1
        if v.is_cross_territory:
            cross_terr_by_outlet[v.outlet_code] += 1
        if v.outlet_code not in last_hist_by_outlet:
            last_hist_by_outlet[v.outlet_code] = v

    # Newly completed visit sessions per outlet
    new_visits = (
        session.query(VisitSession)
        .filter(VisitSession.outlet_code.in_(outlet_codes), VisitSession.status == "completed")
        .order_by(VisitSession.completed_at.desc())
        .all()
        if outlet_codes else []
    )
    last_new_by_outlet = {}
    new_count_by_outlet = defaultdict(int)
    for nv in new_visits:
        new_count_by_outlet[nv.outlet_code] += 1
        if nv.outlet_code not in last_new_by_outlet:
            last_new_by_outlet[nv.outlet_code] = nv

    # Pending follow-ups count per outlet
    open_followups = (
        session.query(FollowUpAction.outlet_code, func.count(FollowUpAction.id))
        .filter(FollowUpAction.outlet_code.in_(outlet_codes), FollowUpAction.status != "done")
        .group_by(FollowUpAction.outlet_code)
        .all()
        if outlet_codes else []
    )
    fu_count_by_outlet = dict(open_followups)

    results = []
    for o in outlets:
        bill_map = billing_by_outlet.get(o.code, {})
        latest_rec = bill_map.get(latest_month) if latest_month else None
        prev_rec = bill_map.get(prev_month) if prev_month else None
        latest_val = latest_rec.value if latest_rec else None
        latest_units = latest_rec.units if latest_rec else None
        prev_val = prev_rec.value if prev_rec else None
        prev_units = prev_rec.units if prev_rec else None

        # Last available billing record across all months
        last_avail_month = None
        last_avail_val = None
        last_avail_units = None
        for m in reversed(months):
            if m in bill_map and bill_map[m].value > 0:
                last_avail_month = m
                last_avail_val = bill_map[m].value
                last_avail_units = bill_map[m].units
                break
        if last_avail_month is None:
            for m in reversed(months):
                if m in bill_map:
                    last_avail_month = m
                    last_avail_val = bill_map[m].value
                    last_avail_units = bill_map[m].units
                    break

        mom_pct = None
        if latest_val is not None and prev_val is not None and prev_val > 0:
            mom_pct = ((latest_val - prev_val) / prev_val) * 100.0

        health, health_reason = _classify_health(
            o, months, latest_month, prev_month, bill_map, mom_pct
        )

        # Determine last visit (combine historical + newly completed visits)
        lh = last_hist_by_outlet.get(o.code)
        ln = last_new_by_outlet.get(o.code)
        last_visit_date = None
        last_visit_source = None
        last_visit_remark = None
        last_visit_verification = None

        lh_date = lh.visit_date if lh else None
        ln_date = ln.completed_at.date() if (ln and ln.completed_at) else None

        if ln_date and (lh_date is None or ln_date >= lh_date):
            last_visit_date = ln_date
            last_visit_source = "verified_app"
            last_visit_remark = ln.business_challenge or ln.notes
            last_visit_verification = ln.verification_status
            days_since = 0  # freshly visited in app
        elif lh_date:
            last_visit_date = lh_date
            last_visit_source = "historical_csv"
            last_visit_remark = lh.remarks_raw
            last_visit_verification = "Legacy (Unverified)"
            days_since = max(0, (ref_date - lh_date).days)
        else:
            days_since = None

        priority = _compute_priority(
            o, months, latest_month, prev_month, bill_map,
            days_since, last_visit_remark, weights, potential_thresholds, health,
        )

        # Trend indicator
        if mom_pct is not None:
            if mom_pct > 5:
                trend = "up"
            elif mom_pct < -5:
                trend = "down"
            else:
                trend = "stable"
        elif (latest_val is None or latest_val == 0) and (prev_val and prev_val > 0):
            trend = "dropped"
        elif last_avail_val and last_avail_val > 0:
            trend = "inactive"
        else:
            trend = "no_data"

        results.append({
            "code": o.code,
            "name": o.name,
            "has_missing_name": o.has_missing_name,
            "outlet_type": o.outlet_type,
            "territory": o.territory,
            "town_raw": o.town_raw,
            "assigned_bdm_code": o.assigned_bdm_code,
            "owner_name": o.owner_name,
            "phone": o.phone_clean,
            "phone_raw": o.phone_raw,
            "has_phone_issue": o.has_phone_issue,
            "onboarded_date": o.onboarded_date.isoformat() if o.onboarded_date else None,
            "credit_days": o.credit_days,
            "credit_days_raw": o.credit_days_raw,
            "status_clean": o.status_clean,
            "status_raw": o.status_raw,
            "has_coordinates": o.latitude is not None and o.longitude is not None,
            "latitude": o.latitude,
            "longitude": o.longitude,
            "coords_source": o.coords_source,
            "possible_duplicate_of": o.possible_duplicate_of,
            "nearby_outlet_count": o.nearby_outlet_count,
            "min_neighbor_distance_m": o.min_neighbor_distance_m,
            "qr_token": o.qr_token,
            # Billing
            "latest_month": latest_month,
            "prev_month": prev_month,
            "latest_value": latest_val,
            "latest_units": latest_units,
            "prev_value": prev_val,
            "prev_units": prev_units,
            "last_available_month": last_avail_month,
            "last_available_value": last_avail_val,
            "last_available_units": last_avail_units,
            "mom_pct": round(mom_pct, 1) if mom_pct is not None else None,
            "billing_trend": trend,
            # Visits
            "last_visit_date": last_visit_date.isoformat() if last_visit_date else None,
            "last_visit_source": last_visit_source,
            "last_visit_remark": last_visit_remark,
            "last_visit_verification": last_visit_verification,
            "days_since_visit": days_since,
            "historical_visit_count": hist_count_by_outlet.get(o.code, 0),
            "new_visit_count": new_count_by_outlet.get(o.code, 0),
            "cross_territory_visits": cross_terr_by_outlet.get(o.code, 0),
            "open_followups": fu_count_by_outlet.get(o.code, 0),
            # Intelligence
            "health": health,
            "health_reason": health_reason,
            "priority_score": priority["score"],
            "priority_band": priority["priority_band"],
            "priority_breakdown": priority["breakdown"],
            "priority_reasons": priority["reasons"],
            "headline_reason": priority["headline_reason"],
            "recommended_action": priority["recommended_action"],
            "avg_active_value": priority["avg_active_value"],
            "peak_value": priority["peak_value"],
            "active_months_count": priority["active_months_count"],
        })

    results.sort(key=lambda x: (-x["priority_score"], x["code"]))
    return results, ctx, weights


def build_business_review(outlet_intel, billing_history, recent_visits):
    """
    Transparent, rule-based Business Review Copilot grounded strictly in actual data.
    Designed to be reviewed by a BDM in under 30 seconds.
    """
    latest_m = outlet_intel["latest_month"]
    prev_m = outlet_intel["prev_month"]
    latest_v = outlet_intel["latest_value"]
    prev_v = outlet_intel["prev_value"]
    mom = outlet_intel["mom_pct"]
    health = outlet_intel["health"]
    last_rem = outlet_intel["last_visit_remark"]
    days_gap = outlet_intel["days_since_visit"]
    outlet_type = outlet_intel["outlet_type"] or "General"

    # 1. What changed in billing?
    if outlet_intel["active_months_count"] == 0:
        what_changed = (
            f"No billing records appear for {outlet_intel['code']} in the 6-month dataset "
            f"({billing_history[0]['month']}–{latest_m}). Missing data does not confirm zero sales."
        )
    elif latest_v is not None and latest_v > 0 and prev_v is not None and prev_v > 0:
        direction = "increased" if mom >= 0 else "declined"
        what_changed = (
            f"Billing {direction} from {fmt_inr(prev_v)} ({prev_m}) to {fmt_inr(latest_v)} ({latest_m}), "
            f"a {mom:+.1f}% change."
        )
    elif latest_v == 0 and prev_v and prev_v > 0:
        what_changed = (
            f"Billing dropped from {fmt_inr(prev_v)} ({prev_m}) to explicit ₹0 in {latest_m}."
        )
    elif (latest_v is None or latest_v == 0) and outlet_intel["last_available_value"]:
        what_changed = (
            f"No billing in {latest_m}. Last positive billing was "
            f"{fmt_inr(outlet_intel['last_available_value'])} in {outlet_intel['last_available_month']} "
            f"(avg {fmt_inr(outlet_intel['avg_active_value'])} across {outlet_intel['active_months_count']} active months)."
        )
    else:
        what_changed = (
            f"Latest available billing ({latest_m}) is {fmt_inr(latest_v)} "
            f"with {outlet_intel['latest_units']} units. Previous month ({prev_m}) has no billing record."
        )

    # 2. What issue should the BDM investigate?
    investigate = []
    if health == "Inactive" and outlet_intel["active_months_count"] > 0:
        investigate.append("Why purchasing stopped after prior active billing (stock-out, competitor shift, or cash flow).")
    elif mom is not None and mom <= -15:
        investigate.append("Root cause of the month-on-month billing decline and which iPhone models slowed down.")
    elif outlet_intel["active_months_count"] == 0:
        investigate.append("Confirm whether the outlet is currently operating and sourcing Apple stock from another channel.")

    if last_rem:
        rl = last_rem.lower()
        if "margin" in rl:
            investigate.append("Retailer previously asked for better margins — verify scheme awareness.")
        elif "display" in rl:
            investigate.append("Previous log flagged display not as per norms — inspect counter branding.")
        elif "collection" in rl:
            investigate.append("Previous visit noted pending collection — verify payment status (dues not tracked in source CSV).")
        elif "closed" in rl or "not available" in rl:
            investigate.append("Previous visit could not reach the owner — confirm best visiting hours.")

    if outlet_intel["nearby_outlet_count"] > 0:
        investigate.append(
            f"Co-located outlet alert: {outlet_intel['nearby_outlet_count']} other outlet(s) sit within 50m — confirm you are inside {outlet_intel['code']}."
        )
    if not investigate:
        investigate.append("Check current iPhone stock mix, customer walk-in demand, and upcoming replenishment needs.")

    # 3. What questions should the BDM ask? (concise, max 4)
    questions = []
    if health in ("Inactive", "At Risk"):
        questions.append("Which iPhone models are currently moving or out of stock in your store?")
        questions.append("Has local demand shifted or are competitors offering better schemes/terms?")
    else:
        questions.append("Which variants are running low ahead of the next billing cycle?")
        questions.append("Are there upcoming local offers or corporate inquiries we should plan stock for?")

    if outlet_intel["credit_days"] is not None:
        term_lbl = "COD" if outlet_intel["credit_days"] == 0 else f"{outlet_intel['credit_days']}-day credit"
        questions.append(f"Are current {term_lbl} terms working smoothly for your cash cycle?")
    else:
        questions.append("Are payment or credit terms affecting your next order size?")

    if outlet_type == "Premium Reseller":
        questions.append("Is demo/display fixture compliance up to standard for flagship models?")
    elif outlet_type == "Mobile Specialist":
        questions.append("How are trade-in/EMI attachments performing with your walk-in buyers?")
    else:
        questions.append("What support or scheme clarity would help you place your next order?")

    # 4. Useful business action
    action = outlet_intel["recommended_action"]

    # 5. Short 1-sentence executive summary
    auto_summary = (
        f"{what_changed} "
        f"{'Last recorded visit was ' + str(days_gap) + ' days ago.' if days_gap is not None else 'No prior visit is recorded.'} "
        f"Health: {health} (Priority {outlet_intel['priority_score']}/100)."
    )

    return {
        "auto_summary": auto_summary,
        "what_changed": what_changed,
        "investigate": investigate,
        "questions_to_ask": questions[:4],
        "recommended_action": action,
        "data_grounding_note": (
            f"Generated using transparent rule-based logic from billing ({billing_history[0]['month']}–{latest_m}) "
            f"and recorded visits. No AI-invented figures. Outstanding dues are not present in the source CSVs."
        ),
        "review_read_time_sec": 20,
    }


def get_checklist_for_outlet_type(outlet_type: str):
    """
    Return at most 5 concise, actionable checklist questions based on actual CSV outlet types:
    General Trade, Mobile Specialist, Premium Reseller, Multi-Yard.
    Falls back to a general checklist when outlet type is unavailable.
    """
    ot = (outlet_type or "").strip()

    if ot == "Premium Reseller":
        return [
            {"key": "billing_reviewed", "text": "Reviewed latest billing trend & flagship SKU mix with retailer"},
            {"key": "display_demo", "text": "Checked Apple display norms, demo units & counter branding"},
            {"key": "stock_demand", "text": "Discussed stock gaps, customer demand & decline/inactivity reasons"},
            {"key": "payments_terms", "text": "Discussed outstanding payments / credit cycle status"},
            {"key": "next_order", "text": "Agreed on next order quantity or business improvement action"},
        ]
    if ot == "Mobile Specialist":
        return [
            {"key": "billing_reviewed", "text": "Reviewed billing performance vs previous available month"},
            {"key": "reasons_discussed", "text": "Discussed reasons for sales decline, inactivity or scheme feedback"},
            {"key": "stock_emi", "text": "Reviewed fast-moving iPhone stock & EMI/upgrade demand"},
            {"key": "payments_terms", "text": "Discussed outstanding payments / collection schedule"},
            {"key": "next_order", "text": "Agreed on next order or follow-up action"},
        ]
    if ot == "Multi-Yard":
        return [
            {"key": "billing_reviewed", "text": "Reviewed multi-month billing trend across outlet requirements"},
            {"key": "reasons_discussed", "text": "Discussed drop-off, pricing/margin concerns or sourcing shifts"},
            {"key": "bulk_stock", "text": "Assessed bulk/repeat stock availability & replenishment timeline"},
            {"key": "payments_terms", "text": "Discussed outstanding payments & credit limit alignment"},
            {"key": "next_order", "text": "Agreed on next order commitment or follow-up date"},
        ]
    # General Trade & fallback general checklist
    return [
        {"key": "billing_reviewed", "text": "Reviewed billing performance with retailer"},
        {"key": "reasons_discussed", "text": "Discussed reasons for sales decline or inactivity"},
        {"key": "stock_reviewed", "text": "Reviewed stock and product requirements"},
        {"key": "payments_discussed", "text": "Discussed outstanding payments"},
        {"key": "next_order", "text": "Agreed on next order or business improvement action"},
    ]
