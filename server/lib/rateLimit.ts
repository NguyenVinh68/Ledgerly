import type { Request, RequestHandler } from "express";
import { sendError } from "./http";

/**
 * Giới hạn tần suất theo cửa sổ cố định, lưu trong bộ nhớ của tiến trình.
 * Đủ cho một instance (cách triển khai mặc định của dự án). Nếu bạn chạy NHIỀU instance phía sau
 * load balancer, hãy chuyển bộ đếm sang Redis hoặc đặt giới hạn ở tầng proxy (Nginx/Cloudflare).
 */
export class RateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();
  private timer: NodeJS.Timeout;

  constructor(
    private readonly windowMs: number,
    private readonly max: number,
    private readonly maxKeys = 50_000
  ) {
    this.timer = setInterval(() => this.sweep(), Math.min(windowMs, 60_000));
    this.timer.unref(); // không giữ tiến trình sống chỉ vì bộ dọn dẹp
  }

  /** Ghi nhận một lần gọi. ok=false nghĩa là đã vượt giới hạn. */
  hit(key: string, now = Date.now()): { ok: boolean; retryAfterSec: number } {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (this.hits.size >= this.maxKeys) this.sweep(now);
      if (this.hits.size >= this.maxKeys) this.hits.clear(); // tự vệ: không để bộ nhớ phình vô hạn
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return { ok: true, retryAfterSec: 0 };
    }
    entry.count += 1;
    return entry.count > this.max ? { ok: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) } : { ok: true, retryAfterSec: 0 };
  }

  reset(key: string) {
    this.hits.delete(key);
  }

  stop() {
    clearInterval(this.timer);
  }

  private sweep(now = Date.now()) {
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}

export const clientIp = (req: Request): string => req.ip ?? req.socket.remoteAddress ?? "unknown";

export function rateLimit(limiter: RateLimiter, message = "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.", key: (req: Request) => string = clientIp): RequestHandler {
  return (req, res, next) => {
    const result = limiter.hit(key(req));
    if (result.ok) return next();
    res.setHeader("Retry-After", String(result.retryAfterSec));
    sendError(res, 429, message);
  };
}
