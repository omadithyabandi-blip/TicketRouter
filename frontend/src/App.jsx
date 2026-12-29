import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Route, Routes } from "react-router-dom";
import {
  BarChart3,
  LayoutDashboard,
  ListChecks,
  Menu,
  PlusCircle,
  Route as RouteIcon,
  X,
} from "lucide-react";
import "./App.css";
import { getHealth } from "./services/api";
import Dashboard from "./pages/Dashboard";
import CreateTicket from "./pages/CreateTicket";
import AllTickets from "./pages/AllTickets";
import TicketDetails from "./pages/TicketDetails";
import Analytics from "./pages/Analytics";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/create", label: "Create Ticket", icon: PlusCircle },
  { to: "/tickets", label: "All Tickets", icon: ListChecks },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
];

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [health, setHealth] = useState({ state: "checking", modelLoaded: false });

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const data = await getHealth();
        if (!active) return;
        setHealth({
          state: data?.model_loaded ? "online" : "degraded",
          modelLoaded: Boolean(data?.model_loaded),
        });
      } catch {
        if (!active) return;
        setHealth({ state: "offline", modelLoaded: false });
      }
    };
    check();
    return () => {
      active = false;
    };
  }, []);

  const statusLabel =
    health.state === "online"
      ? "API & model online"
      : health.state === "degraded"
        ? "API up (no model)"
        : health.state === "checking"
          ? "Checking API..."
          : "API unreachable";

  const apiUrl = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

  return (
    <BrowserRouter>
      <div className="app-shell">
        <header className="mobile-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="brand-icon" style={{ width: 28, height: 28 }}>
              <RouteIcon size={16} />
            </span>
            <strong>TicketRouter</strong>
          </div>
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Toggle navigation"
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </header>

        <aside className={`sidebar ${menuOpen ? "open" : ""}`}>
          <div className="brand">
            <div className="brand-icon">
              <RouteIcon size={19} />
            </div>
            <div>
              <div className="brand-title">TicketRouter</div>
              <div className="brand-sub">AI Support Routing</div>
            </div>
          </div>

          <nav className="nav-list" aria-label="Main navigation">
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={17} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="sidebar-footer">
            <div className="status-dot-row">
              <span className={`status-dot ${health.state}`} />
              <span>{statusLabel}</span>
            </div>
            <div className="sidebar-meta">{apiUrl}</div>
          </div>
        </aside>

        <main className="main-content">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/create" element={<CreateTicket />} />
            <Route path="/tickets" element={<AllTickets />} />
            <Route path="/tickets/:ticketId" element={<TicketDetails />} />
            <Route path="/analytics" element={<Analytics />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
