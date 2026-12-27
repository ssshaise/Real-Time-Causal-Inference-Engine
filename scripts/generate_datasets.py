"""Generate curated modern causal benchmark datasets with known ground-truth DAGs."""
from pathlib import Path
import numpy as np
import pandas as pd


RAW_DIR = Path("data/raw")


def generate_ai_eval_telemetry(n: int = 1200, seed: int = 42) -> pd.DataFrame:
    """
    AI Product Evaluation & Latency telemetry.
    True causal DAG:
      Model_Tier -> Latency_MS, Token_Cost_USD, Eval_Accuracy
      Prompt_Tokens -> Latency_MS, Token_Cost_USD
      Context_Cache_Hit -> Latency_MS, Token_Cost_USD
      Retrieval_TopK -> Prompt_Tokens, Eval_Accuracy
      Eval_Accuracy -> User_Thumbs_Up
      Latency_MS -> User_Thumbs_Up
    """
    rng = np.random.default_rng(seed)

    retrieval_topk = rng.integers(2, 12, size=n).astype(float)
    model_tier = rng.choice([1.0, 2.0, 3.0], size=n, p=[0.45, 0.35, 0.20])
    context_cache_hit = rng.binomial(1, 0.42, size=n).astype(float)

    prompt_tokens = np.clip(
        450 + retrieval_topk * 220 + rng.normal(0, 180, size=n), 250, 4500
    )

    latency_ms = np.clip(
        180
        + model_tier * 340
        + prompt_tokens * 0.22
        - context_cache_hit * 260
        + rng.normal(0, 95, size=n),
        120,
        3500,
    )

    token_cost_usd = np.clip(
        (prompt_tokens / 1000.0)
        * (0.0015 + 0.0045 * model_tier)
        * (1.0 - 0.55 * context_cache_hit)
        + rng.normal(0, 0.0012, size=n),
        0.0005,
        0.2,
    )

    eval_accuracy = np.clip(
        0.46
        + 0.11 * model_tier
        + 0.022 * np.minimum(retrieval_topk, 8)
        - 0.008 * np.maximum(retrieval_topk - 8, 0)
        + rng.normal(0, 0.045, size=n),
        0.2,
        0.99,
    )

    user_thumbs_up = np.clip(
        0.52
        + 0.72 * (eval_accuracy - 0.65)
        - 0.00018 * (latency_ms - 900)
        + rng.normal(0, 0.08, size=n),
        0.0,
        1.0,
    )

    return pd.DataFrame(
        {
            "Retrieval_TopK": retrieval_topk.round(0),
            "Model_Tier": model_tier.round(0),
            "Context_Cache_Hit": context_cache_hit.round(0),
            "Prompt_Tokens": prompt_tokens.round(0),
            "Latency_MS": latency_ms.round(1),
            "Token_Cost_USD": token_cost_usd.round(5),
            "Eval_Accuracy": eval_accuracy.round(3),
            "User_Thumbs_Up": user_thumbs_up.round(3),
        }
    )


def generate_saas_churn(n: int = 1200, seed: int = 7) -> pd.DataFrame:
    """
    B2B SaaS Growth, Pricing & Churn dataset.
    True causal DAG:
      Onboarding_Score -> Product_Usage_Hrs, Net_Promoter_Score
      Support_Response_Hrs -> Net_Promoter_Score, Churn_Risk
      Plan_Price_USD -> Discount_Pct, Monthly_Revenue
      Discount_Pct -> Monthly_Revenue, Churn_Risk
      Product_Usage_Hrs -> Net_Promoter_Score, Churn_Risk
      Net_Promoter_Score -> Churn_Risk
      Churn_Risk -> Monthly_Revenue
    """
    rng = np.random.default_rng(seed)

    onboarding_score = np.clip(rng.normal(68, 16, size=n), 15, 100)
    support_response_hrs = np.clip(rng.gamma(shape=2.2, scale=3.0, size=n), 0.5, 36)
    plan_price_usd = np.clip(rng.choice([49.0, 99.0, 199.0, 349.0], size=n, p=[0.30, 0.35, 0.25, 0.10]) + rng.normal(0, 5, size=n), 29, 399)

    discount_pct = np.clip(
        0.04 + 0.00055 * plan_price_usd + rng.normal(0, 0.04, size=n), 0.0, 0.35
    )

    product_usage_hrs = np.clip(
        4.0 + 0.32 * onboarding_score + rng.normal(0, 4.2, size=n), 1.0, 65.0
    )

    nps = np.clip(
        18.0
        + 0.35 * onboarding_score
        + 0.85 * product_usage_hrs
        - 2.2 * support_response_hrs
        + rng.normal(0, 6.5, size=n),
        -100.0,
        100.0,
    )

    churn_risk = np.clip(
        0.58
        - 0.0065 * nps
        - 0.008 * product_usage_hrs
        + 0.014 * support_response_hrs
        - 0.45 * discount_pct
        + rng.normal(0, 0.06, size=n),
        0.01,
        0.99,
    )

    monthly_revenue = np.clip(
        plan_price_usd * (1.0 - discount_pct) * (1.0 - 0.55 * churn_risk)
        + rng.normal(0, 8.0, size=n),
        5.0,
        450.0,
    )

    return pd.DataFrame(
        {
            "Onboarding_Score": onboarding_score.round(1),
            "Support_Response_Hrs": support_response_hrs.round(2),
            "Plan_Price_USD": plan_price_usd.round(2),
            "Discount_Pct": discount_pct.round(3),
            "Product_Usage_Hrs": product_usage_hrs.round(1),
            "Net_Promoter_Score": nps.round(1),
            "Churn_Risk": churn_risk.round(3),
            "Monthly_Revenue": monthly_revenue.round(2),
        }
    )


def main():
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    ai_df = generate_ai_eval_telemetry()
    ai_path = RAW_DIR / "ai_eval_telemetry.csv"
    ai_df.to_csv(ai_path, index=False)
    print(f"Created {ai_path} with shape {ai_df.shape}")

    saas_df = generate_saas_churn()
    saas_path = RAW_DIR / "saas_churn.csv"
    saas_df.to_csv(saas_path, index=False)
    print(f"Created {saas_path} with shape {saas_df.shape}")


if __name__ == "__main__":
    main()
