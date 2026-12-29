import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Loader2, PlusCircle, RefreshCw, Search, Ticket } from "lucide-react";
import { getTickets } from "../services/api";
import { STATUSES, SUPPORT_QUEUES, formatDate, getErrorMessage } from "../constants";
import { ConfidenceBar, PriorityBadge, QueueBadge, StatusBadge } from "../components/Badges";

export default function AllTickets() {
  const [tickets, setTickets] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [queueFilter, setQueueFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTickets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = { limit: 200 };
      if (statusFilter) params.status = statusFilter;
      if (queueFilter) params.queue = queueFilter;
      const data = await getTickets(params);
      setTickets(data?.tickets || []);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to fetch tickets."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, queueFilter]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const filteredTickets = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return tickets;
    return tickets.filter((ticket) =>
      [ticket.ticket_number, ticket.subject, ticket.customer_name, ticket.customer_email, ticket.assigned_queue]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }, [tickets, search]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">All Tickets</h1>
          <p className="page-subtitle">
            Browse, search, and filter all routed support tickets. Showing {filteredTickets.length} record
            {filteredTickets.length === 1 ? "" : "s"}.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={loadTickets} disabled={loading}>
            <RefreshCw size={15} />
            Refresh
          </button>
          <Link to="/create" className="btn btn-primary">
            <PlusCircle size={15} />
            New Ticket
          </Link>
        </div>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      <div className="card">
        <div className="filters-bar">
          <div className="search-box">
            <Search size={15} />
            <input
              type="text"
              className="form-input"
              placeholder="Search by ticket #, subject, customer..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            className="form-select"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
          >
            <option value="">All Statuses</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <select
            className="form-select"
            value={queueFilter}
            onChange={(event) => setQueueFilter(event.target.value)}
            aria-label="Filter by queue"
          >
            <option value="">All Queues</option>
            {SUPPORT_QUEUES.map((queue) => (
              <option key={queue} value={queue}>
                {queue}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="loading-state">
            <Loader2 size={24} className="spinner" />
            <span>Loading tickets...</span>
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="empty-state">
            <Ticket size={28} />
            <span>No tickets match your current filters.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ticket #</th>
                  <th>Subject</th>
                  <th>Customer</th>
                  <th>Assigned Queue</th>
                  <th>AI Confidence</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {filteredTickets.map((ticket) => (
                  <tr key={ticket.id}>
                    <td>
                      <Link to={`/tickets/${ticket.id}`} className="ticket-link">
                        {ticket.ticket_number}
                      </Link>
                    </td>
                    <td className="subject-cell" title={ticket.subject}>
                      <Link to={`/tickets/${ticket.id}`}>{ticket.subject}</Link>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{ticket.customer_name}</div>
                      <div style={{ fontSize: 12, color: "#64748b" }}>{ticket.customer_email}</div>
                    </td>
                    <td>
                      <QueueBadge queue={ticket.assigned_queue} needsReview={ticket.needs_review} />
                    </td>
                    <td>
                      <ConfidenceBar value={ticket.confidence} />
                    </td>
                    <td>
                      <PriorityBadge priority={ticket.priority} />
                    </td>
                    <td>
                      <StatusBadge status={ticket.status} />
                    </td>
                    <td style={{ whiteSpace: "nowrap", color: "#64748b" }}>
                      {formatDate(ticket.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
