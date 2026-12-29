import json
import os
from datetime import datetime, timezone
from pathlib import Path

API_URL = os.getenv(
    "TICKETROUTER_API_URL",
    "https://ticketrouter-api.onrender.com/api/tickets",
)
REFERENCE_PATH = os.getenv("TICKETROUTER_REFERENCE_PATH", "reference_monitoring.csv")
REPORT_DIR = os.getenv("TICKETROUTER_REPORT_DIR", "reports")
MIN_MONITORING_SAMPLES = int(os.getenv("MIN_MONITORING_SAMPLES", "10"))

P_VALUE_METHOD_HINTS = ("ks", "chisquare", "chi2", "z", "anderson", "cramer", "fisher", "mannwhitney", "ttest")
INTERPRETATION_NOTE = (
    "Drift is a distribution-shift signal, not proof that model accuracy has decreased. "
    "True accuracy, precision, recall, and macro-F1 require verified ground-truth labels "
    "or human corrections."
)


def extract_privacy_safe_features(tickets: list[dict]) -> list[dict]:
    """Convert ticket records into privacy-safe numeric and queue features only.

    Drops raw subject, description, customer names, and email addresses so PII and
    message contents are never written to monitoring reports.
    """
    records = []
    for ticket in tickets:
        if not isinstance(ticket, dict):
            continue

        if "text_length" in ticket and "word_count" in ticket:
            try:
                text_length = float(ticket["text_length"])
                word_count = float(ticket["word_count"])
            except (TypeError, ValueError):
                continue
        else:
            subject = str(ticket.get("subject") or "").strip()
            description = str(ticket.get("description") or "").strip()
            combined = f"{subject} {description}".strip()
            text_length = float(len(combined))
            word_count = float(len(combined.split()))

        raw_queue = ticket.get("predicted_queue") or ticket.get("queue") or "Unknown"
        queue = str(raw_queue).strip() or "Unknown"

        records.append({
            "text_length": text_length,
            "word_count": word_count,
            "queue": queue,
        })

    return records


def is_drift_detected(method: str, score: float, threshold: float) -> bool:
    """Determine drift direction correctly for p-value vs. distance metrics."""
    normalized = str(method or "").lower()
    if any(hint in normalized for hint in P_VALUE_METHOD_HINTS):
        return bool(score < threshold)
    return bool(score >= threshold)


def fetch_production_tickets(api_url: str = API_URL, timeout: int = 60) -> list[dict]:
    import requests

    response = requests.get(api_url, timeout=timeout)
    response.raise_for_status()
    payload = response.json()
    tickets = payload.get("tickets", []) if isinstance(payload, dict) else []
    if not isinstance(tickets, list):
        return []
    return tickets


def _write_json_report(output: dict, report_dir: Path, timestamp: str) -> Path:
    report_dir.mkdir(parents=True, exist_ok=True)
    json_path = report_dir / f"monitoring_status_{timestamp}.json"
    with open(json_path, "w", encoding="utf-8") as file:
        json.dump(output, file, indent=2)
    return json_path


def run_monitoring(
    api_url: str | None = None,
    reference_path: str = REFERENCE_PATH,
    report_dir: str = REPORT_DIR,
    min_samples: int = MIN_MONITORING_SAMPLES,
) -> dict:
    # Imported lazily so pure-Python feature/helper unit tests work without Evidently installed.
    import pandas as pd
    from evidently import Report
    from evidently.presets import DataDriftPreset

    api_url = api_url or API_URL
    report_path = Path(report_dir)
    report_path.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    timestamp = now.strftime("%Y%m%d_%H%M%S")

    reference = pd.read_csv(reference_path)
    required_columns = {"text_length", "word_count", "queue"}
    missing = required_columns - set(reference.columns)
    if missing:
        raise ValueError(f"Reference dataset missing columns: {sorted(missing)}")

    reference = reference[["text_length", "word_count", "queue"]].dropna().copy()
    reference["text_length"] = reference["text_length"].astype("float64")
    reference["word_count"] = reference["word_count"].astype("float64")
    reference["queue"] = reference["queue"].astype(str)

    current_csv = os.getenv("TICKETROUTER_CURRENT_CSV")
    if current_csv:
        current_df_raw = pd.read_csv(current_csv)
        raw_tickets = current_df_raw.to_dict(orient="records")
    else:
        raw_tickets = fetch_production_tickets(api_url=api_url)

    feature_rows = extract_privacy_safe_features(raw_tickets)
    current = pd.DataFrame(feature_rows, columns=["text_length", "word_count", "queue"])

    if len(current) == 0:
        output = {
            "timestamp": now.isoformat(),
            "status": "NO_DATA",
            "reference_records": len(reference),
            "current_records": 0,
            "total_columns": 0,
            "drifted_columns": 0,
            "drift_share": 0.0,
            "features": [],
            "interpretation_note": INTERPRETATION_NOTE,
        }
        json_path = _write_json_report(output, report_path, timestamp)
        print(json.dumps(output, indent=2))
        print(f"\nJSON report: {json_path}")
        return output

    current["text_length"] = current["text_length"].astype("float64")
    current["word_count"] = current["word_count"].astype("float64")
    current["queue"] = current["queue"].astype(str)

    if len(current) < min_samples:
        output = {
            "timestamp": now.isoformat(),
            "status": "INSUFFICIENT_DATA",
            "reference_records": len(reference),
            "current_records": len(current),
            "min_required_records": min_samples,
            "total_columns": 0,
            "drifted_columns": 0,
            "drift_share": 0.0,
            "features": [],
            "interpretation_note": (
                f"Only {len(current)} ticket(s) available (minimum {min_samples} required for drift comparison). "
                + INTERPRETATION_NOTE
            ),
        }
        json_path = _write_json_report(output, report_path, timestamp)
        print(json.dumps(output, indent=2))
        print(f"\nJSON report: {json_path}")
        return output

    report = Report([DataDriftPreset()])
    snapshot = report.run(current_data=current, reference_data=reference)
    report_data = snapshot.dict()

    dataset_metric = next(
        m for m in report_data["metrics"]
        if m["metric_name"].startswith("DriftedColumnsCount")
    )
    drifted_count = int(dataset_metric["value"]["count"])
    drift_share = float(dataset_metric["value"]["share"])

    features = []
    for metric in report_data["metrics"]:
        if metric["metric_name"].startswith("ValueDrift"):
            score = float(metric["value"])
            threshold = float(metric["config"]["threshold"])
            method = str(metric["config"].get("method", ""))

            features.append({
                "feature": metric["config"]["column"],
                "method": method,
                "threshold": threshold,
                "drift_score": score,
                "drift_detected": is_drift_detected(method, score, threshold),
            })

    status = "DRIFT DETECTED" if drift_share >= 0.5 else "NORMAL"
    output = {
        "timestamp": now.isoformat(),
        "status": status,
        "reference_records": len(reference),
        "current_records": len(current),
        "total_columns": len(features),
        "drifted_columns": drifted_count,
        "drift_share": drift_share,
        "features": features,
        "interpretation_note": INTERPRETATION_NOTE,
    }

    json_path = _write_json_report(output, report_path, timestamp)
    html_path = report_path / f"drift_report_{timestamp}.html"
    snapshot.save_html(str(html_path))

    print(json.dumps(output, indent=2))
    print(f"\nHTML report: {html_path}")
    print(f"JSON report: {json_path}")
    return output


if __name__ == "__main__":
    run_monitoring()
