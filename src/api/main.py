from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import re
import shutil
from typing import Any, Dict, List, Optional
import uuid

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
import networkx as nx
import numpy as np
import pandas as pd

from src.api.schemas import (
    ATERequest,
    ATEResponse,
    CounterfactualRequest,
    CounterfactualResponse,
    DiscoveryRequest,
    ExplanationRequest,
    ExplanationResponse,
    FitSCMRequest,
    GraphResponse,
    HistoryItem,
    OptimizeRequest,
    OptimizeResponse,
    SCMStatusResponse,
    SimulationRequest,
    SimulationResponse,
    StreamUpdateRequest,
    StreamUpdateResponse,
)
from src.causal_discovery.discovery import SUPPORTED_METHODS, discover_with_metadata
from src.counterfactuals.engine import CounterfactualEngine
from src.llm.client import CausalLLM
from src.scm.estimator import CausalSCM
from src.simulator.simulator import CausalSimulator
from src.utils.auth_db import delete_history, get_history, init_db, save_history

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("rcie.api")

DATA_RAW_DIR = Path("data/raw").resolve()
MODEL_PATH = Path("data/models/latest_model.pkl")
MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB

ACTIVE_MODEL: Optional[CausalSCM] = None

# Curated built-in datasets shown in the studio
BUILTIN_DATASETS: List[Dict[str, Any]] = [
    {
        "id": "ai_eval_telemetry",
        "name": "AI Eval & Latency Telemetry",
        "domain": "LLM inference latency, token cost, retrieval top-k, and eval accuracy",
        "description": "Analyze how model tier, prompt caching, and RAG retrieval depth causally trade off cost, latency, accuracy, and user satisfaction.",
        "path": "data/raw/ai_eval_telemetry.csv",
        "recommended_control": "Context_Cache_Hit",
        "recommended_target": "Latency_MS",
    },
    {
        "id": "saas_churn",
        "name": "SaaS Growth & Churn",
        "domain": "B2B SaaS onboarding, support response time, pricing, NPS, churn, and revenue",
        "description": "Test whether discounting, faster support response, or better onboarding genuinely lowers churn and lifts net monthly revenue.",
        "path": "data/raw/saas_churn.csv",
        "recommended_control": "Support_Response_Hrs",
        "recommended_target": "Churn_Risk",
    },
    {
        "id": "ecommerce_data",
        "name": "E-Commerce Pricing & Acquisition",
        "domain": "E-commerce ad spend, seasonality, discounts, traffic, and revenue",
        "description": "Separate marketing spend effects from seasonality and discount cannibalization across store traffic and revenue.",
        "path": "data/raw/ecommerce_data.csv",
        "recommended_control": "Ad_Spend",
        "recommended_target": "Revenue",
    },
    {
        "id": "sim_data",
        "name": "Synthetic Non-Linear DAG",
        "domain": "Synthetic benchmark with non-linear structural mechanisms",
        "description": "Stress-test PC, GES, GRaSP, and NOTEARS against a controlled synthetic dataset with known non-linear causal links.",
        "path": "data/raw/sim_data.csv",
        "recommended_control": "X0",
        "recommended_target": "X4",
    },
]


# --- HELPERS ---


def sanitize_value(v: Any) -> Optional[float]:
    if v is None:
        return None
    try:
        fv = float(v)
        if np.isnan(fv) or np.isinf(fv):
            return None
        return round(fv, 6)
    except (TypeError, ValueError):
        return None


def sanitize_dict(d: Dict[str, Any]) -> Dict[str, Optional[float]]:
    return {k: sanitize_value(v) for k, v in d.items()}


def make_acyclic(g: nx.DiGraph) -> nx.DiGraph:
    g_copy = g.copy()
    while not nx.is_directed_acyclic_graph(g_copy):
        try:
            cycle = nx.find_cycle(g_copy)
            g_copy.remove_edge(cycle[-1][0], cycle[-1][1])
        except nx.NetworkXNoCycle:
            break
    return g_copy


