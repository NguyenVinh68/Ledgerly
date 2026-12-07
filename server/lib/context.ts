import type { Config } from "../config";
import type { Db } from "../db";
import type { RateLimiter } from "./rateLimit";
import type { User } from "../../shared/types";

/** Mọi thứ router cần, được truyền vào tường minh (không dùng biến toàn cục) để test dễ và không có tác dụng phụ ẩn. */
export interface AppContext {
  config: Config;
  db: Db;
  limiters: {
    login: RateLimiter;
    loginIp: RateLimiter;
    register: RateLimiter;
    api: RateLimiter;
  };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: User;
      sessionId?: string;
    }
  }
}

export interface UserRow {
  id: number;
  email: string;
  name: string;
  role: "user" | "admin";
  is_active: number;
  savings_target: number;
  created_at: string;
  last_login_at: string | null;
  password_hash?: string;
}

export const toUser = (row: UserRow): User => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  savingsTarget: Number(row.savings_target),
  createdAt: `${row.created_at.replace(" ", "T")}Z`,
});
