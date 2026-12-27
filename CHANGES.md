# RCIE v2.0 — Changes & Architectural Differences

This document details every bug fix, modeling improvement, API addition, frontend overhaul, and cleanup performed to turn the original Real-Time Causal Inference Engine (RCIE v1) into a mathematically sound, honest, and genuinely useful decision-support tool for modern workflows.

---

## Executive Summary: Before vs. After

| Area | Before (v1) | After (v2) |
| --- | --- | --- |
| **Dataset Loading** | `src/api/main.py` always tried `Database().get_data("events")` first, silently **ignoring uploaded CSVs** whenever `data/rcie.duckdb` existed. | `req.dataset_path` is the single source of truth, strictly validated inside `data/raw/`. Added curated built-in dataset catalog + preview endpoint. |
| **Upload Security** | `/upload` wrote directly to `data/raw/{file.filename}` without sanitization, extension checks, or size caps. | Sanitizes basename, enforces `.csv` extension and 15 MB limit, appends unique suffix, validates ≥ 10 rows and ≥ 2 numeric columns. |
| **Discovery — PC** | Passed raw column-name strings to `BackgroundKnowledge.add_*_by_node`, crashing whenever LLM priors or constraints were enabled. | Constructs proper `causallearn.graph.GraphNode` objects with graceful fallback if needed. |
| **Discovery — GES** | Checked `adj_matrix[i, j] == 2` (invalid for CPDAG encoding in `causal-learn`). | Uses exact `causal-learn` convention (`adj[j, i] == 1 and adj[i, j] == -1` denotes `i → j`) and handles undirected CPDAG edges cleanly. |
| **Discovery — NOTEARS** | Executed a single `optimizer.step(loss_func)` LBFGS step without an Augmented-Lagrangian loop, so acyclicity was not enforced. | Full Augmented-Lagrangian loop (`rho`, `alpha`, `h_tol`, diagonal mask) + magnitude-ordered cycle pruning guaranteeing a DAG. |
| **Discovery — Data Cleaning** | Only GRaSP dropped non-numeric/constant columns; PC, GES, and NOTEARS crashed on dirty CSVs. | Unified `_clean_dataframe()` drops non-numeric/constant columns, imputes NaNs with median, and reports warnings back to the UI. |
| **Domain Context Forwarding** | `discover_causal_graph()` built `options = {"domain": domain}` and forgot to pass `options` to `CausalDiscoveryEngine`. | Fixed forwarding of `domain` and algorithm options so LLM priors receive the real domain. |
| **MLflow Coupling** | Every API call wrote `mlruns/` runs into the repo and could leak active runs on failure. | MLflow logging is now opt-in (`ENABLE_MLFLOW=true`) and safely wrapped. |
| **SCM Fit & Uncertainty** | `CausalSimulator.run_do_query()` injected hardcoded `N(0, 1)` unit noise regardless of actual model fit, inflating intervals dramatically. | `CausalSCM.fit()` learns and persists per-node empirical residual std (`σᵢ`), `R²`, and `MSE`. Simulations sample from `N(0, σᵢ)`. |
| **Simulation API Schema** | `src/api/schemas.py` defined `SimulationResponse` **twice**, silently stripping `lower_ci` and `upper_ci`. | Single clean Pydantic model returning `mean_outcomes`, `lower_ci`, `upper_ci`, and `n_samples`. |
| **Average Treatment Effect** | No REST endpoint existed for comparing control vs. treatment policies. | Added `POST /ate` using paired **Common Random Numbers (CRN)** for low-variance uplift, % change, 90% CI, and full variable breakdown. |
| **Goal Seeker (`/optimize`)** | Used uncalibrated `n=100` draws and returned only a single number without checking if `control_node` can even affect `target_node`. | Checks causal reachability (`nx.has_path`) and returns a full 35-point response curve with 90% CI band for plotting. |
| **Counterfactuals** | Could throw `KeyError` on missing node models and only accepted 2 hardcoded observed variables in the UI. | Safely guards missing models/nodes, returns baseline, counterfactual, delta, abducted noise `U`, and downstream `affected_nodes`. Dynamic multi-row UI. |
| **Real-Time Streaming** | `CausalSCM.update()` existed in Python but had **no API route or UI**. | Added `POST /stream/update` (with EMA residual σ tracking) and a dedicated **Live Stream** studio tab with a real-time loss chart. |
| **LLM Client** | Imported `google-generativeai` (not in `requirements.txt`) and returned `[MOCK GEMINI RESPONSE]: ...` without a key. | Supports both modern `google-genai` and legacy `google-generativeai` SDKs, configurable `GEMINI_MODEL`, and provides a structured graph-theoretic fallback naming root causes, mediators, and outcomes. |
| **Built-In Datasets** | Only `ecommerce_data.csv` and generic `sim_data.csv` (`X0..X4`). | Added **AI Eval & Latency Telemetry** (`ai_eval_telemetry.csv`, 1,200 rows) and **SaaS Growth & Churn** (`saas_churn.csv`, 1,200 rows) with documented ground-truth DAGs in `scripts/generate_datasets.py`. |
| **Frontend API Config** | `src/frontend/src/api.ts` hardcoded the Hugging Face Space URL and ignored `VITE_API_URL`. | Honors `VITE_API_URL`, defaults to the deployed Space, and includes a live API endpoint switcher modal in the Studio header. |
| **Frontend Design & UX** | 510-line monolithic `Dashboard.jsx`, giant pulsing cyan/magenta blobs, dead `Login.jsx` & `Google Drive` button, `alert()` / `confirm()` dialogs, duplicated `@tailwind` directives in `index.css`. | Complete redesign into a matte zinc/indigo scientific studio split across 5 modular tab components, crisp typography (`Inter` + `JetBrains Mono`), interactive hero DAG, toast notifications, data preview table, human-in-the-loop DAG edge editor, R² diagnostics, ATE comparator, response curve chart, and live stream tab. |
| **CI Workflow & Tests** | `.github/workflows/ci.yml` contained pasted `[cite_start]` markdown text (invalid YAML) and zero real tests in `tests/`. | Clean GitHub Actions CI running `pytest` + frontend `npm run build`, backed by unit tests (`tests/unit/test_causal_engine.py`) and integration tests (`tests/integration/test_api.py`). |
| **Documentation Honesty** | `README.md` claimed DAG-GNN, GAMs, Gaussian Processes, vector stores, ACIC/IHDP benchmarks that didn't exist. | Rewritten `README.md` and populated `docs/design_doc.md` to accurately reflect what is implemented and tested. |

