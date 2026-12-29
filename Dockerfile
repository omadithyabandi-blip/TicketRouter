# syntax=docker/dockerfile:1
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

# Optional fallback release URL used only when models/ is absent from the build context
ARG MODEL_RELEASE_URL=https://github.com/omadithyabandi-blip/TicketRouter/releases/download/model-v1.0.0/ticketrouter-model-v1.zip

# Install lightweight FastAPI serving dependencies
COPY requirements-serve.txt .
RUN pip install --no-cache-dir -r requirements-serve.txt

# Install CPU-only PyTorch to keep the container image smaller
RUN pip install --no-cache-dir \
    torch --index-url https://download.pytorch.org/whl/cpu

# Copy backend API and inference-only ML modules
COPY app/ ./app/
COPY src/__init__.py src/features.py src/model.py ./src/

# Copy the 3 serving model artifacts from the build context when present;
# otherwise download and extract them from the versioned GitHub Release (e.g. Render Git deploys).
RUN --mount=type=bind,source=.,target=/ctx \
    mkdir -p /app/models \
    && for f in config.json model.pt featurizer.json; do \
        if [ -f "/ctx/models/$f" ]; then cp "/ctx/models/$f" "/app/models/$f"; fi; \
    done \
    && if [ ! -f /app/models/config.json ] || [ ! -f /app/models/model.pt ] || [ ! -f /app/models/featurizer.json ]; then \
        MODEL_RELEASE_URL="${MODEL_RELEASE_URL}" python -c "import os, urllib.request, zipfile; zpath = '/tmp/ticketrouter-model.zip'; urllib.request.urlretrieve(os.environ['MODEL_RELEASE_URL'], zpath); zf = zipfile.ZipFile(zpath); [zf.extract(name, '/app/models') for name in ('config.json', 'model.pt', 'featurizer.json')]; zf.close(); os.remove(zpath)" \
        && test -f /app/models/config.json \
        && test -f /app/models/model.pt \
        && test -f /app/models/featurizer.json; \
    fi

# Run as a non-root user for production safety
RUN useradd --create-home --shell /usr/sbin/nologin appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import os, urllib.request; port = os.getenv('PORT', '8000'); urllib.request.urlopen(f'http://127.0.0.1:{port}/health', timeout=3)" || exit 1

# Deployment platforms (such as Render) inject PORT at runtime
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
