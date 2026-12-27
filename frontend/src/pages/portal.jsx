import React, { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { API_BASE_URL as API_ROOT } from "../api";
import { getStoredTenantUser, getTenantId as getSessionTenantId } from "../session";

/**
 * Parse a response body as JSON, but only when the server actually sent JSON.
 * Prevents "JSON.parse: unexpected character" when an API path falls through
 * to the SPA catchall and returns index.html with a 200 OK status.
 */
async function safeJson(response) {
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
        const text = await response.text();
        throw new Error(
            `Server returned non-JSON response (${contentType ||
                "unknown"}): ${text.slice(0, 200)}`
        );
    }
    return response.json();
}


const PORTAL_CSS = `
.kp-root, .kp-root * { box-sizing: border-box; }

html, body {
    margin: 0;
    padding: 0;
    background: #09090b;
    min-height: 100%;
}

.kp-root {
    --kp-bg: #09090b;
    --kp-card: #111113;
    --kp-raise: #18181b;
    --kp-line: #27272a;
    --kp-text: #f4f4f5;
    --kp-muted: #a1a1aa;
    --kp-faint: #71717a;
    --kp-red: #e50914;
    --kp-red-dark: #c20812;
    --kp-red-soft: rgba(229,9,20,0.12);
    --kp-green: #46d369;
    --kp-gold: #f5d77b;

    min-height: 100vh;
    min-height: 100dvh;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    background: var(--kp-bg);
    color: var(--kp-text);
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
    padding: 8px 8px calc(8px + env(safe-area-inset-bottom, 0px));
    position: relative;
    -webkit-font-smoothing: antialiased;
    -webkit-text-size-adjust: 100%;
}

.kp-root::before {
    content: "";
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 260px;
    background: radial-gradient(ellipse 70% 100% at 50% 0%, rgba(229,9,20,0.16), transparent 75%);
    pointer-events: none;
}

.kp-card {
    position: relative;
    width: 100%;
    max-width: 480px;
    background: var(--kp-card);
    border: 1px solid var(--kp-line);
    border-radius: 18px;
    padding: 10px 10px 10px;
    box-shadow: 0 20px 60px rgba(0,0,0,0.6);
    animation: kpEnter 0.4s ease-out both;
}

@keyframes kpEnter {
    from { opacity: 0; transform: translateY(10px); }
    to   { opacity: 1; transform: translateY(0); }
}
@keyframes kpFade {
    from { opacity: 0; }
    to   { opacity: 1; }
}
@keyframes kpSpin {
    to { transform: rotate(360deg); }
}

/* ---------- header ---------- */
.kp-header {
    display: flex;
    align-items: center;
    gap: 10px;
    padding-bottom: 8px;
    margin-bottom: 8px;
    border-bottom: 1px solid var(--kp-line);
    justify-content: center;
}
.kp-logo {
    flex-shrink: 0;
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: linear-gradient(135deg, #0ea5e9, #2563eb);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    box-shadow: 0 6px 20px rgba(14,165,233,0.28);
}
.kp-title {
    margin: 0;
    font-size: 1.15rem;
    line-height: 1.1;
    font-weight: 800;
    letter-spacing: -0.5px;
    color: #fff;
}
.kp-title .brand { color: var(--kp-red); }
.kp-tagline {
    margin: 1px 0 0;
    font-size: 0.7rem;
    color: var(--kp-muted);
}

/* ---------- message ---------- */
.kp-message {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin-bottom: 8px;
    padding: 8px 10px;
    border: 1px solid;
    border-radius: 12px;
    font-size: 0.8rem;
    line-height: 1.35;
    font-weight: 500;
    overflow-wrap: anywhere;
    animation: kpFade 0.3s ease-out;
}
.kp-message::before {
    flex-shrink: 0;
    width: 20px;
    height: 20px;
    margin-top: 1px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 800;
    color: #09090b;
}
.kp-message.success {
    background: rgba(70,211,105,0.08);
    border-color: rgba(70,211,105,0.4);
    color: #b7f0c4;
}
.kp-message.success::before { content: "\\2713"; background: var(--kp-green); }
.kp-message.error {
    background: rgba(229,9,20,0.09);
    border-color: rgba(229,9,20,0.45);
    color: #ffc9cc;
}
.kp-message.error::before { content: "!"; background: #ff5a60; }

.kp-retry {
    width: 100%;
    min-height: 40px;
    margin-bottom: 8px;
    border: 1px solid var(--kp-red);
    border-radius: 12px;
    background: var(--kp-red-soft);
    color: #fff;
    font: inherit;
    font-size: 0.92rem;
    font-weight: 600;
    cursor: pointer;
}
.kp-retry:disabled { opacity: 0.5; cursor: not-allowed; }

/* ---------- tabs ---------- */
.kp-tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px;
    padding: 3px;
    margin-bottom: 8px;
    background: var(--kp-bg);
    border: 1px solid var(--kp-line);
    border-radius: 14px;
}
.kp-tab {
    min-height: 38px;
    border: 0;
    border-radius: 10px;
    background: transparent;
    color: var(--kp-muted);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.2s, color 0.2s;
    -webkit-tap-highlight-color: transparent;
}
.kp-tab:hover:not(.active) { color: #fff; }
.kp-tab.active {
    background: var(--kp-raise);
    color: #fff;
    box-shadow: inset 0 -2px 0 var(--kp-red);
}
.kp-tab:focus-visible,
.kp-pkg:focus-visible,
.kp-provider:focus-visible,
.kp-submit:focus-visible,
.kp-retry:focus-visible,
.kp-support a:focus-visible {
    outline: 2px solid #fff;
    outline-offset: 2px;
}

/* ---------- sections and step labels ---------- */
.kp-section { margin-bottom: 16px; }
.kp-label {
    display: flex;
    align-items: center;
    gap: 7px;
    margin-bottom: 4px;
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--kp-text);
}
.kp-label .req { color: var(--kp-red); margin-left: -4px; }
.kp-step {
    flex-shrink: 0;
    width: 19px;
    height: 19px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--kp-red-soft);
    border: 1px solid rgba(229,9,20,0.5);
    color: #fff;
    font-size: 0.68rem;
    font-weight: 700;
}

/* ---------- packages (single row, compact) ---------- */
.kp-packages {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding-top: 9px;
}
.kp-packages.cols-1 { grid-template-columns: minmax(0, 1fr); }
.kp-packages.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.kp-packages.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
.kp-packages.cols-4 .kp-pkg { padding-left: 2px; padding-right: 2px; }
.kp-packages.cols-4 .kp-pkg-price { font-size: 1rem; }
.kp-packages.scroll {
    display: flex;
    overflow-x: auto;
    scroll-snap-type: x mandatory;
    padding: 9px 8px 6px 2px;
    margin-right: -4px;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
}
.kp-packages.scroll::-webkit-scrollbar { display: none; }
.kp-packages.scroll .kp-pkg { flex: 0 0 29.5%; scroll-snap-align: start; }
.kp-pkg {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 10px 4px 8px;
    text-align: center;
    color: var(--kp-text);
    background: linear-gradient(180deg, #1c1c20 0%, #151518 100%);
    border: 2px solid var(--kp-line);
    border-radius: 12px;
    cursor: pointer;
    user-select: none;
    transition: border-color 0.18s, background 0.18s, box-shadow 0.18s, transform 0.12s;
    -webkit-tap-highlight-color: transparent;
}
.kp-pkg:hover:not(.selected) { border-color: #52525b; }
.kp-pkg:active { transform: scale(0.97); }
.kp-pkg.selected {
    border-color: var(--kp-red);
    background: linear-gradient(180deg, rgba(229,9,20,0.22) 0%, rgba(229,9,20,0.06) 100%);
    box-shadow: 0 0 0 1px rgba(229,9,20,0.35), 0 6px 18px rgba(229,9,20,0.18);
}
.kp-pkg-head {
    padding-bottom: 6px;
    margin-bottom: 6px;
    border-bottom: 1px dashed #3f3f46;
}
.kp-pkg.selected .kp-pkg-head { border-bottom-color: rgba(229,9,20,0.5); }
.kp-pkg-name {
    font-size: 0.7rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--kp-muted);
    overflow-wrap: anywhere;
}
.kp-pkg.selected .kp-pkg-name { color: #fff; }
.kp-pkg-price {
    margin-top: 2px;
    display: flex;
    flex-direction: column;
    align-items: center;
    font-size: 1.1rem;
    font-weight: 800;
    line-height: 1.05;
    letter-spacing: -0.4px;
    color: #fff;
    font-variant-numeric: tabular-nums;
}
.kp-pkg-price .cur {
    font-size: 0.55rem;
    font-weight: 700;
    letter-spacing: 0.4px;
    color: var(--kp-red);
}
.kp-pkg-meta {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
}
.kp-pkg-meta li {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    font-size: 0.66rem;
    line-height: 1.15;
    color: #d4d4d8;
    white-space: nowrap;
}
.kp-pkg-meta svg {
    flex-shrink: 0;
    width: 11px;
    height: 11px;
    color: var(--kp-red);
}
.kp-ribbons {
    position: absolute;
    top: -9px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 3px;
    white-space: nowrap;
}
.kp-ribbon {
    padding: 1px 7px;
    border-radius: 999px;
    font-size: 0.56rem;
    font-weight: 800;
    color: #09090b;
}
.kp-ribbon.popular { background: var(--kp-green); }
.kp-ribbon.best    { background: var(--kp-gold); }

.kp-pkg.selected::after,
.kp-provider.selected::after {
    content: "\\2713";
    position: absolute;
    top: -6px;
    right: -5px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--kp-red);
    color: #fff;
    font-size: 9px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 3px 10px rgba(229,9,20,0.45);
}

.kp-empty {
    padding: 26px 12px;
    text-align: center;
    font-size: 0.9rem;
    color: var(--kp-muted);
    border: 1px dashed #3f3f46;
    border-radius: 14px;
}

/* ---------- providers ---------- */
.kp-providers {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
}
.kp-provider {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 56px;
    padding: 6px 2px;
    background: var(--kp-raise);
    border: 2px solid var(--kp-line);
    border-radius: 11px;
    cursor: pointer;
    user-select: none;
    transition: border-color 0.18s, background 0.18s, transform 0.12s;
    -webkit-tap-highlight-color: transparent;
}
.kp-provider:hover:not(.selected) { border-color: #3f3f46; }
.kp-provider:active { transform: scale(0.97); }
.kp-provider.selected {
    border-color: var(--kp-red);
    background: linear-gradient(180deg, rgba(229,9,20,0.16), rgba(229,9,20,0.05));
}
.kp-logo-slot {
    width: 38px;
    height: 24px;
    padding: 2px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #fff;
    border-radius: 6px;
    overflow: hidden;
}
.kp-logo-slot img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    display: block;
}
.kp-logo-fallback {
    font-size: 0.58rem;
    font-weight: 800;
    text-align: center;
    line-height: 1.1;
    color: #3f3f46;
    word-break: break-word;
}
.kp-provider-name {
    font-size: 0.6rem;
    font-weight: 600;
    text-align: center;
    line-height: 1.15;
    color: var(--kp-muted);
}
.kp-provider.selected .kp-provider-name { color: #fff; }

/* ---------- inputs ---------- */
.kp-input {
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    background: var(--kp-bg);
    border: 1px solid #3f3f46;
    border-radius: 12px;
    color: #fff;
    font: inherit;
    font-size: 16px; /* prevents iOS zoom on focus */
    transition: border-color 0.2s, box-shadow 0.2s;
}
.kp-input::placeholder { color: var(--kp-faint); }
.kp-input:focus {
    outline: none;
    border-color: var(--kp-red);
    box-shadow: 0 0 0 3px rgba(229,9,20,0.2);
}
.kp-input.code {
    text-transform: uppercase;
    letter-spacing: 3px;
    font-weight: 700;
    text-align: center;
}

/* ---------- checkout bar (stays visible while scrolling) ---------- */
.kp-checkout {
    position: sticky;
    bottom: 0;
    z-index: 5;
    margin: 2px -10px 0;
    padding: 8px 10px calc(10px + env(safe-area-inset-bottom, 0px));
    background: linear-gradient(to top, var(--kp-card) 80%, rgba(17,17,19,0));
    border-radius: 0 0 20px 20px;
}
.kp-total {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 6px;
    font-size: 0.8rem;
    color: var(--kp-muted);
    animation: kpFade 0.25s ease-out;
}
.kp-total .t-name { font-weight: 600; color: #fff; overflow-wrap: anywhere; }
.kp-total .t-price {
    font-size: 1.05rem;
    font-weight: 800;
    color: #fff;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
}

.kp-submit {
    width: 100%;
    min-height: 46px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    border: 0;
    border-radius: 14px;
    background: linear-gradient(135deg, #e50914, #c20812);
    color: #fff;
    font: inherit;
    font-size: 0.96rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(229,9,20,0.3);
    transition: transform 0.12s, filter 0.2s;
    -webkit-tap-highlight-color: transparent;
}
.kp-submit:hover:not(:disabled) { filter: brightness(1.1); }
.kp-submit:active:not(:disabled) { transform: scale(0.98); }
.kp-submit:disabled {
    opacity: 0.45;
    cursor: not-allowed;
    box-shadow: none;
}
.kp-spinner {
    width: 20px;
    height: 20px;
    border: 2px solid rgba(255,255,255,0.3);
    border-top-color: #fff;
    border-radius: 50%;
    animation: kpSpin 0.8s linear infinite;
}

/* ---------- footer area ---------- */
.kp-support {
    margin-top: 8px;
    padding: 7px 10px;
    text-align: center;
    font-size: 0.78rem;
    color: var(--kp-muted);
    background: var(--kp-raise);
    border: 1px solid var(--kp-line);
    border-radius: 12px;
}
.kp-support a {
    color: #fff;
    font-weight: 700;
    text-decoration: underline;
    text-decoration-color: var(--kp-red);
    text-underline-offset: 3px;
    white-space: nowrap;
}
.kp-device {
    margin-top: 6px;
    text-align: center;
    font-size: 0.64rem;
    color: var(--kp-faint);
    overflow-wrap: anywhere;
}
.kp-device strong { color: var(--kp-muted); font-weight: 600; }
.kp-footer {
    margin-top: 2px;
    text-align: center;
    font-size: 0.6rem;
    color: var(--kp-faint);
}

@media (min-width: 560px) {
    .kp-root { padding-top: 20px; }
    .kp-card { padding: 14px 18px 14px; }
    .kp-checkout { margin: 2px -18px -14px; padding-left: 18px; padding-right: 18px; }
}
@media (max-height: 600px) {
    .kp-device { display: none; }
    .kp-root { padding-top: 6px; padding-bottom: 6px; }
    .kp-logo { width: 30px; height: 30px; }
    .kp-section { margin-bottom: 6px; }
    .kp-pkg-head { padding-bottom: 4px; margin-bottom: 4px; }
    .kp-provider { min-height: 52px; }
    .kp-submit { min-height: 44px; }
    .kp-tab { min-height: 34px; }
    .kp-input { min-height: 40px; }
}
@media (max-height: 640px) {
    .kp-tagline, .kp-footer { display: none; }
    .kp-header { padding-bottom: 6px; margin-bottom: 6px; }
}
@media (prefers-reduced-motion: reduce) {
    .kp-card, .kp-message, .kp-total { animation: none; }
    .kp-spinner { animation-duration: 2s; }
    .kp-pkg, .kp-provider, .kp-submit { transition: none; }
}
`;

