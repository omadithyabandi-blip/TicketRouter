import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Send,
  Sparkles,
} from "lucide-react";
import { createTicket, predictTicket } from "../services/api";
import {
  CONFIDENCE_THRESHOLD,
  PRIORITIES,
  formatPercent,
  getErrorMessage,
} from "../constants";
import { QueueBadge } from "../components/Badges";

const INITIAL_FORM = {
  subject: "",
  description: "",
  customer_name: "",
  customer_email: "",
  priority: "Medium",
};

export default function CreateTicket() {
  const [form, setForm] = useState(INITIAL_FORM);
  const [preview, setPreview] = useState(null);
  const [created, setCreated] = useState(null);
  const [predicting, setPredicting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handlePreview = async () => {
    setError("");
    setCreated(null);
    if (form.subject.trim().length < 3 || form.description.trim().length < 5) {
      setError("Enter a subject (min 3 characters) and description (min 5 characters) to preview.");
      return;
    }

    setPredicting(true);
    try {
      const result = await predictTicket({
        subject: form.subject.trim(),
        description: form.description.trim(),
      });
      setPreview(result);
    } catch (err) {
      setError(getErrorMessage(err, "Prediction preview failed."));
    } finally {
      setPredicting(false);
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const result = await createTicket({
        ...form,
        subject: form.subject.trim(),
        description: form.description.trim(),
        customer_name: form.customer_name.trim(),
        customer_email: form.customer_email.trim(),
      });
      setCreated(result);
      setPreview(null);
      setForm(INITIAL_FORM);
    } catch (err) {
      setError(getErrorMessage(err, "Could not create support ticket."));
    } finally {
      setSubmitting(false);
    }
  };

  const activeResult = created || preview;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Create Ticket</h1>
          <p className="page-subtitle">
            Submit a customer support ticket for automatic classification and confidence-based routing.
          </p>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      {created && (
        <div className="alert alert-ok">
          <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            Ticket <strong>{created.ticket_number}</strong> created and routed to{" "}
            <strong>{created.assigned_queue}</strong>.{" "}
            <Link to={`/tickets/${created.id}`} className="ticket-link">
              View ticket details <ArrowRight size={13} style={{ verticalAlign: "middle" }} />
            </Link>
          </div>
        </div>
      )}

      <div className="detail-grid">
        <form className="card" onSubmit={handleSubmit}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Ticket Details</h2>
              <p className="card-desc">
                Predictions with confidence below {Math.round(CONFIDENCE_THRESHOLD * 100)}% are routed to Manual Review.
              </p>
            </div>
          </div>

          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label" htmlFor="subject">
                Subject
              </label>
              <input
                id="subject"
                name="subject"
                className="form-input"
                placeholder="e.g. Unable to process monthly invoice payment"
                value={form.subject}
                onChange={handleChange}
                minLength={3}
                maxLength={200}
                required
              />
            </div>

            <div className="form-field full">
              <label className="form-label" htmlFor="description">
                Description
              </label>
              <textarea
                id="description"
                name="description"
                className="form-textarea"
                placeholder="Describe the customer issue in detail..."
                value={form.description}
                onChange={handleChange}
                minLength={5}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="customer_name">
                Customer Name
              </label>
              <input
                id="customer_name"
                name="customer_name"
                className="form-input"
                placeholder="Jane Doe"
                value={form.customer_name}
                onChange={handleChange}
                minLength={2}
                maxLength={100}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="customer_email">
                Customer Email
              </label>
              <input
                id="customer_email"
                name="customer_email"
                type="email"
                className="form-input"
                placeholder="jane@example.com"
                value={form.customer_email}
                onChange={handleChange}
                minLength={5}
                maxLength={200}
                required
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="priority">
                Priority
              </label>
              <select
                id="priority"
                name="priority"
                className="form-select"
                value={form.priority}
                onChange={handleChange}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={submitting || predicting}>
              {submitting ? <Loader2 size={15} className="spinner" /> : <Send size={15} />}
              {submitting ? "Creating..." : "Create & Route Ticket"}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handlePreview}
              disabled={predicting || submitting}
            >
              {predicting ? <Loader2 size={15} className="spinner" /> : <Sparkles size={15} />}
              Preview AI Classification
            </button>
          </div>
        </form>

        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                {created ? "Routing Result" : preview ? "AI Classification Preview" : "AI Routing Output"}
              </h2>
              <p className="card-desc">
                {created
                  ? `Saved as ${created.ticket_number}`
                  : preview
                    ? "Preview only — ticket has not been saved yet."
                    : "Preview or submit a ticket to inspect model routing."}
              </p>
            </div>
          </div>

          {!activeResult ? (
            <div className="empty-state">
              <Sparkles size={26} />
              <span>Run a classification preview or submit a ticket to see confidence scores and top-3 queues.</span>
            </div>
          ) : (
            <>
              {activeResult.needs_review && (
                <div className="alert alert-warn" style={{ marginBottom: 14 }}>
                  <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Low confidence ({formatPercent(activeResult.confidence)} &lt; 60%). Automatically routed to{" "}
                    <strong>Manual Review</strong>.
                  </span>
                </div>
              )}

              <div className="meta-list" style={{ marginTop: 0, marginBottom: 18 }}>
                <div>
                  <div className="meta-item-label">Predicted Queue</div>
                  <div className="meta-item-value">{activeResult.predicted_queue}</div>
                </div>
                <div>
                  <div className="meta-item-label">Assigned Queue</div>
                  <div className="meta-item-value">
                    <QueueBadge queue={activeResult.assigned_queue} needsReview={activeResult.needs_review} />
                  </div>
                </div>
                <div>
                  <div className="meta-item-label">Confidence</div>
                  <div className="meta-item-value">{formatPercent(activeResult.confidence)}</div>
                </div>
                <div>
                  <div className="meta-item-label">Inference Latency</div>
                  <div className="meta-item-value">
                    {activeResult.inference_latency_ms !== undefined
                      ? `${activeResult.inference_latency_ms} ms`
                      : "—"}
                  </div>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <div className="meta-item-label">Model Version (MLflow Run ID)</div>
                  <div className="meta-item-value" style={{ fontSize: 12.5, color: "#475569" }}>
                    {activeResult.model_version || "—"}
                  </div>
                </div>
              </div>

              <div className="meta-item-label" style={{ marginBottom: 10 }}>
                Top-3 Predictions
              </div>
              <div className="pred-list">
                {(activeResult.top_predictions || []).map((item) => (
                  <div className="pred-row" key={item.queue}>
                    <div className="pred-row-head">
                      <span>{item.queue}</span>
                      <span>{formatPercent(item.confidence)}</span>
                    </div>
                    <div className="conf-track">
                      <div
                        className={`conf-fill ${item.confidence < CONFIDENCE_THRESHOLD ? "low" : "high"}`}
                        style={{ width: `${Math.max(2, item.confidence * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
