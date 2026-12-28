import asyncio
import logging
from typing import Any, Dict, Optional

import requests
from config.db import connection
from config.settings import WIFIDOG_HTTPD_USERNAME, WIFIDOG_HTTPD_PASSWORD
from services.omada import OmadaControllerError, OmadaService
from services.radius_coa import disconnect_session_by_router
from services.wifidog import wifidog_disconnect_client

logger = logging.getLogger(__name__)


async def terminate_session(
    session_id: str,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    conn = await connection()
    context = None
    driver_type = None
    router_id = None
    buyer_mac = None
    coa_result: Optional[Dict[str, Any]] = None
    try:
        async with conn.cursor() as cursor:
            if tenant_id is None:
                await cursor.execute(
                    """
                    UPDATE active_sessions
                    SET status = 'terminated'
                    WHERE session_id = %s AND status IN ('active', 'terminated')
                    RETURNING session_id, router_id;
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
                    RETURNING session_id, router_id;
                    """,
                    (tenant_id, session_id),
                )

            terminated_session = await cursor.fetchone()
            if not terminated_session:
                return {"terminated": False, "coa": None}

            router_id = terminated_session[1]

            # Invalidate the auth token so the captive portal
            # stops trying to re-authenticate with a dead session.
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

            await cursor.execute(
                """
                SELECT b.buyer_mac
                FROM active_sessions AS s
                JOIN buyers AS b ON b.id = s.buyer_id
                WHERE s.session_id = %s;
                """,
                (session_id,),
            )
            buyer_row = await cursor.fetchone()
            buyer_mac = buyer_row[0] if buyer_row else None

            await cursor.execute(
                """
                SELECT client_mac, site, ssid_name
                FROM omada_client_sessions
                WHERE session_id = %s;
                """,
                (session_id,),
            )
            context = await cursor.fetchone()
            if not context:
                await cursor.execute(
                    "SELECT driver_type FROM routers WHERE id = %s;",
                    (router_id,),
                )
                router = await cursor.fetchone()
                driver_type = router[0] if router else None
            await conn.commit()
    except Exception:
        await conn.rollback()
        raise
    finally:
        await conn.close()

    # MikroTik RADIUS: push a Disconnect-Request (CoA) so the NAS
    # actually kicks the client instead of only marking it terminated in DB.
    if driver_type == "mikrotik_radius" and buyer_mac:
        try:
            coa_result = await disconnect_session_by_router(
                router_id=router_id,
                session_id=session_id,
                username=buyer_mac,
                calling_station_id=buyer_mac,
            )
            logger.info(
                "CoA disconnect for session %s on router %s: %s",
                session_id,
                router_id,
                coa_result,
            )
        except Exception:
            coa_result = {"status": "error", "detail": "CoA request raised an exception"}
            logger.exception(
                "CoA disconnect failed for session %s on router %s",
                session_id,
                router_id,
            )

    # WiFiDog / MCFi (Ruijie): call the gateway's /wifidog/disconnect endpoint
    # to immediately deauthenticate the client instead of only marking it
    # terminated in DB and waiting for the router's next counter poll.
    if driver_type == "wifidog_http" and buyer_mac:
        try:
            conn2 = await connection()
            try:
                async with conn2.cursor() as cursor:
                    await cursor.execute(
                        """
                        SELECT r.ip_address, p.auth_token
                        FROM routers AS r
                        JOIN active_sessions AS s ON s.router_id = r.id
                        JOIN payments AS p ON p.id = s.payment_id
                        WHERE s.session_id = %s;
                        """,
                        (session_id,),
                    )
                    router_row = await cursor.fetchone()
                await conn2.commit()
            finally:
                await conn2.close()
            if router_row:
                router_ip = str(router_row[0]) if router_row[0] else None
                auth_token = router_row[1]
                wd_result = await asyncio.to_thread(
                    wifidog_disconnect_client,
                    router_ip=router_ip,
                    gw_id=str(router_id),
                    buyer_mac=buyer_mac,
                    token=auth_token,
                )
                logger.info(
                    "WiFiDog disconnect for session %s on router %s: %s",
                    session_id,
                    router_id,
                    wd_result,
                )
        except Exception:
            logger.exception(
                "WiFiDog disconnect failed for session %s on router %s",
                session_id,
                router_id,
            )

    if not context and driver_type == "tplink_radius":
        raise OmadaControllerError(
            "The TP-Link session has no saved Omada client context. "
            "Disconnect the client from Omada Hotspot Manager manually."
        )

    if context:
        await asyncio.to_thread(
            OmadaService().deauthorize_client,
            context[0],
            context[1],
            context[2],
        )

        conn2 = await connection()
        try:
            async with conn2.cursor() as cursor:
                await cursor.execute(
                    "DELETE FROM omada_client_sessions WHERE session_id = %s;",
                    (session_id,),
                )
            await conn2.commit()
        except Exception:
            await conn2.rollback()
            raise
        finally:
            await conn2.close()

    return {"terminated": True, "coa": coa_result}


async def expire_due_sessions(batch_size: int = 10) -> int:
    conn = await connection()
    try:
        async with conn.cursor() as cursor:
            await cursor.execute(
                """
                WITH due_sessions AS (
                    SELECT s.session_id
                    FROM active_sessions AS s
                    WHERE (
                        s.status = 'active'
                        AND s.expiration_time <= NOW()
                    ) OR (
                        s.status = 'terminated'
                        AND EXISTS (
                            SELECT 1
                            FROM omada_client_sessions AS context
                            WHERE context.session_id = s.session_id
                        )
                    )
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

            # Also invalidate auth tokens for any terminated/expired sessions
            # that still have one, so the captive portal stops retrying dead tokens.
            await cursor.execute(
                """
                UPDATE payments AS p
                SET auth_token = NULL
                FROM active_sessions AS s
                WHERE p.id = s.payment_id
                  AND p.auth_token IS NOT NULL
                  AND (
                      s.status != 'active'
                      OR s.expiration_time <= NOW()
                  )
                """
            )
            await conn.commit()
    except Exception:
        await conn.rollback()
        raise
    finally:
        await conn.close()

    for (session_id,) in sessions:
        try:
            await terminate_session(session_id)
        except OmadaControllerError:
            logger.exception(
                "Could not revoke expired Omada session %s; it will be retried.",
                session_id,
            )
        except Exception:
            logger.exception(
                "Could not process expired session %s; it will be retried.",
                session_id,
            )

    return len(sessions)
