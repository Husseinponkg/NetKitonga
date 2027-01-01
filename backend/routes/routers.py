import logging
import os
from datetime import datetime, timezone
from urllib.parse import quote
from fastapi import APIRouter, status, Query, HTTPException, Depends
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, JSONResponse
from typing import Dict, Any, Optional
from models.routers import RouterRegister, RouterUpdate, RouterDelete, RouterResponse
from controllers.routers import RouterController
from config.db import connection
from utils.mac import normalize_mac
from utils.subscription_access import require_active_subscription

FRONTEND_URL = os.getenv("FRONTEND_URL", "https://netkitonga.com").rstrip("/")

# "uvicorn.error" is already configured, so INFO lines show in the server log
logger = logging.getLogger("uvicorn.error")

# Router CRUD/monitoring telemetry sub-router
router = APIRouter()
controller = RouterController()

# WiFiDog captive-portal sub-router

wifidog_router = APIRouter()


def _normalize_gateway_id(gw_id: Optional[str]) -> Optional[str]:
    if not gw_id:
        return None
    compact = "".join(ch for ch in str(gw_id).strip().upper() if ch.isalnum())
    return compact or None


def _wifidog_authorized_response(
    remaining_seconds: int,
    fmt: Optional[str] = None,
    include_timeout: bool = True,
) -> Any:
    timeout = max(1, int(remaining_seconds))
    if fmt == "json":
        payload: Dict[str, Any] = {"auth": 1}
        if include_timeout:
            payload["timeout"] = timeout
        return JSONResponse(payload)
    if include_timeout:
        return PlainTextResponse(f"Auth: 1\nTimeout: {timeout}\n")
    return PlainTextResponse("Auth: 1\n")


def _wifidog_denied_response(reason: str, fmt: Optional[str] = None) -> Any:
    logger.warning("WiFiDog denied: %s", reason)
    if fmt == "json":
        return JSONResponse({"auth": 0})
    return PlainTextResponse("Auth: 0\n")


@router.get("/lookup", response_model=Dict[str, Any])
async def handle_router_lookup(ip_address: str = Query(..., description="Router IP address for automatic lookup")):
    return await controller.lookup_router_by_ip(ip_address)

@router.get("/resolve", response_model=Dict[str, Any])
async def handle_router_resolve(
    ip_address: Optional[str] = Query(None, description="Client or router IP address"),
    nas_id: Optional[str] = Query(None, description="MikroTik NAS identifier"),
    gw_id: Optional[str] = Query(None, description="WiFiDog/OpenWrt gateway ID"),
):
    if gw_id:
        return await controller.resolve_router_by_gw_id(gw_id)
    if nas_id:
        return await controller.resolve_router_by_nas_identifier(nas_id)
    if ip_address:
        return await controller.resolve_router_by_ip(ip_address)
    raise HTTPException(status_code=400, detail="ip_address, nas_id, or gw_id is required.")

# =====================================================================
#  SECTION 1: DASHBOARD CRUD OPERATION PATHS (Frontend Form Handling)
# =====================================================================

@router.get("", dependencies=[Depends(require_active_subscription)])
async def handle_router_listing(tenant_id: int = Query(..., description="The tenant owning the routers")):
    return await controller.list_routers(tenant_id)

@router.get("/", dependencies=[Depends(require_active_subscription)])
async def handle_router_listing_slash(tenant_id: int = Query(..., description="The tenant owning the routers")):
    return await controller.list_routers(tenant_id)

@router.post("/register", response_model=Dict[str, Any], status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_active_subscription)])
async def handle_router_registration(router_data: RouterRegister):
    """Processes user form request schemas to provision hardware nodes."""
    return await controller.register_router(router_data)

@router.put("/update", response_model=RouterResponse, dependencies=[Depends(require_active_subscription)])
async def handle_router_modifications(router_data: RouterUpdate):
    """Processes pipeline data alterations for network devices."""
    return await controller.update_router(router_data)

