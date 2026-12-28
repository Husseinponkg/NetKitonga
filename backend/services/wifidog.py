import logging
from typing import Any, Dict, Optional
from urllib.parse import quote

import requests
from config.settings import WIFIDOG_HTTPD_USERNAME, WIFIDOG_HTTPD_PASSWORD

logger = logging.getLogger(__name__)

WIFIDOG_GATEWAY_PORT = 2060


def wifidog_disconnect_client(
    router_ip: str,
    gw_id: str,
    buyer_mac: str,
    token: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Call the WiFiDog gateway's /wifidog/disconnect endpoint to immediately
    deauthenticate a client. This is the Ruijie/MCFi equivalent of RADIUS CoA.

    Gateway endpoint: http://<gw_address>:<gw_port>/wifidog/disconnect?token=<TOKEN>&mac=<MAC>
    Protected by HTTP Basic Auth (HTTPDUserName / HTTPDPassword from wifidog.conf).
    """
    if not router_ip:
        return {"status": "error", "detail": "router_ip is required"}

    mac_param = quote(buyer_mac, safe="")
    token_param = quote(token, safe="") if token else ""
    url = (
        f"http://{router_ip}:{WIFIDOG_GATEWAY_PORT}"
        f"/wifidog/disconnect?token={token_param}&mac={mac_param}"
    )

    try:
        response = requests.get(
            url,
            auth=(WIFIDOG_HTTPD_USERNAME, WIFIDOG_HTTPD_PASSWORD),
            timeout=10,
        )
        if response.status_code == 200:
            logger.info(
                "WiFiDog disconnect sent for MAC %s on router %s: %s",
                buyer_mac,
                router_ip,
                response.text.strip(),
            )
            return {"status": "ok", "detail": response.text.strip()}
        else:
            logger.warning(
                "WiFiDog disconnect failed for MAC %s on router %s: HTTP %s %s",
                buyer_mac,
                router_ip,
                response.status_code,
                response.text.strip(),
            )
            return {
                "status": "error",
                "detail": f"HTTP {response.status_code}: {response.text.strip()}",
            }
    except requests.exceptions.RequestException as exc:
        logger.exception(
            "WiFiDog disconnect request failed for MAC %s on router %s",
            buyer_mac,
            router_ip,
        )
        return {"status": "error", "detail": str(exc)}
