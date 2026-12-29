export const SUPPORT_QUEUES = [
  "Technical Support",
  "Product Support",
  "Customer Service",
  "IT Support",
  "Billing and Payments",
  "Returns and Exchanges",
  "Manual Review",
];

export const PRIORITIES = ["Low", "Medium", "High", "Urgent"];

export const STATUSES = ["Open", "In Progress", "Pending", "Resolved", "Closed"];

export const CONFIDENCE_THRESHOLD = 0.6;

export const formatPercent = (value) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return "—";
  }
  return `${(Number(value) * 100).toFixed(1)}%`;
};

export const formatDate = (value) => {
  if (!value) return "—";
  const normalized = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export const getErrorMessage = (error, fallback = "Something went wrong.") => {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((item) => item.msg || JSON.stringify(item)).join("; ");
  }
  if (error?.message) return error.message;
  return fallback;
};
