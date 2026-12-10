import cookieParser from "cookie-parser";
import express, { Router } from "express";
import helmet from "helmet";
import { z } from "zod";
import { embedQuery } from "./ai/gemini.js";
import { authRouter, requireUser, userId } from "./auth.js";
import { config, isProd } from "./config.js";
import { conversationsRouter } from "./conversations.js";
import { withUser } from "./db.js";
import { documentsRouter } from "./documents.js";
import { errorHandler, HttpError } from "./errors.js";
import { retrieve } from "./rag/retrieve.js";

function debugRouter() {
  const router = Router();
  router.post("/debug/retrieve", requireUser, async (req, res) => {
    const uid = userId(req);
    const { query, documentIds } = z
      .object({ query: z.string().min(1).max(2000), documentIds: z.array(z.string().uuid()).nullable().optional() })
      .parse(req.body);
    const vector = await embedQuery(query);
    const result = await withUser(uid, (tx) => retrieve(tx, uid, query, vector, documentIds ?? null));
    res.json({
      passed: result.passed,
      topSimilarity: result.topSimilarity,
      passages: result.passages.map((p) => ({
        documentId: p.documentId,
        documentTitle: p.documentTitle,
        pageStart: p.pageStart,
        pageEnd: p.pageEnd,
        vectorScore: p.vectorScore,
        textRank: p.textRank,
        fused: p.fused,
      })),
    });
  });
  return router;
}

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  app.use((req, _res, next) => {
    const origin = req.get("origin");
    if (req.method !== "GET" && req.method !== "HEAD" && origin && origin !== config.WEB_ORIGIN) {
      return next(new HttpError(403, "forbidden_origin", "Cross-site request blocked"));
    }
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  const api = Router();
  api.use(authRouter);
  api.use(documentsRouter);
  api.use(conversationsRouter);
  if (process.env.EVAL_ENDPOINTS === "true" && !isProd) api.use(debugRouter());
  app.use("/api", api);

  app.use((_req, _res, next) => next(new HttpError(404, "not_found", "Not found")));
  app.use(errorHandler);
  return app;
}