def resolve_dataset_path(dataset_path: str) -> Path:
    """Resolve and validate dataset path inside data/raw."""
    if not dataset_path:
        raise HTTPException(status_code=400, detail="dataset_path is required.")
    candidate = Path(dataset_path)
    if not candidate.is_absolute():
        candidate = (Path.cwd() / candidate).resolve()
    else:
        candidate = candidate.resolve()

    if not str(candidate).startswith(str(DATA_RAW_DIR)):
        raise HTTPException(
            status_code=403,
            detail="Access denied: dataset must reside inside data/raw.",
        )
    if not candidate.exists():
        raise HTTPException(status_code=404, detail=f"Dataset not found: {dataset_path}")
    return candidate


def load_dataset(dataset_path: str) -> pd.DataFrame:
    path = resolve_dataset_path(dataset_path)
    try:
        df = pd.read_csv(path)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to read CSV: {exc}")
    if df.empty:
        raise HTTPException(status_code=400, detail="Dataset is empty.")
    return df


def build_dag(edges: List[List[str]]) -> nx.DiGraph:
    g = nx.DiGraph()
    for edge in edges:
        if len(edge) == 2 and edge[0] != edge[1]:
            g.add_edge(edge[0], edge[1])
    return make_acyclic(g)


def ensure_model(dataset_path: str, dag_edges: List[List[str]]) -> CausalSCM:
    global ACTIVE_MODEL
    if ACTIVE_MODEL is not None and ACTIVE_MODEL.is_fitted:
        return ACTIVE_MODEL
    if not dag_edges:
        raise HTTPException(
            status_code=400,
            detail="No SCM model is trained yet. Run Discovery and Fit Causal Model first.",
        )
    df = load_dataset(dataset_path)
    g = build_dag(dag_edges)
    if g.number_of_edges() == 0:
        raise HTTPException(status_code=400, detail="DAG has no edges to train an SCM.")
    scm = CausalSCM(g)
    scm.fit(df, epochs=100, dataset_path=dataset_path)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    scm.save(str(MODEL_PATH))
    ACTIVE_MODEL = scm
    return scm


# --- LIFESPAN ---


@asynccontextmanager
async def lifespan(app: FastAPI):
    global ACTIVE_MODEL
    try:
        init_db()
    except Exception as exc:
        logger.warning("Database init warning: %s", exc)

    if MODEL_PATH.exists():
        try:
            loaded = CausalSCM.load(str(MODEL_PATH))
            loaded.graph = make_acyclic(loaded.graph)
            ACTIVE_MODEL = loaded
            logger.info("Loaded persisted SCM model from %s", MODEL_PATH)
        except Exception as exc:
            logger.warning("Failed to load persisted SCM model: %s", exc)
            ACTIVE_MODEL = None

    yield
    logger.info("Shutting down RCIE API.")


# --- APP ---


app = FastAPI(
    title="RCIE — Real-Time Causal Inference Engine",
    version="2.0.0",
    description="Causal discovery, calibrated Neural SCMs, counterfactuals, ATE estimation, policy optimization, and online updates.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# --- ROUTES ---


@app.get("/")
def read_root():
    llm_live = CausalLLM().is_live
    return {
        "status": "Online",
        "version": "2.0.0",
        "model_status": "Model Loaded" if ACTIVE_MODEL and ACTIVE_MODEL.is_fitted else "No Model Trained",
        "llm_available": llm_live,
        "methods": list(SUPPORTED_METHODS.keys()),
    }


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "model_fitted": bool(ACTIVE_MODEL and ACTIVE_MODEL.is_fitted),
        "llm_available": CausalLLM().is_live,
    }


@app.get("/model/status")
def model_status():
    if ACTIVE_MODEL is None or not ACTIVE_MODEL.is_fitted:
        return {"is_fitted": False, "nodes": [], "edges": [], "node_metrics": {}, "data_stats": {}, "metadata": {}}
    return ACTIVE_MODEL.summary()


