import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APP_NAME, AUTO_SEED_DEMO, HOST, PORT } from "./src/config.js";
import { apiRouter } from "./src/routes.js";
import { seedDemoData } from "./src/store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

if (AUTO_SEED_DEMO) {
  seedDemoData(false);
}

const app = express();
app.use(express.json());

app.use("/api", apiRouter);

const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir));

app.get("*", (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, HOST, () => {
  console.log(`${APP_NAME} running on http://${HOST}:${PORT}`);
});