@router.delete("/delete", response_model=RouterResponse, dependencies=[Depends(require_active_subscription)])
async def handle_router_removal(router_data: RouterDelete):
    """Purges target interface entries safely out of PostgreSQL storage blocks."""
    return await controller.delete_router(router_data)

# =====================================================================
#  SECTION 2: DASHBOARD MONITORING PATH (Status Check Enforced by Model)
# =====================================================================

@router.get("/status", response_model=RouterResponse, dependencies=[Depends(require_active_subscription)])
async def handle_get_device_status(router_id: int = Query(..., description="The unique ID of the router")):
    """
    Exposes a validated status query endpoint for the frontend dashboard interface.
    Flipped to 'offline' automatically if its heartbeat has flatlined over 120s.
    """
    return await controller.get_device_status(router_id)

@router.get("/status/", dependencies=[Depends(require_active_subscription)])
async def handle_get_device_status_slash(router_id: int = Query(..., description="The unique ID of the router")):
    return await controller.get_device_status(router_id)

# =====================================================================
#  SECTION 3: OUTBOUND HARDWARE BACKGROUND TELEMETRY LOOPS (The Handshake)
# =====================================================================

@router.get("/wifidog/ping")
async def handle_wifidog_ping(gw_id: str = Query(..., description="Unique Gateway ID")):
    """
    1. AUTOMATIC WIFIDOG HEARTBEAT
    Fired automatically every 60 seconds by Ruijie/OpenWrt hardware.
    """
    success = await controller.process_device_heartbeat(gw_id, "wifidog_http")
    if not success:
        return PlainTextResponse("Auth: 0\n", status_code=404)
    return PlainTextResponse("Pong")


# =====================================================================
#  SECTION 4: WIFIDOG CAPTIVE PORTAL ENDPOINTS
# =====================================================================

@wifidog_router.get("/ping")
@wifidog_router.get("/ping/")
async def wifidog_ping(
    gw_id: Optional[str] = Query(None, description="WiFiDog gateway ID"),
    sys_uptime: Optional[str] = Query(None),
    sys_memfree: Optional[str] = Query(None),
    sys_load: Optional[str] = Query(None),
    wifidog_uptime: Optional[str] = Query(None),
):
    """
    WiFiDog heartbeat.

    The gateway calls this every 60 seconds against the auth server
    (netkitonga.com/wifidog/ping?gw_id=...). The gateway must always
    receive the literal "Pong", so heartbeat bookkeeping failures must
    never break the response.
    """
    if gw_id:
        try:
            await controller.process_device_heartbeat(gw_id, "wifidog_http")
        except HTTPException:
            pass
        except Exception:
            pass

    response = PlainTextResponse("Pong")
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    return response


@wifidog_router.get("/auth")
@wifidog_router.get("/auth/")
async def wifidog_auth(
    gw_id: Optional[str] = Query(None),
    gw_sn: Optional[str] = Query(None),
    mac: Optional[str] = Query(None),
    ip: Optional[str] = Query(None),
    url: Optional[str] = Query(None),
    stage: Optional[str] = Query(None),
    token: Optional[str] = Query(None),
    logout: Optional[str] = Query(None),
    incoming: Optional[str] = Query(None),
    outgoing: Optional[str] = Query(None),
    fmt: Optional[str] = Query(None, alias="format", description="json for Ruijie API"),
):
    """WiFiDog auth-server callback.

    The GATEWAY calls this (not the customer's browser):

      * stage=login     - once, after the browser was sent to
                          http://<gw_address>:<gw_port>/wifidog/auth?token=...
      * stage=counters  - about every minute for every connected client.
                          Answering "Auth: 0" disconnects the client, which is
                          how expiry and tenant termination are enforced.
      * stage=logout    - the client was logged out.

    For stage=login, validate the token created during voucher/payment
    activation against an unexpired active session. For the other stages,
    use the MAC/IP session lookup.
    """
    # The token is a password, so only log whether one arrived.
    logger.info(
        "WiFiDog auth request: stage=%s gw_id=%s mac=%s ip=%s has_token=%s",
        stage, gw_id, mac, ip, bool(token),
    )
    try:
        # Ruijie sends gw_sn and supports the documented JSON response.
        # Use JSON for Ruijie callbacks even when it does not add ?format=json.
        effective_fmt = (
            str(fmt).strip().lower()
            if isinstance(fmt, str)
            else (
                "json"
                if isinstance(gw_sn, str) and gw_sn.strip()
                else None
            )
        )
        response = await _wifidog_auth_decision(
            gw_id, mac, ip, stage, token, logout,
            incoming, outgoing, gw_sn, effective_fmt,
        )
    except Exception:
        # If the auth decision fails (e.g. database unavailable), deny access
        # instead of returning 500 so the gateway kicks the client rather than
        # hanging with an empty response.
        logger.exception("WiFiDog auth decision failed; returning Auth: 0")
        response = PlainTextResponse("Auth: 0\n")
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    logger.info("WiFiDog auth answer: %r", response.body)
    return response


