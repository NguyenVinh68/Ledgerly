import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Config } from "../config";
import { forbidden, ApiError, unauthorized } from "../lib/http";
import type { AppContext } from "../lib/context";
import { findSession } from "./sessions";

/** Tiền tố __Host- ép cookie chỉ gắn với đúng domain này (không subdomain nào ghi đè được) — chỉ dùng khi có HTTPS. */
export const cookieName = (config: Config) => (config.cookieSecure ? "__Host-lg_sid" : "lg_sid");

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function setSessionCookie(res: Response, config: Config, token: string) {
  res.cookie(cookieName(config), token, {
    httpOnly: true, // JavaScript không đọc được → XSS không đánh cắp được phiên
    sameSite: "lax", // không gửi kèm khi bị nhúng/gửi từ site khác (chống CSRF)
    secure: config.cookieSecure,
    path: "/",
    maxAge: config.sessionDays * 86_400_000,
  });
}

export function clearSessionCookie(res: Response, config: Config) {
  res.clearCookie(cookieName(config), { httpOnly: true, sameSite: "lax", secure: config.cookieSecure, path: "/" });
}

/** Gắn req.user nếu cookie hợp lệ. Không từ chối request — việc đó là của requireAuth. */
export function loadSession(ctx: AppContext): RequestHandler {
  return async (req, res, next) => {
    try {
      const token = readCookie(req, cookieName(ctx.config));
      if (token) {
        const found = await findSession(ctx.db, token, ctx.config.sessionDays);
        if (found) {
          req.user = found.user;
          req.sessionId = found.sessionId;
          if (found.renewed) setSessionCookie(res, ctx.config, token);
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const requireAuth: RequestHandler = (req, _res, next) => (req.user ? next() : next(unauthorized()));

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  return req.user.role === "admin" ? next() : next(forbidden("Chỉ quản trị viên mới được dùng chức năng này."));
};

/** Lấy user đã xác thực trong handler; ném 401 nếu chưa có (giúp TypeScript hiểu user luôn tồn tại). */
export function currentUser(req: Request) {
  if (!req.user) throw unauthorized();
  return req.user;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Chặn CSRF cho mọi request thay đổi dữ liệu, theo 3 lớp:
 *   1. Cookie là SameSite=Lax (trình duyệt không gửi cookie trong POST chéo site).
 *   2. Origin / Sec-Fetch-Site phải cùng site với máy chủ.
 *   3. Body phải là application/json (form HTML độc hại không thể gửi loại này mà không qua CORS preflight).
 */
export const originGuard: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  if (SAFE_METHODS.has(req.method)) return next();

  const fetchSite = req.get("sec-fetch-site");
  if (fetchSite === "cross-site") return next(new ApiError(403, "Yêu cầu bị từ chối (khác nguồn gốc)."));

  const origin = req.get("origin");
  if (origin) {
    let host: string;
    try {
      host = new URL(origin).host;
    } catch {
      return next(new ApiError(403, "Yêu cầu bị từ chối (Origin không hợp lệ)."));
    }
    // req.host tôn trọng X-Forwarded-Host khi đã bật TRUST_PROXY (đứng sau Nginx/Cloudflare).
    if (host !== req.host) return next(new ApiError(403, "Yêu cầu bị từ chối (khác nguồn gốc)."));
  }

  const hasBody = Number(req.get("content-length") ?? 0) > 0 || req.get("transfer-encoding") !== undefined;
  if (hasBody && !req.is("application/json")) return next(new ApiError(415, "Nội dung phải là application/json."));
  next();
};
