import asyncio
import hashlib
import hmac
import logging
import os
import random
import socket
import struct
from typing import Optional

from config.db import connection

logger = logging.getLogger(__name__)

COA_PORT = 3799
CODE_DISCONNECT_REQUEST = 40
CODE_DISCONNECT_ACK = 41
CODE_DISCONNECT_NACK = 42

ATTR_USER_NAME = 1
ATTR_CALLING_STATION_ID = 31
ATTR_NAS_IDENTIFIER = 32
ATTR_NAS_IP_ADDRESS = 4
ATTR_ACCT_SESSION_ID = 44
ATTR_MESSAGE_AUTHENTICATOR = 80


def _encode_attribute(attr_type: int, value: bytes) -> bytes:
    return struct.pack("BB", attr_type, 2 + len(value)) + value


def build_disconnect_request(
    secret: str,
    username: str,
    nas_identifier: str,
    nas_ip: str,
    acct_session_id: Optional[str] = None,
    calling_station_id: Optional[str] = None,
) -> bytes:
    """Build a RADIUS Disconnect-Request packet (RFC 3576)."""
    identifier = random.randint(1, 255)
    authenticator = os.urandom(16)

    attributes = b""
    if username:
        attributes += _encode_attribute(ATTR_USER_NAME, username.encode())
    if calling_station_id:
        attributes += _encode_attribute(ATTR_CALLING_STATION_ID, calling_station_id.encode())
    if nas_identifier:
        attributes += _encode_attribute(ATTR_NAS_IDENTIFIER, nas_identifier.encode())
    if nas_ip:
        attributes += _encode_attribute(ATTR_NAS_IP_ADDRESS, socket.inet_aton(nas_ip))
    if acct_session_id:
        attributes += _encode_attribute(ATTR_ACCT_SESSION_ID, acct_session_id.encode())

    # Message-Authenticator placeholder (16 zero bytes)
    ma_attr = _encode_attribute(ATTR_MESSAGE_AUTHENTICATOR, b"\x00" * 16)

    header = struct.pack("BBH", CODE_DISCONNECT_REQUEST, identifier, 0)
    packet_with_zero_ma = header + authenticator + attributes + ma_attr

    # Message-Authenticator: HMAC-MD5(secret, entire packet with zeroed MA)
    msg_auth = hmac.new(secret.encode("utf-8"), packet_with_zero_ma, hashlib.md5).digest()
    packet = header + authenticator + attributes + _encode_attribute(ATTR_MESSAGE_AUTHENTICATOR, msg_auth)

    # Set total length
    length = len(packet)
    packet = struct.pack("BBH", CODE_DISCONNECT_REQUEST, identifier, length) + packet[4:]

    return packet


def parse_coa_response_code(data: bytes) -> Optional[int]:
    if len(data) < 20:
        return None
    return data[0]


def _send_coa_blocking(
    ip_address: str,
    radius_secret: str,
    nas_identifier: str,
    username: str,
    acct_session_id: Optional[str] = None,
    calling_station_id: Optional[str] = None,
    timeout: float = 5.0,
) -> dict:
    """Blocking UDP send/recv for a RADIUS Disconnect-Request (runs in a thread)."""
    packet = build_disconnect_request(
        secret=radius_secret,
        username=username,
        nas_identifier=nas_identifier,
        nas_ip=ip_address,
        acct_session_id=acct_session_id,
        calling_station_id=calling_station_id,
    )

    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(timeout)
    try:
        sock.sendto(packet, (ip_address, COA_PORT))
        data, _addr = sock.recvfrom(4096)
        code = parse_coa_response_code(data)
        if code == CODE_DISCONNECT_ACK:
            return {"status": "ack", "detail": "Disconnect-ACK received"}
        if code == CODE_DISCONNECT_NACK:
            return {"status": "nack", "detail": "Disconnect-NACK received"}
        return {"status": "unknown", "code": code, "detail": f"Unexpected CoA response code: {code}"}
    except socket.timeout:
        return {"status": "timeout", "detail": "No CoA response from MikroTik"}
    except Exception as exc:
        logger.exception("CoA Disconnect-Request failed for %s", ip_address)
        return {"status": "error", "detail": str(exc)}
    finally:
        sock.close()


async def disconnect_mikrotik_client(
    ip_address: str,
    radius_secret: str,
    nas_identifier: str,
    username: str,
    acct_session_id: Optional[str] = None,
    calling_station_id: Optional[str] = None,
    timeout: float = 5.0,
) -> dict:
    """Send a RADIUS Disconnect-Request to a MikroTik NAS (UDP 3799).

    Runs the blocking socket I/O in a thread so the event loop is not stalled.

    Returns {"status": "ack"|"nack"|"timeout"|"error"|"skipped", "detail": ...}
    """
    return await asyncio.to_thread(
        _send_coa_blocking,
        ip_address,
        radius_secret,
        nas_identifier,
        username,
        acct_session_id,
        calling_station_id,
        timeout,
    )


async def disconnect_session_by_router(
    router_id: int,
    session_id: str,
    username: str,
    calling_station_id: Optional[str] = None,
) -> dict:
    """Look up router RADIUS credentials and send a Disconnect-Request."""
    conn = await connection()
    try:
        async with conn.cursor() as cursor:
            await cursor.execute(
                """
                SELECT ip_address, radius_secret, nas_identifier, driver_type
                FROM routers
                WHERE id = %s
                """,
                (router_id,),
            )
            row = await cursor.fetchone()
    finally:
        await conn.close()

    if not row:
        return {"status": "error", "detail": "Router not found"}

    ip_address, radius_secret, nas_identifier, driver_type = row
    if driver_type not in ("mikrotik_radius", "radius_aaa"):
        return {"status": "skipped", "detail": f"Driver {driver_type} does not support RADIUS CoA"}
    if not radius_secret or not ip_address:
        return {"status": "error", "detail": "Router missing RADIUS secret or IP address"}

    return await disconnect_mikrotik_client(
        ip_address=str(ip_address),
        radius_secret=str(radius_secret),
        nas_identifier=str(nas_identifier or ""),
        username=username,
        acct_session_id=session_id,
        calling_station_id=calling_station_id,
    )