function normalizeMac(value) {
    const compact = String(value || "")
        .toUpperCase()
        .replace(/[^0-9A-F]/g, "");

    return compact.length === 12
        ? compact.match(/.{2}/g).join(":")
        : compact;
}

/**
 * Turn a FastAPI error body into a human readable sentence.
 *
 * FastAPI returns `detail` either as a plain string ("Router profile not
 * found"), or as a validation array of objects:
 *
 *   { "detail": [ { "loc": ["query", "router_id"], "msg": "..." } ] }
 */
function extractApiErrorMessage(errorData) {
    if (!errorData) {
        return "";
    }

    if (typeof errorData === "string") {
        return errorData.trim();
    }

    const detail = errorData.detail;

    if (typeof detail === "string") {
        return detail.trim();
    }

    if (Array.isArray(detail)) {
        const messages = detail
            .map((entry) => {
                if (!entry) {
                    return "";
                }

                if (typeof entry === "string") {
                    return entry;
                }

                const location = Array.isArray(entry.loc)
                    ? entry.loc[entry.loc.length - 1]
                    : "";

                const message = entry.msg || entry.message || "";

                if (location && message) {
                    return `${location}: ${message}`;
                }

                return message;
            })
            .filter(Boolean);

        if (messages.length > 0) {
            return messages.join(", ");
        }
    }

    if (detail && typeof detail === "object") {
        return JSON.stringify(detail);
    }

    if (errorData.message) {
        return String(errorData.message);
    }

    return "";
}

