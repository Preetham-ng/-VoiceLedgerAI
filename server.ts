import express, { type Request, type Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { APP_NAME, AUTO_SEED_DEMO, HOST, PORT } from "./src/config.js";
import { apiRouter } from "./src/routes.js";
import { seedDemoData } from "./src/store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const explicitApiTarget = process.env.VITE_API_TARGET?.trim() || "";
const isHostedPreviewContainer = Boolean(
  process.env.CONTROL_PLANE_PORT || process.env.K_SERVICE
);
const useHostedPreviewDemo = isHostedPreviewContainer && !explicitApiTarget;
const fastApiTarget = (explicitApiTarget || "http://127.0.0.1:8000").replace(/\/+$/, "");

async function proxyToFastApi(req: Request, res: Response): Promise<void> {
  const upstreamPath = req.originalUrl.replace(/^\/api(?=\/|$)/, "") || "/";
  const targetUrl = `${fastApiTarget}${upstreamPath}`;

  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (
      value === undefined ||
      lower === "host" ||
      lower === "connection" ||
      lower === "content-length" ||
      lower === "transfer-encoding"
    ) {
      continue;
    }
    headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }

  let body: Uint8Array | undefined;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const buf = Buffer.concat(chunks);
    if (buf.length > 0) {
      body = new Uint8Array(buf);
    }
  }

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: body as BodyInit | undefined,
    });
    res.status(upstream.status);
    upstream.headers.forEach((val, key) => {
      const lower = key.toLowerCase();
      if (lower === "transfer-encoding" || lower === "connection" || lower === "content-encoding") {
        return;
      }
      res.setHeader(key, val);
    });
    const payload = Buffer.from(await upstream.arrayBuffer());
    res.send(payload);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Connection error";
    res.status(502).json({
      detail: `Cannot reach Python FastAPI backend at ${fastApiTarget} (${msg}). Start uvicorn app.main:app --host 127.0.0.1 --port 8000.`,
    });
  }
}

async function startServer() {
  const app = express();

  if (useHostedPreviewDemo) {
    if (AUTO_SEED_DEMO) {
      seedDemoData(false);
    }
    app.use(express.json());
    app.use("/api", apiRouter);
  } else {
    app.use("/api", (req, res) => {
      void proxyToFastApi(req, res);
    });
  }

  const isProd = process.env.NODE_ENV === "production";
  if (isProd) {
    const distClient = path.join(__dirname, "dist-client");
    app.use(express.static(distClient));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distClient, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
    app.get("*", async (req, res, next) => {
      try {
        const template = fs.readFileSync(path.join(__dirname, "index.html"), "utf-8");
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, HOST, () => {
    const mode = useHostedPreviewDemo
      ? "hosted-preview-demo (in-memory; port 8000 reserved by AI Studio control-plane)"
      : `proxying /api -> ${fastApiTarget}`;
    console.log(`${APP_NAME} running on http://${HOST}:${PORT} [${mode}]`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
