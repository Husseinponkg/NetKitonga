import sys
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from routes.routers import wifidog_auth


def make_connection(cursor):
    cursor_context = MagicMock()
    cursor_context.__aenter__ = AsyncMock(return_value=cursor)
    cursor_context.__aexit__ = AsyncMock(return_value=False)

    conn = MagicMock()
    conn.cursor.return_value = cursor_context
    conn.close = AsyncMock()
    return conn


class WiFiDogAuthTests(unittest.IsolatedAsyncioTestCase):
    async def test_token_login_returns_remaining_session_timeout(self):
        cursor = AsyncMock()
        cursor.fetchone.return_value = (3598,)
        conn = make_connection(cursor)

        with patch("routes.routers.connection", new=AsyncMock(return_value=conn)):
            response = await wifidog_auth(
                gw_id="ruijie-lobby",
                token="paid-session-token",
                stage="login",
            )

        self.assertEqual(response.body.decode(), "Auth: 1\nTimeout: 3598\n")
        query, _ = cursor.execute.await_args.args
        self.assertIn("s.expiration_time - NOW()", query)
        conn.close.assert_awaited_once()

    async def test_regular_auth_check_returns_remaining_session_timeout(self):
        cursor = AsyncMock()
        cursor.fetchone.side_effect = [(12, 7), (42,), (3560,)]
        conn = make_connection(cursor)

        with patch("routes.routers.connection", new=AsyncMock(return_value=conn)):
            response = await wifidog_auth(
                gw_id="ruijie-lobby",
                mac="AA:BB:CC:DD:EE:FF",
                ip="10.0.0.42",
            )

        self.assertEqual(response.body.decode(), "Auth: 1\nTimeout: 3560\n")
        session_query, _ = cursor.execute.await_args_list[2].args
        self.assertIn("expiration_time - NOW()", session_query)
        conn.close.assert_awaited_once()

    async def test_json_format_returns_json_denial(self):
        cursor = AsyncMock()
        conn = make_connection(cursor)

        with patch("routes.routers.connection", new=AsyncMock(return_value=conn)):
            response = await wifidog_auth(
                gw_id=None,
                mac=None,
                fmt="json",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.body.decode(), '{"auth":0}')

    async def test_counter_returns_auth_only(self):
        cursor = AsyncMock()
        cursor.fetchone.side_effect = [(12, 7), (42,), (3560,)]
        conn = make_connection(cursor)

        with patch("routes.routers.connection", new=AsyncMock(return_value=conn)):
            response = await wifidog_auth(
                gw_id="ruijie-lobby",
                mac="AA:BB:CC:DD:EE:FF",
                ip="10.0.0.42",
                stage="counters",
                fmt="json",
            )

        self.assertEqual(response.body.decode(), '{"auth":1}')

    async def test_expired_counter_returns_auth_zero(self):
        cursor = AsyncMock()
        cursor.fetchone.side_effect = [(12, 7), (42,), None, None]
        conn = make_connection(cursor)

        with patch("routes.routers.connection", new=AsyncMock(return_value=conn)):
            response = await wifidog_auth(
                gw_id="ruijie-lobby",
                mac="AA:BB:CC:DD:EE:FF",
                ip="10.0.0.42",
                stage="counters",
            )

        self.assertEqual(response.body.decode(), "Auth: 0\n")

    async def test_ruijie_sn_uses_json_counter_response(self):
        cursor = AsyncMock()
        cursor.fetchone.side_effect = [(12, 7), (42,), (3560,)]
        conn = make_connection(cursor)

        with patch("routes.routers.connection", new=AsyncMock(return_value=conn)):
            response = await wifidog_auth(
                gw_id="d8332abe83b4",
                gw_sn="G1VQ5C8038434",
                mac="DE:14:66:4C:D5:81",
                ip="192.168.88.251",
                stage="counters",
                token="Fw3HIwzLiDLGXufPq6nD2N57h6R9BaLv1eWEbYDAzZc",
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/json")
        self.assertEqual(response.body.decode(), '{"auth":1}')


if __name__ == "__main__":
    unittest.main()
