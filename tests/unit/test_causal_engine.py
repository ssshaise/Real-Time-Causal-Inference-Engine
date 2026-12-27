import networkx as nx
import numpy as np
import pandas as pd
import pytest

from src.causal_discovery.algorithms import run_notears
from src.causal_discovery.discovery import CausalDiscoveryEngine
from src.counterfactuals.engine import CounterfactualEngine
from src.llm.client import CausalLLM
from src.scm.estimator import CausalSCM
from src.simulator.simulator import CausalSimulator


def _make_chain_df(n: int = 600, seed: int = 42) -> pd.DataFrame:
    """True DAG: A -> B -> C with small Gaussian noise."""
    rng = np.random.default_rng(seed)
    a = rng.normal(10.0, 2.0, size=n)
    b = 1.5 * a + rng.normal(0.0, 0.3, size=n)
    c = -2.0 * b + 5.0 + rng.normal(0.0, 0.4, size=n)
    return pd.DataFrame({"A": a, "B": b, "C": c})


def test_notears_recovers_acyclic_graph():
    df = _make_chain_df()
    norm = ((df - df.mean()) / df.std(ddof=0)).to_numpy()
    g = run_notears(norm, lambda1=0.05, w_threshold=0.25)
    assert nx.is_directed_acyclic_graph(g)
    assert g.number_of_edges() >= 1


def test_discovery_metadata_and_constraints():
    df = _make_chain_df()
    df["Label"] = "ignore_me"  # non-numeric should be dropped cleanly
    engine = CausalDiscoveryEngine(method="pc", options={"domain": "test"})
    meta = engine.run_with_metadata(
        df,
        use_llm=False,
        user_constraints={"required": [["A", "B"]], "forbidden": [["C", "A"]]},
    )
    assert "Label" not in meta["nodes"]
    assert ["A", "B"] in meta["edges"]
    assert ["C", "A"] not in meta["edges"]
    assert nx.is_directed_acyclic_graph(meta["graph"])
    assert any("non-numeric" in w.lower() for w in meta["warnings"])


def test_discovery_ges_grasp_notears_all_acyclic():
    df = _make_chain_df(n=400)
    for method in ["ges", "grasp", "notears"]:
        engine = CausalDiscoveryEngine(method=method)
        meta = engine.run_with_metadata(df, use_llm=False)
        assert nx.is_directed_acyclic_graph(meta["graph"])
        assert meta["nodes"] == ["A", "B", "C"]


def test_scm_fit_calibrated_residuals_and_online_update():
    df = _make_chain_df()
    g = nx.DiGraph([("A", "B"), ("B", "C")])
    scm = CausalSCM(g)
    summary = scm.fit(df, epochs=150)

    assert summary["is_fitted"] is True
    assert scm.node_metrics["B"]["r2"] > 0.85
    assert scm.node_metrics["C"]["r2"] > 0.85
    # Calibrated normalized residual std must be far smaller than 1.0
    assert scm.get_residual_std("B") < 0.35
    assert scm.get_residual_std("C") < 0.35

    update_stats = scm.update(df.iloc[:16], lr=0.005)
    assert update_stats["updated_nodes"] == 2
    assert update_stats["total_stream_updates"] == 1


def test_counterfactual_propagates_downstream():
    df = _make_chain_df()
    g = nx.DiGraph([("A", "B"), ("B", "C")])
    scm = CausalSCM(g)
    scm.fit(df, epochs=180)

    engine = CounterfactualEngine(scm)
    obs = df.iloc[0]
    res = engine.run(obs, {"A": float(obs["A"]) + 3.0})

    cf = res["counterfactual"]
    assert abs(cf["A"] - (obs["A"] + 3.0)) < 1e-3
    assert cf["B"] > obs["B"] + 2.0
    assert cf["C"] < obs["C"] - 4.0
    assert set(res["affected_nodes"]) == {"B", "C"}


def test_simulator_ate_and_optimize_curve():
    df = _make_chain_df()
    g = nx.DiGraph([("A", "B"), ("B", "C")])
    scm = CausalSCM(g)
    scm.fit(df, epochs=180)

    sim = CausalSimulator(scm)
    ate = sim.compute_ate(control={"A": 8.0}, treatment={"A": 12.0}, target="C", n_samples=800)
    assert ate["is_causal_path"] is True
    assert ate["ate"] < -5.0
    assert ate["lower_ci"] <= ate["ate"] <= ate["upper_ci"]

    opt = sim.optimize_target(
        control_node="A",
        target_node="B",
        target_value=18.0,
        min_val=df["A"].min(),
        max_val=df["A"].max(),
        steps=20,
        n_samples=150,
    )
    assert opt["has_causal_path"] is True
    assert len(opt["curve"]) == 20
    assert 10.5 <= opt["suggested_value"] <= 13.5


def test_llm_structured_fallback():
    llm = CausalLLM()
    g = nx.DiGraph([("X", "Y"), ("Y", "Z")])
    res = llm.explain_graph_structured(g, context="unit test")
    assert res["root_causes"] == ["X"]
    assert res["mediators"] == ["Y"]
    assert res["outcomes"] == ["Z"]
    assert len(res["narrative"]) > 20
