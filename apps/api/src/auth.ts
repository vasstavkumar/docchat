import { createHmac, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { Router, type CookieOptions, type NextFunction, type Request, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { config, secureCookies } from "./config.js";
import { pool, withSystem } from "./db.js";
import { HttpError } from "./errors.js";

const COOKIE = "sid";
const SESSION_DAYS = 30;

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string };
    }
  }
}

const credentials = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(254),
  password: z.string().min(10, "Password must be at least 10 characters").max(200),
});

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: secureCookies,
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
};

function sessionId(token: string) {
  return createHmac("sha256", config.SESSION_SECRET).update(token).digest("hex");
}

async function startSession(res: Response, userId: string) {
  const token = randomBytes(32).toString("base64url");
  await pool.query(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, now() + interval '${SESSION_DAYS} days')`,
    [sessionId(token), userId],
  );
  res.cookie(COOKIE, token, cookieOptions);
}

const DUMMY_HASH = await hash("not-a-real-password-just-timing");

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token !== "string" || !token) return next(new HttpError(401, "unauthorized", "Sign in to continue"));
  const { rows } = await pool.query<{ id: string; email: string }>(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.id = $1 AND s.expires_at > now()`,
    [sessionId(token)],
  );
  const user = rows[0];
  if (!user) return next(new HttpError(401, "unauthorized", "Your session has expired. Sign in again."));
  req.user = user;
  next();
}

export function userId(req: Request): string {
  if (!req.user) throw new HttpError(401, "unauthorized", "Sign in to continue");
  return req.user.id;
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: "rate_limited", message: "Too many attempts. Try again in a few minutes." } });
  },
});

export const authRouter = Router();

authRouter.post("/auth/signup", authLimiter, async (req, res) => {
  const { email, password } = credentials.parse(req.body);
  const passwordHash = await hash(password);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO users (email, password_hash) VALUES ($1, $2)
     ON CONFLICT ((lower(email))) DO NOTHING RETURNING id`,
    [email, passwordHash],
  );
  const user = rows[0];
  if (!user) throw new HttpError(409, "email_taken", "An account with this email already exists");
  await startSession(res, user.id);
  res.status(201).json({ user: { id: user.id, email } });
});

authRouter.post("/auth/login", authLimiter, async (req, res) => {
  const { email, password } = credentials.extend({ password: z.string().min(1).max(200) }).parse(req.body);
  const { rows } = await pool.query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE lower(email) = $1",
    [email],
  );
  const user = rows[0];
  const ok = await verify(user?.password_hash ?? DUMMY_HASH, password);
  if (!user || !ok) throw new HttpError(401, "invalid_credentials", "Email or password is incorrect");
  await startSession(res, user.id);
  res.json({ user: { id: user.id, email } });
});

authRouter.post("/auth/logout", async (req, res) => {
  const token: unknown = req.cookies?.[COOKIE];
  if (typeof token === "string") await pool.query("DELETE FROM sessions WHERE id = $1", [sessionId(token)]);
  res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined });
  res.status(204).end();
});

authRouter.get("/auth/me", requireUser, (req, res) => {
  res.json({ user: req.user });
});

authRouter.delete("/account", requireUser, async (req, res) => {
  const { password } = z.object({ password: z.string().min(1) }).parse(req.body ?? {});
  const id = userId(req);
  const { rows } = await pool.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [id]);
  if (!rows[0] || !(await verify(rows[0].password_hash, password))) {
    throw new HttpError(401, "invalid_credentials", "Password is incorrect");
  }
  await withSystem(async (tx) => {
    await tx.query("DELETE FROM jobs WHERE user_id = $1", [id]);
    await tx.query("DELETE FROM users WHERE id = $1", [id]);
  });
  res.clearCookie(COOKIE, { ...cookieOptions, maxAge: undefined });
  res.status(204).end();
});