@app.get("/datasets")
def list_datasets():
    available = []
    seen_paths = set()
    for item in BUILTIN_DATASETS:
        p = Path(item["path"])
        if p.exists():
            try:
                df_head = pd.read_csv(p, nrows=5)
                row_count = sum(1 for _ in open(p, "r", encoding="utf-8", errors="ignore")) - 1
                available.append(
                    {
                        **item,
                        "is_builtin": True,
                        "columns": df_head.columns.tolist(),
                        "row_count": max(0, row_count),
                    }
                )
                seen_paths.add(p.resolve())
            except Exception as exc:
                logger.warning("Skipping unreadable dataset %s: %s", p, exc)

    # Include any user-uploaded CSVs
    if DATA_RAW_DIR.exists():
        for csv_file in sorted(DATA_RAW_DIR.glob("*.csv")):
            if csv_file.resolve() in seen_paths or csv_file.name == "X_csv.csv":
                continue
            try:
                df_head = pd.read_csv(csv_file, nrows=5)
                row_count = sum(1 for _ in open(csv_file, "r", encoding="utf-8", errors="ignore")) - 1
                available.append(
                    {
                        "id": csv_file.stem,
                        "name": csv_file.stem.replace("_", " ").title(),
                        "domain": "Uploaded dataset",
                        "description": f"Custom CSV file ({csv_file.name}).",
                        "path": f"data/raw/{csv_file.name}",
                        "is_builtin": False,
                        "columns": df_head.columns.tolist(),
                        "row_count": max(0, row_count),
                    }
                )
            except Exception:
                continue

    return {"datasets": available, "methods": SUPPORTED_METHODS}


@app.get("/datasets/{dataset_id}/preview")
def preview_dataset(dataset_id: str, limit: int = 8):
    limit = max(1, min(limit, 50))
    safe_name = re.sub(r"[^a-zA-Z0-9_\-]", "", dataset_id)
    path = DATA_RAW_DIR / f"{safe_name}.csv"
    if not path.exists():
        raise HTTPException(status_code=404, detail=f"Dataset '{dataset_id}' not found.")

    df = pd.read_csv(path)
    numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    stats = {}
    for col in numeric_cols:
        series = df[col].dropna()
        stats[col] = {
            "mean": sanitize_value(series.mean()) if not series.empty else None,
            "std": sanitize_value(series.std()) if not series.empty else None,
            "min": sanitize_value(series.min()) if not series.empty else None,
            "max": sanitize_value(series.max()) if not series.empty else None,
            "median": sanitize_value(series.median()) if not series.empty else None,
            "nulls": int(df[col].isna().sum()),
        }

    # Replace NaN/inf before JSON serialization
    sample_df = df.head(limit).replace({np.nan: None})
    return {
        "id": safe_name,
        "path": f"data/raw/{safe_name}.csv",
        "rows": int(len(df)),
        "columns": df.columns.tolist(),
        "numeric_columns": numeric_cols,
        "stats": stats,
        "sample_rows": sample_df.to_dict(orient="records"),
    }


@app.post("/upload")
async def upload_dataset(file: UploadFile = File(...)):
    try:
        raw_name = Path(file.filename or "upload.csv").name
        if not raw_name.lower().endswith(".csv"):
            raise HTTPException(status_code=400, detail="Only .csv files are supported.")

        stem = re.sub(r"[^a-zA-Z0-9_\-]", "_", Path(raw_name).stem)[:48] or "dataset"
        unique_name = f"{stem}_{uuid.uuid4().hex[:6]}.csv"
        DATA_RAW_DIR.mkdir(parents=True, exist_ok=True)
        dest = DATA_RAW_DIR / unique_name

        content = await file.read()
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="CSV exceeds 15 MB upload limit.")
        dest.write_bytes(content)

        # Validate CSV parses cleanly with >= 2 numeric columns
        df = pd.read_csv(dest)
        numeric_cols = df.select_dtypes(include=[np.number]).columns.tolist()
        if len(numeric_cols) < 2 or len(df) < 10:
            dest.unlink(missing_ok=True)
            raise HTTPException(
                status_code=400,
                detail="CSV must have at least 10 rows and 2 numeric columns.",
            )

        return {
            "status": "success",
            "id": dest.stem,
            "filename": f"data/raw/{unique_name}",
            "rows": int(len(df)),
            "columns": df.columns.tolist(),
            "numeric_columns": numeric_cols,
            "message": f"Uploaded {raw_name} ({len(df)} rows, {len(numeric_cols)} numeric columns).",
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Upload failed: %s", exc)
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}")


