# OutletIQ — BDM Field Sales Copilot

> **Live Demo (HTTPS):** https://wood-downtown-acts-heated.trycloudflare.com *(temporary quick tunnel — active while host PC is online; see [Quick Start](#7-quick-start-one-command) for permanent one-command/Docker deploy)*

A mobile-first, production-quality web application for an Apple iPhone distribution business operating across **Tamil Nadu, India** (~800 retail outlets across 12 territories managed by 12 BDMs).

OutletIQ is built **BDM-first**: it answers four daily questions in under 30 seconds before every store visit:
1. **Which outlet should I visit today?**
2. **What is happening with this outlet's business?**
3. **What should I discuss with the retailer?**
4. **What action should I take after the visit?**

---

## 1. Problem Statement

The distributor manages **820 outlet records** across 12 Tamil Nadu territories (`bdms.csv`, `outlets.csv`, `billing-monthly.csv`, `visit-log.csv`). In the latest available billing month (**July 2026**), only **279 outlets** billed a positive value (plus 6 explicit `₹0` rows). Existing visit logs (`visit-log.csv`, 5,904 rows) are unreliable: they lack GPS verification, contain 442 same-day repeat entries, 286 cross-territory mismatches, missing durations/remarks, and provide no structured record of meaningful business conversations or follow-up actions.

---

## 2. Core Features

| Feature | Description |
| --- | --- |
| **BDM Home Dashboard** | Shows territory KPIs, active/inactive/declining counts anchored to the real latest billing month (`2026-07`), pending follow-ups, "Start Today's Visits" CTA, and prioritized outlets. |
| **Smart Outlet Prioritization** | Transparent 0–100 rule-based engine with configurable weights (`Inactivity: 35`, `Billing Decline: 30`, `Visit Gap: 20`, `Historical Potential: 15`) and plain-English reasons for every score. |
| **Outlet Health Intelligence** | 6-month Recharts billing chart (explicitly distinguishing missing rows from `₹0` rows), MoM comparison, health classification (`Healthy`, `At Risk`, `Inactive`, `New or Insufficient Data`), visit history, and configurable outlet coordinates. |
| **Business Review Copilot** | Rule-based, <30-second pre-visit brief: what changed, what to investigate, questions to ask, and recommended next action — strictly grounded in actual CSV records (no invented numbers). |
| **Daily Beat Planner** | Auto-fills top high-priority outlets for today's route, tracks planned/in-progress/completed status, and launches visits in one tap. |
| **Guided Visit Workflow** | One-handed mobile flow: GPS check-in & verification → outlet brief → ≤5-question checklist tailored to outlet type (`General Trade`, `Mobile Specialist`, `Premium Reseller`, `Multi-Yard`) → concise outcome form → SQLite persistence. |
| **Honest Visit Verification** | Detects wall-sharing / co-located outlets (`<= 50m`) and flags `Location Ambiguous` instead of falsely marking them `Verified`. Supports outlet-specific QR confirmation codes and retailer acknowledgement while preserving raw GPS evidence. |
| **Action & Follow-up Tracker** | Automatically creates follow-up items from agreed actions, promised support, pending collections, or next-order commitments; tracks `Pending → In Progress → Done`. |
| **Management Visibility** | Territory-wise breakdown, 6-month billing trend chart, verification status counts, inactive/high-priority coverage, configurable scoring weights, and CSV data-quality audit log. Legacy CSV visits are kept strictly separate from new app visits. |

---

## 3. Technology Stack

- **Frontend:** React 18, Vite 6, Tailwind CSS 3, Recharts, Lucide React
- **Backend:** Python Flask 3.1, Flask-CORS, REST API
- **Database:** SQLite with SQLAlchemy 2.0 ORM (WAL mode, foreign keys enabled)
- **Data Processing:** Pandas, NumPy
- **Location Verification:** Browser Geolocation API + Haversine distance + co-located ambiguity detection + outlet-specific QR confirmation tokens
- **Deployment:** Docker Compose (Nginx + Gunicorn) or one-command local startup scripts (`start.ps1`, `start.sh`)

---

## 4. Dataset Overview & Cleaning Decisions

Original CSV files inside `data/` are **never modified**. On first startup, `backend/data_loader.py` initializes SQLite and imports all four files idempotently, logging audit metrics into `data_quality_logs`.

