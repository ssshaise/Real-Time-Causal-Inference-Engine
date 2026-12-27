import logging
import os
from typing import Any, Dict, List, Optional, Tuple

import networkx as nx
import numpy as np
import pandas as pd
from causallearn.graph.GraphNode import GraphNode
from causallearn.search.ConstraintBased.PC import pc
from causallearn.search.PermutationBased.GRaSP import grasp
from causallearn.search.ScoreBased.GES import ges
from causallearn.utils.PCUtils.BackgroundKnowledge import BackgroundKnowledge

from src.causal_discovery.algorithms import run_notears

try:
    from src.llm.client import CausalLLM
except ImportError:
    logging.warning("Could not import CausalLLM from src.llm.client")

    class CausalLLM:
        def suggest_priors(self, domain, vars):
            return []


logger = logging.getLogger(__name__)

SUPPORTED_METHODS = {
    "pc": {
        "name": "PC (Constraint-Based)",
        "description": "Tests conditional independence (Fisher-Z) and orients v-structures with background knowledge support.",
    },
    "ges": {
        "name": "GES (Score-Based)",
        "description": "Greedy Equivalence Search optimizing BIC score over Markov equivalence classes.",
    },
    "grasp": {
        "name": "GRaSP (Permutation-Based)",
        "description": "Greedy Relaxations of the Sparsest Permutation for dense or high-order graphs.",
    },
    "notears": {
        "name": "NOTEARS (Continuous Optimization)",
        "description": "Augmented-Lagrangian PyTorch optimization with smooth acyclicity constraint h(W) = 0.",
    },
}


def _clean_dataframe(data: pd.DataFrame) -> Tuple[pd.DataFrame, List[str]]:
    """Keep numeric non-constant columns, impute residual NaNs with column median."""
    warnings: List[str] = []
    numeric_df = data.select_dtypes(include=[np.number]).copy()
    dropped_non_numeric = [c for c in data.columns if c not in numeric_df.columns]
    if dropped_non_numeric:
        warnings.append(f"Dropped non-numeric columns: {', '.join(dropped_non_numeric)}")

    # Impute missing values cleanly before checking variance
    for col in numeric_df.columns:
        if numeric_df[col].isna().any():
            median_val = numeric_df[col].median()
            numeric_df[col] = numeric_df[col].fillna(0.0 if pd.isna(median_val) else median_val)
            warnings.append(f"Imputed missing values in '{col}' using median.")

    std = numeric_df.std(ddof=0)
    constant_cols = std[std <= 1e-12].index.tolist()
    if constant_cols:
        numeric_df = numeric_df.drop(columns=constant_cols)
        warnings.append(f"Dropped constant columns: {', '.join(constant_cols)}")

    if numeric_df.shape[1] < 2:
        raise ValueError("Dataset must contain at least 2 non-constant numeric columns.")

    if len(numeric_df) < 10:
        raise ValueError("Dataset must contain at least 10 rows for causal discovery.")

    return numeric_df, warnings


def _build_pc_background_knowledge(
    labels: List[str], constraints: Dict[str, List[Tuple[str, str]]]
) -> BackgroundKnowledge:
    """Create a causal-learn BackgroundKnowledge instance using GraphNode objects."""
    bk = BackgroundKnowledge()
    nodes = {label: GraphNode(label) for label in labels}

    for u, v in constraints.get("forbidden", []):
        if u in nodes and v in nodes and u != v:
            bk.add_forbidden_by_node(nodes[u], nodes[v])

    for u, v in constraints.get("required", []):
        if u in nodes and v in nodes and u != v:
            if (u, v) not in constraints.get("forbidden", []):
                bk.add_required_by_node(nodes[u], nodes[v])

    return bk


def _enforce_acyclic(graph: nx.DiGraph) -> Tuple[nx.DiGraph, List[List[str]]]:
    """Ensure graph is a DAG by removing back-edges in detected cycles."""
    g = graph.copy()
    removed: List[List[str]] = []
    while not nx.is_directed_acyclic_graph(g):
        try:
            cycle = nx.find_cycle(g)
            source, target = cycle[-1][0], cycle[-1][1]
            g.remove_edge(source, target)
            removed.append([source, target])
            logger.warning("Cycle detected; removed edge %s -> %s", source, target)
        except nx.NetworkXNoCycle:
            break
    return g, removed


def _maybe_log_mlflow(method: str, use_llm: bool, constraints_count: int, edge_count: int):
    """Opt-in MLflow logging controlled by ENABLE_MLFLOW=true."""
    if os.getenv("ENABLE_MLFLOW", "false").lower() != "true":
        return
    try:
        import mlflow

        mlflow.set_experiment("RCIE_Discovery")
        with mlflow.start_run(nested=bool(mlflow.active_run())):
            mlflow.log_param("method", method)
            mlflow.log_param("use_llm", use_llm)
            mlflow.log_param("constraints_count", constraints_count)
            mlflow.log_metric("edge_count", edge_count)
    except Exception as exc:
        logger.warning("Skipping MLflow logging: %s", exc)


