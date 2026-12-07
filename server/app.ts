import compression from "compression";
import express, { type Express, type RequestHandler } from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { loadSession, originGuard } from "./auth/middleware";
import type { Config } from "./config";
import { errorHandler, notFound, sendError } from "./lib/http";
import type { AppContext } from "./lib/context";
import { RateLimiter, rateLimit } from "./lib/rateLimit";
import { adminRouter } from "./routes/admin";
import { authRouter } from "./routes/auth";
import { budgetsRouter } from "./routes/budgets";
import { categoriesRouter } from "./routes/categories";
import { goalsRouter } from "./routes/goals";
import { overviewRouter, reportsRouter } from "./routes/reports";
import { transactionsRouter } from "./routes/transactions";
import { one, type Db } from "./db";

const MINUTE = 60_000;

export interface LimiterMax {
  login: number;
  loginIp: number;
  register: number;
  api: number;
}

/** Giá trị mặc định đã cân nhắc cho 1 người dùng thật; test có thể nâng/hạ qua tham số. */
export function createLimiters(max: Partial<LimiterMax> = {}) {
  return {
    login: new RateLimiter(15 * MINUTE, max.login ?? 8), // theo IP + email: chặn dò mật khẩu một tài khoản
    loginIp: new RateLimiter(15 * MINUTE, max.loginIp ?? 40), // theo IP: chặn quét nhiều tài khoản
    register: new RateLimiter(60 * MINUTE, max.register ?? 10),
    api: new RateLimiter(MINUTE, max.api ?? 600),
  };
}

/** CSP chặt: chỉ chạy script/CSS/font của chính site, không cho nhúng iframe, không gọi tên miền ngoài. */
function securityHeaders(config: Config): RequestHandler {
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  return (_req, res, next) => {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    if (config.cookieSecure) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
    next();
  };
}

function requestLogger(): RequestHandler {
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    // Lấy đường dẫn đầy đủ NGAY KHI request vào: sau khi qua router, req.path chỉ còn phần tương đối (/register).
    // Cắt bỏ query string để không ghi từ khóa tìm kiếm của người dùng vào nhật ký.
    const path = req.originalUrl.split("?")[0]!;
    res.on("finish", () => {
      if (path.startsWith("/assets/") || path === "/api/health") return;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      console.log(JSON.stringify({ t: new Date().toISOString(), method: req.method, path, status: res.statusCode, ms: Math.round(ms), uid: req.user?.id }));
    });
    next();
  };
}

export interface AppOptions {
  /** Thư mục chứa frontend đã build (dist/client). Bỏ trống khi chỉ chạy API (dev/test). */
  staticDir?: string;
  logRequests?: boolean;
}

export function createApp(ctx: AppContext, options: AppOptions = {}): Express {
  const { config, db, limiters } = ctx;
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy); // số lớp proxy tin cậy; ảnh hưởng req.ip, req.protocol, req.host
  app.use(compression());
  app.use(securityHeaders(config));
  if (options.logRequests) app.use(requestLogger());

  // Mọi thứ dưới /api: JSON nhỏ, không cache, chặn CSRF, giới hạn tần suất, nạp phiên đăng nhập.
  app.use("/api", express.json({ limit: "100kb" }));
  app.use("/api", (_req, res, next) => (res.setHeader("Cache-Control", "no-store"), next()));
  app.use("/api", originGuard, rateLimit(limiters.api), loadSession(ctx));

  app.get("/api/health", async (_req, res) => {
    try {
      await one(db as Db, "SELECT 1 AS ok");
      res.json({ ok: true });
    } catch {
      sendError(res, 503, "Cơ sở dữ liệu không khả dụng.");
    }
  });

  app.use("/api/auth", authRouter(ctx));
  app.use("/api/categories", categoriesRouter(ctx));
  app.use("/api/transactions", transactionsRouter(ctx));
  app.use("/api/budgets", budgetsRouter(ctx));
  app.use("/api/goals", goalsRouter(ctx));
  app.use("/api/overview", overviewRouter(ctx));
  app.use("/api/reports", reportsRouter(ctx));
  app.use("/api/admin", adminRouter(ctx));
  app.use("/api", () => {
    throw notFound("Đường dẫn API không tồn tại.");
  });

  const staticDir = options.staticDir;
  if (staticDir && existsSync(path.join(staticDir, "index.html"))) {
    // Tệp trong /assets có hash trong tên nên cache vĩnh viễn; index.html luôn phải kiểm tra lại để nhận bản build mới.
    app.use("/assets", express.static(path.join(staticDir, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }));
    app.use(express.static(staticDir, { index: false, maxAge: "1h" }));
    app.get("/{*splat}", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
}
