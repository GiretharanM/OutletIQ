import json
from datetime import datetime, timezone
from math import atan2, cos, radians, sin, sqrt

from backend.config import DEFAULT_VERIFICATION_CONFIG


def haversine_m(lat1, lon1, lat2, lon2):
    """Return great-circle distance in meters between two WGS84 coordinates."""
    r = 6371000.0
    dlat = radians(lat2 - lat1)
    dlon = radians(lon2 - lon1)
    a = (
        sin(dlat / 2) ** 2
        + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon / 2) ** 2
    )
    return 2.0 * r * atan2(sqrt(a), sqrt(1.0 - a))


def get_nearby_outlets(selected_outlet, all_outlets_with_coords, threshold_m=50.0):
    """Find other outlets within threshold_m of selected_outlet."""
    if selected_outlet.latitude is None or selected_outlet.longitude is None:
        return []
    nearby = []
    for o in all_outlets_with_coords:
        if o.code == selected_outlet.code:
            continue
        if o.latitude is None or o.longitude is None:
            continue
        # Fast bbox filter (~111m per 0.001 deg)
        if abs(o.latitude - selected_outlet.latitude) > 0.01 or abs(o.longitude - selected_outlet.longitude) > 0.01:
            continue
        d = haversine_m(selected_outlet.latitude, selected_outlet.longitude, o.latitude, o.longitude)
        if d <= threshold_m:
            nearby.append({
                "outlet_code": o.code,
                "outlet_name": o.name,
                "distance_m": round(d, 1),
                "territory": o.territory,
            })
    nearby.sort(key=lambda x: x["distance_m"])
    return nearby


