import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderOpen,
  Loader2,
  PlusCircle,
  RefreshCw,
  Sparkles,
  Ticket,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDashboardSummary, getQueueReport, getTickets } from "../services/api";
import { formatDate, formatPercent, getErrorMessage } from "../constants";
import { ConfidenceBar, PriorityBadge, QueueBadge, StatusBadge } from "../components/Badges";

export default function Dashboard() {
  const [summaryData, setSummaryData] = useState(null);
  const [queues, setQueues] = useState([]);
  const [recentTickets, setRecentTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = async () => {
    setLoading(true);
    setError("");
    try {
      const [summaryRes, queueRes, ticketsRes] = await Promise.all([
        getDashboardSummary(),
        getQueueReport(),
        getTickets({ limit: 8 }),
      ]);
      setSummaryData(summaryRes);
      setQueues(queueRes?.queues || []);
      setRecentTickets(ticketsRes?.tickets || []);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load dashboard data from the backend API."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totals = summaryData?.summary || {
    total_tickets: 0,
    open_tickets: 0,
    resolved: 0,
    closed: 0,
    needs_review: 0,
  };

  const dailyVolume = summaryData?.daily_volume || [];

  const avgConfidence = (() => {
    const withConf = recentTickets.filter((t) => t.confidence !== null && t.confidence !== undefined);
    if (withConf.length === 0) {
      const queueConfs = queues.filter((q) => q.average_ai_confidence !== null);
      if (queueConfs.length === 0) return null;
      const sum = queueConfs.reduce((acc, q) => acc + q.average_ai_confidence * q.total_tickets, 0);
      const count = queueConfs.reduce((acc, q) => acc + q.total_tickets, 0);
      return count > 0 ? sum / count : null;
    }
    const queueConfs = queues.filter((q) => q.average_ai_confidence !== null);
    if (queueConfs.length > 0) {
      const sum = queueConfs.reduce((acc, q) => acc + q.average_ai_confidence * q.total_tickets, 0);
      const count = queueConfs.reduce((acc, q) => acc + q.total_tickets, 0);
      return count > 0 ? sum / count : null;
    }
    return withConf.reduce((acc, t) => acc + Number(t.confidence), 0) / withConf.length;
  })();

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">
            Overview of support ticket volume, AI routing confidence, and manual review queue.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={loadData} disabled={loading}>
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
          <div>
            <strong>Could not reach the backend API.</strong> {error}
          </div>
        </div>
      )}

      {loading ? (
        <div className="card loading-state">
          <Loader2 size={24} className="spinner" />
          <span>Loading dashboard metrics...</span>
        </div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-top">
                <span>Total Tickets</span>
                <div className="kpi-icon">
                  <Ticket size={16} />
                </div>
              </div>
              <div className="kpi-value">{totals.total_tickets ?? 0}</div>
              <div className="kpi-note">All stored support tickets</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Open Tickets</span>
                <div className="kpi-icon">
                  <FolderOpen size={16} />
                </div>
              </div>
              <div className="kpi-value">{totals.open_tickets ?? 0}</div>
              <div className="kpi-note">Awaiting action</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Resolved</span>
                <div className="kpi-icon ok">
                  <CheckCircle2 size={16} />
                </div>
              </div>
              <div className="kpi-value">{totals.resolved ?? 0}</div>
              <div className="kpi-note">{totals.closed ?? 0} closed</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Manual Review</span>
                <div className="kpi-icon warn">
                  <AlertTriangle size={16} />
                </div>
              </div>
              <div className="kpi-value">{totals.needs_review ?? 0}</div>
              <div className="kpi-note">Confidence below 60%</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Avg AI Confidence</span>
                <div className="kpi-icon">
                  <Sparkles size={16} />
                </div>
              </div>
              <div className="kpi-value">{formatPercent(avgConfidence)}</div>
              <div className="kpi-note">Across routed tickets</div>
            </div>

            <div className="kpi-card">
              <div className="kpi-top">
                <span>Avg Resolution</span>
                <div className="kpi-icon">
                  <Clock size={16} />
                </div>
              </div>
              <div className="kpi-value">
                {summaryData?.average_resolution_hours !== null &&
                summaryData?.average_resolution_hours !== undefined
                  ? `${summaryData.average_resolution_hours}h`
                  : "—"}
              </div>
              <div className="kpi-note">Resolved & closed tickets</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Tickets by Department</h2>
                  <p className="card-desc">Current distribution across assigned support queues.</p>
                </div>
              </div>
              {queues.length === 0 ? (
                <div className="empty-state">No tickets routed yet. Create your first ticket to see charts.</div>
              ) : (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={queues} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} />
                      <YAxis
                        type="category"
                        dataKey="queue"
                        width={145}
                        tick={{ fontSize: 12, fill: "#334155" }}
                      />
                      <Tooltip />
                      <Bar dataKey="total_tickets" name="Tickets" fill="#4f46e5" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">7-Day Ticket Volume</h2>
                  <p className="card-desc">Daily incoming tickets created over the last week.</p>
                </div>
              </div>
              {dailyVolume.length === 0 ? (
                <div className="empty-state">No recent daily volume yet.</div>
              ) : (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyVolume} margin={{ top: 4, right: 12, left: -12, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748b" }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} />
                      <Tooltip />
                      <Bar dataKey="ticket_count" name="Tickets" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Recent Tickets</h2>
                <p className="card-desc">Latest tickets classified and routed by TicketRouter.</p>
              </div>
              <Link to="/tickets" className="btn btn-secondary btn-sm">
                View all
              </Link>
            </div>
            {recentTickets.length === 0 ? (
              <div className="empty-state">
                <Ticket size={28} />
                <span>No tickets yet. Submit one on the Create Ticket page.</span>
                <Link to="/create" className="btn btn-primary btn-sm">
                  Create Ticket
                </Link>
              </div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Subject</th>
                      <th>Assigned Queue</th>
                      <th>AI Confidence</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentTickets.map((ticket) => (
                      <tr key={ticket.id}>
                        <td>
                          <Link to={`/tickets/${ticket.id}`} className="ticket-link">
                            {ticket.ticket_number}
                          </Link>
                        </td>
                        <td className="subject-cell" title={ticket.subject}>
                          {ticket.subject}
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
        </>
      )}
    </div>
  );
}
