# AI Usage Documentation (`AI-USAGE.md`)

This file honestly documents how AI assistance was used to build **OutletIQ — BDM Field Sales Copilot**, including concrete errors caught during development/testing and which decisions were manually reviewed.

---

## 1. AI Tools Used

- **Antigravity (Google DeepMind agentic coding assistant)** — used for dataset profiling, database schema design, Python Flask backend implementation, React + Tailwind frontend scaffolding, automated E2E verification, and documentation drafting.

---

## 2. Tasks Performed Using AI

1. **CSV Profiling & Data Exploration:** Executed Python scripts to inspect `bdms.csv`, `outlets.csv`, `billing-monthly.csv`, and `visit-log.csv` schemas, empty counts, date formats, town aliases, coordinate bounds, cross-territory visit mismatches, and co-located duplicate pairs (`OA0801–OA0820`).
2. **Backend Architecture & API Implementation:** Built SQLAlchemy models, idempotent CSV import pipeline (`backend/data_loader.py`), rule-based prioritization & business review engine (`backend/intelligence.py`), honest location verification (`backend/verification.py`), and Flask REST blueprints (`backend/routes/*`).
3. **Frontend UI Implementation:** Built responsive mobile-first React + Vite + Tailwind CSS + Recharts views across all 9 required screens (`Login`, `Dashboard`, `Outlet List`, `Outlet Detail`, `Beat Planner`, `Guided Visit`, `Visit History`, `Follow-up Tracker`, `Management View`).
4. **Deployment & Testing:** Created Docker Compose / Nginx / Gunicorn configs, local startup scripts (`start.ps1`, `start.sh`), and automated Flask E2E tests covering the full visit workflow and all five verification statuses.

---

## 3. Workflow / Prompt Approach

- Started by inspecting the actual CSV files before writing any schema or code — ensuring no invented column names, outlet IDs, billing values, or fake GPS coordinates.
- Built vertical slices cleanly: database & CSV loader → intelligence & verification modules → REST API & smoke test → React frontend & production Vite build → full E2E workflow test → documentation.

---

## 4. Specific AI-Generated Errors Caught & Corrected

| # | Error / Issue | How It Was Detected | How It Was Fixed |
| --- | --- | --- | --- |
| 1 | **`TypeError: unsupported operand type(s) for +=: 'NoneType' and 'int'` in `data_loader.py`** | First execution of `python -m backend.data_loader` failed on `oi.nearby_outlet_count += 1`. SQLAlchemy column `default=0` only applies at INSERT/FLUSH time, not on unsaved Python instances. | Explicitly passed `nearby_outlet_count=0` when instantiating `Outlet(...)` in `backend/data_loader.py` and re-ran the full import cleanly. |
| 2 | **Too-strict High Priority threshold (only 14 of 820 outlets marked High)** | Post-import distribution check showed dense historical visit logging kept `visit_gap` scores low, leaving many territories with 0–1 High Priority outlets at `>= 65`. | Adjusted band thresholds to `High >= 55`, `Medium >= 35`, `Low < 35` so each BDM sees an actionable prioritized daily set without distorting the underlying 0–100 score. |
| 3 | **Shell syntax & Windows encoding errors in verification commands** | PowerShell rejected `&&` and nested double-quoted pipe characters; Python `print()` hit `cp1252` `UnicodeEncodeError` printing `₹` in stdout. | Used PowerShell-compatible `;` chaining and clean piped heredoc scripts (`@' ... '@ | python -`) for automated smoke/E2E verification. |
| 4 | **Design check: `Pending Verification` vs `retailer_ack` honesty** | Reviewed verification state transitions to ensure simply typing a retailer's name could never falsely bypass GPS ambiguity and mark a visit `Verified`. | Enforced that `retailer_ack` preserves the honest underlying status (e.g. `Location Ambiguous` or `Pending Verification`) and logs the acknowledgement as supporting evidence, while `Verified` requires either a clear GPS match with no nearby competitors or explicit outlet QR token confirmation. |

---

## 5. Decisions Manually Reviewed / Key Integrity Guardrails

- **No invented data:** Verified 0 fake GPS coordinates were generated for the 108 outlets missing `Latitude`/`Longitude`, and confirmed outstanding dues are explicitly noted as unavailable in the source CSVs.
- **Preserved suspected duplicates:** Confirmed all 820 outlet rows remain intact (including the 21 exact co-located pairs like `OA0007`/`OA0806`), flagged rather than deleted.
- **Explicit `₹0` vs missing billing rows:** Verified billing charts visually separate missing dataset rows (grey) from explicit `₹0` billing records (amber).
- **Historical vs new visits strictly separated:** Verified both Visit History UI and Management Overview keep the 5,904 legacy unverified CSV visits completely separate from newly completed SQLite app visits.
- **Checklist cap enforced server-side & client-side:** Backend rejects checklists with `> 5` items (`HTTP 400`).
- **One-handed mobile usability:** Confirmed sticky bottom navigation bar on mobile (`< lg`), `>= 44px` touch buttons, and sticky bottom CTA bar inside the Guided Visit workflow.