def evaluate_verification(
    selected_outlet,
    all_outlets_with_coords,
    captured_lat=None,
    captured_lng=None,
    accuracy_m=None,
    gps_status="unavailable",
    cfg=None,
):
    """
    Honestly evaluate visit location verification.
    Never claims GPS alone guarantees a genuine visit or distinguishes wall-sharing outlets.

    Statuses:
    - Verified
    - Location Ambiguous
    - Outside Expected Location
    - GPS Unavailable
    - Pending Verification
    """
    cfg = cfg or DEFAULT_VERIFICATION_CONFIG
    expected_radius = float(cfg.get("expected_radius_m", 75))
    ambiguity_radius = float(cfg.get("ambiguity_radius_m", 50))
    max_acc_buf = float(cfg.get("max_accuracy_buffer_m", 100))
    competitor_diff = float(cfg.get("close_competitor_diff_m", 30))

    capture_ts = datetime.now(timezone.utc) if gps_status == "captured" else None
    outlet_has_coords = (
        selected_outlet.latitude is not None and selected_outlet.longitude is not None
    )

    if not outlet_has_coords:
        return {
            "captured_lat": captured_lat,
            "captured_lng": captured_lng,
            "accuracy_m": accuracy_m,
            "capture_timestamp": capture_ts,
            "gps_status": gps_status,
            "outlet_lat_used": None,
            "outlet_lng_used": None,
            "outlet_coords_source": "missing",
            "distance_to_selected_m": None,
            "nearest_other_outlet_code": None,
            "nearest_other_distance_m": None,
            "ambiguous_outlets": [],
            "radius_threshold_m": expected_radius,
            "verification_status": "Pending Verification",
            "confirmation_method": "none",
            "explanation": (
                f"Outlet {selected_outlet.code} has no GPS coordinates in the source dataset. "
                "Configure coordinates or complete outlet QR / retailer confirmation to verify."
            ),
        }

    # Check if selected outlet itself is co-located with another outlet in master data
    colocated_outlets = get_nearby_outlets(
        selected_outlet, all_outlets_with_coords, threshold_m=ambiguity_radius
    )

    if gps_status != "captured" or captured_lat is None or captured_lng is None:
        reason_map = {
            "denied": "Browser location permission was denied.",
            "timeout": "Location capture timed out.",
            "unavailable": "Device GPS was unavailable.",
        }
        base_msg = reason_map.get(gps_status, "Device GPS was not captured.")
        extra = ""
        if colocated_outlets:
            codes = ", ".join(x["outlet_code"] for x in colocated_outlets[:3])
            extra = f" Note: This outlet is within {ambiguity_radius:.0f}m of {codes}."
        return {
            "captured_lat": None,
            "captured_lng": None,
            "accuracy_m": None,
            "capture_timestamp": None,
            "gps_status": gps_status or "unavailable",
            "outlet_lat_used": selected_outlet.latitude,
            "outlet_lng_used": selected_outlet.longitude,
            "outlet_coords_source": selected_outlet.coords_source,
            "distance_to_selected_m": None,
            "nearest_other_outlet_code": colocated_outlets[0]["outlet_code"] if colocated_outlets else None,
            "nearest_other_distance_m": colocated_outlets[0]["distance_m"] if colocated_outlets else None,
            "ambiguous_outlets": colocated_outlets,
            "radius_threshold_m": expected_radius,
            "verification_status": "GPS Unavailable",
            "confirmation_method": "none",
            "explanation": (
                f"{base_msg} Visit cannot be location-verified by GPS alone. "
                f"Use outlet QR confirmation or retailer acknowledgement.{extra}"
            ),
        }

    dist_selected = haversine_m(
        captured_lat, captured_lng, selected_outlet.latitude, selected_outlet.longitude
    )
    acc = float(accuracy_m) if accuracy_m is not None and accuracy_m >= 0 else 25.0
    effective_radius = max(expected_radius, min(acc, max_acc_buf))

    # Find nearest other outlet to the CAPTURED GPS point
    other_distances = []
    for o in all_outlets_with_coords:
        if o.code == selected_outlet.code or o.latitude is None or o.longitude is None:
            continue
        if abs(o.latitude - captured_lat) > 0.01 or abs(o.longitude - captured_lng) > 0.01:
            continue
        d = haversine_m(captured_lat, captured_lng, o.latitude, o.longitude)
        other_distances.append({
            "outlet_code": o.code,
            "outlet_name": o.name,
            "distance_m": round(d, 1),
            "territory": o.territory,
        })
    other_distances.sort(key=lambda x: x["distance_m"])

    nearest_other = other_distances[0] if other_distances else None
    ambiguous_near_capture = [
        x for x in other_distances
        if x["distance_m"] <= max(ambiguity_radius, min(acc, max_acc_buf))
    ]
    # Merge colocated outlets + capture-ambiguous outlets (deduped by code)
    amb_map = {x["outlet_code"]: x for x in colocated_outlets}
    for x in ambiguous_near_capture:
        if x["outlet_code"] not in amb_map or x["distance_m"] < amb_map[x["outlet_code"]]["distance_m"]:
            amb_map[x["outlet_code"]] = x
    ambiguous_list = sorted(amb_map.values(), key=lambda x: x["distance_m"])

    # Outside expected location
    if dist_selected > effective_radius:
        msg = (
            f"Captured GPS is {dist_selected:.0f}m from {selected_outlet.code} "
            f"(expected within {effective_radius:.0f}m, accuracy ±{acc:.0f}m)."
        )
        if nearest_other and nearest_other["distance_m"] < dist_selected:
            msg += (
                f" Nearest recorded outlet is {nearest_other['outlet_code']} "
                f"({nearest_other['outlet_name']}) at {nearest_other['distance_m']:.0f}m."
            )
        return {
            "captured_lat": captured_lat,
            "captured_lng": captured_lng,
            "accuracy_m": round(acc, 1),
            "capture_timestamp": capture_ts,
            "gps_status": "captured",
            "outlet_lat_used": selected_outlet.latitude,
            "outlet_lng_used": selected_outlet.longitude,
            "outlet_coords_source": selected_outlet.coords_source,
            "distance_to_selected_m": round(dist_selected, 1),
            "nearest_other_outlet_code": nearest_other["outlet_code"] if nearest_other else None,
            "nearest_other_distance_m": nearest_other["distance_m"] if nearest_other else None,
            "ambiguous_outlets": ambiguous_list,
            "radius_threshold_m": round(effective_radius, 1),
            "verification_status": "Outside Expected Location",
            "confirmation_method": "none",
            "explanation": msg + " Confirm outlet via QR code or add an explanation.",
        }

    # Ambiguity check: wall-sharing / very close outlets or competing outlet within GPS uncertainty
    is_colocated = len(colocated_outlets) > 0
    is_competing = (
        nearest_other is not None
        and (
            nearest_other["distance_m"] <= max(ambiguity_radius, acc)
            or abs(nearest_other["distance_m"] - dist_selected) <= competitor_diff
        )
        and nearest_other["distance_m"] <= effective_radius + competitor_diff
    )

    if is_colocated or is_competing:
        sample = ", ".join(
            f"{x['outlet_code']} ({x['distance_m']:.0f}m)" for x in ambiguous_list[:3]
        )
        return {
            "captured_lat": captured_lat,
            "captured_lng": captured_lng,
            "accuracy_m": round(acc, 1),
            "capture_timestamp": capture_ts,
            "gps_status": "captured",
            "outlet_lat_used": selected_outlet.latitude,
            "outlet_lng_used": selected_outlet.longitude,
            "outlet_coords_source": selected_outlet.coords_source,
            "distance_to_selected_m": round(dist_selected, 1),
            "nearest_other_outlet_code": nearest_other["outlet_code"] if nearest_other else None,
            "nearest_other_distance_m": nearest_other["distance_m"] if nearest_other else None,
            "ambiguous_outlets": ambiguous_list,
            "radius_threshold_m": round(effective_radius, 1),
            "verification_status": "Location Ambiguous",
            "confirmation_method": "none",
            "explanation": (
                f"GPS is {dist_selected:.0f}m from {selected_outlet.code} (±{acc:.0f}m accuracy), "
                f"but nearby outlet(s) {sample} fall inside the ambiguity zone. "
                "GPS alone cannot distinguish adjacent outlets — please confirm via outlet QR code or retailer acknowledgement."
            ),
        }

    # Clear GPS match (still honest: GPS proximity confirms presence near the outlet, not conversation quality)
    return {
        "captured_lat": captured_lat,
        "captured_lng": captured_lng,
        "accuracy_m": round(acc, 1),
        "capture_timestamp": capture_ts,
        "gps_status": "captured",
        "outlet_lat_used": selected_outlet.latitude,
        "outlet_lng_used": selected_outlet.longitude,
        "outlet_coords_source": selected_outlet.coords_source,
        "distance_to_selected_m": round(dist_selected, 1),
        "nearest_other_outlet_code": nearest_other["outlet_code"] if nearest_other else None,
        "nearest_other_distance_m": nearest_other["distance_m"] if nearest_other else None,
        "ambiguous_outlets": [],
        "radius_threshold_m": round(effective_radius, 1),
        "verification_status": "Verified",
        "confirmation_method": "gps_clear",
        "explanation": (
            f"Device GPS is {dist_selected:.0f}m from {selected_outlet.code} (±{acc:.0f}m accuracy) "
            "with no competing outlets in the ambiguity zone. Note: GPS confirms location proximity, not discussion quality."
        ),
    }


def serialize_ambiguous(ambiguous_list):
    return json.dumps(ambiguous_list or [])
