# TicketRouter — AI-Powered Customer Support Ticket Classification & Routing

TicketRouter is an end-to-end **FDE + MLOps** application that classifies customer support tickets into six support queues, routes low-confidence predictions (`confidence < 0.60`) to **Manual Review**, stores records in SQLite, serves predictions via **FastAPI**, presents a responsive **React** dashboard, versions data/models with **DVC**, tracks experiments with **MLflow**, validates builds with **GitHub Actions + Docker**, and monitors data/prediction drift with **Evidently**.

- **GitHub repository:** `https://github.com/omadithyabandi-blip/TicketRouter`
- **Reference implementation:** `https://github.com/scott2srikanth1/ticketrouter`

---

## Key Features

- **Six-queue text classifier:** `Technical Support`, `Product Support`, `Customer Service`, `IT Support`, `Billing and Payments`, `Returns and Exchanges`.
- **Confidence-based routing:** Tickets with `confidence < 0.60` are automatically assigned to **Manual Review** (`needs_review = true`).
- **FastAPI backend (`app/`):** Health check, prediction preview (`/api/predict`), ticket creation/listing/retrieval/updating (`/api/tickets`), summary and queue analytics (`/api/reports/summary`, `/api/reports/queues`), and safe startup when `models/` is absent.
- **React + Vite dashboard (`frontend/`):** Responsive sidebar layout with **Dashboard**, **Create Ticket**, **All Tickets**, **Ticket Details**, and **Analytics** pages wired via `VITE_API_BASE_URL`.
- **Automated testing (`tests/`):** Unit tests for text features/model math, API integration tests (isolated temporary SQLite DB + mocked predictor), and privacy-safe monitoring helper tests.
- **CI/CD & Containerization:** GitHub Actions (`.github/workflows/ci.yml`) runs Python 3.11 syntax, Ruff, pytest, import check, Node 22 frontend lint/build, and Docker image build + `/health` smoke test.
- **Drift monitoring:** Evidently `0.7.23` workflow (`.github/workflows/monitor.yml`) compares privacy-safe features (`text_length`, `word_count`, `queue`) against `reference_monitoring.csv` daily and uploads JSON + HTML reports.

---

## Recorded ML Results (Google Colab + Google Drive)

Dataset: `Tobi-Bueck/customer-support-tickets` (English, 6 selected queues, cleaned & deduplicated, stratified 80/20 split, `seed=42`).

- **Raw records:** `61,765`
- **Prepared records:** `17,026` train / `4,257` test (`21,283` total)

| Model | Test Accuracy | Test Macro-F1 | Train Time |
|---|---:|---:|---:|
| TF-IDF (1–2 grams) + Logistic Regression (baseline) | `0.55861` | `0.49572` | `26.69 s` |
| PyTorch `EmbeddingBag` (FastText-style, `dim=50`, epoch 10) | `0.55250` | **`0.53312`** | `166.42 s` |

- **Best validation macro-F1:** `0.52717` (epoch `10`)
- **MLflow run ID:** `9254c3c293e84c74bc7dfca3d091f895` (`sqlite:////content/drive/MyDrive/ticketrouter-mlflow/mlflow.db`, experiment `ticket-router`)
- **DVC remote (Colab Drive):** `/content/drive/MyDrive/ticketrouter-dvc` (`8 files pushed`)
- **Drive backup bundle:** `MyDrive/ticketrouter-backup/` (`ticketrouter-model-v1.zip`, `dvc.lock`, `metrics/`)

> **Honest sanity-inference finding:** On 3 short out-of-distribution test prompts in Colab, the billing/refund prompt predicted `Billing and Payments` (`0.999`), while the login prompt (`0.991`) and HTTP 500 prompt (`0.692`) were misclassified. Uncalibrated softmax scores + ~0.53 macro-F1 are why human review (`Manual Review`), override controls (`PATCH /api/tickets/{id}`), and drift monitoring are essential.

---

## Project Structure

```text
TicketRouter/
├── app/                     # FastAPI backend (main.py, database.py, predictor.py)
├── src/                     # ML pipeline & monitoring (prepare, baseline, features, model, train, tracking, monitor)
├── frontend/                # React + Vite dashboard (5 pages, Axios API client, Recharts)
├── tests/                   # pytest unit, API, and monitoring tests (24 tests)
├── docs/                    # DEPLOYMENT.md and MONITORING.md
├── .github/workflows/       # ci.yml and monitor.yml
├── .dvc/                    # DVC config (Colab Google Drive remote, no secrets)
├── Dockerfile               # Production Python 3.11 serving container (non-root, PORT-aware)
├── .dockerignore            # Keeps build context minimal and secret-free
├── render.yaml              # Render Blueprint (Docker backend + static frontend)
├── dvc.yaml                 # Reproducible prepare -> baseline / train pipeline
├── params.yaml              # Experiment hyperparameters
├── pyproject.toml           # pytest and Ruff configuration
├── reference_monitoring.csv # 17,026 privacy-safe training baseline rows
├── requirements.txt         # Full Colab ML/MLOps dependencies
├── requirements-serve.txt   # Minimal FastAPI serving dependencies
├── requirements-monitor.txt # Pinned Evidently 0.7.23 monitoring dependencies
└── TicketRouter_MLOps.ipynb # Google Colab setup notebook
```

---

## Quick Start (Local Development)

### 1. Optional: Enable Live AI Predictions
Download `ticketrouter-model-v1.zip` from Google Drive (`MyDrive/ticketrouter-backup/`) and extract `config.json`, `model.pt`, and `featurizer.json` into `./models/`.

*(Without `models/`, the API still starts cleanly with `model_loaded: false` and returns `503` on prediction routes.)*

### 2. Run the FastAPI Backend
```powershell
pip install -r requirements-serve.txt
pip install torch --index-url https://download.pytorch.org/whl/cpu
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
- Health check: `http://127.0.0.1:8000/health`
- Interactive Swagger docs: `http://127.0.0.1:8000/docs`

### 3. Run the React Frontend
```powershell
cd frontend
npm ci
# Copy .env.example to .env.local if needed:
# VITE_API_BASE_URL=http://127.0.0.1:8000
npm run dev
```
Open `http://127.0.0.1:5173`.

---

## Testing & Quality Checks

```powershell
python -m compileall -q app src tests
python -m ruff check app src tests
python -m pytest -v
npm --prefix frontend run lint
npm --prefix frontend run build
```

Docker build & local health check:
```powershell
docker build -t ticketrouter:local-check .
docker run --rm -p 8000:8000 -e PORT=8000 ticketrouter:local-check
```

---

## Deployment & Monitoring

- **Deployment guide (Render + Static Site):** [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [render.yaml](render.yaml)
- **Drift monitoring guide (Evidently):** [docs/MONITORING.md](docs/MONITORING.md) and [.github/workflows/monitor.yml](.github/workflows/monitor.yml)

**Important production caveats:**
1. **Database persistence:** The demo API uses SQLite on an ephemeral filesystem. Migrate to managed **PostgreSQL** before treating hosted deployments as production-ready.
2. **Drift interpretation:** Data or prediction drift is a **distribution-shift signal**, not proof that accuracy dropped. True accuracy/macro-F1 require verified ground-truth labels.

---

## Security & What Not to Commit

Never commit `.env`, `.env.local`, API keys, access tokens, `*.db` SQLite files, `models/`, `data/prepared/`, `reports/`, `TicketRouter_Project_Setup.zip`, or the local PDF lab manual.
