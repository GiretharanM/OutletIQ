import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

import pandas as pd

from backend.config import (
    DATA_DIR,
    DEFAULT_SCORING_WEIGHTS,
    DEFAULT_VERIFICATION_CONFIG,
    PURPOSE_CLEAN_MAP,
    TOWN_TO_TERRITORY,
)
from backend.database import SessionLocal, init_db
from backend.models import (
    AppSetting,
    BDM,
    BillingRecord,
    DataQualityLog,
    HistoricalVisit,
    Outlet,
)
from backend.verification import haversine_m


def _clean_phone(raw: str):
    if raw is None:
        return None, True
    s = str(raw).strip()
    if not s or s == "0":
        return None, True
    digits = re.sub(r"\D", "", s)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) == 10:
        return digits, False
    return digits or None, True


def _parse_date(raw: str):
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d-%b-%y", "%d-%b-%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _clean_credit_days(raw: str):
    if raw is None:
        return None
    s = str(raw).strip().upper()
    if not s:
        return None
    if s == "COD":
        return 0
    m = re.search(r"\d+", s)
    if m:
        return int(m.group(0))
    return None


def _clean_status(raw: str):
    if raw is None:
        return None
    s = str(raw).strip().lower()
    if not s:
        return None
    return s.capitalize()


def _make_qr_token(outlet_code: str) -> str:
    digest = hashlib.sha256(f"outletiq:{outlet_code}".encode("utf-8")).hexdigest()[:4].upper()
    return f"OIQ-{outlet_code}-{digest}"


def _clean_float(raw: str):
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _clean_int(raw: str):
    if raw is None:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        return int(float(s))
    except ValueError:
        return None


