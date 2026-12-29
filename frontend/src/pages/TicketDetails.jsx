import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, CheckCircle2, Loader2, Save } from "lucide-react";
import { getTicketById, updateTicket } from "../services/api";
import {
  CONFIDENCE_THRESHOLD,
  PRIORITIES,
  STATUSES,
  SUPPORT_QUEUES,
  formatDate,
  formatPercent,
  getErrorMessage,
} from "../constants";
import { PriorityBadge, QueueBadge, StatusBadge } from "../components/Badges";

export default function TicketDetails() {
  const { ticketId } = useParams();
  const [ticket, setTicket] = useState(null);
  const [form, setForm] = useState({
    status: "Open",
    priority: "Medium",
    assigned_queue: "Technical Support",
    assigned_agent: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedMsg, setSavedMsg] = useState("");

  const loadTicket = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getTicketById(ticketId);
      setTicket(data);
      setForm({
        status: data.status || "Open",
        priority: data.priority || "Medium",
        assigned_queue: data.assigned_queue || "Manual Review",
        assigned_agent: data.assigned_agent || "",
      });
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load ticket details."));
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    loadTicket();
  }, [loadTicket]);

  const handleSave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSavedMsg("");
    try {
      const updated = await updateTicket(ticketId, {
        status: form.status,
        priority: form.priority,
        assigned_queue: form.assigned_queue,
        assigned_agent: form.assigned_agent.trim() || null,
      });
      setTicket(updated);
      setSavedMsg("Ticket updated successfully.");
    } catch (err) {
      setError(getErrorMessage(err, "Failed to update ticket."));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="card loading-state">
        <Loader2 size={24} className="spinner" />
        <span>Loading ticket details...</span>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div>
        <Link to="/tickets" className="back-link">
          <ArrowLeft size={14} /> Back to All Tickets
        </Link>
        <div className="alert alert-error">
          <AlertTriangle size={17} />
          <span>{error || "Ticket not found."}</span>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Link to="/tickets" className="back-link">
        <ArrowLeft size={14} /> Back to All Tickets
      </Link>

      <div className="page-header">
        <div>
          <h1 className="page-title">{ticket.ticket_number}</h1>
          <p className="page-subtitle">{ticket.subject}</p>
        </div>
        <div className="header-actions">
          <StatusBadge status={ticket.status} />
          <PriorityBadge priority={ticket.priority} />
          <QueueBadge queue={ticket.assigned_queue} needsReview={ticket.needs_review} />
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      {savedMsg && (
        <div className="alert alert-ok">
          <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{savedMsg}</span>
        </div>
      )}

      {ticket.needs_review && (
        <div className="alert alert-warn">
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>
            This ticket needs <strong>Manual Review</strong> because AI confidence was below{" "}
            {Math.round(CONFIDENCE_THRESHOLD * 100)}%. Reassign the queue below to resolve review status.
          </span>
        </div>
      )}

      <div className="detail-grid">
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="card">
            <h2 className="card-title">Ticket Information</h2>
            <div className="description-box">{ticket.description}</div>
            <div className="meta-list">
              <div>
                <div className="meta-item-label">Customer</div>
                <div className="meta-item-value">{ticket.customer_name}</div>
              </div>
              <div>
                <div className="meta-item-label">Email</div>
                <div className="meta-item-value">{ticket.customer_email}</div>
              </div>
              <div>
                <div className="meta-item-label">Created</div>
                <div className="meta-item-value">{formatDate(ticket.created_at)}</div>
              </div>
              <div>
                <div className="meta-item-label">Last Updated</div>
                <div className="meta-item-value">{formatDate(ticket.updated_at)}</div>
              </div>
              <div>
                <div className="meta-item-label">Assigned Agent</div>
                <div className="meta-item-value">{ticket.assigned_agent || "Unassigned"}</div>
              </div>
              <div>
                <div className="meta-item-label">Resolved At</div>
                <div className="meta-item-value">{formatDate(ticket.resolved_at)}</div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 className="card-title" style={{ marginBottom: 14 }}>
              AI Prediction Breakdown
            </h2>
            <div className="meta-list" style={{ marginTop: 0, marginBottom: 16 }}>
              <div>
                <div className="meta-item-label">Predicted Queue</div>
                <div className="meta-item-value">{ticket.predicted_queue || "—"}</div>
              </div>
              <div>
                <div className="meta-item-label">Top Confidence</div>
                <div className="meta-item-value">{formatPercent(ticket.confidence)}</div>
              </div>
              <div>
                <div className="meta-item-label">Inference Latency</div>
                <div className="meta-item-value">
                  {ticket.inference_latency_ms !== null && ticket.inference_latency_ms !== undefined
                    ? `${ticket.inference_latency_ms} ms`
                    : "—"}
                </div>
              </div>
              <div>
                <div className="meta-item-label">Model Version</div>
                <div className="meta-item-value" style={{ fontSize: 12.5, color: "#475569" }}>
                  {ticket.model_version || "—"}
                </div>
              </div>
            </div>

            <div className="pred-list">
              {(ticket.top_predictions || []).map((item) => (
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
          </div>
        </div>

        <form className="card" onSubmit={handleSave}>
          <div className="card-header">
            <div>
              <h2 className="card-title">Update &amp; Review</h2>
              <p className="card-desc">Update ticket status, priority, queue assignment, or agent.</p>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="form-field">
              <label className="form-label" htmlFor="status">
                Status
              </label>
              <select
                id="status"
                className="form-select"
                value={form.status}
                onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
              >
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="priority">
                Priority
              </label>
              <select
                id="priority"
                className="form-select"
                value={form.priority}
                onChange={(e) => setForm((prev) => ({ ...prev, priority: e.target.value }))}
              >
                {PRIORITIES.map((priority) => (
                  <option key={priority} value={priority}>
                    {priority}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="assigned_queue">
                Assigned Queue
              </label>
              <select
                id="assigned_queue"
                className="form-select"
                value={form.assigned_queue}
                onChange={(e) => setForm((prev) => ({ ...prev, assigned_queue: e.target.value }))}
              >
                {SUPPORT_QUEUES.map((queue) => (
                  <option key={queue} value={queue}>
                    {queue}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="assigned_agent">
                Assigned Agent
              </label>
              <input
                id="assigned_agent"
                className="form-input"
                placeholder="e.g. Alex Rivera"
                value={form.assigned_agent}
                onChange={(e) => setForm((prev) => ({ ...prev, assigned_agent: e.target.value }))}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? <Loader2 size={15} className="spinner" /> : <Save size={15} />}
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