| Dataset | Rows | Key Cleaning & Handling Decisions |
| --- | ---: | --- |
| `bdms.csv` | 12 | Normalized phone formatting; flagged `BDM004` (`"0"`) and `BDM005` (blank) as invalid/missing phones. |
| `outlets.csv` | 820 | All 820 records preserved (never deleted). Standardized 40 town aliases/casing variants to the 12 canonical territories (`Madras→Chennai`, `Mdu→Madurai`, `Tanjore→Thanjavur`, `CBE→Coimbatore`, `Trichy/Tiruchirappalli→Trichy`, `Nellai→Tirunelveli`, `Tiruppur→Tirupur`). Preserved 9 blank outlet names as `Unnamed Outlet (Code)`. Normalized `Status` casing and `Credit Days` (`COD→0`, `"30 days"→30`). Left 108 missing GPS coordinates as `NULL` (never faked). Detected **42 co-located outlets (21 exact pairs)** such as `OA0801–OA0820` sharing coordinates with earlier records. |
| `billing-monthly.csv` | 2,142 | Covers `2026-02` to `2026-07` across 492 unique outlets. Zero duplicates, zero unmatched codes. Preserved **41 explicit `₹0` rows** separately from missing monthly rows (328 outlets have no billing rows in the 6-month window and are **not** assumed to have zero sales). |
| `visit-log.csv` | 5,904 | Parsed mixed date formats (`YYYY-MM-DD`, `DD/MM/YYYY`) covering `2026-05-01` to `2026-07-31`. Standardized `Purpose` synonyms (`routine`, `followup`, etc.). Flagged **286 cross-territory mismatches** (46 outlets visited by 2 BDMs) and **442 same-day repeat entries**. Kept strictly separate from new verified app visits. |

### Dataset Assumptions
- **Time anchor:** Billing analysis uses the latest actual month in `billing-monthly.csv` (`2026-07`), and visit-gap calculations anchor to the latest historical visit date (`2026-07-31`) rather than the device clock.
- **BDM assignment:** Canonical assignment is derived from normalized `Town → bdms.Territory`, because `outlets.csv` has no `BDM Code` column and `visit-log.csv` has 5% cross-territory mismatches.
- **Outstanding dues:** The supplied CSVs contain **no ledger/outstanding dues balance**. Outlet detail pages disclose this honestly; BDMs can record `payment_collected` and `pending_collection` notes during newly logged visits.

---

## 5. Prioritization Logic (0–100)

Weights are configurable live from **Management View → Configurable Priority Weights**.

| Factor | Default Weight | Rule Summary |
| --- | ---: | --- |
| **Inactivity** | 35 | Full points if billed regularly historically (`>=3` active months or active in `2026-06`) but missing or `₹0` in `2026-07`. Lower points for outlets with no billing rows in the 6-month window (never treated as confirmed zero sales). |
| **Billing Decline** | 30 | Scaled by MoM drop (`>=50%` or dropped from active prev month = 100%, `30–49%` = 75%, `15–29%` = 50%, `5–14%` = 25%, irregular gaps = 35%). |
| **Visit Gap** | 20 | Anchored to `2026-07-31`: never visited or `>45` days = 100%, `22–45` days = 70%, `11–21` days = 40%, `<=10` days = 10%. Unresolved remarks (`collection pending`, `will order`, `shop closed`, `owner not available`, `margin`) add +20% (capped at 100%). |
| **Historical Potential** | 15 | Tiered by percentile of average monthly billing across active outlets (75th / 50th / 25th). |

Priority bands: **High** (`>= 55`), **Medium** (`35–54`), **Low** (`< 35`).

---

## 6. Visit Verification & Honest Limitations

**GPS alone cannot guarantee a genuine visit or distinguish wall-sharing retail outlets.**

Verification statuses implemented transparently:
- **`Verified`**: Device GPS is within expected radius (75m, or accuracy buffer up to 100m) with **no** competing outlet inside the ambiguity zone — *or* the BDM confirms the outlet-specific QR token (`OIQ-<CODE>-<HASH>`).
- **`Location Ambiguous`**: Another outlet sits within 50m of the selected outlet or inside the GPS uncertainty circle (e.g., `OA0007` and `OA0806` share identical coordinates).
- **`Outside Expected Location`**: Captured GPS is farther than the effective threshold from the outlet's coordinates.
- **`GPS Unavailable`**: Browser permission denied, timed out, or unsupported.
- **`Pending Verification`**: Outlet has no GPS coordinates in `outlets.csv` (108 outlets).

All raw GPS evidence (`captured_lat`, `captured_lng`, `accuracy_m`, `distance_to_selected_m`, `ambiguous_outlets`) is permanently preserved alongside any subsequent QR confirmation or retailer acknowledgement.

---

## 7. Quick Start (One Command)