async def _wifidog_auth_decision(
    gw_id, mac, ip, stage, token, logout=None, incoming=None, outgoing=None, gw_sn=None, fmt=None
) -> PlainTextResponse:
    stage = str(stage).strip().lower() if stage else None
    fmt = str(fmt).strip().lower() if fmt else None
    conn = await connection()
    try:
        async with conn.cursor() as cursor:
            # WiFiDog logout: terminate the active session and disconnect the client.
            if stage == "logout" or logout == "1":
                # Find and terminate the session by token or MAC
                if token:
                    await cursor.execute(
                        "SELECT s.session_id FROM active_sessions AS s "
                        "JOIN payments AS p ON p.id = s.payment_id "
                        "WHERE p.auth_token = %s AND s.status = 'active' "
                        "LIMIT 1;",
                        (token,),
                    )
                elif mac and gw_id:
                    normalized_mac = normalize_mac(mac)
                    compact_mac = normalized_mac.replace(":", "") if normalized_mac else None
                    compact_gw_id = _normalize_gateway_id(gw_id)
                    await cursor.execute(
                        "SELECT s.session_id FROM active_sessions AS s "
                        "JOIN buyers AS b ON b.id = s.buyer_id "
                        "JOIN routers AS r ON r.id = s.router_id "
                        "WHERE regexp_replace(upper(b.buyer_mac), '[^0-9A-F]', '', 'g') = %s "
                        "AND regexp_replace(upper(COALESCE(r.gw_id, '')), '[^0-9A-F]', '', 'g') = %s "
                        "AND s.status = 'active' LIMIT 1;",
                        (compact_mac, compact_gw_id),
                    )
                else:
                    return _wifidog_denied_response("logout: no token or mac", fmt=fmt)
                row = await cursor.fetchone()
                if row:
                    await cursor.execute(
                        "UPDATE active_sessions SET status = 'terminated' WHERE session_id = %s;",
                        (row[0],),
                    )
                    if token:
                        await cursor.execute(
                            "UPDATE payments SET auth_token = NULL WHERE auth_token = %s;",
                            (token,),
                        )
                    await conn.commit()
                if fmt == "json":
                    return JSONResponse({"auth": 0})
                return _wifidog_denied_response("logout", fmt=fmt)

            # WiFiDog gateway callback after the user completes portal login.
            if stage == "login":
                if not token or not gw_id:
                    return _wifidog_denied_response("token or gw_id missing", fmt=fmt)

                normalized_mac = normalize_mac(mac) if mac else None
                compact_mac = normalized_mac.replace(":", "") if normalized_mac else None
                compact_gw_id = _normalize_gateway_id(gw_id)

                # If the token exists but no active session matches (expired or
                # terminated), invalidate it so the portal stops retrying a dead
                # token and causing a redirect loop.
                await cursor.execute(
                    """
                    SELECT s.status, s.expiration_time
                    FROM payments AS p
                    JOIN active_sessions AS s ON s.payment_id = p.id
                    WHERE p.auth_token = %s
                    LIMIT 1
                    """,
                    (token,),
                )
                token_row = await cursor.fetchone()
                if not token_row:
                    return _wifidog_denied_response(
                        "no payment + active_sessions row for this token",
                        fmt=fmt,
                    )

                if len(token_row) >= 2:
                    exp_time = token_row[1]
                    if exp_time is not None and exp_time.tzinfo is None:
                        exp_time = exp_time.replace(tzinfo=timezone.utc)
                    is_expired = (
                        token_row[0] != "active"
                        or exp_time is None
                        or exp_time <= datetime.now(timezone.utc)
                    )
                    if is_expired:
                        await cursor.execute(
                            "UPDATE payments SET auth_token = NULL WHERE auth_token = %s;",
                            (token,),
                        )
                        await conn.commit()
                        return _wifidog_denied_response(
                            f"session status={token_row[0]} expires={token_row[1]}",
                            fmt=fmt,
                        )

                await cursor.execute(
                    """
                    SELECT GREATEST(
                        CEIL(EXTRACT(EPOCH FROM (s.expiration_time - NOW())))::integer,
                        1
                    )
                    FROM active_sessions AS s
                    JOIN payments AS p ON p.id = s.payment_id
                    JOIN routers AS r ON r.id = s.router_id
                    JOIN buyers AS b ON b.id = s.buyer_id
                    WHERE p.auth_token = %s
                      AND regexp_replace(upper(COALESCE(r.gw_id, '')), '[^0-9A-F]', '', 'g') = %s
                      AND s.status = 'active'
                      AND s.expiration_time > NOW()
                      AND (%s::text IS NULL OR regexp_replace(upper(b.buyer_mac), '[^0-9A-F]', '', 'g') = %s)
                      AND (
                          %s::text IS NULL
                          OR s.assigned_ip IS NULL
                          OR s.assigned_ip = %s
                          OR s.assigned_ip = '0.0.0.0'
                      )
                    ORDER BY s.expiration_time DESC
                    LIMIT 1;
                    """,
                    (
                        token,
                        compact_gw_id,
                        compact_mac,
                        compact_mac,
                        ip,
                        ip,
                    ),
                )
                session_row = await cursor.fetchone()
                if session_row:
                    return _wifidog_authorized_response(
                        session_row[0],
                        fmt=fmt,
                        include_timeout=stage not in ("counter", "counters"),
                    )
                if fmt == "json":
                    return JSONResponse({"auth": 0})
                return _wifidog_denied_response(
                    "token is valid but gw_id, MAC or IP does not match the session",
                    fmt=fmt,
                )

            # Standard WiFiDog status check by gateway ID and client MAC.
            # (stage=counters/counter, stage=logout, stage=query, plain checks end up here.)
            if not gw_id or not mac:
                return _wifidog_denied_response("gw_id or mac missing", fmt=fmt)

            compact_gw_id = _normalize_gateway_id(gw_id)
            await cursor.execute(
                """
                SELECT id, tenant_id
                FROM routers
                WHERE gw_id IS NOT NULL
                  AND regexp_replace(upper(COALESCE(gw_id, '')), '[^0-9A-F]', '', 'g') = %s
                ORDER BY id
                LIMIT 1;
                """,
                (compact_gw_id,),
            )
            router_row = await cursor.fetchone()
            if not router_row:
                return _wifidog_denied_response("gw_id is not registered", fmt=fmt)

            router_id, router_tenant_id = router_row
            normalized_mac = normalize_mac(mac)
            compact_mac = normalized_mac.replace(":", "") if normalized_mac else None
            if not normalized_mac:
                return _wifidog_denied_response("invalid MAC", fmt=fmt)

            # Scope MAC lookup to this router's tenant.
            await cursor.execute(
                """
                SELECT id
                FROM buyers
                WHERE tenant_id = %s AND regexp_replace(upper(buyer_mac), '[^0-9A-F]', '', 'g') = %s
                LIMIT 1;
                """,
                (router_tenant_id, compact_mac),
            )
            buyer_row = await cursor.fetchone()
            if not buyer_row:
                return _wifidog_denied_response("no buyer with this MAC", fmt=fmt)

            buyer_id = buyer_row[0]

            if token and stage in ("counter", "counters"):
                await cursor.execute(
                    """
                    SELECT GREATEST(
                        CEIL(EXTRACT(EPOCH FROM (s.expiration_time - NOW())))::integer,
                        1
                    )
                    FROM active_sessions AS s
                    JOIN payments AS p ON p.id = s.payment_id
                    JOIN buyers AS b ON b.id = s.buyer_id
                    JOIN routers AS r ON r.id = s.router_id
                    WHERE p.auth_token = %s
                      AND r.id = %s
                      AND b.id = %s
                      AND s.status = 'active'
                      AND s.expiration_time > NOW()
                      AND (%s::text IS NULL OR s.assigned_ip = %s OR s.assigned_ip = '0.0.0.0')
                    LIMIT 1;
                    """,
                    (token, router_id, buyer_id, ip, ip),
                )
                token_session_row = await cursor.fetchone()
                if token_session_row:
                    return _wifidog_authorized_response(
                        token_session_row[0],
                        fmt=fmt,
                        include_timeout=False,
                    )
                if fmt == "json":
                    return JSONResponse({"auth": 0})
                return _wifidog_denied_response("counter token is expired or invalid", fmt=fmt)

            if stage == "query":
                await cursor.execute(
                    """
                    SELECT GREATEST(
                        CEIL(EXTRACT(EPOCH FROM (s.expiration_time - NOW())))::integer,
                        1
                    ), p.auth_token
                    FROM active_sessions AS s
                    JOIN payments AS p ON p.id = s.payment_id
                    WHERE s.router_id = %s
                      AND s.buyer_id = %s
                      AND s.status = 'active'
                      AND s.expiration_time > NOW()
                    ORDER BY s.expiration_time DESC
                    LIMIT 1;
                    """,
                    (router_id, buyer_id),
                )
                query_row = await cursor.fetchone()
                if query_row:
                    payload: Dict[str, Any] = {
                        "auth": 1,
                        "timeout": query_row[0],
                        "token": query_row[1],
                    }
                    return JSONResponse(payload)
                if fmt == "json" or stage == "query":
                    return JSONResponse({"auth": 0})
                return _wifidog_denied_response("no active session for MAB query", fmt=fmt)

            if ip:
                await cursor.execute(
                    """
                    SELECT GREATEST(
                        CEIL(EXTRACT(EPOCH FROM (expiration_time - NOW())))::integer,
                        1
                    )
                    FROM active_sessions
                    WHERE router_id = %s
                      AND buyer_id = %s
                      AND assigned_ip = %s
                      AND status = 'active'
                      AND expiration_time > NOW()
                    ORDER BY expiration_time DESC
                    LIMIT 1;
                    """,
                    (router_id, buyer_id, ip),
                )
                session_row = await cursor.fetchone()
                if session_row:
                    return _wifidog_authorized_response(
                        session_row[0],
                        fmt=fmt,
                        include_timeout=stage not in ("counter", "counters"),
                    )

            # Some captive gateways report an IP that differs from the
            # assigned IP, so retain the active-session MAC fallback.
            await cursor.execute(
                """
                SELECT GREATEST(
                    CEIL(EXTRACT(EPOCH FROM (expiration_time - NOW())))::integer,
                    1
                )
                FROM active_sessions
                WHERE router_id = %s
                  AND buyer_id = %s
                  AND status = 'active'
                  AND expiration_time > NOW()
                ORDER BY expiration_time DESC
                LIMIT 1;
                """,
                (router_id, buyer_id),
            )
            session_row = await cursor.fetchone()
            if session_row:
                return _wifidog_authorized_response(
                    session_row[0],
                    fmt=fmt,
                    include_timeout=stage not in ("counter", "counters"),
                )
            if fmt == "json":
                return JSONResponse({"auth": 0})
            return _wifidog_denied_response("no active session for this MAC", fmt=fmt)
    finally:
        await conn.close()


