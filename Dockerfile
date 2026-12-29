# syntax=docker/dockerfile:1
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

# Install lightweight FastAPI serving dependencies
COPY requirements-serve.txt .
RUN pip install --no-cache-dir -r requirements-serve.txt

# Install CPU-only PyTorch to keep the container image smaller
RUN pip install --no-cache-dir \
    torch --index-url https://download.pytorch.org/whl/cpu

# Copy backend API and inference-only ML modules
COPY app/ ./app/
COPY src/__init__.py src/features.py src/model.py ./src/

# Copy only the 3 serving model artifacts when models/ is present in the build context.
# (models/ is excluded from Git; mount or supply config.json, model.pt, featurizer.json for live inference.)
RUN --mount=type=bind,source=.,target=/ctx \
    mkdir -p /app/models \
    && for f in config.json model.pt featurizer.json; do \
        if [ -f "/ctx/models/$f" ]; then cp "/ctx/models/$f" "/app/models/$f"; fi; \
    done

# Run as a non-root user for production safety
RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; port = os.getenv('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=3)" || exit 1

# Deployment platforms (such as Render) inject PORT at runtime
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