/**
 * Build the MikroTik hotspot login URL.
 *
 * MikroTik normally sends link-login-only, but our login.html forwards it
 * as link_login. Falls back to the router IP.
 */
function buildHotspotLoginUrl(loginLink, routerIp) {
    const rawLink = String(loginLink || "").trim();

    if (rawLink) {
        try {
            const url = new URL(rawLink, window.location.origin);

            if (
                url.protocol === "http:" ||
                url.protocol === "https:"
            ) {
                return url;
            }
        } catch (error) {
            console.warn("Invalid MikroTik login URL:", rawLink);
        }
    }

    const rawRouterIp = String(routerIp || "")
        .trim()
        .replace(/^https?:\/\//i, "")
        .replace(/\/+$/, "");

    if (!rawRouterIp) {
        return null;
    }

    // Allow any valid IP/hostname provided by the backend (trusted source).
    try {
        return new URL(`http://${rawRouterIp}/login`);
    } catch (error) {
        console.error("Could not build MikroTik login URL:", error);
        return null;
    }
}

/**
 * Automatically submit credentials to MikroTik Hotspot.
 */
function submitHotspotLogin(
    loginLink,
    routerIp,
    username,
    password,
    destination
) {
    if (!username || !password) {
        console.warn("Missing hotspot username/password.");
        return false;
    }

    const url = buildHotspotLoginUrl(loginLink, routerIp);

    if (!url) {
        console.warn(
            "Could not determine MikroTik hotspot login URL.",
            {
                loginLink,
                routerIp,
            }
        );
        return false;
    }

    if (
        url.protocol !== "http:" &&
        url.protocol !== "https:"
    ) {
        console.warn(
            "Unsupported hotspot login protocol:",
            url.protocol
        );
        return false;
    }

    const form = document.createElement("form");

    form.method = "POST";
    form.action = url.href;
    form.style.display = "none";

    const fields = {
        username,
        password,
        dst: destination || "",
    };

    Object.entries(fields).forEach(([name, value]) => {
        const input = document.createElement("input");

        input.type = "hidden";
        input.name = name;
        input.value = value;

        form.appendChild(input);
    });

    document.body.appendChild(form);

    console.log("Submitting MikroTik hotspot login:", {
        url: url.href,
        username,
        destination,
    });

    form.submit();

    return true;
}

async function submitOmadaLogin(
    apiBaseUrl,
    routerId,
    clientMac,
    authToken,
    portalContext
) {
    if (
        !routerId ||
        !clientMac ||
        !authToken ||
        !portalContext.apMac ||
        !portalContext.ssidName ||
        !portalContext.site ||
        !["0", "1"].includes(String(portalContext.radioId))
    ) {
        throw new Error(
            "Omada did not provide all required client, AP, SSID, radio, and site details."
        );
    }

    let destinationHref = null;
    if (portalContext.redirectUrl) {
        let destinationUrl;
        try {
            destinationUrl = new URL(portalContext.redirectUrl);
        } catch {
            throw new Error("Omada returned an invalid landing-page URL.");
        }
        if (!["http:", "https:"].includes(destinationUrl.protocol)) {
            throw new Error("Omada returned an unsupported landing-page URL.");
        }
        destinationHref = destinationUrl.href;
    }

    const response = await fetch(`${apiBaseUrl}/tplink/authorize`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            router_id: Number(routerId),
            buyerMac: clientMac,
            auth_token: authToken,
            clientIp: portalContext.clientIp || null,
            apMac: portalContext.apMac,
            ssidName: portalContext.ssidName,
            radioId: Number(portalContext.radioId),
            site: portalContext.site,
            t: portalContext.portalTime || null,
            redirectUrl: portalContext.redirectUrl || null,
        }),
    });

    let result;
    try {
        result = await safeJson(response);
    } catch {
        throw new Error("The authorization server returned an invalid response.");
    }

    if (!response.ok || result?.authorized !== true) {
        const detail = extractApiErrorMessage(result);
        throw new Error(detail || `Omada authorization failed (HTTP ${response.status}).`);
    }

    if (destinationHref) {
        window.location.assign(destinationHref);
    }
}

/**
 * WiFiDog (Ruijie) login.
 *
 * In WiFiDog the GATEWAY authorizes the client. After a payment or voucher the
 * browser must be sent to the gateway itself with the token:
 *
 *     http://<gw_address>:<gw_port>/wifidog/auth?token=<token>
 *
 * The gateway then calls our auth server
 * (/wifidog/auth?stage=login&ip=...&mac=...&token=...), gets "Auth: 1" and
 * opens internet for the client. The browser must NOT call our auth server
 * itself, and a normal website must not be loaded instead of the gateway URL,
 * otherwise the gateway never learns about the token and the portal loops.
 *
 * Returns true when the redirect to the gateway was started.
 */
