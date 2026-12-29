import pytest
from fastapi.testclient import TestClient

from app.main import app


class MockPredictor:
    def __init__(self, predicted_queue="Technical Support", confidence=0.92):
        self.predicted_queue = predicted_queue
        self.confidence = confidence

    def predict(self, text):
        second_conf = round(max(0.0, 1.0 - self.confidence), 4)
        return {
            "predicted_queue": self.predicted_queue,
            "confidence": self.confidence,
            "top_predictions": [
                {"queue": self.predicted_queue, "confidence": self.confidence},
                {"queue": "IT Support", "confidence": second_conf},
            ],
            "model_version": "test-model-v1",
            "inference_latency_ms": 5.0,
        }


@pytest.fixture
def client(tmp_path, monkeypatch):
    # Use an isolated temporary SQLite database and an empty model directory.
    db_path = tmp_path / "test_ticketrouter.db"
    monkeypatch.setenv("TICKETROUTER_DB", str(db_path))
    monkeypatch.setenv("TICKETROUTER_MODEL_DIR", str(tmp_path / "no_models"))

    with TestClient(app) as test_client:
        # Override predictor after FastAPI lifespan startup so tests stay deterministic.
        app.state.predictor = MockPredictor()
        yield test_client


def test_health_endpoint(client):
    response = client.get("/health")

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "TicketRouter"
    assert data["model_loaded"] is True


def test_predict_endpoint_without_creating_ticket(client):
    payload = {
        "subject": "Unable to access account",
        "description": "I cannot sign in to the portal after resetting password.",
    }

    response = client.post("/api/predict", json=payload)

    assert response.status_code == 200
    data = response.json()
    assert data["predicted_queue"] == "Technical Support"
    assert data["assigned_queue"] == "Technical Support"
    assert data["needs_review"] is False
    assert data["model_version"] == "test-model-v1"

    # Confirm prediction preview did not persist a ticket.
    assert client.get("/api/tickets").json()["count"] == 0


def test_create_ticket_high_confidence(client):
    payload = {
        "subject": "Unable to access account",
        "description": "I cannot log in to my account.",
        "customer_name": "Test User",
        "customer_email": "test@example.com",
        "priority": "High",
    }

    response = client.post("/api/tickets", json=payload)

    assert response.status_code == 201
    data = response.json()
    assert data["ticket_number"].startswith("TKT-")
    assert data["predicted_queue"] == "Technical Support"
    assert data["assigned_queue"] == "Technical Support"
    assert data["needs_review"] is False
    assert data["model_version"] == "test-model-v1"


def test_create_ticket_low_confidence_manual_review(client):
    app.state.predictor = MockPredictor(predicted_queue="IT Support", confidence=0.45)

    payload = {
        "subject": "General question",
        "description": "I need help figuring out which team handles this request.",
        "customer_name": "Test User",
        "customer_email": "test@example.com",
        "priority": "Medium",
    }

    response = client.post("/api/tickets", json=payload)

    assert response.status_code == 201
    data = response.json()
    assert data["predicted_queue"] == "IT Support"
    assert data["confidence"] == 0.45
    assert data["assigned_queue"] == "Manual Review"
    assert data["needs_review"] is True


def test_get_ticket(client):
    payload = {
        "subject": "Payment failure",
        "description": "My payment was not processed.",
        "customer_name": "Test User",
        "customer_email": "test@example.com",
    }

    created = client.post("/api/tickets", json=payload)
    ticket_id = created.json()["id"]

    response = client.get(f"/api/tickets/{ticket_id}")

    assert response.status_code == 200
    assert response.json()["id"] == ticket_id


def test_list_tickets_and_filters(client):
    client.post(
        "/api/tickets",
        json={
            "subject": "Network issue",
            "description": "Internet connection is not working.",
            "customer_name": "Alice",
            "customer_email": "alice@example.com",
        },
    )

    app.state.predictor = MockPredictor(predicted_queue="Billing and Payments", confidence=0.50)
    client.post(
        "/api/tickets",
        json={
            "subject": "Unclear request",
            "description": "Not sure where to route this message.",
            "customer_name": "Bob",
            "customer_email": "bob@example.com",
        },
    )

    all_res = client.get("/api/tickets")
    assert all_res.status_code == 200
    assert all_res.json()["count"] == 2

    review_res = client.get("/api/tickets", params={"queue": "Manual Review"})
    assert review_res.status_code == 200
    assert review_res.json()["count"] == 1
    assert review_res.json()["tickets"][0]["needs_review"] is True


