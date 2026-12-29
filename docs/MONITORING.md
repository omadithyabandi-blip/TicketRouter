# TicketRouter Drift Monitoring (Evidently)

Monitoring compares incoming production ticket statistics against the training baseline ([reference_monitoring.csv](../reference_monitoring.csv)) using **Evidently `0.7.23`**.

## Monitored Features (Privacy-Safe)

Only three derived columns are stored and compared — **no raw ticket subjects, descriptions, customer names, or email addresses** ever appear in monitoring reports:

1. `text_length` — character length of `subject + " " + description`
2. `word_count` — word count of `subject + " " + description`
3. `queue` — predicted support queue distribution

`reference_monitoring.csv` contains **17,026 rows** matching the prepared English training split (`Technical Support`: 5,486, `Product Support`: 3,543, `Customer Service`: 2,856, `IT Support`: 2,266, `Billing and Payments`: 1,936, `Returns and Exchanges`: 939).

## Running Monitoring

```bash
pip install -r requirements-monitor.txt
python -m src.monitor
```

Optional environment variables:
- `TICKETROUTER_API_URL` — defaults to `https://ticketrouter-api.onrender.com/api/tickets` (in GitHub Actions, set as a repository variable, not a secret).
- `TICKETROUTER_CURRENT_CSV` — optional local CSV path for offline testing.
- `MIN_MONITORING_SAMPLES` — minimum current rows before running statistical drift tests (default `10`).

Outputs saved under `reports/` (gitignored; uploaded as artifacts by GitHub Actions):
- `reports/monitoring_status_<timestamp>.json`
- `reports/drift_report_<timestamp>.html`

## Scheduled GitHub Actions Workflow

[.github/workflows/monitor.yml](../.github/workflows/monitor.yml) runs daily at **02:30 UTC (08:00 IST)** and supports manual triggers (`workflow_dispatch`). It requires no Google Drive credentials or secrets, adds a summary table to the GitHub job summary, and retains generated reports for 30 days.

## Important Interpretation Caveat

**Drift is a distribution-shift signal, not proof that model accuracy has decreased.** A small synthetic sample is a pipeline check only. Measuring real accuracy, precision, recall, and macro-F1 requires ground-truth labels or verified human corrections.
