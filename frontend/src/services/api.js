import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000",
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

export const getHealth = async () => {
  const response = await api.get("/health");
  return response.data;
};

export const getDashboardSummary = async () => {
  const response = await api.get("/api/reports/summary");
  return response.data;
};

export const getQueueReport = async () => {
  const response = await api.get("/api/reports/queues");
  return response.data;
};

export const getTickets = async (params = {}) => {
  const response = await api.get("/api/tickets", { params });
  return response.data;
};

export const getTicketById = async (ticketId) => {
  const response = await api.get(`/api/tickets/${ticketId}`);
  return response.data;
};

export const predictTicket = async (payload) => {
  const response = await api.post("/api/predict", payload);
  return response.data;
};

export const createTicket = async (ticket) => {
  const response = await api.post("/api/tickets", ticket);
  return response.data;
};

export const updateTicket = async (ticketId, updates) => {
  const response = await api.patch(`/api/tickets/${ticketId}`, updates);
  return response.data;
};

export default api;