function submitWifidogLogin(
    gatewayIp,
    gatewayPort,
    authToken,
    destination,
    gatewayId,
    buyerMac,
) {
    const token = String(authToken || "").trim();
    const rawAddress = String(gatewayIp || "").trim();

    if (!token || !rawAddress) {
        console.error("WiFiDog login cannot start.", {
            hasToken: Boolean(token),
            hasGatewayAddress: Boolean(rawAddress),
        });
        return false;
    }

    // Accept either a hostname/IP or a full http(s) URL. If the address
    // already contains a port, preserve it unless gw_port was supplied.
    let gatewayUrl;
    try {
        gatewayUrl = new URL(
            /^[a-z][a-z0-9+.-]*:\/\//i.test(rawAddress)
                ? rawAddress
                : `http://${rawAddress}`
        );
    } catch (error) {
        console.error("Invalid WiFiDog gateway address:", rawAddress);
        return false;
    }

    if (!["http:", "https:"].includes(gatewayUrl.protocol)) {
        console.error("Unsupported WiFiDog gateway protocol:", gatewayUrl.protocol);
        return false;
    }

    const host = gatewayUrl.hostname;
    const port = String(
        gatewayPort || gatewayUrl.port || "2060"
    ).trim();

    if (!host || !/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
        console.error("Invalid WiFiDog gateway host or port:", { host, port });
        return false;
    }

    // Suppress only rapid duplicate redirects. A five-minute lock can prevent
    // a customer from retrying after the gateway returns them to the portal.
    const guardKey = `wifidog_redirect_${token}`;
    try {
        const last = Number(sessionStorage.getItem(guardKey) || 0);
        if (Date.now() - last < 3000) {
            console.warn("WiFiDog redirect was attempted moments ago; skipping duplicate.");
            return false;
        }
        sessionStorage.setItem(guardKey, String(Date.now()));
    } catch (error) {
        // sessionStorage can be blocked in captive-portal browsers.
    }

    const authority = port ? `${host.includes(":") ? `[${host}]` : host}:${port}` : host;
    const loginUrl = `${gatewayUrl.protocol}//${authority}/wifidog/auth?token=${encodeURIComponent(token)}`;

    console.info("Starting WiFiDog gateway login:", {
        gateway: `${gatewayUrl.protocol}//${authority}`,
    });
    window.location.assign(loginUrl);
    return true;
}

function PkgIcon({ kind }) {
    const paths = {
        time: (
            <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
            </>
        ),
        data: (
            <>
                <path d="M12 4v11" />
                <path d="m7 11 5 5 5-5" />
                <path d="M5 20h14" />
            </>
        ),
        speed: <path d="M13 2 4 14h7l-1 8 9-12h-7z" />,
    };

    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {paths[kind]}
        </svg>
    );
}

