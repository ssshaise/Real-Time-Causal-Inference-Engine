FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    ENABLE_MLFLOW=false \
    MLFLOW_TRACKING_URI="file:///tmp/mlruns"

WORKDIR /app

# Create non-root user required by Hugging Face Spaces
RUN useradd -m -u 1000 user

# Install CPU-only PyTorch first (avoids ~2.2 GB of unused CUDA wheels)
RUN pip install --upgrade pip && \
    pip install --index-url https://download.pytorch.org/whl/cpu torch==2.9.1

# Install lean runtime dependencies
COPY requirements-hf.txt .
RUN pip install -r requirements-hf.txt

# Copy only backend source and built-in raw CSV datasets
COPY src/api ./src/api
COPY src/causal_discovery ./src/causal_discovery
COPY src/counterfactuals ./src/counterfactuals
COPY src/ingestion ./src/ingestion
COPY src/llm ./src/llm
COPY src/scm ./src/scm
COPY src/simulator ./src/simulator
COPY src/utils ./src/utils
COPY data/raw ./data/raw

RUN mkdir -p /app/data/models /app/data/temp && \
    chown -R user:user /app

USER user
ENV HOME=/home/user \
    PATH=/home/user/.local/bin:$PATH \
    PORT=7860

EXPOSE 7860

CMD ["uvicorn", "src.api.main:app", "--host", "0.0.0.0", "--port", "7860"]
