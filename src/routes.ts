import { Router, type Request, type Response } from "express";
import { ZodError } from "zod";
import { APP_NAME, APP_VERSION, SUPPORTED_LANGUAGES } from "./config.js";
import {
  CustomerCreateSchema,
  DemoResetRequestSchema,
  ExpenseCreateRequestSchema,
  ProductCreateSchema,
  ProductStockAddSchema,
  ProductUpdateSchema,
  RestockCommitRequestSchema,
  SaleCommitRequestSchema,
  UdhaarPaymentCommitRequestSchema,
  VoiceParseRequestSchema,
} from "./models.js";
import {
  LedgerError,
  addProductStock,
  answerQuery,
  commitRestock,
  commitSale,
  commitUdhaarPayment,
  createCustomer,
  createProduct,
  getCustomerHistory,
  getDashboardSummary,
  getGrowthInsights,
  getTransactionById,
  listCustomers,
  listExpenses,
  listProducts,
  listTransactions,
  listUdhaarLedger,
  recordExpense,
  updateProduct,
} from "./services/ledgerService.js";
import { parseCommand } from "./services/nluEngine.js";
import { currentTimestamp, db, seedDemoData } from "./store.js";

export const apiRouter = Router();

function handleError(res: Response, err: unknown): void {
  if (err instanceof ZodError) {
    res.status(422).json({
      detail: err.issues.map((e) => `${e.path.join(".") || "body"}: ${e.message}`).join("; "),
      errors: err.issues,
    });
    return;
  }
  if (err instanceof LedgerError) {
    res.status(err.statusCode).json({ detail: err.message });
    return;
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  res.status(500).json({ detail: message });
}

apiRouter.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    app: APP_NAME,
    version: APP_VERSION,
    storage: "in-memory-demo",
    supported_languages: SUPPORTED_LANGUAGES,
    counts: {
      products: db.products.length,
      customers: db.customers.length,
      transactions: db.transactions.length,
      expenses: db.expenses.length,
    },
  });
});

apiRouter.post("/voice/parse", (req: Request, res: Response) => {
  try {
    const body = VoiceParseRequestSchema.parse(req.body);
    const draft = parseCommand(body.text, body.language, body.input_mode);
    if (draft.intent === "QUERY") {
      const answer = answerQuery(draft.raw_text);
      draft.answer_text = answer;
      draft.spoken_prompt = answer;
    } else if (draft.answer_text == null) {
      draft.answer_text = "";
    }
    db.voice_logs.push({
      id: ++db.seq.voice_logs,
      raw_text: draft.raw_text,
      input_mode: draft.input_mode,
      language: draft.language,
      detected_intent: draft.intent,
      status: "PARSED",
      response_text: draft.spoken_prompt,
      created_at: currentTimestamp(),
    });
    res.json(draft);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/sales/commit", (req: Request, res: Response) => {
  try {
    const payload = SaleCommitRequestSchema.parse(req.body);
    const tx = commitSale(payload);
    res.json(tx);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/udhaar/payment", (req: Request, res: Response) => {
  try {
    const payload = UdhaarPaymentCommitRequestSchema.parse(req.body);
    const tx = commitUdhaarPayment(payload);
    res.json(tx);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/restock/commit", (req: Request, res: Response) => {
  try {
    const payload = RestockCommitRequestSchema.parse(req.body);
    const tx = commitRestock(payload);
    res.json(tx);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/expenses", (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit ?? 50);
    res.json(listExpenses(Number.isFinite(limit) ? limit : 50));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/expenses", (req: Request, res: Response) => {
  try {
    const payload = ExpenseCreateRequestSchema.parse(req.body);
    const expense = recordExpense(payload);
    res.json(expense);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/products", (_req: Request, res: Response) => {
  try {
    res.json(listProducts());
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/products", (req: Request, res: Response) => {
  try {
    const payload = ProductCreateSchema.parse(req.body);
    res.status(201).json(createProduct(payload));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.patch("/products/:id", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ detail: "Invalid product ID." });
      return;
    }
    const payload = ProductUpdateSchema.parse(req.body);
    res.json(updateProduct(id, payload));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/products/:id/stock", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ detail: "Invalid product ID." });
      return;
    }
    const payload = ProductStockAddSchema.parse(req.body);
    res.json(addProductStock(id, payload));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/customers", (_req: Request, res: Response) => {
  try {
    res.json(listCustomers());
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/customers", (req: Request, res: Response) => {
  try {
    const payload = CustomerCreateSchema.parse(req.body);
    res.status(201).json(createCustomer(payload));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/customers/:id/history", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ detail: "Invalid customer ID." });
      return;
    }
    res.json(getCustomerHistory(id));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/udhaar/ledger", (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit ?? 100);
    res.json(listUdhaarLedger(Number.isFinite(limit) ? limit : 100));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/transactions", (req: Request, res: Response) => {
  try {
    const limit = Number(req.query.limit ?? 50);
    res.json(listTransactions(Number.isFinite(limit) ? limit : 50));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/transactions/:id", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ detail: "Invalid transaction ID." });
      return;
    }
    const tx = getTransactionById(id);
    if (!tx) {
      res.status(404).json({ detail: `Transaction ${id} not found.` });
      return;
    }
    res.json(tx);
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/dashboard/summary", (req: Request, res: Response) => {
  try {
    const days = Number(req.query.days ?? 7);
    res.json(getDashboardSummary(Number.isFinite(days) ? days : 7));
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.get("/growth/insights", (_req: Request, res: Response) => {
  try {
    res.json(getGrowthInsights());
  } catch (err) {
    handleError(res, err);
  }
});

apiRouter.post("/demo/reset", (req: Request, res: Response) => {
  try {
    DemoResetRequestSchema.parse(req.body);
    const result = seedDemoData(true);
    res.json({
      reset: true,
      message: "Demo kirana shop data has been reset.",
      products_seeded: result.products,
      customers_seeded: result.customers ?? 0,
    });
  } catch (err) {
    handleError(res, err);
  }
});

