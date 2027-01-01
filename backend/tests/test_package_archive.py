import asyncio
import sys
from pathlib import Path
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from models.packages import PackageDelete
from services.packages import PackageService


def make_connection(fetchone_result):
    cursor = MagicMock()
    cursor.__aenter__ = AsyncMock(return_value=cursor)
    cursor.__aexit__ = AsyncMock(return_value=False)
    cursor.execute = AsyncMock()
    cursor.fetchone = AsyncMock(return_value=fetchone_result)

    conn = MagicMock()
    conn.cursor.return_value = cursor
    conn.commit = AsyncMock()
    conn.rollback = AsyncMock()
    conn.close = AsyncMock()
    return conn, cursor


class PackageArchiveTests(IsolatedAsyncioTestCase):
    async def test_delete_archives_package_without_deleting_payment_history(self):
        conn, cursor = make_connection((17,))

        with patch(
            "services.packages.connection",
            new=AsyncMock(return_value=conn),
        ):
            archived = await PackageService().delete_package(
                3,
                PackageDelete(package_id=17),
            )

        self.assertTrue(archived)
        query, params = cursor.execute.await_args.args
        normalized = " ".join(query.lower().split())
        self.assertIn("update packages", normalized)
        self.assertIn("set status = 'deleted'", normalized)
        self.assertNotIn("delete from packages", normalized)
        self.assertEqual(params, (17, 3))
        conn.commit.assert_awaited_once()
        conn.close.assert_awaited_once()
