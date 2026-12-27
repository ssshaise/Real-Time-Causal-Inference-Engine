from datetime import datetime, timezone
import logging
import os
import pickle
from typing import Any, Dict, List, Optional

import networkx as nx
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.optim as optim

logger = logging.getLogger(__name__)


class NodeEstimator(nn.Module):
    """MLP learning the structural mechanism f_i(PA_i) in normalized space."""

    def __init__(self, n_inputs: int, hidden_dim: int = 24):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(n_inputs, hidden_dim),
            nn.Tanh(),
            nn.Linear(hidden_dim, hidden_dim),
            nn.ReLU(),
            nn.Linear(hidden_dim, 1),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.net(x)


class CausalSCM:
    def __init__(self, graph: nx.DiGraph):
        self.graph = graph.copy()
        self.models: Dict[str, NodeEstimator] = {}
        self.is_fitted = False
        self.data_stats: Dict[str, pd.Series] = {}
        self.residual_std: Dict[str, float] = {}
        self.node_metrics: Dict[str, Dict[str, Any]] = {}
        self.training_meta: Dict[str, Any] = {}

    def _ensure_dag(self):
        while not nx.is_directed_acyclic_graph(self.graph):
            cycle = nx.find_cycle(self.graph)
            self.graph.remove_edge(cycle[-1][0], cycle[-1][1])

    def fit(
        self,
        data: pd.DataFrame,
        epochs: int = 120,
        lr: float = 0.01,
        dataset_path: Optional[str] = None,
        seed: int = 42,
    ) -> Dict[str, Any]:
        """Train per-node neural structural equations and compute calibrated residual std & R²."""
        torch.manual_seed(seed)
        np.random.seed(seed)
        self._ensure_dag()

        # Restrict to numeric columns present in the graph (or add nodes present in graph)
        numeric_df = data.select_dtypes(include=[np.number]).copy()
        valid_nodes = [n for n in self.graph.nodes() if n in numeric_df.columns]
        if not valid_nodes:
            raise ValueError("None of the DAG nodes match numeric columns in the dataset.")

        self.graph = self.graph.subgraph(valid_nodes).copy()
        df = numeric_df[valid_nodes].copy()
        for col in df.columns:
            if df[col].isna().any():
                med = df[col].median()
                df[col] = df[col].fillna(0.0 if pd.isna(med) else med)

        self.data_stats = {
            "mean": df.mean(),
            "std": df.std(ddof=0).replace(0, 1.0),
            "min": df.min(),
            "max": df.max(),
        }

        data_norm = (df - self.data_stats["mean"]) / self.data_stats["std"]
        data_norm = data_norm.fillna(0.0)

        self.models = {}
        self.residual_std = {}
        self.node_metrics = {}
        total_loss = 0.0
        fitted_count = 0

        for node in nx.topological_sort(self.graph):
            parents = list(self.graph.predecessors(node))
            y_np = data_norm[node].values.astype(np.float32)

            if not parents:
                # Root node: modeled by marginal empirical distribution (std=1.0 in norm space)
                self.residual_std[node] = float(np.std(y_np)) if np.std(y_np) > 1e-6 else 1.0
                self.node_metrics[node] = {
                    "role": "root",
                    "parents": [],
                    "mse": None,
                    "r2": None,
                    "residual_std": round(float(self.data_stats["std"][node]), 5),
                }
                continue

            X = torch.tensor(data_norm[parents].values, dtype=torch.float32)
            y = torch.tensor(y_np.reshape(-1, 1), dtype=torch.float32)

            model = NodeEstimator(len(parents))
            optimizer = optim.Adam(model.parameters(), lr=lr, weight_decay=1e-4)
            criterion = nn.MSELoss()

            model.train()
            for _ in range(max(10, int(epochs))):
                optimizer.zero_grad()
                preds = model(X)
                loss = criterion(preds, y)
                loss.backward()
                optimizer.step()

            model.eval()
            with torch.no_grad():
                preds_np = model(X).numpy().flatten()

            residuals = y_np - preds_np
            mse_norm = float(np.mean(residuals ** 2))
            res_std_norm = float(np.std(residuals))
            var_y = float(np.var(y_np))
            r2 = float(1.0 - mse_norm / var_y) if var_y > 1e-9 else 0.0
            r2 = max(-1.0, min(1.0, r2))

            self.models[node] = model
            self.residual_std[node] = max(res_std_norm, 0.02)
            self.node_metrics[node] = {
                "role": "sink" if self.graph.out_degree(node) == 0 else "mediator",
                "parents": parents,
                "mse": round(mse_norm * float(self.data_stats["std"][node] ** 2), 6),
                "r2": round(r2, 4),
                "residual_std": round(
                    res_std_norm * float(self.data_stats["std"][node]), 5
                ),
            }
            total_loss += mse_norm
            fitted_count += 1

        self.is_fitted = True
        avg_mse = total_loss / max(1, fitted_count)
        r2_values = [m["r2"] for m in self.node_metrics.values() if m["r2"] is not None]
        avg_r2 = float(np.mean(r2_values)) if r2_values else None

        self.training_meta = {
            "trained_at": datetime.now(timezone.utc).isoformat(),
            "dataset_path": dataset_path,
            "n_samples": int(len(df)),
            "n_nodes": int(self.graph.number_of_nodes()),
            "n_edges": int(self.graph.number_of_edges()),
            "epochs": int(epochs),
            "avg_mse_norm": round(avg_mse, 5),
            "avg_r2": round(avg_r2, 4) if avg_r2 is not None else None,
            "stream_updates": 0,
        }

        self._maybe_log_mlflow(epochs, lr, avg_mse, avg_r2)
        return self.summary()

    def _maybe_log_mlflow(
        self, epochs: int, lr: float, avg_mse: float, avg_r2: Optional[float]
    ):
        if os.getenv("ENABLE_MLFLOW", "false").lower() != "true":
            return
        try:
            import mlflow

            mlflow.set_experiment("RCIE_Causal_Training")
            with mlflow.start_run(nested=bool(mlflow.active_run())):
                mlflow.log_param("epochs", epochs)
                mlflow.log_param("lr", lr)
                mlflow.log_param("num_nodes", self.graph.number_of_nodes())
                mlflow.log_param("num_edges", self.graph.number_of_edges())
                mlflow.log_metric("avg_mse_norm", avg_mse)
                if avg_r2 is not None:
                    mlflow.log_metric("avg_r2", avg_r2)
        except Exception as exc:
            logger.warning("Skipping MLflow logging: %s", exc)

    def update(self, new_data: pd.DataFrame, lr: float = 0.005) -> Dict[str, Any]:
        """Perform an online gradient update on incoming streaming observations."""
        if not self.is_fitted:
            raise ValueError("Cannot update an unfitted SCM.")

        nodes = list(self.graph.nodes())
        available = [n for n in nodes if n in new_data.columns]
        if not available:
            raise ValueError("Incoming batch contains no columns matching the active SCM.")

        df = new_data.reindex(columns=nodes)
        mean = self.data_stats["mean"]
        std = self.data_stats["std"]
        data_norm = ((df - mean) / std).fillna(0.0)

        total_loss = 0.0
        updated_nodes = 0
        per_node_loss: Dict[str, float] = {}

        for node in nx.topological_sort(self.graph):
            if node not in self.models or node not in new_data.columns:
                continue
            parents = list(self.graph.predecessors(node))
            if not parents or not all(p in new_data.columns for p in parents):
                continue

            model = self.models[node]
            model.train()
            X = torch.tensor(data_norm[parents].values, dtype=torch.float32)
            y = torch.tensor(data_norm[[node]].values, dtype=torch.float32)

            optimizer = optim.Adam(model.parameters(), lr=lr)
            criterion = nn.MSELoss()
            optimizer.zero_grad()
            preds = model(X)
            loss = criterion(preds, y)
            loss.backward()
            optimizer.step()
            model.eval()

            loss_val = float(loss.item())
            per_node_loss[node] = round(loss_val, 5)
            total_loss += loss_val
            updated_nodes += 1

            # Exponential moving average update of empirical residual std
            with torch.no_grad():
                new_res_std = float(torch.std(y - preds).item()) if len(y) > 1 else float(torch.abs(y - preds).mean().item())
            prev_std = self.residual_std.get(node, 0.2)
            self.residual_std[node] = max(0.02, 0.85 * prev_std + 0.15 * new_res_std)

        avg_loss = total_loss / max(1, updated_nodes)
        self.training_meta["stream_updates"] = self.training_meta.get("stream_updates", 0) + 1
        self.training_meta["last_stream_at"] = datetime.now(timezone.utc).isoformat()
        self.training_meta["last_stream_loss"] = round(avg_loss, 5)

        return {
            "avg_loss": round(avg_loss, 5),
            "updated_nodes": updated_nodes,
            "per_node_loss": per_node_loss,
            "total_stream_updates": self.training_meta["stream_updates"],
        }

    def get_residual_std(self, node: str) -> float:
        """Return calibrated normalized residual std for a node (backward compatible)."""
        if hasattr(self, "residual_std") and node in self.residual_std:
            return float(self.residual_std[node])
        return 0.25

    def predict_node(self, node: str, parent_values: pd.DataFrame) -> np.ndarray:
        """Predict a node's expected value given parent values."""
        n = len(parent_values)
        if node not in self.models:
            return np.full(n, float(self.data_stats["mean"][node]))

        model = self.models[node]
        parents = list(self.graph.predecessors(node))
        inputs = (
            parent_values[parents] - self.data_stats["mean"][parents]
        ) / self.data_stats["std"][parents]
        inputs = inputs.fillna(0.0)

        model.eval()
        with torch.no_grad():
            X_tensor = torch.tensor(inputs.values, dtype=torch.float32)
            preds_norm = model(X_tensor).numpy().flatten()

        return preds_norm * float(self.data_stats["std"][node]) + float(
            self.data_stats["mean"][node]
        )

    def get_descendants(self, nodes: List[str]) -> List[str]:
        desc = set()
        for n in nodes:
            if n in self.graph:
                desc.update(nx.descendants(self.graph, n))
        return sorted(desc)

    def summary(self) -> Dict[str, Any]:
        stats = {}
        if self.data_stats:
            for n in self.graph.nodes():
                stats[n] = {
                    "mean": round(float(self.data_stats["mean"][n]), 4),
                    "std": round(float(self.data_stats["std"][n]), 4),
                    "min": round(float(self.data_stats["min"][n]), 4)
                    if "min" in self.data_stats
                    else None,
                    "max": round(float(self.data_stats["max"][n]), 4)
                    if "max" in self.data_stats
                    else None,
                }
        return {
            "is_fitted": self.is_fitted,
            "nodes": list(self.graph.nodes()),
            "edges": [[u, v] for u, v in self.graph.edges()],
            "node_metrics": getattr(self, "node_metrics", {}),
            "data_stats": stats,
            "metadata": getattr(self, "training_meta", {}),
        }

    def save(self, path: str):
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        with open(path, "wb") as f:
            pickle.dump(self, f)
        logger.info("SCM model saved to %s", path)

    @staticmethod
    def load(path: str) -> "CausalSCM":
        with open(path, "rb") as f:
            obj = pickle.load(f)
        # Backfill attributes for older pickled models
        if not hasattr(obj, "residual_std"):
            obj.residual_std = {n: 0.25 for n in obj.graph.nodes()}
        if not hasattr(obj, "node_metrics"):
            obj.node_metrics = {}
        if not hasattr(obj, "training_meta"):
            obj.training_meta = {}
        return obj
