---
title: "RCIE"
emoji: "🧠"
colorFrom: "indigo"
colorTo: "slate"
sdk: "docker"
app_file: "Dockerfile"
app_port: 7860
pinned: false
---

# Real-Time Causal Inference Engine (RCIE v2.0)

An end-to-end causal decision studio for discovering directed causal graphs, training calibrated Neural Structural Causal Models (SCMs), estimating paired Average Treatment Effects (ATE), optimizing interventions, replaying Pearl counterfactuals, and updating models online from streaming events.

**Live UI:** [rcie.vercel.app](https://rcie.vercel.app/)  
**What changed in v2.0:** See [CHANGES.md](CHANGES.md)  
**Design & Math Notes:** See [docs/design_doc.md](docs/design_doc.md)

---

## What RCIE Actually Does

Standard ML predicts correlations (`P(Y | X)`). RCIE estimates **interventions** (`P(Y | do(X = x))`) and **counterfactuals** (`Y_x | X=x', Y=y'`):

1. **Causal Discovery (`PC`, `GES`, `GRaSP`, `NOTEARS`)** — Unified numeric/constant/NaN cleaning, human-in-the-loop required/forbidden constraints (proper `GraphNode` background knowledge for PC), Augmented-Lagrangian NOTEARS enforcing `h(W) = 0`, and optional Gemini domain priors.
2. **Calibrated Neural SCMs (PyTorch)** — Fits one MLP structural equation per child node and records empirical residual standard deviation (`σᵢ`), `R²`, and `MSE` so downstream uncertainty intervals match the real data instead of arbitrary unit Gaussian noise.
3. **Interventional Simulation & Paired ATE** — Estimates `E[Y | do(X)]` with calibrated 90% intervals (`5th–95th` percentile) and computes paired Control vs. Treatment uplift using Common Random Numbers (CRN).
4. **Goal Seeker (Inverse Optimizer)** — Verifies causal reachability and sweeps the lever's observational support to plot the full response curve against a target outcome.
5. **Pearl's 3-Step Counterfactual Engine** — Infers exogenous noise `U` (abduction), applies `do(X = x)` (action), and propagates downstream impacts (prediction) while surfacing affected nodes.
6. **Online Streaming Updates** — Accepts micro-batches via `POST /stream/update` to perform incremental gradient steps and EMA updates to residual `σᵢ` without retraining from scratch.
7. **Interactive Decision Studio (React + Vite)** — Built-in modern benchmark datasets, CSV drag-and-drop upload, live data preview, force-directed DAG with interactive edge pinning/editing, model fit diagnostics, ATE/simulator/optimizer charts, counterfactual workbench, live streaming monitor, and JSON/PDF export.

---

## Built-in Benchmark Datasets

All sample datasets live in `data/raw/` and are ready to run immediately in the studio:

| Dataset | Rows | Use Case |
| --- | --- | --- |
| `ai_eval_telemetry.csv` | 1,200 | Trade-offs between `Model_Tier`, `Retrieval_TopK`, `Context_Cache_Hit`, `Latency_MS`, `Token_Cost_USD`, `Eval_Accuracy`, and `User_Thumbs_Up` |
| `saas_churn.csv` | 1,200 | Effects of `Onboarding_Score`, `Support_Response_Hrs`, `Plan_Price_USD`, and `Discount_Pct` on `Net_Promoter_Score`, `Churn_Risk`, and `Monthly_Revenue` |
| `ecommerce_data.csv` | 1,000 | Ad spend vs. seasonality vs. discounting across store traffic and revenue |
| `sim_data.csv` | 1,000 | Synthetic non-linear DAG benchmark (`X0`–`X4`) |

Regenerate the two modern benchmark datasets anytime with `python scripts/generate_datasets.py`.

---

## Architecture

```text
React + Vite Studio (src/frontend/)
        │  REST (VITE_API_URL or HF Space fallback)
        ▼
FastAPI Backend (src/api/main.py)
  ├── /datasets, /datasets/{id}/preview, /upload
  ├── /discover   (PC / GES / GRaSP / NOTEARS + constraints + optional LLM priors)
  ├── /fit_scm    (PyTorch Neural SCM + R² / MSE / empirical σ)
  ├── /simulate   (Monte Carlo do(X) with calibrated 90% CI)
  ├── /ate        (Paired CRN Average Treatment Effect)
  ├── /optimize   (Goal Seeker + full response curve)
  ├── /counterfactual (Pearl abduction → action → prediction)
  ├── /stream/update  (Online micro-batch adaptation)
  └── /explain    (Gemini narrative or deterministic structural summary)
```

---

## Local Development

### 1. Backend (FastAPI + PyTorch)

```bash
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn src.api.main:app --reload --port 8000
```

Optional environment variables (`.env`):
- `GEMINI_API_KEY` — Enables live Gemini domain prior extraction and narrative explanations (otherwise uses deterministic graph-theoretic summaries).
- `GEMINI_MODEL` — Defaults to `gemini-2.5-flash`.
- `DATABASE_URL` — Optional PostgreSQL URL for history persistence (defaults to local SQLite `data/users.db`).
- `ENABLE_MLFLOW` — Set to `true` to enable MLflow experiment logging (disabled by default to keep runs fast and repo clean).

### 2. Frontend (React + Vite)

```bash
cd src/frontend
npm install
VITE_API_URL=http://localhost:8000 npm run dev
```

You can also change the backend URL live at runtime via the **Settings** button in the Studio header.

### 3. Tests

```bash
pytest -v
```

### 4. Example API Calls

```bash
# Health check
curl http://localhost:8000/health

# Paired ATE: effect of enabling context cache on LLM latency
curl -X POST http://localhost:8000/ate \
  -H "Content-Type: application/json" \
  -d '{
    "control": {"Context_Cache_Hit": 0},
    "treatment": {"Context_Cache_Hit": 1},
    "target_node": "Latency_MS",
    "dataset_path": "data/raw/ai_eval_telemetry.csv",
    "dag_edges": [["Context_Cache_Hit", "Latency_MS"], ["Model_Tier", "Latency_MS"]]
  }'
```

---

## Tech Stack

- **Backend:** Python 3.11, FastAPI, Pydantic v2, PyTorch, `causal-learn`, NetworkX, NumPy, Pandas, SQLAlchemy (SQLite/PostgreSQL), DuckDB (optional utility), MLflow (opt-in)
- **Frontend:** React 18, Vite, TypeScript/JSX, Tailwind CSS, Recharts, `react-force-graph-2d`, Framer Motion, Lucide Icons, `jspdf` / `html2canvas`
- **Deployment & CI:** Docker (Hugging Face Spaces), Vercel (frontend), GitHub Actions (`pytest` + `npm run build`)

---

## Author

Ruchir Srivastava — [GitHub](https://github.com/ssshaise)