def _portal_redirect(**values: Optional[str]) -> RedirectResponse:
    # Keep gw_address / gw_port: the portal needs them to send the customer
    # back to the gateway (http://gw_address:gw_port/wifidog/auth?token=...).
    query = "&".join(
        f"{name}={quote(str(value), safe='')}"
        for name, value in values.items()
        if value
    )
    suffix = f"?{query}" if query else ""
    return RedirectResponse(url=f"{FRONTEND_URL}/portal{suffix}", status_code=302)


@wifidog_router.get("/login")
@wifidog_router.get("/login/")
async def wifidog_login(
    gw_id: Optional[str] = Query(None),
    mac: Optional[str] = Query(None),
    ip: Optional[str] = Query(None),
    url: Optional[str] = Query(None),
    gw_address: Optional[str] = Query(None),
    gw_port: Optional[str] = Query(None),
    # WiFiDog gateway verification may target /login instead of /auth;
    # when stage=login and a token are present, answer the auth decision.
    stage: Optional[str] = Query(None),
    token: Optional[str] = Query(None),
    incoming: Optional[str] = Query(None),
    outgoing: Optional[str] = Query(None),
):
    logger.info(
        "WiFiDog login: gw_id=%s gw_address=%s gw_port=%s mac=%s ip=%s stage=%s has_token=%s",
        gw_id, gw_address, gw_port, mac, ip, stage, bool(token),
    )
    # If the gateway uses /login as its verification endpoint, answer the
    # same way it expects (Auth: 1/0) instead of the portal 302 redirect.
    if stage == "login" and token:
        try:
            return await _wifidog_auth_decision(
                gw_id, mac, ip, "login", token,
                incoming=incoming, outgoing=outgoing,
            )
        except Exception:
            logger.exception("WiFiDog /login verification failed; returning Auth: 0")
            return PlainTextResponse("Auth: 0\n")
    return _portal_redirect(
        gw_id=gw_id, gw_address=gw_address, gw_port=gw_port,
        mac=mac, ip=ip, url=url,
    )


