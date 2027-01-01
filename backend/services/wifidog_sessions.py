import asyncio
import logging
from typing import Any, Dict, Optional
from urllib.parse import quote

import requests

from config.db import connection

logger = logging.getLogger(__name__)

# Gateway (WiFiDog router) HTTP port for the /wifidog/disconnect push.
WIFIDOG_GATEWAY_PORT = 2060


async def _push_disconnect_to_gateway(
    gateway_ip: Optional[str],
    token: Optional[str],
    buyer_mac: Optional[str],
) -> Optional[bool]:
    """
    Best-effort push of a disconnect to the WiFiDog gateway's own
    /wifidog/disconnect endpoint so the router drops the client immediately
    instead of waiting for its next counter poll.

    Returns True if the push succeeded, False if it failed/unreachable,
    None if we don't have the data to attempt it.
    """
    if not gateway_ip or not token or not buyer_mac:
        return None
    url = (
        f"http://{gateway_ip}:{WIFIDOG_GATEWAY_PORT}"
        f"/wifidog/disconnect?token={quote(token)}"
        f"&mac={quote(buyer_mac)}"
    )
    try:
        resp = requests.get(url, timeout=3)
        logger.info(
            "WiFiDog disconnect push to %s: HTTP %s %s",
            gateway_ip, resp.status_code, resp.text[:120],
        )
        return resp.status_code == 200
    except Exception:
        logger.warning(
            "WiFiDog disconnect push to %s failed (gateway may be behind NAT)",
            gateway_ip,
            exc_info=True,
        )
        return False


async def terminate_wifidog_session(
    session_id: str,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Mark a WiFiDog session as terminated and, best-effort, push a disconnect
    to the gateway so the router drops the client in real time instead of
    waiting for its next counter poll.

    Termination here means:
    1. Status set to 'terminated' in active_sessions
    2. auth_token invalidated in payments (stops redirect loops)
    3. Best-effort /wifidog/disconnect push to the gateway (real-time kick)
    4. Fallback: router receives Auth: 0 on next counter poll (pull-based)
    """
    conn = await connection()
    try:
        async with conn.cursor() as cursor:
            if tenant_id is None:
                await cursor.execute(
                    """
                    UPDATE active_sessions
                    SET status = 'terminated'
                    WHERE session_id = %s AND status IN ('active', 'terminated')
                    RETURNING session_id;
                    """,
                    (session_id,),
                )
            else:
                await cursor.execute(
                    """
                    UPDATE active_sessions
                    SET status = 'terminated'
                    WHERE tenant_id = %s
                      AND session_id = %s
                      AND status IN ('active', 'terminated')
                    RETURNING session_id;
                    """,
                    (tenant_id, session_id),
                )

            terminated = await cursor.fetchone()
            if not terminated:
                return {"terminated": False}

            # Capture the gateway disconnect context before invalidating the
            # payment token. The token is required by the gateway push.
            await cursor.execute(
                """
                SELECT r.ip_address, p.auth_token, b.buyer_mac
                FROM active_sessions AS s
                JOIN routers AS r ON r.id = s.router_id
                JOIN payments AS p ON p.id = s.payment_id
                JOIN buyers AS b ON b.id = s.buyer_id
                WHERE s.session_id = %s;
                """,
                (session_id,),
            )
            row = await cursor.fetchone()
            gateway_ip = str(row[0]) if row and row[0] else None
            token = row[1] if row else None
            buyer_mac = row[2] if row else None

            # Invalidate auth_token so the portal stops retrying a dead token
            await cursor.execute(
                """
                UPDATE payments AS p
                SET auth_token = NULL
                FROM active_sessions AS s
                WHERE p.id = s.payment_id
                  AND s.session_id = %s
                  AND p.auth_token IS NOT NULL
                """,
                (session_id,),
            )

            await conn.commit()
            logger.info("WiFiDog session %s marked terminated", session_id)
    except Exception:
        await conn.rollback()
        raise
    finally:
        await conn.close()

    # Best-effort real-time kick (if the gateway is reachable from the backend)
    pushed = await _push_disconnect_to_gateway(gateway_ip, token, buyer_mac)
    return {"terminated": True, "gateway_disconnect_pushed": pushed}


async def expire_due_wifidog_sessions(batch_size: int = 100) -> int:
    """
    Find and terminate expired WiFiDog sessions.

    WiFiDog sessions are identified by driver_type = 'wifidog_http'.
    The router is notified via Auth: 0 on its next counter poll.
    """
    conn = await connection()
    try:
        async with conn.cursor() as cursor:
            await cursor.execute(
                """
                WITH due_sessions AS (
                    SELECT s.session_id
                    FROM active_sessions AS s
                    JOIN routers AS r ON r.id = s.router_id
                    WHERE r.driver_type = 'wifidog_http'
                      AND s.status = 'active'
                      AND s.expiration_time <= NOW()
                    ORDER BY s.expiration_time
                    LIMIT %s
                    FOR UPDATE OF s SKIP LOCKED
                )
                UPDATE active_sessions AS s
                SET status = 'terminated'
                FROM due_sessions AS due
                WHERE s.session_id = due.session_id
                RETURNING s.session_id;
                """,
                (batch_size,),
            )
            sessions = await cursor.fetchall()

            await conn.commit()
    except Exception:
        await conn.rollback()
        raise
    finally:
        await conn.close()

    for (session_id,) in sessions:
        try:
            # terminate_wifidog_session marks terminated, invalidates auth_token,
            # and best-effort pushes /wifidog/disconnect to the gateway for a real-time kick.
            await terminate_wifidog_session(session_id)
        except Exception:
            logger.exception(
                "Could not process expired WiFiDog session %s; it will be retried.",
                session_id,
            )

    return len(sessions)
