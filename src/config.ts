export const APP_NAME = "VoiceLedger AI";
export const APP_DESCRIPTION = "Voice-first AI business assistant for small Indian kirana shops.";
export const APP_VERSION = "1.0.0";

export const HOST = "0.0.0.0";
export const PORT = Number(process.env.DEFAULT_APP_PORT || "3000");

export const CURRENCY_SYMBOL = "₹";
export const DEFAULT_LOW_STOCK_THRESHOLD = 5.0;
export const SUPPORTED_LANGUAGES = ["en-IN", "hi-IN", "kn-IN"] as const;

export const AUTO_SEED_DEMO = true;
