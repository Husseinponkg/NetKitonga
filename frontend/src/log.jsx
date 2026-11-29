import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_BASE_URL } from "./api";
import { saveTenantUser, clearTenantSession } from "./session";

function OutlineIcon({ name, size = 20 }) {
    const common = {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: 1.7,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": true,
        focusable: "false",
    };

    if (name === "wifi") {
        return (
            <svg {...common}>
                <path d="M3.5 8.8a13.2 13.2 0 0 1 17 0" />
                <path d="M6.8 12.2a8.1 8.1 0 0 1 10.4 0" />
                <path d="M10 15.5a3.2 3.2 0 0 1 4 0" />
                <path d="M12 19h.01" />
            </svg>
        );
    }

    return (
        <svg {...common}>
            <rect x="5" y="2.8" width="14" height="18.4" rx="2.2" />
            <path d="M10 17.7h4" />
        </svg>
    );
}

function Login() {
    const navigate = useNavigate();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [passwordStrength, setPasswordStrength] = useState(0);
    const [businessName, setBusinessName] = useState("");
    const [systemName, setSystemName] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [loginType, setLoginType] = useState("tenant");
    const [isRegistering, setIsRegistering] = useState(false);
    const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [acceptedRefund, setAcceptedRefund] = useState(false);
    const [loginErrors, setLoginErrors] = useState({ email: "", password: "" });
    const [registerErrors, setRegisterErrors] = useState({ businessName: "", systemName: "", email: "", password: "", confirmPassword: "", phoneNumber: "" });

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        // Frontend validation rules (match backend)
        const errors = { email: "", password: "" };
        let hasError = false;

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.email = "Enter a valid email address";
            hasError = true;
        }
        if (!password) {
            errors.password = "Password is required";
            hasError = true;
        } else {
            if (password.length < 8) {
                errors.password = "Password must be at least 8 characters";
                hasError = true;
            } else {
                if (!/[A-Z]/.test(password)) {
                    errors.password = "Password must contain at least one uppercase letter";
                    hasError = true;
                }
                if (!/[a-z]/.test(password)) {
                    errors.password = "Password must contain at least one lowercase letter";
                    hasError = true;
                }
                if (!/\d/.test(password)) {
                    errors.password = "Password must contain at least one digit";
                    hasError = true;
                }
                if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
                    errors.password = "Password must contain at least one special character";
                    hasError = true;
                }
            }
        }

        setLoginErrors(errors);
        if (hasError) {
            setLoading(false);
            return;
        }

        try {
            const isAdmin = loginType === "admin";
            const endpoint = isAdmin ? "/admin/login" : "/auth/login";

            const response = await fetch(`${API_BASE_URL}${endpoint}`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ email, password }),
            });

            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(data.detail || data.message || "Failed to login");
            }

            if (isAdmin) {
                if (data.admin) {
                    localStorage.setItem("adminUser", JSON.stringify(data.admin));
                }
                if (data.token) {
                    localStorage.setItem("adminToken", data.token);
                }
                navigate("/admin");
            } else {
                if (data.user) {
                    saveTenantUser(data.user);
                }
                navigate("/dashboard");
            }
        } catch (error) {
            console.error("Error during login:", error);
            setError(error.message);
        } finally {
            setLoading(false);
        }
    };

    const handleRegister = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        if (!acceptedPrivacy) {
            setError("Please accept the Privacy Policy before creating your account.");
            setLoading(false);
            return;
        }

        if (!acceptedTerms) {
            setError("Please accept the Terms & Conditions before creating your account.");
            setLoading(false);
            return;
        }

        if (!acceptedRefund) {
            setError("Please accept the Refund Policy before creating your account.");
            setLoading(false);
            return;
        }

        if (!businessName.trim() || !systemName.trim() || !email.trim() || !password.trim()) {
            setError("Please fill in all fields");
            setLoading(false);
            return;
        }

        if (password !== confirmPassword) {
            setError("Passwords do not match");
            setLoading(false);
            return;
        }

        // Frontend validation rules (match backend)
        const regErrors = { businessName: "", systemName: "", email: "", password: "", confirmPassword: "", phoneNumber: "" };
        let hasRegError = false;

        if (!businessName || businessName.trim().length < 2) {
            regErrors.businessName = "Business name must be at least 2 characters";
            hasRegError = true;
        }
        if (!systemName || systemName.trim().length < 2) {
            regErrors.systemName = "System name must be at least 2 characters";
            hasRegError = true;
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            regErrors.email = "Enter a valid email address";
            hasRegError = true;
        }
        if (!password) {
            regErrors.password = "Password is required";
            hasRegError = true;
        } else {
            if (password.length < 8) {
                regErrors.password = "Password must be at least 8 characters";
                hasRegError = true;
            }
            if (!/[A-Z]/.test(password)) {
                regErrors.password = "Password must contain at least one uppercase letter";
                hasRegError = true;
            }
            if (!/[a-z]/.test(password)) {
                regErrors.password = "Password must contain at least one lowercase letter";
                hasRegError = true;
            }
            if (!/\d/.test(password)) {
                regErrors.password = "Password must contain at least one digit";
                hasRegError = true;
            }
            if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password)) {
                regErrors.password = "Password must contain at least one special character (!@#$%^&* etc.)";
                hasRegError = true;
            }
        }
        if (password !== confirmPassword) {
            regErrors.confirmPassword = "Passwords do not match";
            hasRegError = true;
        }
        if (phoneNumber && phoneNumber.trim() && !/^\+?\d{7,15}$/.test(phoneNumber.trim().replace(/\s/g, ""))) {
            regErrors.phoneNumber = "Enter a valid phone number (7-15 digits)";
            hasRegError = true;
        }

        setRegisterErrors(regErrors);
        if (hasRegError) {
            setLoading(false);
            return;
        }

        try {
            const response = await fetch(`${API_BASE_URL}/auth/register`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    business_name: businessName.trim(),
                    system_name: systemName.trim(),
                    email: email.trim(),
                    phone_number: phoneNumber.trim(),
                    password: password,
                }),
            });

            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                throw new Error(data.detail || data.message || "Registration failed");
            }

            setError(null);
            setIsRegistering(false);
            setEmail(email.trim());
            setPassword("");
            setBusinessName("");
            setSystemName("");
            setPhoneNumber("");
            setConfirmPassword("");
            setAcceptedPrivacy(false);
            setAcceptedTerms(false);
            setAcceptedRefund(false);
            alert("Registration successful! Please sign in with your credentials.");
        } catch (error) {
            console.error("Error during registration:", error);
            setError(error.message);
        } finally {
            setLoading(false);
        }
    };

    const switchToAdmin = () => {
        setLoginType("admin");
        setError(null);
        setIsRegistering(false);
    };

    const switchToTenant = () => {
        setLoginType("tenant");
        setError(null);
        setIsRegistering(false);
    };

    const showRegister = () => {
        setIsRegistering(true);
        setError(null);
    };

    const showLogin = () => {
        setIsRegistering(false);
        setError(null);
    };

    return (
        <div style={{
            minHeight: "100vh",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            background: "linear-gradient(135deg, #0f0f0f 0%, #1a1a1a 100%)",
            fontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
            padding: "16px",
            margin: 0,
        }}>
            <style>{`
                * {
                    box-sizing: border-box;
                }

                body {
                    margin: 0;
                    padding: 0;
                }

                @keyframes fadeIn {
                    from {
                        opacity: 0;
                        transform: translateY(20px);
                    }
                    to {
                        opacity: 1;
                        transform: translateY(0);
                    }
                }

                @keyframes spin {
                    0% {
                        transform: rotate(0deg);
                    }
                    100% {
                        transform: rotate(360deg);
                    }
                }

                .login-container {
                    width: 100%;
                    max-width: 420px;
                    animation: fadeIn 0.6s ease-out;
                }

                .logo-section {
                    margin-bottom: 32px;
                    text-align: center;
                }

                .logo {
                    font-size: 2.8rem;
                    margin-bottom: 12px;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    color: #ffffff;
                }

                .brand-name {
                    font-size: 2.4rem;
                    font-weight: 700;
                    color: #ffffff;
                    margin: 0;
                    letter-spacing: "-0.5px";
                }

                .brand-subtitle {
                    font-size: 0.9rem;
                    color: #b3b3b3;
                    margin-top: 6px;
                    font-weight: 500;
                }

                .login-box {
                    background: rgba(25, 25, 25, 0.95);
                    border: 1px solid rgba(255, 255, 255, 0.1);
                    border-radius: 8px;
                    padding: 32px;
                    backdrop-filter: blur(10px);
                    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
                }

                .login-title {
                    font-size: 1.8rem;
                    font-weight: 700;
                    color: #ffffff;
                    margin: 0 0 8px 0;
                }

                .login-description {
                    font-size: 0.9rem;
                    color: #b3b3b3;
                    margin: 0 0 28px 0;
                    line-height: 1.5;
                }

                .form-group {
                    margin-bottom: 18px;
                }

                .form-group label {
                    display: block;
                    font-size: 0.85rem;
                    font-weight: 600;
                    color: #e5e5e5;
                    margin-bottom: 8px;
                    letter-spacing: 0.3px;
                }

                .form-group input {
                    width: 100%;
                    padding: 14px 16px;
                    font-size: 1rem;
                    font-family: 'Inter', system-ui, sans-serif;
                    background: rgba(51, 51, 51, 0.8);
                    border: 1px solid rgba(255, 255, 255, 0.15);
                    border-radius: 6px;
                    color: #ffffff;
                    transition: all 0.3s ease;
                    outline: none;
                }

                .form-input.error {
                    border-color: #ff5252;
                }

                .form-input.error:focus {
                    border-color: #ff5252;
                    box-shadow: 0 0 0 3px rgba(255, 82, 82, 0.2);
                }

                .input-with-icon {
                    position: relative;
                    display: flex;
                    align-items: center;
                }

                .input-icon {
                    position: absolute;
                    left: 13px;
                    display: inline-flex;
                    align-items: center;
                    color: #a3a3a3;
                    pointer-events: none;
                }

                .input-with-icon input {
                    padding-left: 42px;
                }

                .form-group input::placeholder {
                    color: #808080;
                }

                .form-group input:focus {
                    background: rgba(51, 51, 51, 1);
                    border-color: rgba(229, 9, 20, 0.5);
                    box-shadow: 0 0 0 3px rgba(229, 9, 20, 0.1);
                }

                .login-button {
                    width: 100%;
                    padding: 12px 16px;
                    font-size: 1.05rem;
                    font-weight: 600;
                    font-family: 'Inter', system-ui, sans-serif;
                    background: linear-gradient(135deg, #e50914 0%, #c20812 100%);
                    color: #ffffff;
                    border: none;
                    border-radius: 6px;
                    cursor: pointer;
                    transition: all 0.3s ease;
                    display: flex;
                    justify-content: center;
                    align-items: center;
                    gap: 10px;
                    letter-spacing: 0.5px;
                    margin-top: 12px;
                }

                .login-button:hover:not(:disabled) {
                    background: linear-gradient(135deg, #f20916 0%, #d40a16 100%);
                    transform: translateY(-2px);
                    box-shadow: 0 8px 24px rgba(229, 9, 20, 0.35);
                }

                .login-button:active:not(:disabled) {
                    transform: translateY(0);
                }

                .login-button:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }

                .spinner {
                    width: 18px;
                    height: 18px;
                    border: 2px solid rgba(255, 255, 255, 0.3);
                    border-top-color: #ffffff;
                    border-radius: 50%;
                    animation: spin 0.8s linear infinite;
                }

                .error-message {
                    background: rgba(229, 9, 20, 0.15);
                    border: 1px solid rgba(229, 9, 20, 0.3);
                    border-radius: 6px;
                    padding: 12px 16px;
                    color: #ff6b6b;
                    font-size: 0.9rem;
                    font-weight: 500;
                    margin-top: 14px;
                    text-align: center;
                    animation: fadeIn 0.3s ease-out;
                }

                .toggle-section {
                    margin-top: 24px;
                    display: flex;
                    justify-content: center;
                    gap: 8px;
                }

                .toggle-button {
                    padding: 8px 14px;
                    border-radius: 6px;
                    border: 1px solid rgba(255, 255, 255, 0.2);
                    background: transparent;
                    color: #ffffff;
                    cursor: pointer;
                    font-weight: 700;
                    font-size: 0.85rem;
                    transition: all 0.2s ease;
                }

                .toggle-button.active {
                    background: #e50914;
                    border-color: #e50914;
                }

                .toggle-button:hover:not(.active) {
                    border-color: rgba(229, 9, 20, 0.5);
                    color: #ffffff;
                }

                .info-section {
                    margin-top: 28px;
                    padding-top: 24px;
                    border-top: 1px solid rgba(255, 255, 255, 0.1);
                    text-align: center;
                }

                .info-text {
                    font-size: 0.85rem;
                    color: #808080;
                    line-height: 1.6;
                    margin: 0;
                }

                .info-text strong {
                    color: #e5e5e5;
                    font-weight: 600;
                }

                /* Tablet and smaller */
                @media (max-width: 768px) {
                    .login-container {
                        max-width: 100%;
                    }

                    .logo {
                        font-size: 2.4rem;
                    }

                    .brand-name {
                        font-size: 2rem;
                    }

                    .login-box {
                        padding: 28px 24px;
                    }

                    .login-title {
                        font-size: 1.6rem;
                    }
                }

                /* Mobile */
                @media (max-width: 480px) {
                    .login-container {
                        max-width: 100%;
                    }

                    .logo-section {
                        margin-bottom: 24px;
                    }

                    .logo {
                        font-size: 2rem;
                    }

                    .brand-name {
                        font-size: 1.6rem;
                    }

                    .brand-subtitle {
                        font-size: 0.85rem;
                    }

                    .login-box {
                        padding: 24px 20px;
                        border-radius: 6px;
                    }

                    .login-title {
                        font-size: 1.4rem;
                        margin-bottom: 6px;
                    }

                    .login-description {
                        font-size: 0.85rem;
                        margin-bottom: 22px;
                    }

                    .form-group {
                        margin-bottom: 16px;
                    }

                    .form-group input {
                        padding: 12px 14px;
                        font-size: 1rem;
                    }

                    .login-button {
                        padding: 11px 14px;
                        font-size: 1rem;
                    }

                    .info-section {
                        margin-top: 22px;
                        padding-top: 18px;
                    }

                    .info-text {
                        font-size: 0.8rem;
                    }
                }

                /* Extra small devices */
                @media (max-width: 360px) {
                    .logo {
                        font-size: 1.8rem;
                    }

                    .brand-name {
                        font-size: 1.4rem;
                    }

                    .login-box {
                        padding: 20px 16px;
                    }

                    .login-title {
                        font-size: 1.2rem;
                    }

                    .form-group input {
                        padding: 11px 12px;
                        font-size: 0.95rem;
                    }
                }
            `}</style>

            <div className="login-container">
                <div className="logo-section">
                    <div className="logo"><OutlineIcon name="wifi" size={42} /></div>
                    <h1 className="brand-name">Net Kitonga</h1>
                    <p className="brand-subtitle">Hotspot Supply Co.</p>
                </div>

                <div className="login-box">
                    <h2 className="login-title">{isRegistering ? "Create Account" : (loginType === "admin" ? "Admin Sign In" : "Sign In")}</h2>
                    <p className="login-description">
                        {isRegistering
                            ? "Register your business to get started"
                            : (loginType === "admin"
                                ? "Enter your admin credentials to manage the system"
                                : "Enter your email and password to access your account")}
                    </p>

                    {!isRegistering ? (
                        <form onSubmit={handleSubmit}>
                            <div className="form-group">
                                <label htmlFor="email">Email</label>
                                <input
                                    className={`form-input ${loginErrors.email ? "error" : ""}`}
                                    id="email"
                                    type="email"
                                    placeholder="you@example.com"
                                    value={email}
                                    onChange={(e) => {
                                        setEmail(e.target.value);
                                        if (loginErrors.email) setLoginErrors({ ...loginErrors, email: "" });
                                    }}
                                    required
                                />
                                {loginErrors.email && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{loginErrors.email}</span>}
                            </div>

                            <div className="form-group">
                                <label htmlFor="password">Password</label>
                                <input
                                    className={`form-input ${loginErrors.password ? "error" : ""}`}
                                    id="password"
                                    type="password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => {
                                        setPassword(e.target.value);
                                        if (loginErrors.password) setLoginErrors({ ...loginErrors, password: "" });
                                    }}
                                    required
                                />
                                {loginErrors.password && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{loginErrors.password}</span>}
                                <span style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.65rem", marginTop: "4px", display: "block" }}>
                                    • 8+ characters<br />
                                    • Uppercase + lowercase + digit<br />
                                    • Special character (!@#$%^&*)
                                </span>
                            </div>

                            <button
                                type="submit"
                                className="login-button"
                                disabled={loading}
                            >
                                {loading ? (
                                    <>
                                        <span className="spinner"></span>
                                        {loginType === "admin" ? "Signing in..." : "Signing in..."}
                                    </>
                                ) : (
                                    loginType === "admin" ? "Admin Sign In" : "Sign In"
                                )}
                            </button>
                        </form>
                    ) : (
                        <form onSubmit={handleRegister}>
                            <div className="form-group">
                                <label htmlFor="businessName">Business Name</label>
                                <input
                                    className={`form-input ${registerErrors.businessName ? "error" : ""}`}
                                    id="businessName"
                                    type="text"
                                    placeholder="Your Business Name"
                                    value={businessName}
                                    onChange={(e) => {
                                        setBusinessName(e.target.value);
                                        if (registerErrors.businessName) setRegisterErrors({ ...registerErrors, businessName: "" });
                                    }}
                                    required
                                />
                                {registerErrors.businessName && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{registerErrors.businessName}</span>}
                            </div>

                            <div className="form-group">
                                <label htmlFor="systemName">System Name</label>
                                <input
                                    className={`form-input ${registerErrors.systemName ? "error" : ""}`}
                                    id="systemName"
                                    type="text"
                                    placeholder="My Hotspot"
                                    value={systemName}
                                    onChange={(e) => {
                                        setSystemName(e.target.value);
                                        if (registerErrors.systemName) setRegisterErrors({ ...registerErrors, systemName: "" });
                                    }}
                                    required
                                />
                                {registerErrors.systemName && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{registerErrors.systemName}</span>}
                            </div>

                            <div className="form-group">
                                <label htmlFor="regEmail">Email</label>
                                <input
                                    className={`form-input ${registerErrors.email ? "error" : ""}`}
                                    id="regEmail"
                                    type="email"
                                    placeholder="you@example.com"
                                    value={email}
                                    onChange={(e) => {
                                        setEmail(e.target.value);
                                        if (registerErrors.email) setRegisterErrors({ ...registerErrors, email: "" });
                                    }}
                                    required
                                />
                                {registerErrors.email && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{registerErrors.email}</span>}
                                <span style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.65rem", marginTop: "4px", display: "block" }}>Valid email required</span>
                            </div>

                            <div className="form-group">
                                <label htmlFor="regPassword">Password</label>
                                <input
                                    className={`form-input ${registerErrors.password ? "error" : ""}`}
                                    id="regPassword"
                                    type="password"
                                    placeholder="••••••••"
                                    value={password}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setPassword(val);
                                        // Compute password strength percentage
                                        let strength = 0;
                                        if (val.length >= 8) strength += 25;
                                        if (/[A-Z]/.test(val)) strength += 25;
                                        if (/[a-z]/.test(val)) strength += 25;
                                        if (/\d/.test(val)) strength += 12.5;
                                        if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(val)) strength += 12.5;
                                        setPasswordStrength(Math.min(strength, 100));
                                        if (registerErrors.password) setRegisterErrors({ ...registerErrors, password: "" });
                                    }}
                                    required
                                />
                                {registerErrors.password && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{registerErrors.password}</span>}
                                <div style={{ color: "rgba(255,255,255,0.35)", fontSize: "0.65rem", marginTop: "4px", display: "block" }}>
                                    • 8+ characters<br />
                                    • Uppercase + lowercase + digit<br />
                                    • Special character (!@#$%^&*)
                                </div>
                                <div style={{ width: "100%", height: "6px", background: "rgba(255,255,255,0.1)", borderRadius: "3px", marginTop: "6px", overflow: "hidden" }}>
                                    <div style={{ width: `${passwordStrength}%`, height: "100%", background: passwordStrength < 50 ? "#ff6b6b" : passwordStrength < 75 ? "#ffb347" : "#4ade80", borderRadius: "3px", transition: "width 0.3s ease" }}></div>
                                </div>
                                <div style={{ color: "rgba(255,255,255,0.5)", fontSize: "0.65rem", marginTop: "2px", textAlign: "right" }}>
                                    Strength: {passwordStrength}%
                                </div>
                            </div>

                            <div className="form-group">
                                <label htmlFor="confirmPassword">Confirm Password</label>
                                <input
                                    className={`form-input ${registerErrors.confirmPassword ? "error" : ""}`}
                                    id="confirmPassword"
                                    type="password"
                                    placeholder="••••••••"
                                    value={confirmPassword}
                                    onChange={(e) => {
                                        setConfirmPassword(e.target.value);
                                        if (registerErrors.confirmPassword) setRegisterErrors({ ...registerErrors, confirmPassword: "" });
                                    }}
                                    required
                                />
                                {registerErrors.confirmPassword && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{registerErrors.confirmPassword}</span>}
                            </div>

                            <div className="form-group">
                                <label htmlFor="regPhoneNumber">Phone Number</label>
                                <div className="input-with-icon">
                                    <span className="input-icon">
                                        <OutlineIcon name="phone" size={18} />
                                    </span>
                                    <input
                                        className={`form-input ${registerErrors.phoneNumber ? "error" : ""}`}
                                        id="regPhoneNumber"
                                        name="phone_number"
                                        type="tel"
                                        placeholder="e.g. 0712345678"
                                        value={phoneNumber}
                                        onChange={(e) => {
                                            setPhoneNumber(e.target.value);
                                            if (registerErrors.phoneNumber) setRegisterErrors({ ...registerErrors, phoneNumber: "" });
                                        }}
                                        autoComplete="tel"
                                    />
                                </div>
                                {registerErrors.phoneNumber && <span style={{ color: "#ff6b6b", fontSize: "0.7rem", marginTop: "4px", display: "block" }}>{registerErrors.phoneNumber}</span>}
                            </div>

                            <button
                                type="submit"
                                className="login-button"
                                disabled={loading}
                            >
                                {loading ? (
                                    <>
                                        <span className="spinner"></span>
                                        Creating Account...
                                    </>
                                ) : (
                                    "Create Account"
                                )}
                            </button>

                            <div style={{
                                marginTop: "18px",
                                display: "flex",
                                alignItems: "flex-start",
                                gap: "10px",
                                textAlign: "left",
                                fontSize: "0.88rem",
                                lineHeight: "1.6",
                                color: "#d1d5db",
                            }}>
                                <input
                                    id="acceptedPrivacy"
                                    type="checkbox"
                                    checked={acceptedPrivacy}
                                    onChange={(e) => setAcceptedPrivacy(e.target.checked)}
                                    style={{
                                        width: "17px",
                                        height: "17px",
                                        marginTop: "3px",
                                        flexShrink: 0,
                                        accentColor: "#e50914",
                                        cursor: "pointer",
                                    }}
                                />
                                <label
                                    htmlFor="acceptedPrivacy"
                                    style={{ cursor: "pointer" }}
                                >
                                    I have read and agree to the{" "}
                                    <a
                                        href="/privacy-policy"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            color: "#ff4d57",
                                            fontWeight: 700,
                                            textDecoration: "underline",
                                        }}
                                    >
                                        Privacy Policy
                                    </a>.
                                </label>
                            </div>

                            <div style={{
                                marginTop: "14px",
                                display: "flex",
                                alignItems: "flex-start",
                                gap: "10px",
                                textAlign: "left",
                                fontSize: "0.88rem",
                                lineHeight: "1.6",
                                color: "#d1d5db",
                            }}>
                                <input
                                    id="acceptedTerms"
                                    type="checkbox"
                                    checked={acceptedTerms}
                                    onChange={(e) => {
                                        setAcceptedTerms(e.target.checked);
                                        if (e.target.checked) setError(null);
                                    }}
                                    style={{
                                        width: "17px",
                                        height: "17px",
                                        marginTop: "3px",
                                        flexShrink: 0,
                                        accentColor: "#e50914",
                                        cursor: "pointer",
                                    }}
                                />
                                <label
                                    htmlFor="acceptedTerms"
                                    style={{ cursor: "pointer" }}
                                >
                                    I have read and agree to the{" "}
                                    <a
                                        href="/terms-and-conditions"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            color: "#ff4d57",
                                            fontWeight: 700,
                                            textDecoration: "underline",
                                        }}
                                    >
                                        Terms & Conditions
                                    </a>.
                                </label>
                            </div>

                            <div style={{
                                marginTop: "14px",
                                display: "flex",
                                alignItems: "flex-start",
                                gap: "10px",
                                textAlign: "left",
                                fontSize: "0.88rem",
                                lineHeight: "1.6",
                                color: "#d1d5db",
                            }}>
                                <input
                                    id="acceptedRefund"
                                    type="checkbox"
                                    checked={acceptedRefund}
                                    onChange={(e) => {
                                        setAcceptedRefund(e.target.checked);
                                        if (e.target.checked) setError(null);
                                    }}
                                    style={{
                                        width: "17px",
                                        height: "17px",
                                        marginTop: "3px",
                                        flexShrink: 0,
                                        accentColor: "#e50914",
                                        cursor: "pointer",
                                    }}
                                />
                                <label
                                    htmlFor="acceptedRefund"
                                    style={{ cursor: "pointer" }}
                                >
                                    I have read and agree to the{" "}
                                    <a
                                        href="/refund-policy"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        style={{
                                            color: "#ff4d57",
                                            fontWeight: 700,
                                            textDecoration: "underline",
                                        }}
                                    >
                                        Refund Policy
                                    </a>.
                                </label>
                            </div>

                        </form>
                    )}

                    {!isRegistering && (
                        <div className="toggle-section">
                            <button
                                type="button"
                                className={`toggle-button ${loginType === "tenant" ? "active" : ""}`}
                                onClick={switchToTenant}
                            >
                                Tenant
                            </button>
                            <button
                                type="button"
                                className={`toggle-button ${loginType === "admin" ? "active" : ""}`}
                                onClick={switchToAdmin}
                            >
                                Admin
                            </button>
                        </div>
                    )}

                    {error && (
                        <div className="error-message">
                            ⚠️ {error}
                        </div>
                    )}

                    <div className="info-section">
                        {isRegistering ? (
                            <p className="info-text">
                                Already have an account?{" "}
                                <button
                                    type="button"
                                    onClick={showLogin}
                                    style={{
                                        background: "none",
                                        border: "none",
                                        color: "#e50914",
                                        cursor: "pointer",
                                        fontWeight: 700,
                                        fontSize: "0.85rem",
                                        textDecoration: "underline",
                                        padding: 0,
                                    }}
                                >
                                    Sign in here
                                </button>
                            </p>
                        ) : (
                            <>
                                <p className="info-text">
                                    <strong>Not registered yet?</strong>{" "}
                                    <button
                                        type="button"
                                        onClick={showRegister}
                                        style={{
                                            background: "none",
                                            border: "none",
                                            color: "#e50914",
                                            cursor: "pointer",
                                            fontWeight: 700,
                                            fontSize: "0.85rem",
                                            textDecoration: "underline",
                                            padding: 0,
                                        }}
                                    >
                                        Register now
                                    </button>
                                </p>
                                <p className="info-text" style={{ marginTop: "8px" }}>
                                    <strong>Net Kitonga</strong> is your trusted partner in hotspot supply.
                                    We connect local businesses with premium quality essentials.
                                </p>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default Login;
