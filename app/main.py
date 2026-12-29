import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.database import get_connection, init_db
from app.predictor import TicketPredictor

logger = logging.getLogger(__name__)

CONFIDENCE_THRESHOLD = 0.60
ALLOWED_PRIORITIES = ["Low", "Medium", "High", "Urgent"]
ALLOWED_STATUSES = ["Open", "In Progress", "Pending", "Resolved", "Closed"]


def _models_available() -> bool:
    model_dir = Path(os.getenv("TICKETROUTER_MODEL_DIR", Path(__file__).resolve().parents[1] / "models"))
    return all((model_dir / name).exists() for name in ("config.json", "model.pt", "featurizer.json"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    model_dir = os.getenv("TICKETROUTER_MODEL_DIR")
    if _models_available():
        app.state.predictor = TicketPredictor(model_dir=model_dir)
    else:
        logger.warning("Model artifacts not found under models/; starting without a loaded predictor.")
        app.state.predictor = None
    yield


app = FastAPI(
    title="TicketRouter API",
    description="AI-powered customer support ticket classification and routing",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv(
            "TICKETROUTER_CORS_ORIGINS",
            "http://127.0.0.1:5173,http://localhost:5173",
        ).split(",")
        if origin.strip()
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TicketCreate(BaseModel):
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5)
    customer_name: str = Field(min_length=2, max_length=100)
    customer_email: str = Field(min_length=5, max_length=200)
    priority: str = "Medium"


class PredictRequest(BaseModel):
    subject: str = Field(min_length=3, max_length=200)
    description: str = Field(min_length=5)


class TicketUpdate(BaseModel):
    status: str | None = None
    priority: str | None = None
    assigned_queue: str | None = None
    assigned_agent: str | None = None


def _get_predictor():
    predictor = getattr(app.state, "predictor", None)
    if predictor is None:
        raise HTTPException(
            status_code=503,
            detail="Model artifacts are not loaded.",
        )
    return predictor


def _route_prediction(prediction: dict) -> tuple[bool, str]:
    needs_review = prediction["confidence"] < CONFIDENCE_THRESHOLD
    assigned_queue = "Manual Review" if needs_review else prediction["predicted_queue"]
    return needs_review, assigned_queue


def _serialize_ticket(row) -> dict:
    item = dict(row)
    item["top_predictions"] = json.loads(item["top_predictions"] or "[]")
    item["needs_review"] = bool(item["needs_review"])
    return item


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "TicketRouter",
        "model_loaded": getattr(app.state, "predictor", None) is not None,
    }


@app.post("/api/predict")
def predict_ticket(payload: PredictRequest):
    predictor = _get_predictor()
    prediction = predictor.predict(f"{payload.subject} {payload.description}")
    needs_review, assigned_queue = _route_prediction(prediction)

    return {
        "predicted_queue": prediction["predicted_queue"],
        "confidence": prediction["confidence"],
        "top_predictions": prediction["top_predictions"],
        "assigned_queue": assigned_queue,
        "needs_review": needs_review,
        "model_version": prediction["model_version"],
        "inference_latency_ms": prediction["inference_latency_ms"],
    }


@app.post("/api/tickets", status_code=201)
def create_ticket(ticket: TicketCreate):
    if ticket.priority not in ALLOWED_PRIORITIES:
        raise HTTPException(status_code=400, detail="Invalid priority")

    predictor = _get_predictor()
    prediction = predictor.predict(f"{ticket.subject} {ticket.description}")
    needs_review, assigned_queue = _route_prediction(prediction)

    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO tickets (
                subject, description, customer_name,
                customer_email, priority, predicted_queue,
                confidence, top_predictions, assigned_queue,
                needs_review, model_version, inference_latency_ms
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ticket.subject,
                ticket.description,
                ticket.customer_name,
                ticket.customer_email,
                ticket.priority,
                prediction["predicted_queue"],
                prediction["confidence"],
                json.dumps(prediction["top_predictions"]),
                assigned_queue,
                int(needs_review),
                prediction["model_version"],
                prediction["inference_latency_ms"],
            ),
        )

        ticket_id = cursor.lastrowid
        ticket_number = f"TKT-{ticket_id:06d}"

        connection.execute(
            "UPDATE tickets SET ticket_number = ? WHERE id = ?",
            (ticket_number, ticket_id),
        )

        row = connection.execute(
            "SELECT * FROM tickets WHERE id = ?",
            (ticket_id,),
        ).fetchone()

    return _serialize_ticket(row)


