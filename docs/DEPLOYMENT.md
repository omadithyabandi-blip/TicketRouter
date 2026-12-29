# TicketRouter Deployment Guide (Render + Static Frontend)

This guide explains how to deploy **TicketRouter** safely without committing secrets or large model files to GitHub.

> **Status note:** This configuration is ready to deploy, but **has not been pushed to GitHub or deployed live yet**. Complete the steps below once you are ready to publish your repository.

---

## Architecture Overview

| Component | Service Type | Key Config |
|---|---|---|
| FastAPI Backend | Render **Web Service** (Docker) | `Dockerfile`, `PORT` (auto-provided by Render), `/health` check |
| React Frontend | Render **Static Site** (or Vercel/Netlify) | Root `frontend/`, build `npm ci && npm run build`, publish `dist/` |
| Model Artifacts | GitHub Release ZIP / GHCR image / Render Disk | `config.json`, `model.pt`, `featurizer.json` (excluded from Git) |
| Database | SQLite (demo only) | **Ephemeral on free hosts** — see persistence warning below |

---

## Step 1 — Push Your Clean Repository to GitHub

Do **not** commit local-only files (`.env`, `.env.local`, `*.db`, `models/`, `TicketRouter_Project_Setup.zip`, or the PDF lab manual). Verify with `git status` before staging.

Once pushed to `main`, GitHub Actions (`.github/workflows/ci.yml`) will automatically run:
1. `backend-ci` (Python 3.11, `compileall`, `ruff check`, `pytest -v`, import check)
2. `frontend-ci` (Node 22, `npm ci`, `npm run lint`, `npm run build`)
3. `docker-build` (builds the Docker image and smoke-tests `/health`)

---

## Step 2 — Provide the Trained Model Artifacts

Your trained model bundle is backed up in Google Drive:
`MyDrive/ticketrouter-backup/ticketrouter-model-v1.zip` (contains `config.json`, `model.pt`, `featurizer.json`).

Because `models/` is ignored by Git, a direct GitHub-to-Render Docker build starts with an empty `/app/models` directory (`model_loaded: false`, prediction routes return `503`). To run live inference in production, choose **one** option:

1. **Option A (Recommended — matches the lab manual): GitHub Release + GHCR image**
   - Upload `ticketrouter-model-v1.zip` to a GitHub Release on your repository (for example, tag `model-v1.0.0`).
   - Add a GHCR publish job in `.github/workflows/ci.yml` that downloads the release asset into `models/` before building and pushing `ghcr.io/<your-github-username>/ticketrouter:latest`.
   - On Render, create a Web Service from **Existing Image** (`ghcr.io/<your-github-username>/ticketrouter:latest`).
2. **Option B: Render Persistent Disk**
   - Attach a persistent disk mounted at `/app/models` (requires a paid Render plan).
   - Place `config.json`, `model.pt`, and `featurizer.json` in `/app/models`.

---

## Step 3 — Deploy the Backend on Render (Docker)

You can use [render.yaml](../render.yaml) (Blueprint) or configure manually:

1. In Render, click **New → Web Service** (or **New → Blueprint**).
2. Connect `https://github.com/omadithyabandi-blip/TicketRouter` (or use your GHCR image).
3. Settings:
   - **Runtime:** Docker
   - **Dockerfile Path:** `./Dockerfile`
   - **Health Check Path:** `/health`
4. Environment variables:
   - `TICKETROUTER_CORS_ORIGINS` = your deployed frontend URL (e.g., `https://ticketrouter-web.onrender.com`, no trailing slash). Comma-separate multiple origins if needed.
   - `TICKETROUTER_MODEL_DIR` = `/app/models`
   - `TICKETROUTER_DB` = `/app/ticketrouter.db`
   - *(Do **not** set `PORT` manually — Render injects `PORT` automatically and the `Dockerfile` uses `${PORT:-8000}`.)*
5. Deploy and verify:
   - `https://<your-backend>.onrender.com/health` → HTTP `200`, `{"status": "healthy", "service": "TicketRouter", "model_loaded": true}` (or `false` if model files were not attached yet).
   - `https://<your-backend>.onrender.com/docs` → Interactive Swagger UI.

---

## Step 4 — Deploy the Frontend (Static Hosting)

1. In Render, click **New → Static Site** (or deploy `frontend/` to Vercel/Netlify).
2. Settings:
   - **Root Directory:** `frontend`
   - **Build Command:** `npm ci && npm run build`
   - **Publish Directory:** `dist`
3. Environment variable:
   - `VITE_API_BASE_URL` = `https://<your-backend>.onrender.com` (no trailing slash).
4. SPA Routing Rewrite Rule (so `/tickets/1`, `/analytics`, etc. work on refresh):
   - Source: `/*` → Destination: `/index.html` → Action: **Rewrite** (already included in `render.yaml`).
5. **Redeploy** the frontend whenever you change `VITE_API_BASE_URL` (Vite bakes `VITE_*` variables into the build).
6. Update `TICKETROUTER_CORS_ORIGINS` on the backend to match the exact frontend URL, then redeploy the backend if needed.

---

## Important Production Warning: SQLite Persistence

The demo API uses **SQLite** (`app/database.py`). On Render's free tier (and most container hosts), the filesystem is **ephemeral**:

- Any tickets created in SQLite **can be wiped** whenever the service restarts, sleeps, or redeploys.
- **Before treating TicketRouter as production-ready:**
  1. Migrate `app/database.py` to a managed persistent database such as **PostgreSQL** (e.g., Render Postgres, Supabase, or Neon) configured via a `DATABASE_URL` secret environment variable, **or**
  2. Attach a persistent disk for SQLite on a single-instance paid plan (still less scalable than PostgreSQL).

## Free-Tier Cold Starts

Render's free Web Service sleeps after inactivity. The first request after sleep (including monitoring probes in Phase 15) can take 30–60 seconds to wake up.
