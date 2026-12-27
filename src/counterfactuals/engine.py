import logging
from typing import Any, Dict, List

import networkx as nx
import numpy as np
import pandas as pd
import torch

from src.scm.estimator import CausalSCM

logger = logging.getLogger(__name__)


class CounterfactualEngine:
    def __init__(self, scm: CausalSCM):
        if not scm.is_fitted:
            raise ValueError("SCM must be fitted before running counterfactuals.")
        self.scm = scm

    def _abduct_noise(self, observation: pd.Series) -> pd.Series:
        """
        Step 1 (Abduction): Infer exogenous noise U = X - f(PA_X) in normalized space.
        Missing variables default to U = 0 (typical/mean behavior).
        """
        nodes = list(self.scm.graph.nodes())
        full_obs = pd.Series(index=nodes, dtype=float)
        for k, v in observation.items():
            if k in full_obs.index and v is not None and not pd.isna(v):
                full_obs[k] = float(v)

        obs_norm = (full_obs - self.scm.data_stats["mean"]) / self.scm.data_stats["std"]
        noise: Dict[str, float] = {}

        for node in nodes:
            parents = list(self.scm.graph.predecessors(node))
            if not parents or node not in self.scm.models:
                pred_val = 0.0
            else:
                parent_vals = obs_norm[parents].fillna(0.0).values.astype(np.float32)
                model = self.scm.models[node]
                model.eval()
                with torch.no_grad():
                    pred_val = float(
                        model(torch.tensor(parent_vals, dtype=torch.float32).unsqueeze(0)).item()
                    )

            if not pd.isna(obs_norm[node]):
                noise[node] = float(obs_norm[node] - pred_val)
            else:
                noise[node] = 0.0

        return pd.Series(noise)

    def estimate_counterfactual(
        self, observation: pd.Series, intervention: Dict[str, float]
    ) -> pd.Series:
        """Backward-compatible wrapper returning counterfactual Series."""
        return self.run(observation, intervention)["counterfactual"]

    def run(
        self, observation: pd.Series, intervention: Dict[str, float]
    ) -> Dict[str, Any]:
        """
        Pearl's 3-step counterfactual engine (Abduction -> Action -> Prediction).
        Returns counterfactual values, inferred exogenous noise (original scale),
        and the list of causally downstream affected nodes.
        """
        nodes = list(self.scm.graph.nodes())
        unknown_int = [k for k in intervention if k not in nodes]
        if unknown_int:
            raise ValueError(f"Intervention node(s) not in SCM graph: {', '.join(unknown_int)}")

        u_noise = self._abduct_noise(observation)

        # Build baseline state in normalized space
        full_obs = pd.Series(index=nodes, dtype=float)
        for k, v in observation.items():
            if k in full_obs.index and v is not None and not pd.isna(v):
                full_obs[k] = float(v)

        current_state = (
            (full_obs - self.scm.data_stats["mean"]) / self.scm.data_stats["std"]
        ).fillna(0.0)

        # Baseline values (filled with mean where unobserved) for fair comparison
        baseline_vals = current_state * self.scm.data_stats["std"] + self.scm.data_stats["mean"]

        # Step 2 (Action): apply hard intervention do(X = x)
        for node, value in intervention.items():
            mean = float(self.scm.data_stats["mean"][node])
            std = float(self.scm.data_stats["std"][node])
            current_state[node] = (float(value) - mean) / std

        # Step 3 (Prediction): propagate in topological order keeping U fixed
        for node in nx.topological_sort(self.scm.graph):
            if node in intervention:
                continue
            parents = list(self.scm.graph.predecessors(node))
            if not parents or node not in self.scm.models:
                continue

            parent_vals = current_state[parents].values.astype(np.float32)
            model = self.scm.models[node]
            model.eval()
            with torch.no_grad():
                pred_effect = float(
                    model(torch.tensor(parent_vals, dtype=torch.float32).unsqueeze(0)).item()
                )
            current_state[node] = pred_effect + u_noise[node]

        cf_series = current_state * self.scm.data_stats["std"] + self.scm.data_stats["mean"]
        # Denormalized exogenous noise magnitude
        noise_orig = {
            n: float(u_noise[n] * float(self.scm.data_stats["std"][n])) for n in nodes
        }
        affected: List[str] = self.scm.get_descendants(list(intervention.keys()))

        return {
            "baseline": baseline_vals,
            "counterfactual": cf_series,
            "noise": noise_orig,
            "affected_nodes": affected,
        }