def load_csv_data(data_dir: Path = DATA_DIR, force: bool = False):
    """
    Idempotently load and clean the 4 source CSVs into SQLite.
    Never modifies the original CSV files.
    Preserves raw fields and logs data-quality findings transparently.
    """
    init_db()
    session = SessionLocal()
    try:
        # Always ensure default settings exist
        if not session.get(AppSetting, "scoring_weights"):
            session.add(
                AppSetting(
                    key="scoring_weights",
                    value_json=json.dumps(DEFAULT_SCORING_WEIGHTS),
                )
            )
        if not session.get(AppSetting, "verification_config"):
            session.add(
                AppSetting(
                    key="verification_config",
                    value_json=json.dumps(DEFAULT_VERIFICATION_CONFIG),
                )
            )
        session.commit()

        existing_bdms = session.query(BDM).count()
        existing_outlets = session.query(Outlet).count()
        if existing_bdms > 0 and existing_outlets > 0 and not force:
            return {"status": "skipped", "reason": "Database already populated"}

        if force:
            session.query(DataQualityLog).delete()
            session.query(HistoricalVisit).delete()
            session.query(BillingRecord).delete()
            session.query(Outlet).delete()
            session.query(BDM).delete()
            session.commit()

        dq_logs = []

        # 1. Load BDMs
        bdms_df = pd.read_csv(data_dir / "bdms.csv", dtype=str, keep_default_na=False)
        territory_to_bdm = {}
        bdm_phone_issues = 0
        for _, row in bdms_df.iterrows():
            code = row["BDM Code"].strip()
            name = row["Name"].strip()
            territory = row["Territory"].strip()
            phone_raw = row["Phone"].strip()
            phone_clean, phone_issue = _clean_phone(phone_raw)
            if phone_issue:
                bdm_phone_issues += 1
            joined = _parse_date(row["Joined"])
            territory_to_bdm[territory] = code
            session.merge(
                BDM(
                    code=code,
                    name=name,
                    territory=territory,
                    phone_raw=phone_raw or None,
                    phone_clean=phone_clean,
                    has_phone_issue=phone_issue,
                    joined_date=joined,
                )
            )
        session.flush()
        dq_logs.append(DataQualityLog(
            dataset="bdms.csv",
            metric="BDM records loaded",
            count=len(bdms_df),
            details="12 BDMs mapped to 12 Tamil Nadu territories.",
        ))
        if bdm_phone_issues:
            dq_logs.append(DataQualityLog(
                dataset="bdms.csv",
                metric="Missing or malformed phone numbers",
                count=bdm_phone_issues,
                details="BDM004 ('0') and BDM005 (blank) lack valid 10-digit numbers; formatting normalized for others.",
            ))

        # 2. Load Outlets
        outlets_df = pd.read_csv(data_dir / "outlets.csv", dtype=str, keep_default_na=False)
        missing_names = 0
        missing_coords = 0
        missing_status = 0
        missing_credit = 0
        phone_issues = 0
        normalized_town_aliases = 0
        outlets_list = []

        for _, row in outlets_df.iterrows():
            code = row["Outlet Code"].strip()
            name_raw = row["Outlet Name"].strip()
            has_missing_name = name_raw == ""
            if has_missing_name:
                missing_names += 1
                name_display = f"Unnamed Outlet ({code})"
            else:
                name_display = re.sub(r"\s+", " ", name_raw).strip()

            town_raw = row["Town"].strip()
            territory = TOWN_TO_TERRITORY.get(town_raw.lower(), town_raw.title())
            if town_raw != territory:
                normalized_town_aliases += 1

            assigned_bdm = territory_to_bdm.get(territory)
            if not assigned_bdm:
                # Fallback safety: shouldn't happen with supplied CSV
                assigned_bdm = next(iter(territory_to_bdm.values()))

            phone_raw = row["Phone"].strip()
            phone_clean, p_issue = _clean_phone(phone_raw)
            if p_issue:
                phone_issues += 1

            credit_raw = row["Credit Days"].strip()
            if not credit_raw:
                missing_credit += 1
            credit_days = _clean_credit_days(credit_raw)

            lat = _clean_float(row["Latitude"])
            lng = _clean_float(row["Longitude"])
            if lat is None or lng is None or not (8.0 <= lat <= 14.0 and 76.0 <= lng <= 81.0):
                lat = None
                lng = None
                coords_source = "missing"
                missing_coords += 1
            else:
                coords_source = "csv"

            status_raw = row["Status"].strip()
            if not status_raw:
                missing_status += 1
            status_clean = _clean_status(status_raw)

            outlet_obj = Outlet(
                code=code,
                name_raw=name_raw or None,
                name=name_display,
                has_missing_name=has_missing_name,
                outlet_type=row["Type"].strip() or None,
                town_raw=town_raw or None,
                territory=territory,
                assigned_bdm_code=assigned_bdm,
                owner_name=row["Owner Name"].strip() or None,
                phone_raw=phone_raw or None,
                phone_clean=phone_clean,
                has_phone_issue=p_issue,
                onboarded_date=_parse_date(row["Onboarded"]),
                credit_days_raw=credit_raw or None,
                credit_days=credit_days,
                latitude=lat,
                longitude=lng,
                coords_source=coords_source,
                status_raw=status_raw or None,
                status_clean=status_clean,
                nearby_outlet_count=0,
                qr_token=_make_qr_token(code),
            )
            outlets_list.append(outlet_obj)

        # Detect co-located / nearby outlets (< 50m) and likely duplicate pairs (0m)
        coords_outlets = [o for o in outlets_list if o.latitude is not None and o.longitude is not None]
        colocated_pairs = 0
        exact_zero_pairs = 0
        by_territory = {}
        for o in coords_outlets:
            by_territory.setdefault(o.territory, []).append(o)

        for terr, grp in by_territory.items():
            for i in range(len(grp)):
                oi = grp[i]
                for j in range(i + 1, len(grp)):
                    oj = grp[j]
                    if abs(oi.latitude - oj.latitude) > 0.005 or abs(oi.longitude - oj.longitude) > 0.005:
                        continue
                    d = haversine_m(oi.latitude, oi.longitude, oj.latitude, oj.longitude)
                    if oi.min_neighbor_distance_m is None or d < oi.min_neighbor_distance_m:
                        oi.min_neighbor_distance_m = round(d, 1)
                    if oj.min_neighbor_distance_m is None or d < oj.min_neighbor_distance_m:
                        oj.min_neighbor_distance_m = round(d, 1)
                    if d <= 50.0:
                        oi.nearby_outlet_count += 1
                        oj.nearby_outlet_count += 1
                        colocated_pairs += 1
                    if d <= 5.0:
                        exact_zero_pairs += 1
                        # Mark the higher-numbered outlet as possible duplicate of the earlier one
                        oi.possible_duplicate_of = oj.code if oi.code > oj.code else oi.possible_duplicate_of
                        oj.possible_duplicate_of = oi.code if oj.code > oi.code else oj.possible_duplicate_of

        for o in outlets_list:
            session.merge(o)
        session.flush()

        outlet_bdm_map = {o.code: o.assigned_bdm_code for o in outlets_list}

        dq_logs.extend([
            DataQualityLog(
                dataset="outlets.csv",
                metric="Outlet records loaded",
                count=len(outlets_list),
                details="All 820 records preserved without deleting suspected duplicates.",
            ),
            DataQualityLog(
                dataset="outlets.csv",
                metric="Town names standardized",
                count=normalized_town_aliases,
                details="Mapped aliases/casing variants (Madras->Chennai, Mdu->Madurai, Tanjore->Thanjavur, CBE->Coimbatore, Trichy/Tiruchirappalli->Trichy, Nellai->Tirunelveli, Tiruppur->Tirupur).",
            ),
            DataQualityLog(
                dataset="outlets.csv",
                metric="Missing outlet names",
                count=missing_names,
                details="Displayed as 'Unnamed Outlet (Code)' with raw empty value preserved.",
            ),
            DataQualityLog(
                dataset="outlets.csv",
                metric="Missing GPS coordinates",
                count=missing_coords,
                details="Left null honestly (never fabricated). Can be configured manually or verified via QR/retailer confirmation.",
            ),
            DataQualityLog(
                dataset="outlets.csv",
                metric="Co-located outlet pairs (<= 50m)",
                count=colocated_pairs,
                details=f"{exact_zero_pairs} pairs are <= 5m apart (likely branches/duplicates such as OA0801-OA0820). GPS alone cannot distinguish these.",
            ),
            DataQualityLog(
                dataset="outlets.csv",
                metric="Missing status / credit days",
                count=missing_status + missing_credit,
                details=f"Missing Status: {missing_status}, Missing Credit Days: {missing_credit}. Status casing normalized.",
            ),
            DataQualityLog(
                dataset="outlets.csv",
                metric="Missing or malformed phone numbers",
                count=phone_issues,
                details="Standardized to 10-digit Indian mobile numbers where possible; blank/invalid flagged.",
            ),
        ])

        # 3. Load Billing Monthly
        billing_df = pd.read_csv(data_dir / "billing-monthly.csv", dtype=str, keep_default_na=False)
        billing_objs = []
        zero_rows = 0
        unmatched_billing = 0
        seen_billing = set()
        dup_billing = 0

        for _, row in billing_df.iterrows():
            o_code = row["Outlet Code"].strip()
            month = row["Month"].strip()
            if o_code not in outlet_bdm_map:
                unmatched_billing += 1
                continue
            key = (o_code, month)
            if key in seen_billing:
                dup_billing += 1
                continue
            seen_billing.add(key)
            units = _clean_int(row["Units"]) or 0
            value = _clean_float(row["Value"]) or 0.0
            if value == 0:
                zero_rows += 1
            billing_objs.append(
                BillingRecord(outlet_code=o_code, month=month, units=units, value=value)
            )
        session.bulk_save_objects(billing_objs)

        months = sorted(billing_df["Month"].str.strip().unique().tolist())
        billed_outlets = len({b.outlet_code for b in billing_objs})
        dq_logs.extend([
            DataQualityLog(
                dataset="billing-monthly.csv",
                metric="Billing rows loaded",
                count=len(billing_objs),
                details=f"Covers {len(months)} months ({months[0]} to {months[-1]}) across {billed_outlets} unique outlets. {len(outlets_list) - billed_outlets} outlets have no billing rows in this window.",
            ),
            DataQualityLog(
                dataset="billing-monthly.csv",
                metric="Explicit zero-value billing rows",
                count=zero_rows,
                details="Kept distinct from missing monthly rows. Missing rows are not assumed to be zero sales.",
            ),
            DataQualityLog(
                dataset="billing-monthly.csv",
                metric="Duplicate or unmatched rows",
                count=dup_billing + unmatched_billing,
                details=f"Duplicates skipped: {dup_billing}, Unmatched outlet codes: {unmatched_billing}.",
            ),
        ])

        # 4. Load Historical Visits
        visits_df = pd.read_csv(data_dir / "visit-log.csv", dtype=str, keep_default_na=False)
        parsed_dates = visits_df["Visit Date"].apply(_parse_date)
        visits_df["_parsed_date"] = parsed_dates
        same_day_mask = visits_df.duplicated(subset=["BDM Code", "Outlet Code", "_parsed_date"], keep=False)

        visit_objs = []
        cross_terr = 0
        missing_duration = 0
        missing_purpose = 0
        missing_remarks = 0
        missing_outlet_name_in_log = 0
        unmatched_visits = 0
        same_day_count = int(same_day_mask.sum())

        for idx, row in visits_df.iterrows():
            o_code = row["Outlet Code"].strip()
            b_code = row["BDM Code"].strip()
            v_date = row["_parsed_date"]
            if o_code not in outlet_bdm_map or v_date is None:
                unmatched_visits += 1
                continue
            is_cross = outlet_bdm_map[o_code] != b_code
            if is_cross:
                cross_terr += 1

            dur = _clean_int(row["Duration (mins)"])
            if dur is None:
                missing_duration += 1

            purpose_raw = row["Purpose"].strip()
            if not purpose_raw:
                missing_purpose += 1
                purpose_clean = None
            else:
                purpose_clean = PURPOSE_CLEAN_MAP.get(purpose_raw.lower(), purpose_raw.capitalize())

            remarks_raw = row["Remarks"].strip()
            if not remarks_raw:
                missing_remarks += 1

            o_name_raw = row["Outlet Name"].strip()
            if not o_name_raw:
                missing_outlet_name_in_log += 1

            visit_objs.append(
                HistoricalVisit(
                    visit_id=row["Visit ID"].strip(),
                    bdm_code=b_code,
                    bdm_name_raw=row["BDM Name"].strip() or None,
                    outlet_code=o_code,
                    outlet_name_raw=o_name_raw or None,
                    visit_date=v_date,
                    check_in_time=row["Check In"].strip() or None,
                    duration_mins=dur,
                    purpose_raw=purpose_raw or None,
                    purpose_clean=purpose_clean,
                    remarks_raw=remarks_raw or None,
                    is_cross_territory=is_cross,
                    is_same_day_repeat=bool(same_day_mask.iloc[idx]),
                )
            )
        session.bulk_save_objects(visit_objs)

        dq_logs.extend([
            DataQualityLog(
                dataset="visit-log.csv",
                metric="Historical visits loaded",
                count=len(visit_objs),
                details="Covers May–Jul 2026 (no GPS verification existed in legacy logs). Kept strictly separate from new verified visits.",
            ),
            DataQualityLog(
                dataset="visit-log.csv",
                metric="Cross-territory visit mismatches",
                count=cross_terr,
                details="Visits where logged BDM differs from outlet's territory-assigned BDM (46 outlets visited by 2 BDMs).",
            ),
            DataQualityLog(
                dataset="visit-log.csv",
                metric="Same-day repeat visit logs",
                count=same_day_count,
                details="Multiple visits logged by the same BDM to the same outlet on the same date.",
            ),
            DataQualityLog(
                dataset="visit-log.csv",
                metric="Missing duration / remarks / purpose",
                count=missing_duration + missing_remarks + missing_purpose,
                details=f"Missing duration: {missing_duration}, Missing remarks: {missing_remarks}, Missing purpose: {missing_purpose}, Blank outlet name: {missing_outlet_name_in_log}.",
            ),
        ])

        session.add_all(dq_logs)
        session.commit()
        return {
            "status": "imported",
            "bdms": len(bdms_df),
            "outlets": len(outlets_list),
            "billing_records": len(billing_objs),
            "historical_visits": len(visit_objs),
        }
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


if __name__ == "__main__":
    result = load_csv_data(force=True)
    print("Import result:", json.dumps(result, indent=2))
