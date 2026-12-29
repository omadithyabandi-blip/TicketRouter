from src.monitor import extract_privacy_safe_features, is_drift_detected


def test_extract_privacy_safe_features_strips_pii():
    tickets = [
        {
            "subject": "Login issue",
            "description": "Cannot access account using secret@example.com",
            "customer_name": "Jane Doe",
            "customer_email": "secret@example.com",
            "predicted_queue": "IT Support",
        }
    ]

    features = extract_privacy_safe_features(tickets)

    assert len(features) == 1
    row = features[0]
    assert set(row.keys()) == {"text_length", "word_count", "queue"}
    assert row["queue"] == "IT Support"
    assert row["text_length"] == float(len("Login issue Cannot access account using secret@example.com"))
    assert row["word_count"] == 7.0
    assert "secret@example.com" not in str(row)
    assert "Jane Doe" not in str(row)


def test_extract_privacy_safe_features_handles_missing_values():
    tickets = [
        {"subject": None, "description": None, "predicted_queue": None},
        {"subject": "   ", "description": "Refund requested", "queue": "Billing and Payments"},
        "malformed-entry",
    ]

    features = extract_privacy_safe_features(tickets)

    assert len(features) == 2
    assert features[0] == {"text_length": 0.0, "word_count": 0.0, "queue": "Unknown"}
    assert features[1] == {"text_length": 16.0, "word_count": 2.0, "queue": "Billing and Payments"}


def test_extract_privacy_safe_features_accepts_precomputed_csv_rows():
    rows = [
        {"text_length": "120", "word_count": "20", "queue": "Customer Service"},
        {"text_length": "bad", "word_count": "5", "queue": "Customer Service"},
    ]

    features = extract_privacy_safe_features(rows)

    assert features == [{"text_length": 120.0, "word_count": 20.0, "queue": "Customer Service"}]


def test_is_drift_detected_for_pvalue_and_distance_methods():
    # P-value methods: smaller than threshold indicates drift.
    assert is_drift_detected("ks", 0.01, 0.05) is True
    assert is_drift_detected("ks", 0.40, 0.05) is False
    assert is_drift_detected("chisquare", 0.02, 0.05) is True

    # Distance/divergence methods: greater than or equal to threshold indicates drift.
    assert is_drift_detected("wasserstein", 0.25, 0.10) is True
    assert is_drift_detected("wasserstein", 0.05, 0.10) is False
    assert is_drift_detected("jensenshannon", 0.10, 0.10) is True
