import { createHash, randomBytes } from "node:crypto";
import { exec, one, rows, type Queryable } from "../db";
import { toUser, type UserRow } from "../lib/context";
import type { User } from "../../shared/types";

/** Token ngẫu nhiên 256 bit gửi cho trình duyệt; DB chỉ giữ SHA-256 của nó. */
export const newToken = (): string => randomBytes(32).toString("base64url");
export const hashToken = (token: string): string => createHash("sha256").update(token).digest("hex");

export async function createSession(db: Queryable, userId: number, userAgent: string | undefined, days: number): Promise<string> {
  const token = newToken();
  await exec(db, "INSERT INTO sessions (id, user_id, expires_at, user_agent) VALUES (?, ?, UTC_TIMESTAMP() + INTERVAL ? DAY, ?)", [
    hashToken(token),
    userId,
    days,
    userAgent?.slice(0, 255) ?? null,
  ]);
  return token;
}

export interface FoundSession {
  user: User;
  sessionId: string;
  /** true nếu vừa gia hạn phiên (cần đặt lại cookie để trình duyệt giữ thêm). */
  renewed: boolean;
}

/**
 * Tìm phiên còn hạn của một người dùng đang hoạt động. Phiên được gia hạn "trượt":
 * dùng thường xuyên thì không bao giờ phải đăng nhập lại, bỏ không dùng quá `days` ngày thì hết hạn.
 */
export async function findSession(db: Queryable, token: string, days: number): Promise<FoundSession | undefined> {
  const sessionId = hashToken(token);
  const row = await one<UserRow>(
    db,
    `SELECT u.id, u.email, u.name, u.role, u.is_active, u.savings_target, u.created_at, u.last_login_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = ? AND s.expires_at > UTC_TIMESTAMP() AND u.is_active = 1`,
    [sessionId]
  );
  if (!row) return undefined;
  // Chỉ ghi lại tối đa 1 lần / 15 phút để không biến mỗi request đọc thành một lần ghi DB.
  const res = await exec(db, "UPDATE sessions SET last_used_at = UTC_TIMESTAMP(), expires_at = UTC_TIMESTAMP() + INTERVAL ? DAY WHERE id = ? AND last_used_at < UTC_TIMESTAMP() - INTERVAL 15 MINUTE", [days, sessionId]);
  return { user: toUser(row), sessionId, renewed: res.affectedRows > 0 };
}

export const deleteSession = (db: Queryable, sessionId: string) => exec(db, "DELETE FROM sessions WHERE id = ?", [sessionId]);

/** Đăng xuất mọi nơi (trừ phiên `exceptId` nếu có): dùng khi đổi mật khẩu hoặc khóa tài khoản. */
export const deleteUserSessions = (db: Queryable, userId: number, exceptId?: string) =>
  exceptId ? exec(db, "DELETE FROM sessions WHERE user_id = ? AND id <> ?", [userId, exceptId]) : exec(db, "DELETE FROM sessions WHERE user_id = ?", [userId]);

export const purgeExpiredSessions = async (db: Queryable): Promise<number> => (await exec(db, "DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()")).affectedRows;

export const countSessions = async (db: Queryable, userId: number): Promise<number> => (await rows<{ n: number }>(db, "SELECT COUNT(*) n FROM sessions WHERE user_id = ?", [userId]))[0]?.n ?? 0;
