export const APP_NAME = "VoiceLedger AI";
export const APP_DESCRIPTION = "Voice-first AI business assistant for small Indian kirana shops.";
export const APP_VERSION = "1.0.0";

export const HOST = process.env.VOICELEDGER_HOST || "0.0.0.0";
export const PORT = Number(process.env.PORT || process.env.VOICELEDGER_PORT || "3000");

export const CURRENCY_SYMBOL = "₹";
export const DEFAULT_LOW_STOCK_THRESHOLD = 5.0;
export const SUPPORTED_LANGUAGES = ["en-IN", "hi-IN", "kn-IN"] as const;

const autoSeedRaw = (process.env.VOICELEDGER_AUTO_SEED ?? "true").trim().toLowerCase();
export const AUTO_SEED_DEMO = ["1", "true", "yes"].includes(autoSeedRaw);
