import express from "express";
import { AUTO_SEED_DEMO } from "../src/config.js";
import { apiRouter } from "../src/routes.js";
import { seedDemoData } from "../src/store.js";

if (AUTO_SEED_DEMO) {
  seedDemoData(false);
}

const app = express();
app.use(express.json());
app.use("/api", apiRouter);
app.use("/", apiRouter);

export default app;