def test_update_ticket_status_and_queue_override(client):
    app.state.predictor = MockPredictor(predicted_queue="IT Support", confidence=0.40)
    created = client.post(
        "/api/tickets",
        json={
            "subject": "VPN timeout",
            "description": "VPN disconnects every ten minutes.",
            "customer_name": "Carol",
            "customer_email": "carol@example.com",
        },
    )
    ticket_id = created.json()["id"]

    patch_res = client.patch(
        f"/api/tickets/{ticket_id}",
        json={
            "status": "Resolved",
            "assigned_queue": "IT Support",
            "assigned_agent": "Alex",
        },
    )
    assert patch_res.status_code == 200
    data = patch_res.json()
    assert data["status"] == "Resolved"
    assert data["assigned_queue"] == "IT Support"
    assert data["assigned_agent"] == "Alex"
    assert data["needs_review"] is False
    assert data["resolved_at"] is not None


def test_reports_summary_and_queues(client):
    # Empty database should return zeros rather than nulls.
    empty_summary = client.get("/api/reports/summary")
    assert empty_summary.status_code == 200
    assert empty_summary.json()["summary"]["total_tickets"] == 0
    assert empty_summary.json()["summary"]["open_tickets"] == 0
    assert empty_summary.json()["summary"]["needs_review"] == 0

    client.post(
        "/api/tickets",
        json={
            "subject": "Invoice question",
            "description": "Need a copy of my January invoice.",
            "customer_name": "Dana",
            "customer_email": "dana@example.com",
        },
    )

    summary_res = client.get("/api/reports/summary")
    assert summary_res.status_code == 200
    assert summary_res.json()["summary"]["total_tickets"] == 1
    assert summary_res.json()["summary"]["open_tickets"] == 1

    queues_res = client.get("/api/reports/queues")
    assert queues_res.status_code == 200
    assert queues_res.json()["queue_count"] == 1
    assert queues_res.json()["queues"][0]["queue"] == "Technical Support"
    assert queues_res.json()["queues"][0]["average_ai_confidence"] == 0.92


def test_invalid_priority(client):
    payload = {
        "subject": "Account issue",
        "description": "Unable to access my account.",
        "customer_name": "Test User",
        "customer_email": "test@example.com",
        "priority": "Critical",
    }

    response = client.post("/api/tickets", json=payload)

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid priority"


def test_invalid_short_payload_validation(client):
    response = client.post(
        "/api/tickets",
        json={
            "subject": "Hi",
            "description": "No",
            "customer_name": "T",
            "customer_email": "a@b",
        },
    )

    assert response.status_code == 422


def test_missing_ticket(client):
    response = client.get("/api/tickets/99999")

    assert response.status_code == 404
    assert response.json()["detail"] == "Ticket not found"


def test_model_unavailable_behavior(tmp_path, monkeypatch):
    monkeypatch.setenv("TICKETROUTER_DB", str(tmp_path / "no_model.db"))
    monkeypatch.setenv("TICKETROUTER_MODEL_DIR", str(tmp_path / "does_not_exist"))

    with TestClient(app) as test_client:
        health = test_client.get("/health")
        assert health.status_code == 200
        assert health.json()["model_loaded"] is False

        pred_res = test_client.post(
            "/api/predict",
            json={
                "subject": "Server down",
                "description": "Production API is returning HTTP 500 errors.",
            },
        )
        assert pred_res.status_code == 503
        assert pred_res.json()["detail"] == "Model artifacts are not loaded."

        ticket_res = test_client.post(
            "/api/tickets",
            json={
                "subject": "Server down",
                "description": "Production API is returning HTTP 500 errors.",
                "customer_name": "Ops User",
                "customer_email": "ops@example.com",
            },
        )
        assert ticket_res.status_code == 503
        assert ticket_res.json()["detail"] == "Model artifacts are not loaded."
