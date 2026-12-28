import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))
DB_PATH = Path(os.getenv("DB_PATH", str(BASE_DIR / "backend" / "outletiq.db")))
DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DB_PATH}")

DEFAULT_SCORING_WEIGHTS = {
    "inactivity": 35,
    "billing_decline": 30,
    "visit_gap": 20,
    "historical_potential": 15,
}

DEFAULT_VERIFICATION_CONFIG = {
    "expected_radius_m": 75,
    "ambiguity_radius_m": 50,
    "max_accuracy_buffer_m": 100,
    "close_competitor_diff_m": 30,
}

TOWN_TO_TERRITORY = {
    "chennai": "Chennai",
    "madras": "Chennai",
    "madurai": "Madurai",
    "mdu": "Madurai",
    "karur": "Karur",
    "tirupur": "Tirupur",
    "tiruppur": "Tirupur",
    "vellore": "Vellore",
    "thanjavur": "Thanjavur",
    "tanjore": "Thanjavur",
    "dindigul": "Dindigul",
    "coimbatore": "Coimbatore",
    "cbe": "Coimbatore",
    "trichy": "Trichy",
    "tiruchirappalli": "Trichy",
    "tirunelveli": "Tirunelveli",
    "nellai": "Tirunelveli",
    "erode": "Erode",
    "salem": "Salem",
}

PURPOSE_CLEAN_MAP = {
    "routine visit": "Routine visit",
    "routine": "Routine visit",
    "followup": "Follow up",
    "follow up": "Follow up",
    "collection": "Collection",
    "order": "Order",
    "complaint": "Complaint",
    "new onboarding": "New onboarding",
    "stock check": "Stock check",
}
