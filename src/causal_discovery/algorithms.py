import numpy as np
import networkx as nx
import torch


def _notears_h(W: torch.Tensor) -> torch.Tensor:
    """Smooth acyclicity constraint h(W) = tr(exp(W o W)) - d."""
    d = W.shape[0]
    return torch.trace(torch.matrix_exp(W * W)) - d


def run_notears(
    X: np.ndarray,
    lambda1: float = 0.08,
    w_threshold: float = 0.25,
    max_iter: int = 12,
    h_tol: float = 1e-6,
    rho_max: float = 1e10,
    inner_steps: int = 200,
    lr: float = 0.02,
) -> nx.DiGraph:
    """
    PyTorch Augmented-Lagrangian implementation of NOTEARS (Zheng et al., 2018).
    Learns a sparse weighted DAG adjacency matrix W minimizing:
        0.5/n * ||X - X W||_F^2 + lambda1 * ||W||_1
    subject to h(W) = tr(exp(W o W)) - d = 0.

    Returns a DiGraph with integer node indices 0..d-1 where edge (i -> j)
    means column i causes column j.
    """
    if X.ndim != 2 or X.shape[1] < 2:
        raise ValueError("Input matrix X must be 2D with at least 2 columns.")

    n, d = X.shape
    X_torch = torch.from_numpy(X.astype(np.float32))

    W = torch.zeros((d, d), dtype=torch.float32, requires_grad=True)
    diag_mask = 1.0 - torch.eye(d, dtype=torch.float32)

    rho = 1.0
    alpha = 0.0
    h_prev = float("inf")

    for _ in range(max_iter):
        optimizer = torch.optim.Adam([W], lr=lr)
        for _ in range(inner_steps):
            optimizer.zero_grad()
            W_masked = W * diag_mask
            residual = X_torch - X_torch @ W_masked
            mse = 0.5 / n * torch.sum(residual * residual)
            l1 = lambda1 * torch.sum(torch.abs(W_masked))
            h_val = _notears_h(W_masked)
            loss = mse + l1 + 0.5 * rho * (h_val * h_val) + alpha * h_val
            loss.backward()
            optimizer.step()

        with torch.no_grad():
            W_masked = W * diag_mask
            h_curr = float(_notears_h(W_masked).item())

        if h_curr <= h_tol or rho >= rho_max:
            break

        if h_curr > 0.25 * h_prev:
            rho *= 10.0
        else:
            alpha += rho * h_curr
            h_prev = h_curr

    with torch.no_grad():
        W_np = (W * diag_mask).cpu().numpy()

    # Keep only meaningful edges above threshold
    W_np[np.abs(W_np) < w_threshold] = 0.0

    G = nx.DiGraph()
    G.add_nodes_from(range(d))
    # Collect edges sorted by weight magnitude (strongest first) so cycle pruning drops weakest
    edges = []
    for i in range(d):
        for j in range(d):
            if i != j and W_np[i, j] != 0.0:
                edges.append((i, j, float(W_np[i, j])))

    edges.sort(key=lambda item: abs(item[2]), reverse=True)
    for i, j, weight in edges:
        G.add_edge(i, j, weight=round(weight, 4))
        if not nx.is_directed_acyclic_graph(G):
            G.remove_edge(i, j)

    return G
