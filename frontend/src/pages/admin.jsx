import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "../api";

const SECTIONS = [
    { key: "dashboard", label: "Dashboard" },
    { key: "tenants", label: "Tenants" },
    { key: "routers", label: "Routers" },
    { key: "packages", label: "Packages" },
    { key: "vouchers", label: "Vouchers" },
    { key: "payments", label: "Payments" },
    { key: "withdrawals", label: "Withdrawals" },
    { key: "system-balance", label: "System Balance" },
    { key: "sms-balance", label: "SMS Balance (NextSMS)" },
    { key: "system-revenue", label: "System Revenue" },
    { key: "sessions", label: "Sessions" },
    { key: "logs", label: "System Logs" },
    { key: "admins", label: "Admins" },
];

function Admin() {
    const navigate = useNavigate();
    const [section, setSection] = useState("dashboard");
    const [stats, setStats] = useState({ tenants: 0, routers: 0, active_sessions: 0, payments_today: 0 });
    const [logs, setLogs] = useState([]);
    const [tenants, setTenants] = useState([]);
    const [routers, setRouters] = useState([]);
    const [packages, setPackages] = useState([]);
    const [vouchers, setVouchers] = useState([]);
    const [payments, setPayments] = useState([]);
    const [withdrawals, setWithdrawals] = useState([]);
    const [disbursementBalance, setDisbursementBalance] = useState(null);
    const [disbursementBalanceLoading, setDisbursementBalanceLoading] = useState(false);
    const [disbursementBalanceError, setDisbursementBalanceError] = useState("");
    const [smsBalance, setSmsBalance] = useState(null);
    const [smsBalanceLoading, setSmsBalanceLoading] = useState(false);
    const [smsBalanceError, setSmsBalanceError] = useState("");
    const [systemRevenue, setSystemRevenue] = useState(null);
    const [systemRevenueError, setSystemRevenueError] = useState("");
    const [systemRevenueLoading, setSystemRevenueLoading] = useState(false);
    const [cashoutForm, setCashoutForm] = useState({
        gross_amount: "",
        recipient_number: "",
        payout_provider: "Mpesa",
        password: "",
    });
    const [cashoutSubmitting, setCashoutSubmitting] = useState(false);
    const [sessions, setSessions] = useState([]);
    const [admins, setAdmins] = useState([]);
    const [loading, setLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [adminUser, setAdminUser] = useState(() => {
        try {
            return JSON.parse(localStorage.getItem("adminUser") || "null");
        } catch {
            return null;
        }
    });
    const [adminToken, setAdminToken] = useState(() => {
        try {
            return localStorage.getItem("adminToken") || null;
        } catch {
            return null;
        }
    });
    const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(() => {
        try {
            return !!localStorage.getItem("adminToken");
        } catch {
            return false;
        }
    });
    const [newAdmin, setNewAdmin] = useState({ name: "", email: "", password: "" });
    const [newAdminErrors, setNewAdminErrors] = useState({ name: "", email: "", password: "" });
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [loginEmail, setLoginEmail] = useState("");
    const [loginPassword, setLoginPassword] = useState("");

    const adminFetch = async (url, options = {}) => {
        const headers = {
            "Content-Type": "application/json",
            ...(options.headers || {}),
        };
        if (adminToken) {
            headers["Authorization"] = `Bearer ${adminToken}`;
        }
        const res = await fetch(`${API_BASE_URL}${url}`, { ...options, headers });

        // Handle session expired (401)
        if (res.status === 401) {
            const data = await res.json().catch(() => ({}));
            if (data.detail && data.detail.includes("Session expired")) {
                logoutAdmin();
                navigate("/admin");
            }
        }

        return res;
    };

    const loginAdmin = async (email, password) => {
        const res = await fetch(`${API_BASE_URL}/admin/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, password }),
        });
        const data = await res.json();
        if (res.ok && data.token) {
            setAdminToken(data.token);
            setAdminUser(data.admin);
            setIsAdminLoggedIn(true);
            setMessage("");
            try {
                localStorage.setItem("adminToken", data.token);
                localStorage.setItem("adminUser", JSON.stringify(data.admin));
            } catch {}
            navigate("/admin");
            return true;
        }
        setMessage(data.detail || data.message || "Admin login failed");
        return false;
    };

    const logoutAdmin = () => {
        setAdminToken(null);
        setAdminUser(null);
        setIsAdminLoggedIn(false);
        setMessage("");
        try {
            localStorage.removeItem("adminToken");
            localStorage.removeItem("adminUser");
        } catch {}
        navigate("/admin");
    };

    // Restore admin session from localStorage on mount
    useEffect(() => {
        try {
            const token = localStorage.getItem("adminToken");
            const user = localStorage.getItem("adminUser");
            if (token && user) {
                setAdminToken(token);
                setAdminUser(JSON.parse(user));
                setIsAdminLoggedIn(true);
            }
        } catch {}
    }, []);

    useEffect(() => {
        if (section === "dashboard") loadDashboard();
        else if (section === "logs") loadLogs();
        else if (section === "tenants") loadTenants();
        else if (section === "routers") loadRouters();
        else if (section === "packages") loadPackages();
        else if (section === "vouchers") loadVouchers();
        else if (section === "payments") loadPayments();
        else if (section === "withdrawals") loadWithdrawals();
        else if (section === "system-balance") loadDisbursementBalance();
        else if (section === "sms-balance") loadSmsBalance();
        else if (section === "system-revenue") loadSystemRevenue();
        else if (section === "sessions") loadSessions();
        else if (section === "admins") loadAdmins();
    }, [section]);

    const loadDashboard = async () => {
        setLoading(true);
        try {
            const [statsRes, logsRes] = await Promise.all([
                adminFetch("/admin/stats"),
                adminFetch("/admin/logs?limit=10"),
            ]);
            if (statsRes.ok) setStats(await statsRes.json());
            if (logsRes.ok) setLogs(await logsRes.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadLogs = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/logs?limit=100");
            if (res.ok) setLogs(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadTenants = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/tenants");
            if (res.ok) setTenants(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadRouters = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/routers");
            if (res.ok) setRouters(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadPackages = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/packages");
            if (res.ok) setPackages(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadVouchers = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/vouchers");
            if (res.ok) setVouchers(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadPayments = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/payments");
            if (res.ok) setPayments(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadWithdrawals = async () => {
        setLoading(true);
        try {
            const res = await fetch(`${API_BASE_URL}/withdrawals/all`);
            if (res.ok) setWithdrawals(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    async function loadDisbursementBalance() {
        setDisbursementBalanceLoading(true);
        setDisbursementBalanceError("");
        try {
            const res = await adminFetch("/admin/disbursement/balance");
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Failed to fetch AzamPay disbursement balance.");
            setDisbursementBalance(data);
        } catch (err) {
            setDisbursementBalanceError(err.message);
        } finally {
            setDisbursementBalanceLoading(false);
        }
    }

    async function loadSmsBalance() {
        setSmsBalanceLoading(true);
        setSmsBalanceError("");
        try {
            const res = await fetch(`${API_BASE_URL}/sms/balance`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Failed to fetch NextSMS balance.");
            setSmsBalance(data);
        } catch (err) {
            setSmsBalanceError(err.message);
        } finally {
            setSmsBalanceLoading(false);
        }
    }

    async function loadSystemRevenue() {
        setSystemRevenueLoading(true);
        setSystemRevenueError("");
        try {
            const res = await adminFetch("/admin/revenue");
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || "Failed to fetch system revenue.");
            setSystemRevenue(data);
        } catch (err) {
            setSystemRevenueError(err.message);
        } finally {
            setSystemRevenueLoading(false);
        }
    }

    const handleSystemCashout = async (event) => {
        event.preventDefault();
        setCashoutSubmitting(true);
        setMessage("");
        try {
            if (!adminUser?.id) throw new Error("Admin session is missing. Please sign in again.");
            const response = await adminFetch("/admin/revenue/cashout", {
                method: "POST",
                body: JSON.stringify({
                    admin_id: Number(adminUser.id),
                    password: cashoutForm.password,
                    gross_amount: Number(cashoutForm.gross_amount),
                    recipient_number: cashoutForm.recipient_number.trim(),
                    payout_provider: cashoutForm.payout_provider,
                }),
            });
            const responseText = await response.text();
            let data = {};
            if (responseText) {
                try {
                    data = JSON.parse(responseText);
                } catch {
                    data = { detail: responseText.slice(0, 500) };
                }
            }
            if (!response.ok) {
                throw new Error(
                    data.detail || data.message || `System cashout failed (HTTP ${response.status}).`
                );
            }
            setMessage(
                `${data.message} Net payout: ${fmt(data.net_amount)}; fee: ${fmt(data.fee_amount)}.`
            );
            setCashoutForm({ ...cashoutForm, gross_amount: "", password: "" });
            await loadSystemRevenue();
        } catch (err) {
            setMessage(err.message);
        } finally {
            setCashoutSubmitting(false);
        }
    };

    const loadSessions = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/sessions");
            if (res.ok) setSessions(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const loadAdmins = async () => {
        setLoading(true);
        try {
            const res = await adminFetch("/admin/admins");
            if (res.ok) setAdmins(await res.json());
        } catch (err) {
            setMessage(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleLogout = () => {
        logoutAdmin();
        navigate("/");
    };

    const handleCreateAdmin = async (e) => {
        e.preventDefault();
        setMessage("");

        // Frontend validation rules (match backend)
        const errors = { name: "", email: "", password: "" };
        let hasError = false;

        if (!newAdmin.name || newAdmin.name.trim().length < 2) {
            errors.name = "Name must be at least 2 characters";
            hasError = true;
        }
        if (!newAdmin.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newAdmin.email)) {
            errors.email = "Enter a valid email address";
            hasError = true;
        }
        if (!newAdmin.password) {
            errors.password = "Password is required";
            hasError = true;
        } else {
            if (newAdmin.password.length < 8) {
                errors.password = "Password must be at least 8 characters";
                hasError = true;
            }
            if (!/[A-Z]/.test(newAdmin.password)) {
                errors.password = "Password must contain at least one uppercase letter";
                hasError = true;
            }
            if (!/[a-z]/.test(newAdmin.password)) {
                errors.password = "Password must contain at least one lowercase letter";
                hasError = true;
            }
            if (!/\d/.test(newAdmin.password)) {
                errors.password = "Password must contain at least one digit";
                hasError = true;
            }
        }

        setNewAdminErrors(errors);
        if (hasError) return;

        try {
            const res = await adminFetch("/admin/admins", {
                method: "POST",
                body: JSON.stringify(newAdmin),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || data.message || "Failed to create admin");
            setMessage(data.message || "Admin created successfully");
            setNewAdmin({ name: "", email: "", password: "" });
            setNewAdminErrors({ name: "", email: "", password: "" });
            loadAdmins();
        } catch (err) {
            setMessage(err.message);
        }
    };

    const handleAction = async (url, options = {}) => {
        try {
            const res = await adminFetch(url, {
                method: options.method || "POST",
                body: options.body ? JSON.stringify(options.body) : undefined,
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.detail || data.message || "Action failed");
            setMessage(data.message || "Success");
            if (options.refresh) options.refresh();
        } catch (err) {
            setMessage(err.message);
        }
    };

    const fmt = (n) =>
        new Intl.NumberFormat("en-TZ", { style: "currency", currency: "TZS", minimumFractionDigits: 0 }).format(n || 0);

    const formatDisbursementBalance = (data) => {
        const value = data && typeof data === "object" && !Array.isArray(data)
            ? data.balance ?? data.availableBalance ?? data.available_balance ?? data.amount ?? data.data
            : data;
        if (typeof value === "number") return fmt(value);
        if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) {
            return fmt(Number(value));
        }
        return null;
    };

    if (!isAdminLoggedIn) {
        return (
            <div style={{ minHeight: "100vh", background: "#0f0f0f", color: "#fff", fontFamily: "'Inter', system-ui, sans-serif", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <div style={{ background: "#1a1a1a", border: "1px solid #333", borderRadius: 12, padding: 32, width: 100, maxWidth: 400, boxSizing: "border-box" }}>
                    <h2 style={{ marginTop: 0, fontSize: "1.5rem", marginBottom: 20 }}>Admin Sign In</h2>
                    {message && <div style={{ color: "#ff6b6b", fontSize: "0.85rem", marginBottom: 16 }}>{message}</div>}
                    <form onSubmit={(e) => {
                        e.preventDefault();
                        loginAdmin(loginEmail, loginPassword);
                    }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        <label style={{ display: "block", fontSize: "0.8rem", color: "#888", marginBottom: 4 }}>Email</label>
                        <input
                            type="email"
                            required
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                            placeholder="admin@example.com"
                            style={{ width: "100%", padding: 10, borderRadius: 6, border: "1px solid #333", background: "#0f0f0f", color: "#fff", fontSize: "0.9rem" }}
                        />
                        <label style={{ display: "block", fontSize: "0.8rem", color: "#888", marginBottom: 4 }}>Password</label>
                        <input
                            type="password"
                            required
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="••••••••"
                            style={{ width: "100%", padding: 10, borderRadius: 6, border: "1px solid #333", background: "#0f0f0f", color: "#fff", fontSize: "0.9rem" }}
                        />
                        <button
                            type="submit"
                            style={{ width: "100%", padding: 12, borderRadius: 6, border: "none", background: "#e50914", color: "#fff", fontWeight: 800, fontSize: "1rem", cursor: "pointer" }}
                        >
                            Sign In
                        </button>
                    </form>
                    <p style={{ marginTop: 16, fontSize: "0.8rem", color: "#888", textAlign: "center" }}>
                        Net Kitonga — Admin Panel
                    </p>
                </div>
            </div>
        );
    }

    return (
        <div style={{ minHeight: "100vh", background: "#0f0f0f", color: "#fff", fontFamily: "'Inter', system-ui, sans-serif", display: "flex" }}>
            <style>{`
                * { box-sizing: border-box; }
                body { margin: 0; padding: 0; background: #0f0f0f; }
                .sidebar { width: 240px; background: #000; border-right: 1px solid #1a1a1a; padding: 16px 0; flex-shrink: 0; }
                .sidebar-title { font-size: 0.9rem; font-weight: 900; color: #fff; padding: 0 18px 12px; letter-spacing: 0.6px; text-transform: uppercase; }
                .nav-item { display: block; padding: 10px 18px; color: #b3b3b3; text-decoration: none; font-size: 0.8rem; font-weight: 600; cursor: pointer; border-left: 3px solid transparent; }
                .nav-item:hover, .nav-item.active { background: #141414; color: #fff; border-left-color: #e50914; }
                .main { flex: 1; padding: 20px 24px; overflow-y: auto; }
                .page-container { max-width: 1280px; margin: 0 auto; width: 100%; }
                .card { background: rgba(25,25,25,0.95); border: 1px solid #1a1a1a; border-radius: 12px; padding: 20px; margin-bottom: 20px; }
                .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 20px; }
                .stat-card { background: #0d0d0d; border: 1px solid #1a1a1a; border-radius: 10px; padding: 16px; }
                .stat-label { font-size: 0.7rem; color: #808080; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px; }
                .stat-value { font-size: 1.6rem; font-weight: 900; color: #fff; }
                table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
                th { text-align: left; padding: 10px; border-bottom: 1px solid #1a1a1a; color: rgba(255,255,255,0.5); font-size: 0.7rem; text-transform: uppercase; letter-spacing: 1px; }
                td { padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.05); }
                .btn { padding: 8px 12px; border-radius: 6px; border: 1px solid #1a1a1a; background: #e50914; color: #fff; cursor: pointer; font-weight: 700; font-size: 0.75rem; }
                .btn:hover { background: #f6121d; }
                .btn-ghost { background: transparent; color: #ff5252; border-color: rgba(255,82,82,0.3); }
                .btn-ghost:hover { background: rgba(255,82,82,0.1); border-color: #ff5252; }
                .msg { padding: 10px 14px; border-radius: 8px; margin-bottom: 14px; font-size: 0.85rem; font-weight: 700; }
                .msg.success { background: rgba(70,211,105,0.1); border: 1px solid rgba(70,211,105,0.3); color: #46d369; }
                .msg.error { background: rgba(229,9,20,0.1); border: 1px solid rgba(229,9,20,0.3); color: #ff5252; }
                .form-input { padding: 10px 12px; border-radius: 6px; border: 1px solid #1a1a1a; background: #0d0d0d; color: #fff; font-size: 0.85rem; }
                .form-input:focus { outline: none; border-color: #e50914; }
                .form-input.error { border-color: #ff5252; }
                .hamburger { display: none; background: none; border: none; color: #fff; font-size: 1.5rem; cursor: pointer; padding: 8px; position: fixed; top: 10px; left: 10px; z-index: 100; }
                .sidebar-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 98; }
                .table-wrapper { overflow-x: auto; -webkit-overflow-scrolling: touch; }
                .table-wrapper table { min-width: 600px; }
                .action-buttons { display: flex; gap: 6px; flex-wrap: wrap; }

                @media (max-width: 768px) {
                    .sidebar { position: fixed; top: 0; left: 0; bottom: 0; z-index: 99; transform: translateX(-100%); transition: transform 0.3s ease; }
                    .sidebar.open { transform: translateX(0); }
                    .sidebar-overlay { display: none; }
                    .sidebar-overlay.open { display: block; }
                    .hamburger { display: block; }
                    .main { padding: 16px; padding-top: 56px; width: 100%; }
                    .stats-grid { grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
                    .stat-value { font-size: 1.3rem; }
                    .card { padding: 16px; }
                    table { font-size: 0.75rem; }
                    th, td { padding: 8px 6px; }
                    .btn { padding: 6px 10px; font-size: 0.7rem; }
                }

                @media (max-width: 480px) {
                    .stats-grid { grid-template-columns: 1fr 1fr; gap: 8px; }
                    .stat-card { padding: 12px; }
                    .stat-value { font-size: 1.1rem; }
                    .stat-label { font-size: 0.65rem; }
                    table { font-size: 0.7rem; }
                    th, td { padding: 6px 4px; }
                    .btn { padding: 5px 8px; font-size: 0.65rem; }
                }
            `}</style>

            <button className="hamburger" onClick={() => setSidebarOpen(!sidebarOpen)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/></svg></button>
            <div className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`} onClick={() => setSidebarOpen(false)}></div>
            <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
                <div className="sidebar-title">Admin Panel</div>
                <nav>
                    {SECTIONS.map((s) => (
                        <div key={s.key} className={`nav-item ${section === s.key ? "active" : ""}`} onClick={() => { setSection(s.key); setMessage(""); setSidebarOpen(false); }}>
                            {s.label}
                        </div>
                    ))}
                </nav>
                <div style={{ marginTop: "auto", padding: "16px 18px" }}>
                    <button onClick={handleLogout} className="btn btn-ghost" style={{ width: "100%" }}>Logout</button>
                </div>
            </aside>

            <main className="main">
                <div className="page-container">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
                    <div>
                        <h1 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 900 }}>{SECTIONS.find(s => s.key === section)?.label}</h1>
                        <p style={{ margin: "4px 0 0", color: "rgba(255,255,255,0.4)", fontSize: "0.8rem" }}>
                            {adminUser ? `Logged in as ${adminUser.email}` : "System management"}
                        </p>
                    </div>
                </div>

                {message && <div className={`msg ${message.includes("success") || message.includes("terminated") || message.includes("updated") || message.includes("deleted") ? "success" : "error"}`}>{message}</div>}

                {section === "dashboard" && (
                    <>
                        <div className="stats-grid">
                            <div className="stat-card"><div className="stat-label">Tenants</div><div className="stat-value">{stats.tenants || 0}</div></div>
                            <div className="stat-card"><div className="stat-label">Routers</div><div className="stat-value">{stats.routers || 0}</div></div>
                            <div className="stat-card"><div className="stat-label">Active Sessions</div><div className="stat-value">{stats.active_sessions || 0}</div></div>
                            <div className="stat-card"><div className="stat-label">Payments Today</div><div className="stat-value">{fmt(stats.payments_today)}</div></div>
                        </div>
                        <div className="card">
                            <h3 style={{ marginTop: 0 }}>Recent System Logs</h3>
                            {logs.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No recent logs found.</p> : (
                                <div className="table-wrapper">
                                    <table>
                                    <thead><tr><th>Action</th><th>Entity</th><th>Entity ID</th><th>Tenant</th><th>Created At</th></tr></thead>
                                    <tbody>
                                        {logs.slice(0, 10).map((log) => (
                                            <tr key={log.id}><td>{log.action}</td><td>{log.entity_type}</td><td>{log.entity_id ?? "-"}</td><td>{log.business_name || `Tenant ${log.tenant_id || "-"}`}</td><td>{log.created_at ? new Date(log.created_at).toLocaleString() : "-"}</td></tr>
                                        ))}
                                    </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </>
                )}

                {section === "tenants" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>All Tenants</h3>
                        {tenants.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No tenants found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Business Name</th><th>Email</th><th>Internet Balance</th><th>Internet Income</th><th>SMS Balance</th><th>SMS Income</th><th>Status</th><th>Created At</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {tenants.map((t) => (
                                        <tr key={t.id}><td>{t.id}</td><td>{t.business_name}</td><td>{t.email}</td><td>TZS {Number(t.internet_balance || 0).toLocaleString()}</td><td>TZS {Number(t.internet_income || 0).toLocaleString()}</td><td>{t.sms_balance || 0}</td><td>TZS {Number(t.sms_income || 0).toLocaleString()}</td><td>{t.status || "pending"}</td><td>{new Date(t.created_at).toLocaleDateString()}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/tenants/status`, { method: "PUT", body: { tenant_id: t.id, status: "active" } }, { refresh: loadTenants })}>Activate</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/tenants/status`, { method: "PUT", body: { tenant_id: t.id, status: "suspended" } }, { refresh: loadTenants })}>Suspend</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/tenants/${t.id}`, { method: "DELETE" }, { refresh: loadTenants })}>Delete</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "routers" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>All Routers</h3>
                        {routers.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No routers found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Tenant</th><th>Router Name</th><th>IP Address</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {routers.map((r) => (
                                        <tr key={r.id}><td>{r.id}</td><td>{r.business_name}</td><td>{r.router_name}</td><td>{r.ip_address}</td><td>{r.status}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/routers/status`, { method: "PUT", body: { router_id: r.id, status: "online" } }, { refresh: loadRouters })}>Online</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/routers/status`, { method: "PUT", body: { router_id: r.id, status: "offline" } }, { refresh: loadRouters })}>Offline</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/routers/${r.id}`, { method: "DELETE" }, { refresh: loadRouters })}>Delete</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "packages" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>All Packages</h3>
                        {packages.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No packages found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Tenant</th><th>Package</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {packages.map((p) => (
                                        <tr key={p.id}><td>{p.id}</td><td>{p.business_name}</td><td>{p.package_name}</td><td>{fmt(p.price)}</td><td>{p.status}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/packages/status`, { method: "PUT", body: { package_id: p.id, status: "active" } }, { refresh: loadPackages })}>Activate</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/packages/status`, { method: "PUT", body: { package_id: p.id, status: "inactive" } }, { refresh: loadPackages })}>Disable</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/packages/${p.id}`, { method: "DELETE" }, { refresh: loadPackages })}>Delete</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "vouchers" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>All Vouchers</h3>
                        {vouchers.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No vouchers found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Tenant</th><th>Package</th><th>Code</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {vouchers.map((v) => (
                                        <tr key={v.id}><td>{v.id}</td><td>{v.business_name}</td><td>{v.package_name}</td><td>{v.code}</td><td>{v.status}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/vouchers/status`, { method: "PUT", body: { voucher_id: v.id, status: "used" } }, { refresh: loadVouchers })}>Mark Used</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/vouchers/${v.id}`, { method: "DELETE" }, { refresh: loadVouchers })}>Delete</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "payments" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>All Payments</h3>
                        {payments.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No payments found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Tenant</th><th>Amount</th><th>Gateway</th><th>PG Txn ID</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {payments.map((p) => (
                                        <tr key={p.id}><td>{p.id}</td><td>{p.business_name}</td><td>{fmt(p.amount)}</td><td>{p.payment_gateway}</td><td>{p.pg_transaction_id || 'N/A'}</td><td>{p.status}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/payments/status`, { method: "PUT", body: { payment_id: p.id, status: "completed" } }, { refresh: loadPayments })}>Complete</button> <button className="btn btn-ghost" onClick={() => handleAction(`/admin/payments/status`, { method: "PUT", body: { payment_id: p.id, status: "failed" } }, { refresh: loadPayments })}>Fail</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "withdrawals" && (
                    <div>
                        <h2>Withdrawals</h2>
                        {withdrawals.length === 0 ? <p>No withdrawals found.</p> : (
                            <table>
                                <thead><tr><th>ID</th><th>Tenant</th><th>Amount</th><th>Commission (3.5%)</th><th>Provider</th><th>Number</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {withdrawals.map((w) => (
                                        <tr key={w.id}>
                                            <td>{w.id}</td>
                                            <td>{w.business_name || w.tenant_id}</td>
                                            <td>{w.amount}</td>
                                            <td>{w.commission}</td>
                                            <td>{w.payout_provider}</td>
                                            <td>{w.mobile_money_number}</td>
                                            <td>{w.status}</td>
                                            <td>
                                                <button onClick={async () => {
                                                    await fetch(`${API_BASE_URL}/withdrawals/update`, { method: "PUT", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ withdrawal_id: w.id, status: "approved", transaction_reference: w.transaction_reference }) });
                                                    loadWithdrawals();
                                                }}>Approve</button>
                                                <button onClick={async () => {
                                                    await fetch(`${API_BASE_URL}/withdrawals/update`, { method: "PUT", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ withdrawal_id: w.id, status: "rejected", transaction_reference: w.transaction_reference }) });
                                                    loadWithdrawals();
                                                }}>Reject</button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                    </div>
                )}

                {section === "system-balance" && (
                    <div className="card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                            <div>
                                <h3 style={{ margin: 0 }}>AzamPay Disbursement Balance</h3>
                                <p style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.85rem" }}>
                                    Live balance returned by AzamPay’s check-balance API. This is separate from collection funds.
                                </p>
                            </div>
                            <button className="btn btn-ghost" onClick={loadDisbursementBalance} disabled={disbursementBalanceLoading}>
                                {disbursementBalanceLoading ? "Checking..." : "Refresh"}
                            </button>
                        </div>
                        {disbursementBalanceError ? (
                            <p role="alert" style={{ color: "#ff5252" }}>{disbursementBalanceError}</p>
                        ) : disbursementBalanceLoading && disbursementBalance === null ? (
                            <p>Loading balance…</p>
                        ) : disbursementBalance !== null ? (
                            <>
                                {formatDisbursementBalance(disbursementBalance) !== null ? (
                                    <div className="stat-value">{formatDisbursementBalance(disbursementBalance)}</div>
                                ) : (
                                    <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                                        {typeof disbursementBalance === "string"
                                            ? disbursementBalance
                                            : JSON.stringify(disbursementBalance, null, 2)}
                                    </pre>
                                )}
                            </>
                        ) : (
                            <p>Balance is not available yet.</p>
                        )}
                    </div>
                )}
                {section === "sms-balance" && (
                    <div className="card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                            <div>
                                <h3 style={{ margin: 0 }}>NextSMS Balance</h3>
                                <p style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.85rem" }}>
                                    Live balance from NextSMS provider. Admin-only. Separate from tenant SMS credits.
                                </p>
                            </div>
                            <button className="btn btn-ghost" onClick={loadSmsBalance} disabled={smsBalanceLoading}>
                                {smsBalanceLoading ? "Checking..." : "Refresh"}
                            </button>
                        </div>
                        {smsBalanceError ? (
                            <p role="alert" style={{ color: "#ff5252" }}>{smsBalanceError}</p>
                        ) : smsBalanceLoading && smsBalance === null ? (
                            <p>Loading balance…</p>
                        ) : smsBalance !== null ? (
                            <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                                {typeof smsBalance === "string" ? smsBalance : JSON.stringify(smsBalance, null, 2)}
                            </pre>
                        ) : (
                            <p>Click Refresh to load the current NextSMS balance.</p>
                        )}
                    </div>
                )}
                {section === "system-revenue" && (
                    <div className="card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                            <div>
                                <h3 style={{ margin: 0 }}>Recorded System Revenue</h3>
                                <p style={{ color: "rgba(255,255,255,0.55)", fontSize: "0.85rem" }}>
                                    Successful withdrawal commissions plus completed subscription payments. This is a revenue report, not a live cash balance.
                                </p>
                            </div>
                            <button className="btn btn-ghost" onClick={loadSystemRevenue} disabled={systemRevenueLoading}>
                                {systemRevenueLoading ? "Loading..." : "Refresh"}
                            </button>
                        </div>
                        {systemRevenueError ? (
                            <p role="alert" style={{ color: "#ff5252" }}>{systemRevenueError}</p>
                        ) : systemRevenue ? (
                            <>
                                <div className="stats-grid">
                                    <div className="stat-card">
                                        <div className="stat-label">NetKitonga withdrawal share (2.4%)</div>
                                        <div className="stat-value">{fmt(systemRevenue.withdrawal_commissions)}</div>
                                        <div>{systemRevenue.successful_withdrawals} successful withdrawals</div>
                                    </div>
                                    <div className="stat-card">
                                        <div className="stat-label">Completed subscriptions</div>
                                        <div className="stat-value">{fmt(systemRevenue.subscription_payments)}</div>
                                        <div>{systemRevenue.successful_subscriptions} completed payments</div>
                                    </div>
                                    <div className="stat-card">
                                        <div className="stat-label">SMS credit purchases</div>
                                        <div className="stat-value">{fmt(systemRevenue.sms_purchases)}</div>
                                    </div>
                                    <div className="stat-card">
                                        <div className="stat-label">Pending/completed cashouts reserved</div>
                                        <div className="stat-value">{fmt(systemRevenue.cashouts_reserved)}</div>
                                    </div>
                                    <div className="stat-card">
                                        <div className="stat-label">Available to cash out</div>
                                        <div className="stat-value">{fmt(systemRevenue.available_balance)}</div>
                                    </div>
                                </div>
                                <div className="card" style={{ marginTop: 16 }}>
                                    <h3 style={{ marginTop: 0 }}>Withdraw NetKitonga Earnings</h3>
                                     <p>
                                         Enter the gross amount to debit from recorded earnings. This includes withdrawal
                                         commissions, completed subscription payments, and SMS credit purchases. AzamPay’s
                                         1.1% fee is estimated from that amount and deducted before the payout. Confirm
                                         settled funds are available in the AzamPay disbursement account; collection funds
                                         may need settlement first.
                                     </p>
                                    <form onSubmit={handleSystemCashout} style={{ display: "grid", gap: 10, maxWidth: 560 }}>
                                        <input
                                            className="form-input"
                                            type="number"
                                            min="0.01"
                                            max={systemRevenue.available_balance}
                                            step="0.01"
                                            placeholder="Gross amount to debit (TZS)"
                                            value={cashoutForm.gross_amount}
                                            onChange={(event) => setCashoutForm({ ...cashoutForm, gross_amount: event.target.value })}
                                            required
                                        />
                                        <input
                                            className="form-input"
                                            type="tel"
                                            maxLength={30}
                                            placeholder="Recipient mobile-money number"
                                            value={cashoutForm.recipient_number}
                                            onChange={(event) => setCashoutForm({ ...cashoutForm, recipient_number: event.target.value })}
                                            required
                                        />
                                        <select
                                            className="form-input"
                                            value={cashoutForm.payout_provider}
                                            onChange={(event) => setCashoutForm({ ...cashoutForm, payout_provider: event.target.value })}
                                        >
                                            <option value="Mpesa">M-Pesa</option>
                                            <option value="Airtel">Airtel Money</option>
                                            <option value="Tigo">Tigo Pesa</option>
                                            <option value="Halopesa">HaloPesa</option>
                                            <option value="Azampesa">AzamPesa</option>
                                        </select>
                                        <input
                                            className="form-input"
                                            type="password"
                                            autoComplete="current-password"
                                            placeholder="Confirm admin password"
                                            value={cashoutForm.password}
                                            onChange={(event) => setCashoutForm({ ...cashoutForm, password: event.target.value })}
                                            required
                                        />
                                        <button className="btn" type="submit" disabled={cashoutSubmitting || Number(cashoutForm.gross_amount) > systemRevenue.available_balance}>
                                            {cashoutSubmitting ? "Submitting..." : "Withdraw system earnings"}
                                        </button>
                                    </form>
                                </div>
                                <div className="card" style={{ marginTop: 16 }}>
                                    <h3 style={{ marginTop: 0 }}>Recent System Cashouts</h3>
                                    {systemRevenue.cashouts?.length ? (
                                        <div className="table-wrapper">
                                            <table>
                                                <thead><tr><th>Date</th><th>Gross debit</th><th>Fee</th><th>Net payout</th><th>Recipient</th><th>Provider</th><th>Status</th><th>Reference</th></tr></thead>
                                                <tbody>
                                                    {systemRevenue.cashouts.map((cashout) => (
                                                        <tr key={cashout.id}>
                                                            <td>{cashout.created_at ? new Date(cashout.created_at).toLocaleString() : "-"}</td>
                                                            <td>{fmt(cashout.gross_amount)}</td>
                                                            <td>{fmt(cashout.fee_amount)}</td>
                                                            <td>{fmt(cashout.net_amount)}</td>
                                                            <td>{cashout.recipient_number}</td>
                                                            <td>{cashout.payout_provider}</td>
                                                            <td>{cashout.status}</td>
                                                            <td>{cashout.transaction_reference || "-"}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    ) : <p>No system cashouts yet.</p>}
                                </div>
                            </>
                        ) : (
                            <p>{systemRevenueLoading ? "Loading recorded revenue..." : "Revenue is not available yet."}</p>
                        )}
                    </div>
                )}

                {section === "sessions" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>All Sessions</h3>
                        {sessions.length > 0 && (
                            <div style={{ marginBottom: 10, display: "flex", gap: 8, alignItems: "center" }}>
                                <span style={{ fontSize: "0.75rem", color: "rgba(255,255,255,0.6)", whiteSpace: "nowrap" }}>
                                    ⚠️ Bulk actions:
                                </span>
                                <button className="btn btn-ghost" onClick={() => {
                                    if (window.confirm("Delete ALL session history? This cannot be undone.")) {
                                        handleAction(`/admin/sessions/history`, { method: "DELETE" }, { refresh: loadSessions });
                                    }
                                }}>Delete All History</button>
                            </div>
                        )}
                        {sessions.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No sessions found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Tenant</th><th>Router</th><th>Buyer MAC</th><th>IP</th><th>Status</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {sessions.map((s) => (
                                        <tr key={s.id}><td>{s.id}</td><td>{s.business_name}</td><td>{s.router_name}</td><td>{s.buyer_mac}</td><td>{s.assigned_ip}</td><td>{s.status}</td>
                                        <td>
                                            <button className="btn btn-ghost" onClick={() => handleAction(`/admin/sessions/terminate`, { body: { session_id: s.session_id } }, { refresh: loadSessions })}>Terminate</button>{" "}
                                            <button className="btn btn-ghost" onClick={() => handleAction(`/admin/sessions/${s.session_id}`, { method: "DELETE" }, { refresh: loadSessions })}>Delete</button>
                                        </td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "admins" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>Admin Accounts</h3>
                        <form onSubmit={handleCreateAdmin} style={{ marginBottom: 16, display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "rgba(255,255,255,0.7)" }}>Name</label>
                                <input
                                    className={`form-input ${newAdminErrors.name ? "error" : ""}`}
                                    placeholder="Name (min 2 chars)"
                                    value={newAdmin.name}
                                    onChange={(e) => {
                                        setNewAdmin({ ...newAdmin, name: e.target.value });
                                        if (newAdminErrors.name) setNewAdminErrors({ ...newAdminErrors, name: "" });
                                    }}
                                    required
                                />
                                {newAdminErrors.name && <span style={{ color: "#ff6b6b", fontSize: "0.7rem" }}>{newAdminErrors.name}</span>}
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "rgba(255,255,255,0.7)" }}>Email</label>
                                <input
                                    className={`form-input ${newAdminErrors.email ? "error" : ""}`}
                                    type="email"
                                    placeholder="you@example.com"
                                    value={newAdmin.email}
                                    onChange={(e) => {
                                        setNewAdmin({ ...newAdmin, email: e.target.value });
                                        if (newAdminErrors.email) setNewAdminErrors({ ...newAdminErrors, email: "" });
                                    }}
                                    required
                                />
                                {newAdminErrors.email && <span style={{ color: "#ff6b6b", fontSize: "0.7rem" }}>{newAdminErrors.email}</span>}
                                <span style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.65rem" }}>Valid email required</span>
                            </div>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                <label style={{ fontSize: "0.75rem", fontWeight: 600, color: "rgba(255,255,255,0.7)" }}>Password</label>
                                <input
                                    className={`form-input ${newAdminErrors.password ? "error" : ""}`}
                                    type="password"
                                    placeholder="••••••••"
                                    value={newAdmin.password}
                                    onChange={(e) => {
                                        setNewAdmin({ ...newAdmin, password: e.target.value });
                                        if (newAdminErrors.password) setNewAdminErrors({ ...newAdminErrors, password: "" });
                                    }}
                                    required
                                />
                                {newAdminErrors.password && <span style={{ color: "#ff6b6b", fontSize: "0.7rem" }}>{newAdminErrors.password}</span>}
                                <div style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.65rem" }}>
                                    • 8+ characters<br />
                                    • At least one uppercase<br />
                                    • At least one lowercase<br />
                                    • At least one digit
                                </div>
                            </div>
                            <button type="submit" className="btn">Create Admin</button>
                        </form>
                        {admins.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No admins found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Created At</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {admins.map((a) => (
                                        <tr key={a.id}><td>{a.id}</td><td>{a.name}</td><td>{a.email}</td><td>{new Date(a.created_at).toLocaleDateString()}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/admins/${a.id}`, { method: "DELETE" }, { refresh: loadAdmins })}>Delete</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}

                {section === "logs" && (
                    <div className="card">
                        <h3 style={{ marginTop: 0 }}>System Logs</h3>
                        {logs.length === 0 ? <p style={{ color: "rgba(255,255,255,0.4)" }}>No logs found.</p> : (
                            <div className="table-wrapper">
                                <table>
                                <thead><tr><th>ID</th><th>Action</th><th>Entity</th><th>Entity ID</th><th>Tenant</th><th>Created At</th><th>Actions</th></tr></thead>
                                <tbody>
                                    {logs.map((log) => (
                                        <tr key={log.id}><td>{log.id}</td><td>{log.action}</td><td>{log.entity_type}</td><td>{log.entity_id ?? "-"}</td><td>{log.business_name || `Tenant ${log.tenant_id || "-"}`}</td><td>{log.created_at ? new Date(log.created_at).toLocaleString() : "-"}</td>
                                        <td><button className="btn btn-ghost" onClick={() => handleAction(`/admin/logs/${log.id}`, { method: "DELETE" }, { refresh: loadLogs })}>Delete</button></td></tr>
                                    ))}
                                </tbody>
                            </table>
                            </div>
                        )}
                    </div>
                )}
            </div>
            </main>
        </div>
    );
}

export default Admin;