@wifidog_router.get("/portal")
@wifidog_router.get("/portal/")
async def wifidog_portal(
    gw_id: Optional[str] = Query(None),
    message: Optional[str] = Query(None),
):
    logger.info("WiFiDog result page: gw_id=%s message=%s", gw_id, message)
    if message == "denied":
        text = "<h2>Haijaunganishwa</h2><p>Access was denied. Please contact support.</p>"
    else:
        text = "<h2>Umeunganishwa!</h2><p>You are connected to the internet.</p>"
    return HTMLResponse(
        '<meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">' + text
    )


@wifidog_router.get("/msg")
@wifidog_router.get("/msg/")
async def wifidog_msg(message: str = Query("Welcome")):
    return PlainTextResponse(f"Message: {message}")


@wifidog_router.get("/register")
@wifidog_router.get("/register/")
async def wifidog_register():
    return PlainTextResponse("OK")

@router.get("/mikrotik/ping")
async def handle_mikrotik_ping(nas_id: str = Query(..., description="MikroTik NAS Identifier")):
    """
    2. AUTOMATIC MIKROTIK HEARTBEAT
    Fired by the script scheduler running inside the RouterOS console.
    """
    success = await controller.process_device_heartbeat(nas_id, "radius_aaa")
    if not success:
        raise HTTPException(status_code=404, detail="Unknown hardware profile footprint.")
    return {"status": "synchronized", "state": "active"}