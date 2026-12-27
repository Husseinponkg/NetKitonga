import secrets
from datetime import datetime
from typing import List, Dict, Any

from fastapi import HTTPException

from config.db import connection
from models.vouchers import VoucherCreate, VoucherResponse, VoucherRedeem
from services.vouchers import VoucherService
from utils.mac import normalize_mac


class VoucherController:
    def __init__(self):
        self.service = VoucherService()

    async def create(self, tenant_id: int, data: VoucherCreate) -> List[dict]:
        try:
            return await self.service.create_vouchers(tenant_id, data)
        except ValueError as error:
            raise HTTPException(status_code=404, detail=str(error)) from error

    async def list(self, tenant_id: int) -> List[dict]:
        return await self.service.list_vouchers(tenant_id)

    async def redeem(self, tenant_id: int, data: VoucherRedeem) -> Dict[str, Any]:
        conn = await connection()
        try:
            async with conn.cursor() as cursor:
                await self.service._ensure_table(cursor)

                await cursor.execute("""
                    SELECT v.id, v.package_id, v.status, v.expires_at, p.duration_seconds
                    FROM vouchers v
                    JOIN packages p ON p.id = v.package_id AND p.tenant_id = v.tenant_id
                    WHERE v.tenant_id = %s AND v.code = %s
                    FOR UPDATE;
                """, (tenant_id, data.code))
                voucher = await cursor.fetchone()

                if not voucher:
                    raise HTTPException(status_code=404, detail="Voucher not found.")

                voucher_id, package_id, status, expires_at, duration_seconds = voucher

                if status != "unused":
                    raise HTTPException(status_code=400, detail="Voucher has already been redeemed.")

                if expires_at and expires_at < datetime.utcnow():
                    raise HTTPException(status_code=400, detail="Voucher has expired.")

                if (
                    not isinstance(duration_seconds, int)
                    or duration_seconds <= 0
                ):
                    raise HTTPException(
                        status_code=409,
                        detail="The voucher package has no valid access duration.",
                    )

                package_price_row = await cursor.execute(
                    "SELECT price FROM packages WHERE id = %s;",
                    (package_id,),
                )
                price_row = await cursor.fetchone()
                package_price = float(price_row[0]) if price_row else 0.0

                gateway_reference = f"VOUCHER-{secrets.token_hex(8).upper()}"
                auth_token = secrets.token_urlsafe(32)

                await cursor.execute(
                    """
                    SELECT r.branch_id, r.driver_type
                    FROM routers r
                    WHERE r.id = %s;
                    """,
                    (data.router_id,),
                )
                router_row = await cursor.fetchone()
                if not router_row:
                    raise HTTPException(status_code=404, detail="Router was not found for this voucher redemption.")
                branch_id, driver_type = router_row

                await cursor.execute(
                    """
                    INSERT INTO buyers (tenant_id, buyer_mac, phone_number)
                    VALUES (%s, %s, NULL)
                    ON CONFLICT (tenant_id, buyer_mac) DO UPDATE
                    SET phone_number = buyers.phone_number
                    RETURNING id;
                    """,
                    (tenant_id, normalize_mac(data.buyer_mac)),
                )
                buyer_row = await cursor.fetchone()
                buyer_id = buyer_row[0]

                await cursor.execute(
                    """
                    INSERT INTO payments (
                        tenant_id, branch_id, router_id, package_id, buyer_id,
                        amount, payment_gateway, gateway_reference, status, auth_token
                    ) VALUES (%s, %s, %s, %s, %s, %s, 'Voucher', %s, 'completed', %s)
                    RETURNING id;
                    """,
                    (
                        tenant_id,
                        branch_id,
                        data.router_id,
                        package_id,
                        buyer_id,
                        package_price,
                        gateway_reference,
                        auth_token,
                    ),
                )
                payment_row = await cursor.fetchone()
                payment_id = payment_row[0]

                await cursor.execute(
                    """
                    UPDATE vouchers
                    SET status = 'used', redeemed_at = NOW()
                    WHERE id = %s;
                    """,
                    (voucher_id,),
                )

                # Terminate any existing active sessions for this buyer/router
                # to prevent conflicts when a new voucher is redeemed while
                # an old session is still active.
                await cursor.execute(
                    """
                    UPDATE active_sessions AS s
                    SET status = 'terminated'
                    FROM buyers AS b
                    WHERE s.buyer_id = b.id
                      AND s.router_id = %s
                      AND b.tenant_id = %s
                      AND b.buyer_mac = %s
                      AND s.status = 'active';
                    """,
                    (data.router_id, tenant_id, normalize_mac(data.buyer_mac)),
                )

                # Invalidate auth_token on any terminated session's payment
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
                    (data.router_id, buyer_id),
                )

                await cursor.execute(
                    """
                    INSERT INTO active_sessions (
                        tenant_id, router_id, buyer_id, payment_id,
                        session_id, assigned_ip, bytes_uploaded, bytes_downloaded,
                        start_time, expiration_time, status
                    ) VALUES (%s, %s, %s, %s, %s, %s, 0, 0, NOW(), NOW() + INTERVAL '1 second' * %s, 'active')
                    RETURNING id;
                    """,
                    (
                        tenant_id,
                        data.router_id,
                        buyer_id,
                        payment_id,
                        f"VOUCHER-{voucher_id}-{data.buyer_mac}",
                        data.assigned_ip or "0.0.0.0",
                        duration_seconds,
                    ),
                )

                await conn.commit()
                return {
                    "message": "Voucher redeemed successfully.",
                    "session_duration_seconds": duration_seconds,
                    "package_id": package_id,
                    "auth_token": auth_token,
                }
        except HTTPException:
            raise
        except Exception as e:
            await conn.rollback()
            raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")
        finally:
            await conn.close()
