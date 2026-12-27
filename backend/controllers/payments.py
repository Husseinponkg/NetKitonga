import asyncio
import binascii
from config.db import connection
from typing import Dict, Any, List, Optional
from fastapi import HTTPException, status as http_status
from utils.mac import normalize_mac
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.backends import default_backend
import base64
from services.azampay_callback_key import get_callback_public_key

class PaymentController:
    async def verify_callback_signature(
        self,
        external_id: str,
        external_reference: Optional[str],
        callback_status: str,
        operator: Optional[str],
        signature: Optional[str],
    ) -> None:
        if not signature:
            raise HTTPException(
                status_code=http_status.HTTP_401_UNAUTHORIZED,
                detail="AzamPay callback signature is missing.",
            )
        try:
            signature_bytes = base64.b64decode(signature, validate=True)
        except (binascii.Error, TypeError, ValueError) as signature_error:
            raise HTTPException(
                status_code=http_status.HTTP_400_BAD_REQUEST,
                detail="AzamPay callback signature is malformed.",
            ) from signature_error

        signed_data = (
            f"{external_id}{external_reference or ''}"
            f"{callback_status}{operator or ''}"
        ).encode("utf-8")
        public_key_pems = [
            await asyncio.to_thread(get_callback_public_key),
            None,
        ]
        for key_index, public_key_pem in enumerate(public_key_pems):
            if public_key_pem is None:
                public_key_pem = await asyncio.to_thread(
                    get_callback_public_key,
                    force_refresh=True,
                )
            try:
                public_key = serialization.load_pem_public_key(
                    public_key_pem.encode("utf-8"),
                    backend=default_backend(),
                )
            except (TypeError, ValueError) as key_error:
                raise HTTPException(
                    status_code=http_status.HTTP_502_BAD_GATEWAY,
                    detail="AzamPay returned an invalid callback public key.",
                ) from key_error
            if not isinstance(public_key, rsa.RSAPublicKey):
                raise HTTPException(
                    status_code=http_status.HTTP_502_BAD_GATEWAY,
                    detail="AzamPay callback public key is not an RSA key.",
                )
            try:
                public_key.verify(
                    signature_bytes,
                    signed_data,
                    padding.PKCS1v15(),
                    hashes.SHA256(),
                )
                return
            except InvalidSignature as signature_error:
                if key_index == len(public_key_pems) - 1:
                    raise HTTPException(
                        status_code=http_status.HTTP_401_UNAUTHORIZED,
                        detail="AzamPay callback signature is invalid.",
                    ) from signature_error

    async def get_package_price(self, package_id: int) -> Dict[str, Any]:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute("SELECT price FROM packages WHERE id = %s;", (package_id,))
                row = await cursor.fetchone()
                if not row:
                    return {}
                return {"price": row[0]}
        finally:
            await conn.close()

    async def create_pending_payment(self, payment_data: Dict[str, Any]) -> int:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                query = """
                    INSERT INTO payments (
                        tenant_id, branch_id, router_id, package_id, buyer_id,
                        amount, payment_gateway, gateway_reference, status, auth_token
                    ) VALUES (%s, %s, %s, %s, %s, %s, 'AzamPay', %s, 'pending', %s)
                    RETURNING id;
                """
                params = (
                    payment_data["tenant_id"],
                    payment_data["branch_id"],
                    payment_data["router_id"],
                    payment_data["package_id"],
                    payment_data["buyer_id"],
                    payment_data["amount"],
                    payment_data["gateway_reference"],
                    payment_data["auth_token"],
                )
                await cursor.execute(query, params)
                payment_row = await cursor.fetchone()
                if not payment_row:
                    raise HTTPException(status_code=500, detail="Failed to create payment record.")
                await conn.commit()
                return payment_row[0]
        except HTTPException:
            raise
        except Exception as e:
            await conn.rollback()
            raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")
        finally:
            await conn.close()

    async def register_portal_buyer(self, buyer_data: Dict[str, Any]) -> int:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                query = """
                    INSERT INTO buyers (tenant_id, buyer_mac, phone_number)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (tenant_id, buyer_mac)
                    DO UPDATE SET phone_number = EXCLUDED.phone_number
                    RETURNING id;
                """
                await cursor.execute(query, (buyer_data["tenant_id"], normalize_mac(buyer_data["buyer_mac"]), buyer_data["phone_number"]))
                buyer_row = await cursor.fetchone()
                if not buyer_row:
                    raise HTTPException(status_code=500, detail="Failed to register portal buyer.")
                await conn.commit()
                return buyer_row[0]
        except HTTPException:
            raise
        except Exception as e:
            await conn.rollback()
            raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")
        finally:
            await conn.close()

    async def get_payment_history(self, tenant_id: int) -> List[Dict[str, Any]]:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                query = """
                    SELECT 
                        p.id, p.tenant_id, p.branch_id, p.router_id, p.package_id, p.buyer_id,
                        p.amount, p.payment_gateway, p.gateway_reference, p.status, p.auth_token, p.created_at,
                        p.pg_transaction_id, b.buyer_mac, b.phone_number
                    FROM payments p
                    LEFT JOIN buyers b ON p.buyer_id = b.id
                    WHERE p.tenant_id = %s
                    ORDER BY p.created_at DESC;
                """
                await cursor.execute(query, (tenant_id,))
                rows = await cursor.fetchall()
                cols = [d[0] for d in (cursor.description or [])]
                return [dict(zip(cols, r)) for r in rows]
        finally:
            await conn.close()

    async def get_portal_payment_status(
        self,
        gateway_reference: str,
        router_id: int,
        buyer_mac: str,
    ) -> Dict[str, Any]:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute(
                    """
                                        SELECT p.status, p.auth_token, EXISTS (
                                                SELECT 1
                                                FROM active_sessions s
                                                WHERE s.payment_id = p.id
                                                    AND s.router_id = p.router_id
                                                    AND s.buyer_id = p.buyer_id
                                                    AND s.status = 'active'
                                                    AND s.expiration_time > NOW()
                                        )
                    FROM payments p
                    JOIN buyers b ON b.id = p.buyer_id AND b.tenant_id = p.tenant_id
                    WHERE p.gateway_reference = %s
                      AND p.router_id = %s
                      AND UPPER(b.buyer_mac) = UPPER(%s);
                    """,
                    (gateway_reference, router_id, normalize_mac(buyer_mac)),
                )
                payment = await cursor.fetchone()
                if not payment:
                    raise HTTPException(status_code=404, detail="Payment was not found for this device.")

                payment_status, auth_token, has_active_session = payment
                return {
                    "status": payment_status,
                    "auth_token": auth_token if payment_status == "completed" else None,
                }
        finally:
            await conn.close()

    async def get_active_portal_session(
        self,
        router_id: int,
        buyer_mac: str,
    ) -> Dict[str, Any]:
        normalized_mac = normalize_mac(buyer_mac)
        compact_mac = normalized_mac.replace(":", "") if normalized_mac else None
        if not normalized_mac:
            raise HTTPException(status_code=400, detail="Invalid buyer MAC address.")

        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute(
                    """
                    SELECT p.auth_token
                    FROM active_sessions AS s
                    JOIN payments AS p ON p.id = s.payment_id
                    JOIN buyers AS b ON b.id = s.buyer_id
                    WHERE s.router_id = %s
                      AND regexp_replace(upper(b.buyer_mac), '[^0-9A-F]', '', 'g') = %s
                      AND s.status = 'active'
                      AND s.expiration_time > NOW()
                      AND p.status = 'completed'
                    ORDER BY s.expiration_time DESC
                    LIMIT 1;
                    """,
                    (router_id, compact_mac),
                )
                session = await cursor.fetchone()
                if not session:
                    return {"active": False}

                return {
                    "active": True,
                    "auth_token": session[0],
                }
        finally:
            await conn.close()

    async def get_income_stats(self, tenant_id: int) -> Dict[str, Any]:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute("""
                    SELECT 
                        COUNT(*) FILTER (WHERE status = 'completed') AS completed_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'completed'), 0) AS completed_total,
                        COUNT(*) FILTER (WHERE status = 'pending') AS pending_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'pending'), 0) AS pending_total,
                        COUNT(*) FILTER (WHERE status = 'failed') AS failed_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'failed'), 0) AS failed_total,
                        COUNT(*) AS total_count,
                        COALESCE(SUM(amount), 0) AS total_amount,
                        COUNT(*) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'voucher') AS voucher_completed_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'voucher'), 0) AS voucher_completed_total,
                        COUNT(*) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'azampay') AS azampay_completed_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'azampay'), 0) AS azampay_completed_total,
                        COUNT(*) FILTER (WHERE status = 'completed' AND created_at >= CURRENT_DATE) AS today_completed_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND created_at >= CURRENT_DATE), 0) AS today_completed_total,
                        COUNT(*) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'azampay' AND created_at >= CURRENT_DATE) AS today_azampay_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'azampay' AND created_at >= CURRENT_DATE), 0) AS today_azampay_total,
                        COUNT(*) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'voucher' AND created_at >= CURRENT_DATE) AS today_voucher_count,
                        COALESCE(SUM(amount) FILTER (WHERE status = 'completed' AND LOWER(payment_gateway::text) = 'voucher' AND created_at >= CURRENT_DATE), 0) AS today_voucher_total
                    FROM payments
                    WHERE tenant_id = %s;
                """, (tenant_id,))
                row = await cursor.fetchone()
                if not row:
                    return {
                        "completed_count": 0, "completed_total": 0,
                        "pending_count": 0, "pending_total": 0,
                        "failed_count": 0, "failed_total": 0,
                        "total_count": 0, "total_amount": 0,
                        "voucher_completed_count": 0, "voucher_completed_total": 0,
                        "azampay_completed_count": 0, "azampay_completed_total": 0,
                        "today_completed_count": 0, "today_completed_total": 0,
                        "today_azampay_count": 0, "today_azampay_total": 0,
                        "today_voucher_count": 0, "today_voucher_total": 0,
                    }
                return {
                    "completed_count": row[0] or 0,
                    "completed_total": float(row[1] or 0),
                    "pending_count": row[2] or 0,
                    "pending_total": float(row[3] or 0),
                    "failed_count": row[4] or 0,
                    "failed_total": float(row[5] or 0),
                    "total_count": row[6] or 0,
                    "total_amount": float(row[7] or 0),
                    "voucher_completed_count": row[8] or 0,
                    "voucher_completed_total": float(row[9] or 0),
                    "azampay_completed_count": row[10] or 0,
                    "azampay_completed_total": float(row[11] or 0),
                    "today_completed_count": row[12] or 0,
                    "today_completed_total": float(row[13] or 0),
                    "today_azampay_count": row[14] or 0,
                    "today_azampay_total": float(row[15] or 0),
                    "today_voucher_count": row[16] or 0,
                    "today_voucher_total": float(row[17] or 0),
                }
        finally:
            await conn.close()

    async def mark_payment_failed(self, payment_id: int) -> None:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute("UPDATE payments SET status = 'failed' WHERE id = %s;", (payment_id,))
                await conn.commit()
        except Exception:
            await conn.rollback()
            raise
        finally:
            await conn.close()

    async def create_active_session(self, session_data: Dict[str, Any]) -> int:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                # Terminate any existing active sessions for this buyer/router
                # to prevent conflicts when a new session is created while
                # an old one is still active.
                await cursor.execute(
                    """
                    UPDATE active_sessions AS s
                    SET status = 'terminated'
                    FROM buyers AS b
                    WHERE s.buyer_id = b.id
                      AND s.router_id = %s
                      AND b.id = %s
                      AND s.status = 'active';
                    """,
                    (session_data["router_id"], session_data["buyer_id"]),
                )

                # Invalidate auth_token on terminated session's payment
                await cursor.execute(
                    """
                    UPDATE payments AS p
                    SET auth_token = NULL
                    FROM active_sessions AS s
                    WHERE p.id = s.payment_id
                      AND s.router_id = %s
                      AND s.buyer_id = %s
                      AND s.status = 'terminated'
                      AND p.auth_token IS NOT NULL
                    """,
                    (session_data["router_id"], session_data["buyer_id"]),
                )

                query = """
                    INSERT INTO active_sessions (
                        tenant_id, router_id, buyer_id, payment_id,
                        session_id, assigned_ip, bytes_uploaded, bytes_downloaded,
                        start_time, expiration_time, status
                    ) VALUES (%s, %s, %s, %s, %s, %s, 0, 0, NOW(), NOW() + INTERVAL '1 second' * %s, 'active')
                    RETURNING id;
                """
                params = (
                    session_data["tenant_id"],
                    session_data["router_id"],
                    session_data["buyer_id"],
                    session_data.get("payment_id"),
                    session_data["session_id"],
                    session_data["assigned_ip"],
                    session_data["duration_seconds"],
                )
                await cursor.execute(query, params)
                session_row = await cursor.fetchone()
                if not session_row:
                    raise HTTPException(status_code=500, detail="Failed to create active session.")
                await conn.commit()
                return session_row[0]
        except HTTPException:
            raise
        except Exception as e:
            await conn.rollback()
            raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")
        finally:
            await conn.close()

    async def process_asynchronous_callback(
        self,
        external_id: str,
        is_successful: bool,
        amount: Optional[float] = None,
        operator: Optional[str] = None,
        signature: Optional[str] = None,
        external_reference: Optional[str] = None,
        pg_transaction_id: Optional[str] = None,
        callback_status: Optional[str] = None,
    ) -> bool:
        """
        Processes AzamPay background asynchronous webhooks.
        Updates transaction states and updates active tenant wallet balances.

        Verifies the callback amount and AzamPay Checkout RSA signature before
        marking the transaction completed.
        """
        status_str = callback_status or ("success" if is_successful else "failed")
        await self.verify_callback_signature(
            external_id,
            external_reference,
            status_str,
            operator,
            signature,
        )

        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                # 1. Fetch current transaction payload context parameters safely
                query = """
                    SELECT id, tenant_id, amount, status, payment_gateway
                    FROM payments
                    WHERE gateway_reference IN (%s, %s)
                    ORDER BY CASE gateway_reference
                        WHEN %s THEN 0
                        ELSE 1
                    END
                    LIMIT 1
                    FOR UPDATE;
                """
                payment_reference = external_id or external_reference
                await cursor.execute(
                    query,
                    (
                        payment_reference,
                        external_reference or payment_reference,
                        payment_reference,
                    ),
                )
                payment_row = await cursor.fetchone()

                if not payment_row:
                    return False

                payment_id, tenant_id, expected_amount, current_status, payment_gateway = payment_row

                # Make callbacks idempotent: retries for a transaction already finalized
                # are acknowledged without crediting the wallet or creating another session.
                if current_status in ('completed', 'failed'):
                    await conn.commit()
                    return True

                if current_status != 'pending':
                    return False

                # 2. Verify Transaction and Amount (flow requirement).
                # Reject the callback if AzamPay reports a different amount than
                # the pending payment we created. Amount mismatch => failed.
                if amount is not None:
                    try:
                        callback_amount = float(amount)
                    except (TypeError, ValueError):
                        callback_amount = None
                    if callback_amount is not None and callback_amount != float(expected_amount or 0):
                        await cursor.execute(
                            "UPDATE payments SET status = 'failed' WHERE id = %s;",
                            (payment_id,),
                        )
                        await conn.commit()
                        return True

                resolved_status = 'completed' if is_successful else 'failed'

                # 3. Persist the final transaction status update into the PostgreSQL database layer
                update_payment_query = "UPDATE payments SET status = %s, pg_transaction_id = COALESCE(%s, pg_transaction_id) WHERE id = %s;"
                await cursor.execute(update_payment_query, (resolved_status, pg_transaction_id, payment_id))

                # 4. If verified successful, execute ledger balance updates to fund the tenant wallet account.
                # Upsert (INSERT ... ON CONFLICT) instead of a bare UPDATE: if a
                # tenant_wallets row doesn't already exist for this tenant, a plain
                # UPDATE silently affects 0 rows and the money is never tracked
                # anywhere even though the payment itself gets marked completed.
                if resolved_status == 'completed' and str(payment_gateway).lower() == 'azampay':
                    wallet_upsert_query = """
                        INSERT INTO tenant_wallets (tenant_id, total_earned, current_balance, updated_at)
                        VALUES (%s, %s, %s, NOW())
                        ON CONFLICT (tenant_id) DO UPDATE
                        SET total_earned = tenant_wallets.total_earned + EXCLUDED.total_earned,
                            current_balance = tenant_wallets.current_balance + EXCLUDED.current_balance,
                            updated_at = NOW();
                    """
                    await cursor.execute(wallet_upsert_query, (tenant_id, expected_amount, expected_amount))

                    payment_query = "SELECT tenant_id, branch_id, router_id, package_id, buyer_id FROM payments WHERE id = %s;"
                    await cursor.execute(payment_query, (payment_id,))
                    payment_context = await cursor.fetchone()
                    if payment_context:
                        p_tenant_id, p_branch_id, p_router_id, p_package_id, p_buyer_id = payment_context
                        duration_query = "SELECT duration_seconds FROM packages WHERE id = %s;"
                        await cursor.execute(duration_query, (p_package_id,))
                        duration_row = await cursor.fetchone()
                        if (
                            not duration_row
                            or not isinstance(duration_row[0], int)
                            or duration_row[0] <= 0
                        ):
                            raise ValueError(
                                "The purchased package has no valid access duration."
                            )
                        duration_seconds = duration_row[0]

                        # Terminate any existing active sessions for this buyer/router
                        # to prevent conflicts when a new payment session is created
                        # while an old one is still active.
                        await cursor.execute(
                            """
                            UPDATE active_sessions AS s
                            SET status = 'terminated'
                            FROM buyers AS b
                            WHERE s.buyer_id = b.id
                              AND s.router_id = %s
                              AND b.id = %s
                              AND s.status = 'active';
                            """,
                            (p_router_id, p_buyer_id),
                        )

                        await cursor.execute(
                            """
                            UPDATE payments AS p
                            SET auth_token = NULL
                            FROM active_sessions AS s
                            WHERE p.id = s.payment_id
                              AND s.router_id = %s
                              AND s.buyer_id = %s
                              AND s.status = 'terminated'
                              AND p.auth_token IS NOT NULL
                            """,
                            (p_router_id, p_buyer_id),
                        )

                        session_query = """
                            INSERT INTO active_sessions (
                                tenant_id, router_id, buyer_id, payment_id,
                                session_id, assigned_ip, bytes_uploaded, bytes_downloaded,
                                start_time, expiration_time, status
                            ) VALUES (%s, %s, %s, %s, %s, %s, 0, 0, NOW(), NOW() + INTERVAL '1 second' * %s, 'active')
                            RETURNING id;
                        """
                        session_id = f"PAY-{payment_id}-{p_buyer_id}"
                        await cursor.execute(session_query, (
                            p_tenant_id, p_router_id, p_buyer_id, payment_id,
                            session_id, "0.0.0.0", duration_seconds
                        ))

                # Commit all structural changes to PostgreSQL together
                await conn.commit()
                return True

        except Exception as e:
            await conn.rollback()
            print(f"Callback accounting processing engine error: {str(e)}")
            return False
        finally:
            await conn.close() # Clean async connection slot release

    async def cleanup_expired_payments(self, days: int = 30) -> int:
        """
        Permanently removes payment history older than the retention window
        so the ledger does not grow indefinitely.
        """
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await cursor.execute(
                    "DELETE FROM payments WHERE created_at < NOW() - INTERVAL %s;",
                    (f"{days} days",)
                )
                deleted = cursor.rowcount or 0
                await conn.commit()
                return deleted
        except Exception as e:
            await conn.rollback()
            print(f"Payment history cleanup error: {str(e)}")
            return 0
        finally:
            await conn.close()
