# RCIE v2.0 — System Design & Causal Math Reference

## 1. Core Formulation

A **Structural Causal Model (SCM)** is defined by a directed acyclic graph (DAG) $G = (V, E)$, structural equations, and exogenous noise terms:

$$X_i = f_i(\mathrm{PA}_i) + U_i, \quad U_i \sim \mathcal{N}(0, \sigma_i^2)$$

All continuous variables are standardized during fitting (`z = (x - μ) / σ`) for stable neural optimization and mapped back to original units for API responses.

### Calibration Fix (v1 → v2)
In v1, interventional simulations sampled $U_i \sim \mathcal{N}(0, 1)$ in normalized space, inflating uncertainty even when $R^2 > 0.9$.  
In v2, `CausalSCM.fit()` measures the **empirical residual standard deviation** on each child node:

$$\hat{\sigma}_i = \max\left(\mathrm{std}(y_i - \hat{f}_i(\mathrm{PA}_i)),\, 0.02\right)$$

During `run_do_query()`, exogenous noise is drawn from $\mathcal{N}(0, \hat{\sigma}_i^2)$, yielding calibrated 5th–95th percentile intervals.

## 2. Causal Discovery Layer

Implemented in `src/causal_discovery/discovery.py` and `src/causal_discovery/algorithms.py`:

- **Preprocessing:** Drops non-numeric and zero-variance columns, median-imputes NaNs, requires ≥ 10 rows and ≥ 2 columns, and surfaces all warnings to the client.
- **PC (`causal-learn`):** Constraint-based discovery using Fisher-Z conditional independence tests with `BackgroundKnowledge` constructed from `GraphNode` objects.
- **GES (`causal-learn`):** Score-based Greedy Equivalence Search using BIC score. Edges parsed via exact `causal-learn` convention (`adj[j, i] == 1 && adj[i, j] == -1` ⇒ `i → j`).
- **GRaSP (`causal-learn`):** Permutation-based relaxation for denser structures.
- **NOTEARS (PyTorch):** Augmented-Lagrangian optimization minimizing:

$$\min_W \; \frac{1}{2n}\|X - XW\|_F^2 + \lambda_1\|W\|_1 + \frac{\rho}{2}h(W)^2 + \alpha h(W)$$

where $h(W) = \mathrm{tr}(e^{W \odot W}) - d$ enforces acyclicity. Weak edges below `w_threshold` are pruned, and any residual cycle is broken by dropping the weakest edge first.

## 3. Interventional, ATE & Counterfactual Engines

- **Monte Carlo Interventions (`POST /simulate`):** Sets intervened nodes to exact values (cutting incoming parent edges) and propagates downstream in topological order with empirical noise $\hat{\sigma}_i$.
- **Paired ATE (`POST /ate`):** Uses **Common Random Numbers (CRN)** — identical RNG seeds for control and treatment draws — to reduce variance on the difference distribution `Y(do(T)) - Y(do(C))`.
- **Goal Seeker (`POST /optimize`):** Checks `nx.has_path(G, control, target)` and evaluates a 35-point grid across the observational support `[min, max]` of `control`, returning both the best lever setting and the full response curve with 90% CI band.
- **Counterfactuals (`POST /counterfactual`):** Implements Pearl's 3 steps:
  1. **Abduction:** $\hat{u}_i = z_i - \hat{f}_i(\mathrm{PA}_i)$ (unobserved variables default to $\hat{u}_i = 0$).
  2. **Action:** Override $z_k \leftarrow (x_k^{\text{do}} - \mu_k)/\sigma_k$.
  3. **Prediction:** Recompute topological descendants keeping $\hat{u}_i$ fixed.

## 4. Online Adaptation (`POST /stream/update`)

Incoming micro-batches apply one Adam step per fitted node equation using the original training scaler (`μ, σ`), while updating $\hat{\sigma}_i$ with an exponential moving average (`0.85 * prev + 0.15 * batch_residual_std`).

## 5. Security & Data Hygiene

- Dataset reads are strictly confined to `data/raw/` via resolved path checks.
- Uploads enforce `.csv` extension, sanitized filenames with random suffixes, a 15 MB size limit, and minimum schema checks.
- History persistence uses SQLAlchemy (SQLite by default, PostgreSQL via `DATABASE_URL`).
- MLflow tracking is opt-in via `ENABLE_MLFLOW=true`.