---

## File-by-File Breakdown

### Backend & Engine
- **Modified** [`src/causal_discovery/algorithms.py`](src/causal_discovery/algorithms.py): Proper Augmented-Lagrangian NOTEARS solver with diagonal mask and strongest-first acyclic edge pruning.
- **Modified** [`src/causal_discovery/discovery.py`](src/causal_discovery/discovery.py): Unified data cleaning, fixed PC `GraphNode` background knowledge, fixed GES/GRaSP orientation, fixed `options`/`domain` forwarding, opt-in MLflow, added `discover_with_metadata()` and `SUPPORTED_METHODS`.
- **Modified** [`src/scm/estimator.py`](src/scm/estimator.py): Upgraded `NodeEstimator` (`Linear → Tanh → Linear → ReLU → Linear`), computed/persisted empirical `residual_std` and per-node `R²`/`MSE`, added `summary()`, `get_descendants()`, safe `update()` with EMA residual tracking, and backward-compatible `load()`.
- **Modified** [`src/counterfactuals/engine.py`](src/counterfactuals/engine.py): Hardened Pearl 3-step `run()` returning `baseline`, `counterfactual`, `noise`, and `affected_nodes`.
- **Modified** [`src/simulator/simulator.py`](src/simulator/simulator.py): Replaced `N(0, 1)` simulation noise with learned `residual_std[node]`, added paired CRN `compute_ate()`, and upgraded `optimize_target()` with reachability check + response curve.
- **Modified** [`src/llm/client.py`](src/llm/client.py): Added dual SDK support (`google-genai` / `google-generativeai`), `GEMINI_MODEL` env support, and deterministic structural explanation fallback.
- **Modified** [`src/api/schemas.py`](src/api/schemas.py): Removed duplicate `SimulationResponse`, added schemas for ATE, curve optimization, streaming updates, and structured explanations.
- **Modified** [`src/api/main.py`](src/api/main.py): Fixed dataset-loading bug, sanitized uploads, enforced path traversal protection, added `/health`, `/model/status`, `/datasets`, `/datasets/{id}/preview`, `/ate`, and `/stream/update`.
- **Modified** [`requirements.txt`](requirements.txt) & [`.github/workflows/ci.yml`](.github/workflows/ci.yml) & [`.gitignore`](.gitignore).

### Datasets & Scripts
- **Added** [`scripts/generate_datasets.py`](scripts/generate_datasets.py): Reproducible generator for modern causal benchmarks with documented ground-truth DAGs.
- **Added** `data/raw/ai_eval_telemetry.csv` (1,200 rows) & `data/raw/saas_churn.csv` (1,200 rows).

### Tests
- **Added** [`tests/unit/test_causal_engine.py`](tests/unit/test_causal_engine.py)
- **Added** [`tests/integration/test_api.py`](tests/integration/test_api.py)

### Frontend Overhaul (`src/frontend/`)
- **Modified** `index.html`, `tailwind.config.js`, `src/index.css`, `src/api.ts`, `src/App.jsx`.
- **Refactored** `src/pages/landing.jsx`, `src/pages/Dashboard.jsx`, `src/pages/Architecture.jsx`.
- **Added** `src/components/Navbar.jsx`, `src/components/Toast.jsx`, `src/components/InteractiveHeroDag.jsx`.
- **Added** `src/components/studio/DiscoveryTab.jsx`, `ModelTab.jsx`, `InterveneTab.jsx`, `CounterfactualTab.jsx`, `StreamTab.jsx`.
- **Removed** dead `src/pages/Login.jsx`, obsolete `src/components/FeatureSlider.jsx`, and `src/components/WorkflowAnimation.jsx`.

### Documentation
- **Added** [`CHANGES.md`](CHANGES.md) (this file).
- **Updated** [`README.md`](README.md).
- **Populated** [`docs/design_doc.md`](docs/design_doc.md).

---

## Verification Notes
- **Frontend**: Built cleanly with `tsc && vite build` (see CI workflow `frontend-build`).
- **Backend**: All Python modules and test files verified via `py_compile`; full `pytest` suite runs automatically in GitHub Actions CI (`backend-tests`).
