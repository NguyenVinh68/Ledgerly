import { DEFAULT_CATEGORIES } from "../../shared/ledger";
import type { User } from "../../shared/types";
import { exec, one, withTransaction, type Db } from "../db";
import { ApiError } from "./http";
import { toUser, type UserRow } from "./context";

export const USER_COLUMNS = "id, email, name, role, is_active, savings_target, created_at, last_login_at";

/** Tạo người dùng cùng bộ danh mục mặc định trong MỘT transaction (hoặc có cả hai, hoặc không có gì). */
export async function createUser(db: Db, input: { email: string; name: string; passwordHash: string; role: "user" | "admin" }): Promise<User> {
  return withTransaction(db, async conn => {
    let userId: number;
    try {
      userId = (await exec(conn, "INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)", [input.email, input.name, input.passwordHash, input.role])).insertId;
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new ApiError(409, "Email này đã được đăng ký.", [{ path: "email", message: "Email này đã được đăng ký." }]);
      throw error;
    }
    await conn.query("INSERT INTO categories (user_id, kind, name, icon, color) VALUES ?", [DEFAULT_CATEGORIES.map(c => [userId, c.kind, c.name, c.icon, c.color])]);
    const row = await one<UserRow>(conn, `SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [userId]);
    return toUser(row!);
  });
}
