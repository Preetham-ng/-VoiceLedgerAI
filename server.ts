import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer } from "vite";
import { APP_NAME, AUTO_SEED_DEMO, HOST, PORT } from "./src/config.js";
import { apiRouter } from "./src/routes.js";
import { seedDemoData } from "./src/store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  if (AUTO_SEED_DEMO) {
    seedDemoData(false);
  }

  const app = express();
  app.use(express.json());
  app.use("/api", apiRouter);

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
    console.log(`${APP_NAME} running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
