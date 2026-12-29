import { AlertTriangle } from "lucide-react";
import { CONFIDENCE_THRESHOLD, formatPercent } from "../constants";

export function StatusBadge({ status }) {
  const slug = String(status || "Open").toLowerCase().replace(/\s+/g, "-");
  return <span className={`badge badge-${slug}`}>{status || "Open"}</span>;
}

export function PriorityBadge({ priority }) {
  const slug = String(priority || "Medium").toLowerCase();
  return <span className={`badge badge-${slug}`}>{priority || "Medium"}</span>;
}

export function QueueBadge({ queue, needsReview }) {
  if (needsReview || queue === "Manual Review") {
    return (
      <span className="badge badge-review">
        <AlertTriangle size={12} />
        Manual Review
      </span>
    );
  }
  return <span className="badge badge-queue">{queue || "Unassigned"}</span>;
}

export function ConfidenceBar({ value }) {
  const numeric = value === null || value === undefined ? null : Number(value);
  const pct = numeric === null ? 0 : Math.max(0, Math.min(100, numeric * 100));
  const tone = numeric === null ? "" : numeric < CONFIDENCE_THRESHOLD ? "low" : "high";

  return (
    <div className="conf-wrap">
      <div className="conf-track">
        <div className={`conf-fill ${tone}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="conf-text">{formatPercent(numeric)}</span>
    </div>
  );
}