@app.get("/api/tickets")
def list_tickets(
    status: str | None = None,
    queue: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
):
    query = "SELECT * FROM tickets WHERE 1=1"
    params = []

    if status:
        query += " AND status = ?"
        params.append(status)

    if queue:
        query += " AND assigned_queue = ?"
        params.append(queue)

    query += " ORDER BY id DESC LIMIT ?"
    params.append(limit)

    with get_connection() as connection:
        rows = connection.execute(query, params).fetchall()

    results = [_serialize_ticket(row) for row in rows]
    return {"count": len(results), "tickets": results}


@app.get("/api/tickets/{ticket_id}")
def get_ticket(ticket_id: int):
    with get_connection() as connection:
        row = connection.execute(
            "SELECT * FROM tickets WHERE id = ?",
            (ticket_id,),
        ).fetchone()

    if not row:
        raise HTTPException(status_code=404, detail="Ticket not found")

    return _serialize_ticket(row)


@app.patch("/api/tickets/{ticket_id}")
def update_ticket(ticket_id: int, update: TicketUpdate):
    changes = update.model_dump(exclude_unset=True)

    if not changes:
        raise HTTPException(status_code=400, detail="No updates provided")

    if "status" in changes and changes["status"] not in ALLOWED_STATUSES:
        raise HTTPException(status_code=400, detail="Invalid status")

    if "priority" in changes and changes["priority"] not in ALLOWED_PRIORITIES:
        raise HTTPException(status_code=400, detail="Invalid priority")

    with get_connection() as connection:
        existing = connection.execute(
            "SELECT * FROM tickets WHERE id = ?",
            (ticket_id,),
        ).fetchone()

        if not existing:
            raise HTTPException(status_code=404, detail="Ticket not found")

        fields = []
        values = []

        for field, value in changes.items():
            fields.append(f"{field} = ?")
            values.append(value)

        fields.append("updated_at = CURRENT_TIMESTAMP")

        if changes.get("assigned_queue"):
            fields.append("needs_review = 0")

        if changes.get("status") in ["Resolved", "Closed"]:
            fields.append("resolved_at = CURRENT_TIMESTAMP")
        elif changes.get("status"):
            fields.append("resolved_at = NULL")

        values.append(ticket_id)

        connection.execute(
            f"UPDATE tickets SET {', '.join(fields)} WHERE id = ?",
            values,
        )

        updated = connection.execute(
            "SELECT * FROM tickets WHERE id = ?",
            (ticket_id,),
        ).fetchone()

    return _serialize_ticket(updated)


@app.get("/api/reports/summary")
def report_summary():
    with get_connection() as connection:
        totals = connection.execute("""
            SELECT
                COUNT(*) AS total_tickets,
                COALESCE(SUM(CASE WHEN status = 'Open' THEN 1 ELSE 0 END), 0) AS open_tickets,
                COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS in_progress,
                COALESCE(SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END), 0) AS pending,
                COALESCE(SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END), 0) AS resolved,
                COALESCE(SUM(CASE WHEN status = 'Closed' THEN 1 ELSE 0 END), 0) AS closed,
                COALESCE(SUM(CASE WHEN needs_review = 1 THEN 1 ELSE 0 END), 0) AS needs_review
            FROM tickets
        """).fetchone()

        resolution = connection.execute("""
            SELECT AVG(
                (julianday(resolved_at) - julianday(created_at)) * 24
            ) AS average_resolution_hours
            FROM tickets
            WHERE resolved_at IS NOT NULL
        """).fetchone()

        daily = connection.execute("""
            SELECT
                DATE(created_at) AS date,
                COUNT(*) AS ticket_count
            FROM tickets
            WHERE created_at >= DATE('now', '-6 days')
            GROUP BY DATE(created_at)
            ORDER BY date
        """).fetchall()

    return {
        "summary": dict(totals),
        "average_resolution_hours": (
            round(resolution["average_resolution_hours"], 2)
            if resolution["average_resolution_hours"] is not None
            else None
        ),
        "daily_volume": [dict(row) for row in daily],
    }


@app.get("/api/reports/queues")
def report_queues():
    with get_connection() as connection:
        rows = connection.execute("""
            SELECT
                COALESCE(assigned_queue, 'Unassigned') AS queue,
                COUNT(*) AS total_tickets,
                COALESCE(SUM(CASE WHEN status = 'Open' THEN 1 ELSE 0 END), 0) AS open_tickets,
                COALESCE(SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END), 0) AS in_progress,
                COALESCE(SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END), 0) AS resolved,
                AVG(confidence) AS average_ai_confidence
            FROM tickets
            GROUP BY assigned_queue
            ORDER BY total_tickets DESC
        """).fetchall()

    results = []
    for row in rows:
        item = dict(row)
        if item["average_ai_confidence"] is not None:
            item["average_ai_confidence"] = round(item["average_ai_confidence"], 4)
        results.append(item)

    return {
        "queue_count": len(results),
        "queues": results,
    }