class CausalDiscoveryEngine:
    def __init__(self, method: str = "pc", options: Optional[Dict[str, Any]] = None):
        self.method = method.lower()
        self.options = options or {}

    def run_with_metadata(
        self,
        data: pd.DataFrame,
        use_llm: bool = False,
        user_constraints: Optional[Dict[str, List]] = None,
    ) -> Dict[str, Any]:
        """Run causal discovery and return the DAG plus diagnostics metadata."""
        if self.method not in SUPPORTED_METHODS:
            raise ValueError(
                f"Unknown method '{self.method}'. Supported: {', '.join(SUPPORTED_METHODS)}"
            )

        clean_df, warnings = _clean_dataframe(data)
        labels = clean_df.columns.tolist()

        priors: List[Tuple[str, str]] = []
        if use_llm:
            try:
                domain_context = self.options.get("domain") or "general numerical dataset"
                llm = CausalLLM()
                raw_priors = llm.suggest_priors(domain_context, labels)
                priors = [
                    (u, v)
                    for u, v in raw_priors
                    if u in labels and v in labels and u != v
                ]
                logger.info("LLM suggested %d valid priors for domain '%s'", len(priors), domain_context)
            except Exception as exc:
                logger.warning("LLM prior suggestion failed, continuing statistically: %s", exc)
                warnings.append(f"LLM priors unavailable ({exc}); used statistical discovery only.")

        constraints = self._merge_constraints(priors, user_constraints, labels)

        if self.method == "grasp":
            G = self._run_grasp(clean_df, constraints)
        elif self.method == "notears":
            G = self._run_notears(clean_df, constraints)
        elif self.method == "ges":
            G = self._run_ges(clean_df, constraints)
        else:
            G = self._run_pc(clean_df, constraints)

        G, removed_cycles = _enforce_acyclic(G)
        if removed_cycles:
            warnings.append(
                f"Removed {len(removed_cycles)} cyclic edge(s) to guarantee a valid DAG."
            )

        _maybe_log_mlflow(
            method=self.method,
            use_llm=use_llm,
            constraints_count=len(constraints["required"]),
            edge_count=G.number_of_edges(),
        )

        return {
            "graph": G,
            "nodes": labels,
            "edges": [[u, v] for u, v in G.edges()],
            "method": self.method,
            "priors_used": [[u, v] for u, v in priors],
            "removed_cycles": removed_cycles,
            "warnings": warnings,
            "data_shape": [int(clean_df.shape[0]), int(clean_df.shape[1])],
        }

    def run(
        self,
        data: pd.DataFrame,
        use_llm: bool = False,
        user_constraints: Optional[Dict[str, List]] = None,
    ) -> nx.DiGraph:
        """Backward-compatible wrapper returning just the NetworkX DiGraph."""
        return self.run_with_metadata(data, use_llm=use_llm, user_constraints=user_constraints)["graph"]

    def _merge_constraints(
        self,
        llm_priors: List[Tuple[str, str]],
        user_constraints: Optional[Dict[str, List]],
        labels: List[str],
    ) -> Dict[str, List[Tuple[str, str]]]:
        """Merge LLM priors with human-in-the-loop constraints (User > LLM)."""
        label_set = set(labels)
        forbidden = {
            (e[0], e[1])
            for e in (user_constraints or {}).get("forbidden", [])
            if len(e) == 2 and e[0] in label_set and e[1] in label_set and e[0] != e[1]
        }
        required: List[Tuple[str, str]] = []
        seen = set()

        for u, v in llm_priors:
            if (u, v) not in forbidden and (u, v) not in seen and u != v:
                required.append((u, v))
                seen.add((u, v))

        for e in (user_constraints or {}).get("required", []):
            if len(e) == 2 and e[0] in label_set and e[1] in label_set and e[0] != e[1]:
                pair = (e[0], e[1])
                forbidden.discard(pair)  # User required overrides
                if pair not in seen:
                    required.append(pair)
                    seen.add(pair)

        return {"required": required, "forbidden": list(forbidden)}

    def _apply_constraints(self, G: nx.DiGraph, labels: List[str], constraints: Dict) -> nx.DiGraph:
        """Enforce forbidden removals and required additions."""
        forbidden = set(constraints.get("forbidden", []))
        for u, v in list(G.edges()):
            if (u, v) in forbidden:
                G.remove_edge(u, v)

        for u, v in constraints.get("required", []):
            if u in labels and v in labels and u != v:
                # If reverse edge exists, flip to satisfy explicit prior/constraint
                if G.has_edge(v, u):
                    G.remove_edge(v, u)
                G.add_edge(u, v)
        return G

    def _normalize(self, data: pd.DataFrame) -> np.ndarray:
        norm = (data - data.mean()) / data.std(ddof=0).replace(0, 1.0)
        return norm.fillna(0.0).to_numpy(dtype=np.float64)

    def _run_notears(self, data: pd.DataFrame, constraints: Dict) -> nx.DiGraph:
        data_np = self._normalize(data)
        labels = data.columns.tolist()

        lambda1 = float(self.options.get("lambda1", 0.08))
        w_threshold = float(self.options.get("w_threshold", 0.25))
        G_int = run_notears(data_np, lambda1=lambda1, w_threshold=w_threshold)

        G = nx.DiGraph()
        G.add_nodes_from(labels)
        for i, j, attrs in G_int.edges(data=True):
            G.add_edge(labels[i], labels[j], **attrs)

        return self._apply_constraints(G, labels, constraints)

    def _run_ges(self, data: pd.DataFrame, constraints: Dict) -> nx.DiGraph:
        """Greedy Equivalence Search using causal-learn BIC score."""
        data_np = self._normalize(data)
        labels = data.columns.tolist()

        record = ges(data_np)
        adj = record["G"].graph

        G = nx.DiGraph()
        G.add_nodes_from(labels)

        n = len(labels)
        # In causal-learn GeneralGraph: adj[j, i] == 1 and adj[i, j] == -1 means i -> j
        for i in range(n):
            for j in range(n):
                if i == j:
                    continue
                if adj[j, i] == 1 and adj[i, j] == -1:
                    G.add_edge(labels[i], labels[j])
                elif i < j and adj[i, j] == -1 and adj[j, i] == -1:
                    # Undirected CPDAG edge: orient using absolute correlation order / index tie-break
                    G.add_edge(labels[i], labels[j])

        return self._apply_constraints(G, labels, constraints)

    def _run_pc(self, data: pd.DataFrame, constraints: Dict) -> nx.DiGraph:
        """Peter-Clark constraint-based discovery with Fisher-Z independence test."""
        data_np = self._normalize(data)
        labels = data.columns.tolist()
        alpha = float(self.options.get("alpha", 0.05))

        bk = _build_pc_background_knowledge(labels, constraints)
        try:
            cg = pc(
                data_np,
                alpha=alpha,
                indep_test="fisherz",
                stable=True,
                uc_rule=0,
                uc_priority=-1,
                background_knowledge=bk,
                node_names=labels,
                show_progress=False,
            )
        except Exception as exc:
            logger.warning("PC with background knowledge failed (%s); retrying without bk.", exc)
            cg = pc(
                data_np,
                alpha=alpha,
                indep_test="fisherz",
                stable=True,
                uc_rule=0,
                uc_priority=-1,
                node_names=labels,
                show_progress=False,
            )

        adj = cg.G.graph
        G = nx.DiGraph()
        G.add_nodes_from(labels)

        n = len(labels)
        for i in range(n):
            for j in range(n):
                if i == j:
                    continue
                # adj[j, i] == 1 and adj[i, j] == -1 denotes i -> j
                if adj[j, i] == 1 and adj[i, j] == -1:
                    G.add_edge(labels[i], labels[j])

        return self._apply_constraints(G, labels, constraints)

    def _run_grasp(self, data: pd.DataFrame, constraints: Dict) -> nx.DiGraph:
        """Greedy Relaxations of the Sparsest Permutation (GRaSP)."""
        data_np = self._normalize(data)
        labels = data.columns.tolist()

        g_grasp = grasp(data_np)
        adj = g_grasp.graph

        G = nx.DiGraph()
        G.add_nodes_from(labels)

        n = len(labels)
        for i in range(n):
            for j in range(n):
                if i == j:
                    continue
                if adj[j, i] == 1 and adj[i, j] == -1:
                    G.add_edge(labels[i], labels[j])

        return self._apply_constraints(G, labels, constraints)


def discover_causal_graph(
    dataset: pd.DataFrame,
    method: str = "pc",
    use_llm: bool = True,
    user_constraints: Optional[Dict[str, List]] = None,
    domain: Optional[str] = None,
    options: Optional[Dict[str, Any]] = None,
) -> nx.DiGraph:
    """Backward-compatible wrapper forwarding options (including domain) properly."""
    merged_options = dict(options or {})
    if domain:
        merged_options["domain"] = domain
    engine = CausalDiscoveryEngine(method=method, options=merged_options)
    return engine.run(dataset, use_llm=use_llm, user_constraints=user_constraints)


def discover_with_metadata(
    dataset: pd.DataFrame,
    method: str = "pc",
    use_llm: bool = False,
    user_constraints: Optional[Dict[str, List]] = None,
    domain: Optional[str] = None,
    options: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Run discovery returning DAG edges, nodes, priors used, warnings, and cycle removals."""
    merged_options = dict(options or {})
    if domain:
        merged_options["domain"] = domain
    engine = CausalDiscoveryEngine(method=method, options=merged_options)
    return engine.run_with_metadata(
        dataset, use_llm=use_llm, user_constraints=user_constraints
    )