### Option A: Windows (Local, no Docker needed)
```powershell
.\start.ps1
```
Open **http://localhost:5001** in your browser.
*(Pass `-Dev` to run Vite hot-reload on `:5173` alongside Flask on `:5001`.)*

### Option B: Linux / macOS
```bash
chmod +x start.sh && ./start.sh
```
Open **http://localhost:5001**.

### Option C: Docker Compose
```bash
docker compose up --build
```
- Web App: **http://localhost:3000**
- REST API: **http://localhost:5001/api/health**

### Option D: Single-Container Cloud Deploy (Render / Railway / Fly.io)
A single-service production [Dockerfile](Dockerfile) and [render.yaml](render.yaml) are included so the React UI and Gunicorn Flask API run together behind HTTPS (required for mobile browser GPS).

Database initialization and CSV import happen **automatically** on first startup. No manual SQL required.

---

## 8. Key API Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/bdms` | List 12 BDMs with outlet/priority counts |
| `GET` | `/api/dashboard?bdm_code=BDM009` | BDM home dashboard KPIs + top prioritized outlets |
| `GET` | `/api/outlets` | Searchable, filterable, sortable outlets list |
| `GET` | `/api/outlets/:code` | Full outlet bundle (billing chart, review, visits, nearby outlets, QR token) |
| `PUT` | `/api/outlets/:code/coordinates` | Configure missing/incorrect outlet coordinates |
| `GET/POST/DELETE` | `/api/beat-plan`, `/api/beat-plan/auto-fill` | Daily beat planner CRUD & auto-fill |
| `POST` | `/api/visits/start` | Idempotent visit start (`client_request_id`) + GPS evaluation |
| `POST` | `/api/visits/:id/verify` | Re-capture GPS, confirm QR token, or record retailer acknowledgement |
| `PUT` | `/api/visits/:id/checklist` | Save ≤5 checklist responses |
| `POST` | `/api/visits/:id/complete` | Complete visit, compute duration, auto-create follow-up |
| `GET` | `/api/visits/history` | Returns `new_visits` and `historical_visits` separately |
| `GET/PATCH` | `/api/followups`, `/api/followups/:id` | Action & follow-up tracker |
| `GET` | `/api/management/overview` | Management KPIs, trends, territory stats, verification breakdown |
| `GET/PUT` | `/api/settings/weights` | View / update configurable scoring weights |
| `GET` | `/api/data-quality` | CSV import & data-quality audit logs |

---

## 9. Demo Walkthrough

1. Open **http://localhost:5001** and select **Gowtham S (Trichy · BDM009)**.
2. On the Home Dashboard, observe **OA0175 (Lakshmi Communications)** flagged High Priority (billed ₹7.90L in Jun '26, missing in Jul '26).
3. Tap **Review** to inspect the 6-month Recharts billing history, transparent score breakdown, and the Business Review Copilot brief.
4. Search for **`OA0007`** (Modern Communications, Tirunelveli) or switch to **Praveen K (BDM010)** to see a real **co-located outlet GPS ambiguity warning** (`OA0007` ↔ `OA0806` at 0.0m).
5. Tap **Start Visit**, observe the honest verification badge, optionally test **QR confirmation**, answer the 5-point checklist, log a payment/order/next action, and save.
6. Check **Follow-ups**, **History** (`App Visits` vs `Legacy CSV`), and **Management View** to see live persisted metrics and adjust priority scoring weights.

---

## 10. What Was Deliberately Left Out (MVP Scope)

- **Real Authentication / RBAC / SSO:** Profile selector is used so reviewers can immediately explore all 12 BDMs and the Management View without credentials.
- **Native camera QR scanning library:** Outlet QR token display and manual/one-tap demo confirmation are implemented; camera barcode decoding can be added in Phase 2 (`html5-qrcode`).
- **Offline sync / IndexedDB queue:** App runs cleanly over mobile web when online; offline queueing with background sync is planned next.
- **ERP / Tally ledger integration:** Source CSVs do not contain live outstanding dues or invoice-level SKU data.
- **LLM API integration:** Pre-visit reviews intentionally use transparent, deterministic rule-based logic so zero figures are ever hallucinated.

## 11. Future Improvements

1. JWT authentication with BDM phone OTP login and territory-scoped access control.
2. Live camera QR scanner + printable retailer QR counter tent cards.
3. Offline-first PWA with background sync for low-connectivity towns.
4. Automated map routing / shortest-path beat ordering using outlet coordinates.
5. Invoice/SKU-level ERP sync for model-specific stock-out recommendations and true outstanding dues.