function Portal() {
    const location = useLocation();

    const [packageCatalog, setPackageCatalog] = useState([]);
    const [selectedPackageId, setSelectedPackageId] = useState("");
    const [phoneNumber, setPhoneNumber] = useState("");
    const [mnoProvider, setProvider] = useState("Mpesa");
    const [activeTab, setActiveTab] = useState("pay");
    const [voucherCode, setVoucherCode] = useState("");

    const [uiMessage, setUiMessage] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [imageErrors, setImageErrors] = useState({});
    const [pendingGatewayReference, setPendingGatewayReference] =
        useState(null);
    const [omadaRetry, setOmadaRetry] = useState(null);
    const [isOmadaRetrying, setIsOmadaRetrying] = useState(false);

    const [resolvedRouter, setResolvedRouter] = useState(null);

    // Remembers which catalog URL is already on screen so the effect that
    // re-runs after a gateway resolution does not fetch it twice.
    const loadedCatalogUrlRef = useRef(null);
    const activeSessionChecksRef = useRef(new Map());
    const wifidogLoginStartedRef = useRef(new Set());

    const API_BASE_URL = API_ROOT;

    // ================================================================
    // CAPTIVE PORTAL PARAMETERS
    // ================================================================

    const queryParams = new URLSearchParams(location.search);

    const pathParts = location.pathname
        .split("/")
        .filter(Boolean);

    const pathTenantCandidate =
        pathParts[0] === "portal"
            ? pathParts[1] || null
            : null;

    // Accept tenant IDs only when they are numeric.
    const tenantIdCandidates = [
        queryParams.get("tenant_id"),
        pathTenantCandidate,
    ];

    const tenantId =
        tenantIdCandidates.find(
            (value) =>
                value !== null &&
                value !== undefined &&
                /^\d+$/.test(String(value).trim())
        ) || null;

    const branchId = queryParams.get("branch_id");

    const routerId = queryParams.get("router_id");

    const buyerMac =
        queryParams.get("clientMac") ||
        queryParams.get("mac") ||
        "unknown-device";

    const tplinkApMac =
        queryParams.get("apMac") ||
        queryParams.get("ap_mac") ||
        "";
    const omadaSsidName =
        queryParams.get("ssidName") ||
        "";
    const omadaRadioId =
        queryParams.get("radioId") ||
        "";
    const omadaSite =
        queryParams.get("site") ||
        "";
    const omadaPortalTime =
        queryParams.get("t") ||
        "";
    const omadaRedirectUrl =
        queryParams.get("redirectUrl") ||
        "";

    // WiFiDog / Ruijie parameters
    const gwId =
        queryParams.get("gw_id") ||
        queryParams.get("gwid") ||
        queryParams.get("gateway_id") ||
        "";
    const routerIp =
        queryParams.get("target") ||
        queryParams.get("gw_address") ||
        queryParams.get("router_ip") ||
        queryParams.get("gateway_ip") ||
        "";

    const nasId =
        queryParams.get("nas_id") ||
        "";

    const isOmadaPortal =
        Boolean(
            queryParams.get("portal_type") === "tplink" ||
            tplinkApMac ||
            (queryParams.get("target") && queryParams.get("clientMac"))
        );

    const clientIp =
        queryParams.get("clientIp") ||
        queryParams.get("ip") ||
        "";

    // MikroTik login.html sends "link_login"; other names supported too.
    const linkLogin =
        queryParams.get("link_login") ||
        queryParams.get("link-login") ||
        queryParams.get("link-login-only") ||
        "";

    // WiFiDog passes the originally requested page as "url", while
    // MikroTik passes it as "dst" or "link-orig".
    const destination =
        omadaRedirectUrl ||
        queryParams.get("dst") ||
        queryParams.get("link-orig") ||
        queryParams.get("url") ||
        "";

    // ================================================================
    // WIFIDOG GATEWAY ADDRESS
    // The gateway sends gw_address and gw_port only on the first redirect to
    // the portal, so keep them for the whole payment flow.
    // ================================================================

    const urlGwAddress = queryParams.get("gw_address");
    const urlGwPort = queryParams.get("gw_port");

    try {
        if (urlGwAddress) {
            sessionStorage.setItem("wd_gw_address", urlGwAddress);
        }
        if (urlGwPort) {
            sessionStorage.setItem("wd_gw_port", urlGwPort);
        }
    } catch (error) {
        // sessionStorage can be blocked in captive-portal browsers.
    }

    let savedGwAddress = "";
    let savedGwPort = "";
    try {
        savedGwAddress = sessionStorage.getItem("wd_gw_address") || "";
        savedGwPort = sessionStorage.getItem("wd_gw_port") || "";
    } catch (error) {
        // ignore
    }

    // Prefer the gateway values supplied by WiFiDog. If they were not
    // included in the captive URL, fall back to the router resolved by gw_id.
    // The router API's router_ip/ip_address fields are also used by the portal
    // elsewhere; do not invent a different address for the WiFiDog redirect.
    const wifidogGatewayIp =
        urlGwAddress ||
        savedGwAddress ||
        routerIp ||
        resolvedRouter?.router_ip ||
        resolvedRouter?.ip_address ||
        "";

    const wifidogGatewayPort =
        urlGwPort ||
        savedGwPort ||
        resolvedRouter?.gw_port ||
        "";

    // ================================================================
    // SESSION TENANT
    // ================================================================

    const getTenantId = () => {
        const user = getStoredTenantUser();

        return (
            user?.id ??
            getSessionTenantId() ??
            tenantId
        );
    };

    // ================================================================
    // RESOLVE ROUTER
    // ================================================================

    const resolveRouter = async (existingResolution = null) => {
        if (
            (!routerIp && !tplinkApMac && !nasId && !gwId) ||
            (routerId && !isOmadaPortal) ||
            ((tenantId && branchId) && !isOmadaPortal)
        ) {
            return existingResolution || null;
        }

        // Already resolved for this link: reuse it instead of querying again.
        if (existingResolution) {
            return existingResolution;
        }

        const lookup = isOmadaPortal
            ? [
                tplinkApMac
                    ? `ap_mac=${encodeURIComponent(tplinkApMac)}`
                    : "",
                routerIp
                    ? `ip_address=${encodeURIComponent(routerIp)}`
                    : "",
            ]
                .filter(Boolean)
                .join("&")
            : gwId
                ? `gw_id=${encodeURIComponent(gwId)}`
                : nasId
                    ? `nas_id=${encodeURIComponent(nasId)}`
                    : `ip_address=${encodeURIComponent(routerIp)}`;

        const response = await fetch(
            `${API_BASE_URL}/${isOmadaPortal ? "tplink/resolve" : "routers/resolve"}?${lookup}`
        );

        if (!response.ok) {
            const errorData =
                await response
                    .json()
                    .catch(() => ({}));

            throw new Error(
                extractApiErrorMessage(errorData) ||
                `Server returned ${response.status}`
            );
        }

        const data = await safeJson(response);

        setResolvedRouter(data);

        return data;
    };

    const effectiveTenantId =
        tenantId ||
        resolvedRouter?.tenant_id;

    const effectiveBranchId =
        branchId ||
        resolvedRouter?.branch_id;

    const effectiveRouterId =
        routerId ||
        resolvedRouter?.router_id;

    const effectiveGatewayIp =
        routerIp ||
        resolvedRouter?.router_ip ||
        resolvedRouter?.ip_address ||
        "";

    const effectiveGwId =
        gwId ||
        resolvedRouter?.gw_id ||
        "";

    const isWifidogGateway =
        resolvedRouter?.driver_type === "wifidog_http" ||
        Boolean(effectiveGwId);

    const isTplinkGateway =
        resolvedRouter?.driver_type === "tplink_radius" ||
        isOmadaPortal;

    const retryOmadaAuthorization = async () => {
        if (!omadaRetry) {
            return;
        }
        setIsOmadaRetrying(true);
        try {
            await submitOmadaLogin(
                API_BASE_URL,
                omadaRetry.routerId,
                omadaRetry.buyerMac,
                omadaRetry.authToken,
                omadaRetry.portalContext
            );
            setOmadaRetry(null);
            setUiMessage("Omada authorized this WiFi client.");
        } catch (error) {
            setUiMessage(`Omada authorization failed: ${error.message}`);
        } finally {
            setIsOmadaRetrying(false);
        }
    };

    // ================================================================
    // FETCH PACKAGES
    // ================================================================

    const fetchActivePackages = async (
        existingResolution = null
    ) => {
        setUiMessage("");

        try {
            const loggedInTenantId = getTenantId();

            let routerResolution = null;
            let routerResolutionError = null;

            try {
                routerResolution = await resolveRouter(
                    existingResolution
                );
            } catch (error) {
                routerResolutionError = error;
                console.error(
                    "Failed to resolve router by gateway ID, NAS ID, IP, or TP-Link AP MAC:",
                    error
                );

                if (gwId) {
                    setUiMessage(
                        `This hotspot could not be identified (Gateway ID: ${gwId}). ` +
                        `Please confirm the Ruijie router is registered on the ` +
                        `dashboard with driver "Ruijie / OpenWrt (Wifidog)" and the ` +
                        `same Gateway ID, then reconnect to the WiFi.`
                    );
                    return;
                }
            }

            if (
                isOmadaPortal &&
                !routerId &&
                !routerResolution?.router_id
            ) {
                setUiMessage(
                    `Could not identify this TP-Link access point from its AP MAC` +
                    `${tplinkApMac ? ` (${tplinkApMac})` : ""}. ` +
                    `${routerResolutionError?.message || "No router ID was returned."} ` +
                    `Confirm this AP is registered with the same MAC address, and that ` +
                    `the server supports TP-Link lookup by AP MAC.`
                );
                return;
            }

            const effectiveRouter =
                routerId || routerResolution?.router_id || null;

            const effectiveRouterIp =
                routerIp ||
                routerResolution?.router_ip ||
                routerResolution?.ip_address ||
                "";

            let url;

            if (loggedInTenantId) {
                url =
                    `${API_BASE_URL}/packages/catalog` +
                    `?tenant_id=${loggedInTenantId}`;
            } else if (effectiveRouter) {
                url =
                    `${API_BASE_URL}/packages/public` +
                    `?router_id=${effectiveRouter}`;
            } else if (effectiveRouterIp) {
                url =
                    `${API_BASE_URL}/packages/public` +
                    `?router_ip=${encodeURIComponent(
                        effectiveRouterIp
                    )}`;
            } else {
                throw new Error(
                    "This portal link is missing hotspot details " +
                    "(no Gateway ID, router ID or router IP). " +
                    "Please reconnect to the WiFi so the gateway can " +
                    "reopen the payment page."
                );
            }

            // This exact catalog is already displayed.
            if (loadedCatalogUrlRef.current === url) {
                return;
            }

            const response = await fetch(url);

            if (!response.ok) {
                const errorData =
                    await response
                        .json()
                        .catch(() => ({}));

                throw new Error(
                    extractApiErrorMessage(errorData) ||
                    `Server returned ${response.status}`
                );
            }

            const data = await safeJson(response);

            const packages =
                Array.isArray(data)
                    ? data
                    : [];

            loadedCatalogUrlRef.current = url;

            setPackageCatalog(packages);

            // Clear any stale error now that the catalog is available.
            setUiMessage("");

            if (packages.length > 0) {
                setSelectedPackageId(
                    packages[0].id
                );
            } else {
                setUiMessage(
                    "No internet packages are available for this hotspot yet. " +
                    "Please contact the hotspot owner."
                );
            }
        } catch (error) {
            console.error(
                "Error retrieving packages catalog:",
                error
            );

            setUiMessage(
                `Could not retrieve packages: ${error.message}`
            );
        }
    };

    useEffect(() => {
        fetchActivePackages(resolvedRouter);
    }, [
        effectiveRouterId,
        routerIp,
        resolvedRouter,
    ]);

    // ================================================================
    // RETURNING CUSTOMER WITH AN ACTIVE SESSION (WiFiDog)
    // Send the browser to the gateway so it authorizes the client again.
    // ================================================================

    useEffect(() => {
        if (
            !isWifidogGateway ||
            !effectiveRouterId ||
            !buyerMac ||
            buyerMac === "unknown-device"
        ) {
            return;
        }

        const normalizedBuyerMac = normalizeMac(buyerMac);
        const sessionKey = `${effectiveRouterId}:${normalizedBuyerMac}`;
        let cancelled = false;
        let sessionCheck = activeSessionChecksRef.current.get(sessionKey);

        if (!sessionCheck) {
            const params = new URLSearchParams({
                router_id: String(effectiveRouterId),
                buyer_mac: normalizedBuyerMac,
            });
            sessionCheck = fetch(
                `${API_BASE_URL}/payments/active-session?${params}`
            ).then(async (response) => {
                const result = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(
                        extractApiErrorMessage(result) ||
                        `Server returned ${response.status}`
                    );
                }
                return result;
            });
            activeSessionChecksRef.current.set(sessionKey, sessionCheck);
        }

        sessionCheck
            .then(async (session) => {
                if (
                    cancelled ||
                    !session.active ||
                    wifidogLoginStartedRef.current.has(sessionKey)
                ) {
                    return;
                }
                if (!session.auth_token) {
                    throw new Error(
                        "The active WiFi session has no authorization token."
                    );
                }

                wifidogLoginStartedRef.current.add(sessionKey);
                const loginStarted = await submitWifidogLogin(
                    wifidogGatewayIp,
                    wifidogGatewayPort,
                    session.auth_token,
                    destination,
                    effectiveGwId,
                    normalizeMac(buyerMac),
                );
                if (!loginStarted) {
                    setUiMessage(
                        "Your paid session is still active, but automatic WiFi reconnection could not start. Please reconnect to the WiFi and open the portal again."
                    );
                }
            })
            .catch((error) => {
                if (!cancelled) {
                    console.error(
                        "Could not check for an active WiFiDog session:",
                        error
                    );
                    setUiMessage(
                        `Could not check your existing WiFi access: ${error.message}`
                    );
                }
            });

        return () => {
            cancelled = true;
        };
    }, [
        isWifidogGateway,
        effectiveRouterId,
        buyerMac,
        wifidogGatewayIp,
        wifidogGatewayPort,
        API_BASE_URL,
    ]);

    // ================================================================
    // PAYMENT STATUS POLLING
    // ================================================================

    useEffect(() => {
        if (
            !pendingGatewayReference ||
            !effectiveRouterId ||
            buyerMac === "unknown-device"
        ) {
            return;
        }

        let cancelled = false;
        let timer;

        const checkPayment = async () => {
            try {
                const params =
                    new URLSearchParams({
                        gateway_reference:
                            pendingGatewayReference,

                        router_id:
                            String(effectiveRouterId),

                        buyer_mac:
                            normalizeMac(buyerMac),
                    });

                const response = await fetch(
                    `${API_BASE_URL}/payments/status?${params}`
                );

                if (response.ok) {
                    const payment =
                        await safeJson(response);

                    // PAYMENT COMPLETED
                    if (
                        payment.status === "completed" &&
                        payment.auth_token
                    ) {
                        setPendingGatewayReference(
                            null
                        );

                        if (isTplinkGateway) {
                            const retryData = {
                                routerId: effectiveRouterId,
                                buyerMac,
                                authToken: payment.auth_token,
                                portalContext: {
                                    clientIp,
                                    apMac: tplinkApMac,
                                    ssidName: omadaSsidName,
                                    radioId: omadaRadioId,
                                    site: omadaSite,
                                    portalTime: omadaPortalTime,
                                    redirectUrl: omadaRedirectUrl,
                                },
                            };
                            setOmadaRetry(retryData);
                            try {
                                await submitOmadaLogin(
                                    API_BASE_URL,
                                    retryData.routerId,
                                    retryData.buyerMac,
                                    retryData.authToken,
                                    retryData.portalContext
                                );
                                setOmadaRetry(null);
                                setUiMessage(
                                    "Umefanikiwa kupata internet. Subiri sekunde 10 kuunganishwa."
                                );
                            } catch (error) {
                                setUiMessage(
                                    `Malipo imetegemea, lakini Omada authorization imeshindwa: ${error.message}`
                                );
                            }
                            return;
                        }

                        const loginStarted = isWifidogGateway
                            ? await submitWifidogLogin(
                                wifidogGatewayIp,
                                wifidogGatewayPort,
                                payment.auth_token,
                                destination,
                                effectiveGwId,
                                normalizeMac(buyerMac),
                            )
                            : submitHotspotLogin(
                                linkLogin,
                                effectiveGatewayIp || routerIp,
                                normalizeMac(buyerMac),
                                payment.auth_token,
                                destination,
                            );

                        if (!loginStarted) {
                            setUiMessage(
                                "Malipo yamepokelewa, lakini kuunganishwa kumeshindwa. Tafadhali ondoka kisha uunganishe tena WiFi na ufungue ukurasa huu."
                            );
                        } else {
                            setUiMessage(
                                "Malipo yamepokelewa. Tunakuunganisha na mtandao..."
                            );
                        }

                        return;
                    }

                    // PAYMENT FAILED
                    if (
                        payment.status === "failed"
                    ) {
                        setPendingGatewayReference(
                            null
                        );

                        setUiMessage(
                            "Hauna salio la kutosha. Ongeza salio kuunganishwa."
                        );

                        return;
                    }
                }
            } catch (error) {
                console.error(
                    "Failed to check payment status:",
                    error
                );
            }

            if (!cancelled) {
                timer = setTimeout(
                    checkPayment,
                    3000
                );
            }
        };

        checkPayment();

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [
        pendingGatewayReference,
        effectiveRouterId,
        buyerMac,
        linkLogin,
        routerIp,
        destination,
        isWifidogGateway,
        isTplinkGateway,
        effectiveGatewayIp,
        wifidogGatewayIp,
        wifidogGatewayPort,
        clientIp,
        tplinkApMac,
        omadaSsidName,
        omadaRadioId,
        omadaSite,
        omadaPortalTime,
        omadaRedirectUrl,
        API_BASE_URL,
    ]);

    // ================================================================
    // PAY AND CONNECT
    // ================================================================

    const handlePayAndConnect = async (e) => {
        e.preventDefault();

        setUiMessage("");
        setIsLoading(true);

        if (
            !selectedPackageId ||
            !phoneNumber.trim()
        ) {
            setUiMessage(
                "Please select a package and enter your mobile-money number."
            );

            setIsLoading(false);

            return;
        }

        if (
            !effectiveTenantId ||
            !effectiveBranchId ||
            !effectiveRouterId
        ) {
            setUiMessage(
                "This payment portal is missing the tenant, branch, or router configuration."
            );

            setIsLoading(false);

            return;
        }

        try {
            // REGISTER BUYER
            const buyerResponse =
                await fetch(
                    `${API_BASE_URL}/payments/portal/buyer`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type":
                                "application/json",
                        },
                        body: JSON.stringify({
                            tenant_id:
                                Number(
                                    effectiveTenantId
                                ),

                            buyer_mac:
                                buyerMac,

                            phone_number:
                                phoneNumber.trim(),
                        }),

                        signal:
                            AbortSignal.timeout(
                                15000
                            ),
                    }
                );

            const buyerResult =
                await buyerResponse.json();

            if (!buyerResponse.ok) {
                throw new Error(
                    extractApiErrorMessage(buyerResult) ||
                    `Could not register this device (HTTP ${buyerResponse.status}).`
                );
            }

            // CHECKOUT
            const checkoutPayload = {
                tenant_id:
                    Number(
                        effectiveTenantId
                    ),

                branch_id:
                    Number(
                        effectiveBranchId
                    ),

                router_id:
                    Number(
                        effectiveRouterId
                    ),

                package_id:
                    parseInt(
                        selectedPackageId
                    ),

                buyer_id:
                    buyerResult.buyer_id,

                phone_number:
                    phoneNumber.trim(),

                provider:
                    mnoProvider,
            };

            setUiMessage(
                "Tafadhali subiri sekunde 10 kama malipo yamefanikiwa..."
            );

            const response =
                await fetch(
                    `${API_BASE_URL}/payments/checkout`,
                    {
                        method: "POST",
                        headers: {
                            "Content-Type":
                                "application/json",
                        },

                        body:
                            JSON.stringify(
                                checkoutPayload
                            ),

                        signal:
                            AbortSignal.timeout(
                                100000
                            ),
                    }
                );

            const contentType =
                response.headers.get("content-type") || "";

            if (!contentType.includes("application/json")) {
                const text = await response.text();
                console.error("Non-JSON response from", response.url, ":", text.slice(0, 200));
                setUiMessage(
                    "Server returned an invalid response (not JSON). " +
                    "The API may be unreachable or misconfigured. Please contact support."
                );
                setIsLoading(false);
                return;
            }

            const result =
                await response.json();

            if (response.ok) {
                const gatewayMessage =
                    result?.message ||
                    "AzamPay accepted the request. Please check your phone and enter your mobile money PIN to complete payment.";

                setUiMessage(
                    ` ${gatewayMessage}`
                );

                if (
                    result?.gateway_reference
                ) {
                    setPendingGatewayReference(
                        result.gateway_reference
                    );
                }
            } else if (
                response.status === 504
            ) {
                setUiMessage(
                    "AzamPay did not respond in time. Please try again or contact support."
                );
            } else {
                const detail =
                    extractApiErrorMessage(result) ||
                    `HTTP ${response.status}`;

                setUiMessage(
                    `Checkout rejected: ${detail}`
                );
            }
        } catch (error) {
            const message =
                error.message ||
                "Failed to establish communications with the billing server platform.";

            setUiMessage(
                `Error: ${message}`
            );
        } finally {
            setIsLoading(false);
        }
    };

    // ================================================================
    // VOUCHER ACTIVATION
    // ================================================================

    const handleVoucherActivation =
        async (e) => {
            e.preventDefault();

            setUiMessage(
                "Validating your token code voucher..."
            );

            if (!voucherCode.trim()) {
                setUiMessage(
                    "Please enter a voucher code."
                );

                return;
            }

            if (
                !effectiveTenantId ||
                !effectiveRouterId
            ) {
                setUiMessage(
                    "Missing tenant or router configuration."
                );

                return;
            }

            try {
                const response =
                    await fetch(
                        `${API_BASE_URL}/vouchers/redeem?tenant_id=${effectiveTenantId}`,
                        {
                            method: "POST",

                            headers: {
                                "Content-Type":
                                    "application/json",
                            },

                            body: JSON.stringify({
                                code:
                                    voucherCode.trim(),

                                buyer_mac:
                                    buyerMac,

                                router_id:
                                    Number(
                                        effectiveRouterId
                                    ),

                                assigned_ip:
                                    clientIp ||
                                    null,
                            }),
                        }
                    );

                const result =
                    await safeJson(response);

                if (response.ok) {
                    if (isTplinkGateway) {
                        const retryData = {
                            routerId: effectiveRouterId,
                            buyerMac,
                            authToken: result.auth_token,
                            portalContext: {
                                clientIp,
                                apMac: tplinkApMac,
                                ssidName: omadaSsidName,
                                radioId: omadaRadioId,
                                site: omadaSite,
                                portalTime: omadaPortalTime,
                                redirectUrl: omadaRedirectUrl,
                            },
                        };
                        setOmadaRetry(retryData);
                        try {
                            await submitOmadaLogin(
                                API_BASE_URL,
                                retryData.routerId,
                                retryData.buyerMac,
                                retryData.authToken,
                                retryData.portalContext
                            );
                            setOmadaRetry(null);
                            setUiMessage(
                                "Voucher accepted and Omada authorized this WiFi client."
                            );
                        } catch (error) {
                            setUiMessage(
                                `Voucher accepted, but Omada authorization failed: ${error.message}`
                            );
                        }
                        setVoucherCode("");
                        return;
                    }

                    const loginStarted = isWifidogGateway
                            ? await submitWifidogLogin(
                                wifidogGatewayIp,
                                wifidogGatewayPort,
                                result.auth_token,
                                destination,
                                effectiveGwId,
                                normalizeMac(buyerMac),
                            )
                            : submitHotspotLogin(
                                linkLogin,
                                effectiveGatewayIp || routerIp,
                                normalizeMac(buyerMac),
                                result.auth_token,
                                destination,
                            );

                    if (loginStarted) {
                        setUiMessage(
                            "Voucher accepted. Connecting you to the internet..."
                        );
                    } else {
                        setUiMessage(
                            `Voucher accepted for ${
                                result.session_duration_seconds ||
                                86400
                            } seconds, but the WiFi login could not start. Please reconnect to the WiFi and open this page again.`
                        );
                    }

                    setVoucherCode("");
                } else {
                    const detail =
                        extractApiErrorMessage(result) ||
                        `HTTP ${response.status}`;

                    setUiMessage(
                        `Voucher error: ${detail}`
                    );
                }
            } catch (error) {
                const message =
                    error.message ||
                    "Failed to validate voucher.";

                setUiMessage(
                    `Error: ${message}`
                );
            }
        };

    // ================================================================
    // FORMATTING
    // ================================================================

    const formatDurationText = (
        seconds
    ) => {
        if (seconds >= 86400) {
            const days =
                seconds / 86400;

            return `${days} Day${
                days > 1 ? "s" : ""
            }`;
        }

        const hours =
            seconds / 3600;

        return `${hours} Hour${
            hours > 1 ? "s" : ""
        }`;
    };

    const formatBytes = (
        bytes
    ) => {
        if (bytes === 0) {
            return "Unlimited";
        }

        const gb =
            bytes / (1024 ** 3);

        return gb >= 1
            ? `${gb.toFixed(1)} GB`
            : `${(
                bytes /
                (1024 ** 2)
            ).toFixed(1)} MB`;
    };

    const handlePackageSelect = (
        packageId
    ) => {
        setSelectedPackageId(
            packageId
        );

        if (
            uiMessage &&
            !uiMessage.includes("PIN")
        ) {
            setUiMessage("");
        }
    };

    const handleProviderSelect = (
        providerId
    ) => {
        setProvider(
            providerId
        );

        if (
            uiMessage &&
            !uiMessage.includes("PIN")
        ) {
            setUiMessage("");
        }
    };

    const handleImageError = (
        providerId
    ) => {
        setImageErrors(
            (prev) => ({
                ...prev,
                [providerId]: true,
            })
        );
    };

    const getSelectedPackage =
        () => {
            return packageCatalog.find(
                (pkg) =>
                    pkg.id ===
                    selectedPackageId
            );
        };

    const selectedPackage =
        getSelectedPackage();

    // ================================================================
    // UI
    // ================================================================

    const msg = uiMessage.toLowerCase();

    const isSuccessMessage =
        msg.includes("pin") ||
        msg.includes("sent") ||
        msg.includes("validating") ||
        msg.includes("voucher accepted. connecting") ||
        msg.includes("voucher accepted and") ||
        msg.includes("payment confirmed and") ||
        msg.includes("authorized this wifi client") ||
        msg.includes("malipo yamepokelewa. tunakuunganisha") ||
        msg.includes("umefanikiwa kupata internet");

    return (
        <div className="kp-root">
            <style>{PORTAL_CSS}</style>

            <div className="kp-card">
                <header className="kp-header">
                    <span className="kp-logo" aria-label="NetKitonga Wi-Fi">
                        <svg
                            xmlns="http://www.w3.org/2000/svg"
                            width="28"
                            height="28"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <path d="M2 8.82a15 15 0 0 1 20 0" />
                            <path d="M5 12.86a10 10 0 0 1 14 0" />
                            <path d="M8.5 16.43a5 5 0 0 1 7 0" />
                            <path d="M12 20h.01" />
                        </svg>
                    </span>

                    <div>
                        <h1 className="kp-title">
                            Net <span className="brand">Kitonga</span>
                        </h1>
                        <p className="kp-tagline">Internet Supply Co.</p>
                    </div>
                </header>

                {uiMessage && (
                    <div
                        className={`kp-message ${isSuccessMessage ? "success" : "error"}`}
                        role="status"
                        aria-live="polite"
                    >
                        {uiMessage}
                    </div>
                )}

                {omadaRetry && (
                    <button
                        type="button"
                        className="kp-retry"
                        onClick={retryOmadaAuthorization}
                        disabled={isOmadaRetrying}
                    >
                        {isOmadaRetrying
                            ? "Retrying Omada authorization..."
                            : "Retry WiFi authorization"}
                    </button>
                )}

                <div className="kp-tabs" role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "pay"}
                        className={`kp-tab ${activeTab === "pay" ? "active" : ""}`}
                        onClick={() => {
                            setActiveTab("pay");
                            setUiMessage("");
                        }}
                    >
                        Purchase
                    </button>

                    <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === "voucher"}
                        className={`kp-tab ${activeTab === "voucher" ? "active" : ""}`}
                        onClick={() => {
                            setActiveTab("voucher");
                            setUiMessage("");
                        }}
                    >
                        Voucher
                    </button>
                </div>

                {activeTab === "pay" ? (
                    <form onSubmit={handlePayAndConnect}>
                        <div className="kp-section">
                            <span className="kp-label">
                                <span className="kp-step">1</span>
                                Select package<span className="req">*</span>
                            </span>

                            {packageCatalog.length === 0 ? (
                                <div className="kp-empty">Loading packages...</div>
                            ) : (
                                <>
                                    <div
                                        className={`kp-packages ${
                                            packageCatalog.length > 4
                                                ? "scroll"
                                                : `cols-${packageCatalog.length}`
                                        }`}
                                    >
                                        {packageCatalog.map((pkg) => (
                                            <div
                                                key={pkg.id}
                                                className={`kp-pkg ${
                                                    selectedPackageId === pkg.id ? "selected" : ""
                                                }`}
                                                onClick={() => handlePackageSelect(pkg.id)}
                                                role="button"
                                                tabIndex={0}
                                                aria-pressed={selectedPackageId === pkg.id}
                                                onKeyDown={(e) => {
                                                    if (e.key === "Enter" || e.key === " ") {
                                                        e.preventDefault();
                                                        handlePackageSelect(pkg.id);
                                                    }
                                                }}
                                            >
                                                {(pkg.is_popular || pkg.is_best_value) && (
                                                    <div className="kp-ribbons">
                                                        {pkg.is_popular && (
                                                            <span className="kp-ribbon popular">Popular</span>
                                                        )}
                                                        {pkg.is_best_value && (
                                                            <span className="kp-ribbon best">Best value</span>
                                                        )}
                                                    </div>
                                                )}

                                                <div className="kp-pkg-head">
                                                    <div className="kp-pkg-name">{pkg.package_name}</div>
                                                    <div className="kp-pkg-price">
                                                        <span className="cur">TZS</span>
                                                        {Number(pkg.price).toLocaleString()}
                                                    </div>
                                                </div>

                                                <ul className="kp-pkg-meta">
                                                    <li>
                                                        <PkgIcon kind="time" />
                                                        {formatDurationText(pkg.duration_seconds)}
                                                    </li>
                                                    <li>
                                                        <PkgIcon kind="data" />
                                                        {formatBytes(pkg.data_quota_bytes)}
                                                    </li>
                                                    {pkg.mikrotik_rate_limit && (
                                                        <li>
                                                            <PkgIcon kind="speed" />
                                                            {pkg.mikrotik_rate_limit}
                                                        </li>
                                                    )}
                                                </ul>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>

                        <div className="kp-section">
                            <span className="kp-label">
                                <span className="kp-step">2</span>
                                Payment provider<span className="req">*</span>
                            </span>

                            <div className="kp-providers">
                                {PROVIDERS.map((provider) => (
                                    <div
                                        key={provider.id}
                                        className={`kp-provider ${
                                            mnoProvider === provider.id ? "selected" : ""
                                        }`}
                                        onClick={() => handleProviderSelect(provider.id)}
                                        role="button"
                                        tabIndex={0}
                                        aria-pressed={mnoProvider === provider.id}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" || e.key === " ") {
                                                e.preventDefault();
                                                handleProviderSelect(provider.id);
                                            }
                                        }}
                                    >
                                        <div className="kp-logo-slot">
                                            {!imageErrors[provider.id] && provider.logo ? (
                                                <img
                                                    src={provider.logo}
                                                    alt={provider.name}
                                                    onError={() => handleImageError(provider.id)}
                                                />
                                            ) : (
                                                <span className="kp-logo-fallback">{provider.name}</span>
                                            )}
                                        </div>

                                        <div className="kp-provider-name">{provider.name}</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        <div className="kp-section">
                            <label className="kp-label" htmlFor="kp-phone">
                                <span className="kp-step">3</span>
                                Phone number<span className="req">*</span>
                            </label>

                            <input
                                id="kp-phone"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                required
                                placeholder="e.g., 0712345678"
                                value={phoneNumber}
                                onChange={(e) => setPhoneNumber(e.target.value)}
                                className="kp-input"
                            />
                        </div>

                        <div className="kp-checkout">
                            {selectedPackage && (
                                <div className="kp-total">
                                    <span className="t-name">{selectedPackage.package_name}</span>
                                    <span className="t-price">
                                        TZS {Number(selectedPackage.price).toLocaleString()}
                                    </span>
                                </div>
                            )}
                            <button
                                type="submit"
                                className="kp-submit"
                                disabled={
                                    isLoading ||
                                    packageCatalog.length === 0 ||
                                    !selectedPackageId
                                }
                            >
                                {isLoading ? (
                                    <>
                                        <span className="kp-spinner" />
                                        Processing...
                                    </>
                                ) : (
                                    "Pay & Connect"
                                )}
                            </button>
                        </div>
                    </form>
                ) : (
                    <form onSubmit={handleVoucherActivation}>
                        <div className="kp-section">
                            <label className="kp-label" htmlFor="kp-voucher">
                                Voucher code<span className="req">*</span>
                            </label>

                            <input
                                id="kp-voucher"
                                required
                                autoCapitalize="characters"
                                autoComplete="off"
                                value={voucherCode}
                                onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                                placeholder="Enter voucher code"
                                className="kp-input code"
                            />
                        </div>

                        <button type="submit" className="kp-submit">
                            <svg
                                aria-hidden="true"
                                viewBox="0 0 24 24"
                                width="20"
                                height="20"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                style={{ flexShrink: 0 }}
                            >
                                <path d="M5 9a11 11 0 0 1 14 0" />
                                <path d="M8 12a6.5 6.5 0 0 1 8 0" />
                                <path d="M11 15a2 2 0 0 1 2 0" />
                                <circle cx="12" cy="18" r="1" fill="currentColor" stroke="none" />
                            </svg>
                            Activate Voucher
                        </button>
                    </form>
                )}

                {resolvedRouter?.phone_number && (
                    <div className="kp-support">
                        Support:{" "}
                        <a href={`tel:${resolvedRouter.phone_number}`}>
                            {resolvedRouter.phone_number}
                        </a>
                    </div>
                )}

                <div className="kp-device">
                    <strong>Device:</strong> {buyerMac}
                </div>

                <div className="kp-footer">
                    © {new Date().getFullYear()} Net Kitonga — Secure Payment Gateway - Fontawandel
                </div>
            </div>
        </div>
    );
}

export default Portal; 