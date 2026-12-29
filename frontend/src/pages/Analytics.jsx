import { useEffect, useState } from "react";
import { AlertTriangle, Info, Loader2, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDashboardSummary, getQueueReport } from "../services/api";
import { formatPercent, getErrorMessage } from "../constants";
import { ConfidenceBar } from "../components/Badges";

export default function Analytics() {
  const [summaryData, setSummaryData] = useState(null);
  const [queues, setQueues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = async () => {
    setLoading(true);
    setError("");
    try {
      const [summaryRes, queueRes] = await Promise.all([
        getDashboardSummary(),
        getQueueReport(),
      ]);
      setSummaryData(summaryRes);
      setQueues(queueRes?.queues || []);
    } catch (err) {
      setError(getErrorMessage(err, "Unable to load analytics data."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const totals = summaryData?.summary || {
    total_tickets: 0,
    open_tickets: 0,
    in_progress: 0,
    pending: 0,
    resolved: 0,
    closed: 0,
    needs_review: 0,
  };

  const reviewRate =
    totals.total_tickets > 0 ? totals.needs_review / totals.total_tickets : null;

  const chartData = queues.map((q) => ({
    ...q,
    confidence_pct:
      q.average_ai_confidence !== null && q.average_ai_confidence !== undefined
        ? Number((q.average_ai_confidence * 100).toFixed(1))
        : 0,
  }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="page-subtitle">
            Queue performance, resolution metrics, and AI prediction confidence breakdown.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={loadAnalytics} disabled={loading}>
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      <div className="alert alert-info">
        <Info size={17} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>
          <strong>Interpreting confidence &amp; drift:</strong> Model confidence is a routing signal (not proof of
          accuracy). True accuracy and macro-F1 require verified ground-truth labels or human corrections.
        </span>
      </div>

      {loading ? (
        <div className="card loading-state">
          <Loader2 size={24} className="spinner" />
          <span>Loading analytics...</span>
        </div>
      ) : (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-top">
                <span>Total Routed</span>
              </div>
              <div className="kpi-value">{totals.total_tickets}</div>
              <div className="kpi-note">{queues.length} active queues</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span>Manual Review Rate</span>
              </div>
              <div className="kpi-value">{formatPercent(reviewRate)}</div>
              <div className="kpi-note">{totals.needs_review} tickets flagged</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span>In Progress</span>
              </div>
              <div className="kpi-value">{totals.in_progress}</div>
              <div className="kpi-note">{totals.pending} pending</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-top">
                <span>Avg Resolution Time</span>
              </div>
              <div className="kpi-value">
                {summaryData?.average_resolution_hours !== null &&
                summaryData?.average_resolution_hours !== undefined
                  ? `${summaryData.average_resolution_hours}h`
                  : "—"}
              </div>
              <div className="kpi-note">{totals.resolved + totals.closed} resolved or closed</div>
            </div>
          </div>

          <div className="grid-equal">
            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Status Breakdown by Queue</h2>
                  <p className="card-desc">Open vs. in-progress vs. resolved counts per department.</p>
                </div>
              </div>
              {chartData.length === 0 ? (
                <div className="empty-state">No queue data available yet.</div>
              ) : (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 4, right: 12, left: -12, bottom: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="queue"
                        tick={{ fontSize: 11, fill: "#475569" }}
                        interval={0}
                        angle={-18}
                        textAnchor="end"
                        height={55}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#64748b" }} />
                      <Tooltip />
                      <Bar dataKey="open_tickets" name="Open" stackId="a" fill="#0ea5e9" />
                      <Bar dataKey="in_progress" name="In Progress" stackId="a" fill="#6366f1" />
                      <Bar dataKey="resolved" name="Resolved" stackId="a" fill="#22c55e" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Average AI Confidence (%)</h2>
                  <p className="card-desc">Mean top-class confidence score by assigned queue.</p>
                </div>
              </div>
              {chartData.length === 0 ? (
                <div className="empty-state">No confidence data available yet.</div>
              ) : (
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 4, right: 12, left: -12, bottom: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis
                        dataKey="queue"
                        tick={{ fontSize: 11, fill: "#475569" }}
                        interval={0}
                        angle={-18}
                        textAnchor="end"
                        height={55}
                      />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: "#64748b" }} />
                      <Tooltip formatter={(value) => `${value}%`} />
                      <Bar dataKey="confidence_pct" name="Avg Confidence" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Queue Summary Table</h2>
                <p className="card-desc">Detailed counts and confidence metrics per department.</p>
              </div>
            </div>
            {queues.length === 0 ? (
              <div className="empty-state">No tickets recorded yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Queue</th>
                      <th>Total</th>
                      <th>Open</th>
                      <th>In Progress</th>
                      <th>Resolved</th>
                      <th>Avg AI Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queues.map((row) => (
                      <tr key={row.queue}>
                        <td style={{ fontWeight: 600 }}>{row.queue}</td>
                        <td>{row.total_tickets}</td>
                        <td>{row.open_tickets}</td>
                        <td>{row.in_progress}</td>
                        <td>{row.resolved}</td>
                        <td>
                          <ConfidenceBar value={row.average_ai_confidence} />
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
