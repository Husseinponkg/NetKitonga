import asyncio
import logging
from typing import Any, Dict, Optional

from config.db import connection

logger = logging.getLogger(__name__)


async def terminate_wifidog_session(
    session_id: str,
    tenant_id: Optional[int] = None,
) -> Dict[str, Any]:
    """
    Mark a WiFiDog session as terminated in the database.

    WiFiDog is a pull-based protocol: the router polls the auth server
    and receives Auth: 0 to disconnect. The backend cannot push a disconnect
    to a WiFiDog gateway behind NAT. Termination here means:
    1. Status set to 'terminated' in active_sessions
    2. auth_token invalidated in payments (stops redirect loops)
    3. Router receives Auth: 0 on next counter poll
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
            return {"terminated": True}
    except Exception:
        await conn.rollback()
        raise
    finally:
        await conn.close()


async def expire_due_wifidog_sessions(batch_size: int = 10) -> int:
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

            # Invalidate auth tokens for expired sessions
            await cursor.execute(
                """
                UPDATE payments AS p
                SET auth_token = NULL
                FROM active_sessions AS s
                JOIN routers AS r ON r.id = s.router_id
                WHERE p.id = s.payment_id
                  AND p.auth_token IS NOT NULL
                  AND r.driver_type = 'wifidog_http'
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
            await terminate_wifidog_session(session_id)
        except Exception:
            logger.exception(
                "Could not process expired WiFiDog session %s; it will be retried.",
                session_id,
            )

    return len(sessions)
