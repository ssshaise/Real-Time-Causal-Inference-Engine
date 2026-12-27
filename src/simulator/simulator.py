import logging
from typing import Any, Dict, List, Optional

import networkx as nx
import numpy as np
import pandas as pd
import torch

from src.scm.estimator import CausalSCM

logger = logging.getLogger(__name__)


class CausalSimulator:
    def __init__(self, scm: CausalSCM):
        if not scm.is_fitted:
            raise ValueError("SCM must be fitted before running simulations.")
        self.scm = scm

    def run_do_query(
        self,
        interventions: Dict[str, float],
        n_samples: int = 1000,
        seed: Optional[int] = None,
    ) -> pd.DataFrame:
        """
        Monte Carlo interventional sampling P(Y | do(X = x)) using calibrated
        empirical residual standard deviations learned during SCM training.
        """
        rng = np.random.default_rng(seed)
        topo_order = list(nx.topological_sort(self.scm.graph))

        sim_data: Dict[str, np.ndarray] = {}
        norm_interventions: Dict[str, float] = {}

        for node, val in interventions.items():
            if node not in self.scm.graph:
                raise ValueError(f"Intervention node '{node}' is not in the active SCM.")
            mean = float(self.scm.data_stats["mean"][node])
            std = float(self.scm.data_stats["std"][node])
            norm_interventions[node] = (float(val) - mean) / std

        for node in topo_order:
            if node in norm_interventions:
                sim_data[node] = np.full(n_samples, norm_interventions[node], dtype=np.float64)
                continue

            parents = list(self.scm.graph.predecessors(node))
            if not parents or node not in self.scm.models:
                sigma = self.scm.get_residual_std(node) if hasattr(self.scm, "get_residual_std") else 1.0
                sim_data[node] = rng.normal(0.0, max(sigma, 0.05), size=n_samples)
            else:
                parent_vals = np.stack([sim_data[p] for p in parents], axis=1)
                model = self.scm.models[node]
                model.eval()
                with torch.no_grad():
                    X_tensor = torch.tensor(parent_vals, dtype=torch.float32)
                    effect = model(X_tensor).numpy().flatten()

                # Key fix: sample from learned empirical residual std, NOT N(0, 1)
                sigma = self.scm.get_residual_std(node) if hasattr(self.scm, "get_residual_std") else 0.25
                noise = rng.normal(0.0, sigma, size=n_samples)
                sim_data[node] = effect + noise

        df_sim = pd.DataFrame(sim_data)
        for node in df_sim.columns:
            mean = float(self.scm.data_stats["mean"][node])
            std = float(self.scm.data_stats["std"][node])
            df_sim[node] = df_sim[node] * std + mean

        return df_sim

    def compute_uplift(
        self,
        control: Dict[str, float],
        treatment: Dict[str, float],
        target: str,
        n_samples: int = 2000,
    ) -> float:
        """Return Average Treatment Effect E[target | do(treatment)] - E[target | do(control)]."""
        result = self.compute_ate(control, treatment, target, n_samples=n_samples)
        return float(result["ate"])

    def compute_ate(
        self,
        control: Dict[str, float],
        treatment: Dict[str, float],
        target: str,
        n_samples: int = 2000,
        seed: int = 42,
    ) -> Dict[str, Any]:
        """
        Compute paired Average Treatment Effect using Common Random Numbers (CRN)
        for tight, low-variance confidence intervals across all downstream variables.
        """
        if target not in self.scm.graph:
            raise ValueError(f"Target node '{target}' is not in the active SCM.")

        df_ctrl = self.run_do_query(control, n_samples=n_samples, seed=seed)
        df_trt = self.run_do_query(treatment, n_samples=n_samples, seed=seed)
        diff = df_trt - df_ctrl

        target_ctrl_mean = float(df_ctrl[target].mean())
        target_trt_mean = float(df_trt[target].mean())
        target_diff = diff[target]
        ate = float(target_diff.mean())
        pct_change = (
            (ate / abs(target_ctrl_mean) * 100.0) if abs(target_ctrl_mean) > 1e-9 else None
        )

        breakdown = {}
        for node in self.scm.graph.nodes():
            breakdown[node] = {
                "control_mean": float(df_ctrl[node].mean()),
                "treatment_mean": float(df_trt[node].mean()),
                "delta": float(diff[node].mean()),
                "lower_ci": float(diff[node].quantile(0.05)),
                "upper_ci": float(diff[node].quantile(0.95)),
            }

        is_causal_path = any(
            nx.has_path(self.scm.graph, c_node, target) or c_node == target
            for c_node in set(control.keys()) | set(treatment.keys())
        )

        return {
            "target": target,
            "control_mean": target_ctrl_mean,
            "treatment_mean": target_trt_mean,
            "ate": ate,
            "pct_change": pct_change,
            "lower_ci": float(target_diff.quantile(0.05)),
            "upper_ci": float(target_diff.quantile(0.95)),
            "is_causal_path": is_causal_path,
            "n_samples": n_samples,
            "breakdown": breakdown,
        }

    def optimize_target(
        self,
        control_node: str,
        target_node: str,
        target_value: float,
        min_val: float,
        max_val: float,
        steps: int = 35,
        n_samples: int = 300,
        seed: int = 42,
    ) -> Dict[str, Any]:
        """
        Sweep control_node over [min_val, max_val] to find the intervention value
        that brings E[target_node | do(control_node)] closest to target_value.
        Returns both the optimal setting and the full response curve for plotting.
        """
        if control_node not in self.scm.graph or target_node not in self.scm.graph:
            raise ValueError("Control or target node not found in active SCM.")

        has_path = control_node == target_node or nx.has_path(
            self.scm.graph, control_node, target_node
        )

        candidates = np.linspace(float(min_val), float(max_val), steps)
        curve: List[Dict[str, float]] = []
        best_diff = float("inf")
        best_val = float(candidates[0])
        best_pred = 0.0

        for idx, val in enumerate(candidates):
            df_sim = self.run_do_query(
                {control_node: float(val)}, n_samples=n_samples, seed=seed + idx
            )
            col = df_sim[target_node]
            mean_y = float(col.mean())
            low_y = float(col.quantile(0.05))
            high_y = float(col.quantile(0.95))

            curve.append(
                {
                    "x": round(float(val), 4),
                    "y": round(mean_y, 4),
                    "lower": round(low_y, 4),
                    "upper": round(high_y, 4),
                }
            )

            diff = abs(mean_y - target_value)
            if diff < best_diff:
                best_diff = diff
                best_val = float(val)
                best_pred = mean_y

        if has_path:
            msg = (
                f"Setting {control_node} = {best_val:.3f} yields predicted "
                f"{target_node} = {best_pred:.3f} (target: {target_value:.3f})."
            )
        else:
            msg = (
                f"Warning: no directed causal path exists from {control_node} to "
                f"{target_node} in the current DAG. Interventions may have no effect."
            )

        return {
            "suggested_value": best_val,
            "predicted_outcome": best_pred,
            "has_causal_path": has_path,
            "residual_error": best_diff,
            "message": msg,
            "curve": curve,
        }
