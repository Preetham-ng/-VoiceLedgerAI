"""Application configuration with built-in defaults (no .env file required)."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

APP_NAME = "VoiceLedger AI"
APP_DESCRIPTION = "Voice-first AI business assistant for small Indian kirana shops."
APP_VERSION = "1.0.0"

HOST = os.getenv("VOICELEDGER_HOST", "0.0.0.0")
PORT = int(os.getenv("VOICELEDGER_PORT", "8000"))

DATA_DIR = Path(os.getenv("VOICELEDGER_DATA_DIR", str(BASE_DIR / "data")))
DB_PATH = Path(os.getenv("VOICELEDGER_DB_PATH", str(DATA_DIR / "voiceledger.db")))

CURRENCY_SYMBOL = "₹"
DEFAULT_LOW_STOCK_THRESHOLD = 5.0
SUPPORTED_LANGUAGES = ("en-IN", "hi-IN", "kn-IN")

AUTO_SEED_DEMO = os.getenv("VOICELEDGER_AUTO_SEED", "true").strip().lower() in (
    "1",
    "true",
    "yes",
)