@app.post("/discover", response_model=GraphResponse)
def discover_graph(req: DiscoveryRequest):
    """Run causal discovery strictly against the requested CSV dataset."""
    try:
        df = load_dataset(req.dataset_path)
        result = discover_with_metadata(
            dataset=df,
            method=req.method,
            use_llm=req.use_llm,
            user_constraints=req.user_constraints,
            domain=req.domain,
            options=req.options,
        )
        return {
            "edges": result["edges"],
            "nodes": result["nodes"],
            "method": result["method"],
            "priors_used": result["priors_used"],
            "removed_cycles": result["removed_cycles"],
            "warnings": result["warnings"],
            "data_shape": result["data_shape"],
        }
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Discovery failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/fit_scm", response_model=SCMStatusResponse)
def fit_scm(req: FitSCMRequest):
    global ACTIVE_MODEL
    try:
        df = load_dataset(req.dataset_path)
        g = build_dag(req.dag_edges)
        if g.number_of_edges() == 0:
            raise HTTPException(
                status_code=400,
                detail="Cannot train an SCM on an empty graph. Add at least one causal edge.",
            )

        scm = CausalSCM(g)
        summary = scm.fit(df, epochs=req.epochs, dataset_path=req.dataset_path)

        MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
        scm.save(str(MODEL_PATH))
        ACTIVE_MODEL = scm

        avg_r2 = summary["metadata"].get("avg_r2")
        r2_str = f" (avg R² = {avg_r2:.3f})" if avg_r2 is not None else ""
        return {
            "status": "success",
            "message": f"Trained Neural SCM on {g.number_of_nodes()} nodes and {g.number_of_edges()} edges{r2_str}.",
            "model": summary,
        }
    except HTTPException:
        raise
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("SCM training failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/counterfactual", response_model=CounterfactualResponse)
def query_counterfactual(req: CounterfactualRequest):
    scm = ensure_model(req.dataset_path, req.dag_edges)
    try:
        cf_engine = CounterfactualEngine(scm)
        obs_series = pd.Series(
            {k: v for k, v in req.observation.items() if v is not None}
        )
        result = cf_engine.run(obs_series, req.intervention)
        baseline = result["baseline"]
        cf = result["counterfactual"]
        delta = {k: float(cf[k] - baseline[k]) for k in cf.index}

        return {
            "original": sanitize_dict(
                {k: req.observation.get(k, None) for k in cf.index}
            ),
            "baseline": sanitize_dict(baseline.to_dict()),
            "counterfactual": sanitize_dict(cf.to_dict()),
            "delta": sanitize_dict(delta),
            "noise": sanitize_dict(result["noise"]),
            "affected_nodes": result["affected_nodes"],
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Counterfactual error: %s", exc)
        raise HTTPException(status_code=500, detail=f"Counterfactual error: {exc}")


@app.post("/simulate", response_model=SimulationResponse)
def run_simulation(req: SimulationRequest):
    scm = ensure_model(req.dataset_path, req.dag_edges)
    try:
        sim = CausalSimulator(scm)
        df_sim = sim.run_do_query(req.intervention, n_samples=req.n_samples)
        means = df_sim.mean().to_dict()
        lower = df_sim.quantile(0.05).to_dict()
        upper = df_sim.quantile(0.95).to_dict()

        return {
            "mean_outcomes": sanitize_dict(means),
            "lower_ci": sanitize_dict(lower),
            "upper_ci": sanitize_dict(upper),
            "n_samples": req.n_samples,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Simulation error: %s", exc)
        raise HTTPException(status_code=500, detail=f"Simulation error: {exc}")


@app.post("/ate", response_model=ATEResponse)
def estimate_ate(req: ATERequest):
    scm = ensure_model(req.dataset_path, req.dag_edges)
    try:
        sim = CausalSimulator(scm)
        result = sim.compute_ate(
            control=req.control,
            treatment=req.treatment,
            target=req.target_node,
            n_samples=req.n_samples,
        )
        return {
            "target": result["target"],
            "control_mean": sanitize_value(result["control_mean"]),
            "treatment_mean": sanitize_value(result["treatment_mean"]),
            "ate": sanitize_value(result["ate"]),
            "pct_change": sanitize_value(result["pct_change"]),
            "lower_ci": sanitize_value(result["lower_ci"]),
            "upper_ci": sanitize_value(result["upper_ci"]),
            "is_causal_path": result["is_causal_path"],
            "n_samples": result["n_samples"],
            "breakdown": {
                k: sanitize_dict(v) for k, v in result["breakdown"].items()
            },
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("ATE error: %s", exc)
        raise HTTPException(status_code=500, detail=f"ATE error: {exc}")


@app.post("/optimize", response_model=OptimizeResponse)
def optimize_target(req: OptimizeRequest):
    scm = ensure_model(req.dataset_path, req.dag_edges)
    try:
        df = load_dataset(req.dataset_path)
        if req.control_node not in df.columns:
            min_val = float(scm.data_stats["min"][req.control_node]) if "min" in scm.data_stats else 0.0
            max_val = float(scm.data_stats["max"][req.control_node]) if "max" in scm.data_stats else 1.0
        else:
            col = df[req.control_node].dropna()
            min_val, max_val = float(col.min()), float(col.max())

        sim = CausalSimulator(scm)
        result = sim.optimize_target(
            control_node=req.control_node,
            target_node=req.target_node,
            target_value=req.target_value,
            min_val=min_val,
            max_val=max_val,
        )
        return {
            "suggested_value": sanitize_value(result["suggested_value"]),
            "predicted_outcome": sanitize_value(result["predicted_outcome"]),
            "has_causal_path": result["has_causal_path"],
            "residual_error": sanitize_value(result["residual_error"]),
            "message": result["message"],
            "curve": result["curve"],
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Optimization error: %s", exc)
        raise HTTPException(status_code=500, detail=f"Optimization error: {exc}")


@app.post("/stream/update", response_model=StreamUpdateResponse)
def stream_update(req: StreamUpdateRequest):
    global ACTIVE_MODEL
    if ACTIVE_MODEL is None or not ACTIVE_MODEL.is_fitted:
        raise HTTPException(
            status_code=400,
            detail="No SCM model is trained yet. Fit a Causal Model before streaming updates.",
        )

    rows = list(req.events)
    if req.data_point:
        rows.append(req.data_point)
    if not rows:
        raise HTTPException(status_code=400, detail="Provide at least one event or data_point.")

    try:
        batch_df = pd.DataFrame(rows)
        stats = ACTIVE_MODEL.update(batch_df, lr=req.lr)
        MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
        ACTIVE_MODEL.save(str(MODEL_PATH))
        return {
            "status": "updated",
            "batch_size": len(rows),
            **stats,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Stream update error: %s", exc)
        raise HTTPException(status_code=500, detail=f"Stream update error: {exc}")


@app.post("/explain", response_model=ExplanationResponse)
def explain_graph_endpoint(req: ExplanationRequest):
    llm = CausalLLM()
    g = build_dag(req.edges)
    return llm.explain_graph_structured(g, context=req.context)


@app.post("/history/save")
def save_analysis_history(item: HistoryItem):
    try:
        save_history(item.email, item.type, item.inputs, item.results)
        return {"status": "saved"}
    except Exception as exc:
        logger.warning("Failed to save history: %s", exc)
        return {"status": "skipped", "detail": str(exc)}


@app.get("/history/{email}")
def get_user_history(email: str):
    try:
        return get_history(email)
    except Exception as exc:
        logger.warning("Failed to fetch history: %s", exc)
        return []


@app.delete("/history/{email}")
def clear_user_history(email: str):
    try:
        delete_history(email)
        return {"status": "cleared"}
    except Exception as exc:
        logger.warning("Failed to clear history: %s", exc)
        return {"status": "skipped", "detail": str(exc)}
