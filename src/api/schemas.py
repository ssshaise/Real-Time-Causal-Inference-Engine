from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


# --- Request Models ---


class DiscoveryRequest(BaseModel):
    dataset_path: str
    method: str = "pc"
    use_llm: bool = False
    domain: str = "general dataset"
    user_constraints: Dict[str, List[List[str]]] = Field(
        default_factory=lambda: {"required": [], "forbidden": []}
    )
    options: Optional[Dict[str, Any]] = Field(default_factory=dict)


class FitSCMRequest(BaseModel):
    dataset_path: str
    dag_edges: List[List[str]]
    epochs: int = Field(default=120, ge=10, le=1000)


class CounterfactualRequest(BaseModel):
    observation: Dict[str, Optional[float]]
    intervention: Dict[str, float]
    dataset_path: str
    dag_edges: List[List[str]] = Field(default_factory=list)


class SimulationRequest(BaseModel):
    intervention: Dict[str, float]
    n_samples: int = Field(default=1000, ge=50, le=10000)
    dataset_path: str
    dag_edges: List[List[str]] = Field(default_factory=list)


class ATERequest(BaseModel):
    control: Dict[str, float]
    treatment: Dict[str, float]
    target_node: str
    n_samples: int = Field(default=2000, ge=100, le=10000)
    dataset_path: str
    dag_edges: List[List[str]] = Field(default_factory=list)


class OptimizeRequest(BaseModel):
    target_node: str
    target_value: float
    control_node: str
    dataset_path: str
    dag_edges: List[List[str]] = Field(default_factory=list)


class ExplanationRequest(BaseModel):
    edges: List[List[str]]
    context: str = "decision system"


class StreamUpdateRequest(BaseModel):
    events: List[Dict[str, float]] = Field(default_factory=list)
    data_point: Optional[Dict[str, float]] = None
    lr: float = Field(default=0.005, gt=0.0, le=0.1)


class HistoryItem(BaseModel):
    email: str = "anonymous"
    type: str
    inputs: Dict[str, Any]
    results: Dict[str, Any]


# --- Response Models ---


class GraphResponse(BaseModel):
    edges: List[List[str]]
    nodes: List[str]
    method: str
    priors_used: List[List[str]] = Field(default_factory=list)
    removed_cycles: List[List[str]] = Field(default_factory=list)
    warnings: List[str] = Field(default_factory=list)
    data_shape: List[int] = Field(default_factory=list)


class SCMStatusResponse(BaseModel):
    status: str
    message: str
    model: Optional[Dict[str, Any]] = None


class CounterfactualResponse(BaseModel):
    original: Dict[str, Optional[float]]
    baseline: Dict[str, Optional[float]] = Field(default_factory=dict)
    counterfactual: Dict[str, Optional[float]]
    delta: Dict[str, Optional[float]]
    noise: Dict[str, Optional[float]] = Field(default_factory=dict)
    affected_nodes: List[str] = Field(default_factory=list)


class SimulationResponse(BaseModel):
    mean_outcomes: Dict[str, Optional[float]]
    lower_ci: Dict[str, Optional[float]] = Field(default_factory=dict)
    upper_ci: Dict[str, Optional[float]] = Field(default_factory=dict)
    n_samples: int = 1000


class ATEResponse(BaseModel):
    target: str
    control_mean: Optional[float]
    treatment_mean: Optional[float]
    ate: Optional[float]
    pct_change: Optional[float] = None
    lower_ci: Optional[float] = None
    upper_ci: Optional[float] = None
    is_causal_path: bool = True
    n_samples: int = 2000
    breakdown: Dict[str, Dict[str, Optional[float]]] = Field(default_factory=dict)


class CurvePoint(BaseModel):
    x: float
    y: float
    lower: float
    upper: float


class OptimizeResponse(BaseModel):
    suggested_value: Optional[float]
    predicted_outcome: Optional[float]
    has_causal_path: bool = True
    residual_error: Optional[float] = None
    message: str
    curve: List[CurvePoint] = Field(default_factory=list)


class ExplanationResponse(BaseModel):
    narrative: str
    source: str = "fallback"
    root_causes: List[str] = Field(default_factory=list)
    mediators: List[str] = Field(default_factory=list)
    outcomes: List[str] = Field(default_factory=list)


class StreamUpdateResponse(BaseModel):
    status: str
    avg_loss: float
    updated_nodes: int
    per_node_loss: Dict[str, float] = Field(default_factory=dict)
    total_stream_updates: int
    batch_size: int
