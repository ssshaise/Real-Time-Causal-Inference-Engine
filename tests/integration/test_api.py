from fastapi.testclient import TestClient

from src.api.main import app


client = TestClient(app)


def test_health_and_datasets():
    res = client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    ds = client.get("/datasets")
    assert ds.status_code == 200
    ids = [d["id"] for d in ds.json()["datasets"]]
    assert "ai_eval_telemetry" in ids
    assert "saas_churn" in ids
    assert "ecommerce_data" in ids

    preview = client.get("/datasets/ai_eval_telemetry/preview?limit=3")
    assert preview.status_code == 200
    body = preview.json()
    assert len(body["sample_rows"]) == 3
    assert "Latency_MS" in body["stats"]


def test_end_to_end_causal_workflow():
    dataset_path = "data/raw/ai_eval_telemetry.csv"

    # 1. Discover graph
    disc = client.post(
        "/discover",
        json={
            "dataset_path": dataset_path,
            "method": "pc",
            "use_llm": False,
            "domain": "AI latency telemetry",
            "user_constraints": {
                "required": [["Model_Tier", "Latency_MS"], ["Context_Cache_Hit", "Latency_MS"]],
                "forbidden": [],
            },
        },
    )
    assert disc.status_code == 200, disc.text
    edges = disc.json()["edges"]
    assert ["Model_Tier", "Latency_MS"] in edges

    # 2. Fit SCM
    fit = client.post(
        "/fit_scm",
        json={"dataset_path": dataset_path, "dag_edges": edges, "epochs": 40},
    )
    assert fit.status_code == 200, fit.text
    assert fit.json()["model"]["is_fitted"] is True

    # 3. Simulate with confidence intervals preserved
    sim = client.post(
        "/simulate",
        json={
            "intervention": {"Context_Cache_Hit": 1.0},
            "n_samples": 200,
            "dataset_path": dataset_path,
            "dag_edges": edges,
        },
    )
    assert sim.status_code == 200, sim.text
    sim_body = sim.json()
    assert "Latency_MS" in sim_body["lower_ci"]
    assert "Latency_MS" in sim_body["upper_ci"]

    # 4. ATE
    ate = client.post(
        "/ate",
        json={
            "control": {"Context_Cache_Hit": 0.0},
            "treatment": {"Context_Cache_Hit": 1.0},
            "target_node": "Latency_MS",
            "n_samples": 300,
            "dataset_path": dataset_path,
            "dag_edges": edges,
        },
    )
    assert ate.status_code == 200, ate.text
    assert ate.json()["ate"] is not None
    assert ate.json()["ate"] < 0  # Caching reduces latency

    # 5. Optimize with curve
    opt = client.post(
        "/optimize",
        json={
            "control_node": "Model_Tier",
            "target_node": "Latency_MS",
            "target_value": 1000.0,
            "dataset_path": dataset_path,
            "dag_edges": edges,
        },
    )
    assert opt.status_code == 200, opt.text
    assert len(opt.json()["curve"]) > 5

    # 6. Counterfactual
    cf = client.post(
        "/counterfactual",
        json={
            "observation": {"Model_Tier": 2.0, "Context_Cache_Hit": 0.0, "Latency_MS": 1400.0},
            "intervention": {"Context_Cache_Hit": 1.0},
            "dataset_path": dataset_path,
            "dag_edges": edges,
        },
    )
    assert cf.status_code == 200, cf.text
    assert "delta" in cf.json()
    assert "affected_nodes" in cf.json()

    # 7. Online stream update
    stream = client.post(
        "/stream/update",
        json={
            "events": [
                {"Model_Tier": 2.0, "Context_Cache_Hit": 1.0, "Latency_MS": 980.0},
                {"Model_Tier": 1.0, "Context_Cache_Hit": 0.0, "Latency_MS": 760.0},
            ]
        },
    )
    assert stream.status_code == 200, stream.text
    assert stream.json()["batch_size"] == 2

    # 8. Explain
    exp = client.post("/explain", json={"edges": edges, "context": "AI eval telemetry"})
    assert exp.status_code == 200, exp.text
    assert "narrative" in exp.json()


def test_upload_rejects_non_csv():
    res = client.post(
        "/upload",
        files={"file": ("malware.exe", b"nope", "application/octet-stream")},
    )
    assert res.status_code == 400


def test_discover_blocks_path_traversal():
    res = client.post(
        "/discover",
        json={"dataset_path": "../../etc/passwd", "method": "pc", "use_llm": False},
    )
    assert res.status_code in (400, 403)
