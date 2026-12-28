import os
from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / '.env')


WIFIDOG_HTTPD_USERNAME = os.getenv("WIFIDOG_HTTPD_USERNAME", "netkitonga")
WIFIDOG_HTTPD_PASSWORD = os.getenv("WIFIDOG_HTTPD_PASSWORD", "n3tk0t0ng4_w1f1d0g_d1sc0nn3ct")
