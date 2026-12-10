import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import multer from "multer";
import { logger } from "./logger.js";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound = (what = "Not found") => new HttpError(404, "not_found", what);

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: "invalid_input", message: err.issues[0]?.message ?? "Invalid input" } });
    return;
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE" ? "File is too large" : "Upload failed";
    res.status(413).json({ error: { code: "upload_rejected", message } });
    return;
  }
  if (typeof err === "object" && err && "code" in err && err.code === "22P02") {
    res.status(404).json({ error: { code: "not_found", message: "Not found" } });
    return;
  }
  logger.error("unhandled error", { path: req.path, name: err?.name, message: String(err?.message).slice(0, 200) });
  res.status(500).json({ error: { code: "internal", message: "Something went wrong" } });
};
