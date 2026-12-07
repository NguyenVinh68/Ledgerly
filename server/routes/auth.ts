import { Router } from "express";
import { clearSessionCookie, currentUser, requireAuth, setSessionCookie } from "../auth/middleware";
import { hashPassword, needsRehash, passwordProblem, verifyAgainstDummy, verifyPassword } from "../auth/password";
import { createSession, deleteSession, deleteUserSessions } from "../auth/sessions";
import { exec, one, rows, withTransaction } from "../db";
import { ApiError, conflict, validate } from "../lib/http";
import type { AppContext, UserRow } from "../lib/context";
import { toUser } from "../lib/context";
import { clientIp, rateLimit } from "../lib/rateLimit";
import { USER_COLUMNS, createUser } from "../lib/users";
import { deleteAccountBody, loginBody, passwordBody, profileBody, registerBody } from "../lib/schemas";

export function authRouter(ctx: AppContext): Router {
  const router = Router();
  const { db, config, limiters } = ctx;

  router.post("/register", rateLimit(limiters.register, "Bạn đã tạo quá nhiều tài khoản từ địa chỉ này. Vui lòng thử lại sau."), async (req, res) => {
    if (!config.allowRegistration) throw new ApiError(403, "Hệ thống đang đóng đăng ký tài khoản mới.");
    const body = validate(registerBody, req.body);
    const problem = passwordProblem(body.password, body.email);
    if (problem) throw new ApiError(400, problem, [{ path: "password", message: problem }]);

    const passwordHash = await hashPassword(body.password);
    const role = config.adminEmail && body.email === config.adminEmail ? "admin" : "user";

    const user = await createUser(db, { email: body.email, name: body.name, passwordHash, role });

    const token = await createSession(db, user.id, req.get("user-agent"), config.sessionDays);
    setSessionCookie(res, config, token);
    res.status(201).json({ user });
  });

  router.post("/login", async (req, res) => {
    const body = validate(loginBody, req.body);
    const ip = clientIp(req);
    const perEmail = limiters.login.hit(`${ip}|${body.email}`);
    const perIp = limiters.loginIp.hit(ip);
    if (!perEmail.ok || !perIp.ok) {
      res.setHeader("Retry-After", String(Math.max(perEmail.retryAfterSec, perIp.retryAfterSec)));
      throw new ApiError(429, "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.");
    }

    const row = await one<UserRow>(db, `SELECT ${USER_COLUMNS}, password_hash FROM users WHERE email = ?`, [body.email]);
    // Email không tồn tại và mật khẩu sai trả CÙNG một thông báo, cùng thời gian xử lý.
    if (!row) {
      await verifyAgainstDummy(body.password);
      throw new ApiError(401, "Email hoặc mật khẩu không đúng.");
    }
    if (!(await verifyPassword(body.password, row.password_hash!))) throw new ApiError(401, "Email hoặc mật khẩu không đúng.");
    if (!row.is_active) throw new ApiError(403, "Tài khoản này đã bị khóa. Vui lòng liên hệ quản trị viên.");

    limiters.login.reset(`${ip}|${body.email}`);
    if (needsRehash(row.password_hash!)) await exec(db, "UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(body.password), row.id]);
    await exec(db, "UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?", [row.id]);

    // Luôn cấp token MỚI khi đăng nhập (chống session fixation).
    const token = await createSession(db, row.id, req.get("user-agent"), config.sessionDays);
    setSessionCookie(res, config, token);
    res.json({ user: toUser(row) });
  });

  router.post("/logout", async (req, res) => {
    if (req.sessionId) await deleteSession(db, req.sessionId);
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  router.get("/me", requireAuth, (req, res) => {
    res.json({ user: currentUser(req) });
  });

  router.patch("/me", requireAuth, async (req, res) => {
    const user = currentUser(req);
    const body = validate(profileBody, req.body);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.name !== undefined) (sets.push("name = ?"), params.push(body.name));
    if (body.savingsTarget !== undefined) (sets.push("savings_target = ?"), params.push(body.savingsTarget));
    await exec(db, `UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...params, user.id]);
    const row = await one<UserRow>(db, `SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [user.id]);
    res.json({ user: toUser(row!) });
  });

  router.post("/me/password", requireAuth, async (req, res) => {
    const user = currentUser(req);
    const body = validate(passwordBody, req.body);
    const row = await one<{ password_hash: string }>(db, "SELECT password_hash FROM users WHERE id = ?", [user.id]);
    if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) throw new ApiError(400, "Mật khẩu hiện tại không đúng.", [{ path: "currentPassword", message: "Mật khẩu hiện tại không đúng." }]);
    const problem = passwordProblem(body.newPassword, user.email);
    if (problem) throw new ApiError(400, problem, [{ path: "newPassword", message: problem }]);
    await exec(db, "UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(body.newPassword), user.id]);
    // Đổi mật khẩu = đăng xuất mọi thiết bị khác (phòng trường hợp mật khẩu cũ đã bị lộ).
    await deleteUserSessions(db, user.id, req.sessionId);
    res.status(204).end();
  });

  router.delete("/me", requireAuth, async (req, res) => {
    const user = currentUser(req);
    const body = validate(deleteAccountBody, req.body);
    const row = await one<{ password_hash: string }>(db, "SELECT password_hash FROM users WHERE id = ?", [user.id]);
    if (!row || !(await verifyPassword(body.password, row.password_hash))) throw new ApiError(400, "Mật khẩu không đúng.", [{ path: "password", message: "Mật khẩu không đúng." }]);

    await withTransaction(db, async conn => {
      if (user.role === "admin") {
        // Khóa các dòng admin để hai quản trị viên không thể đồng thời tự xóa nhau và để hệ thống không còn ai quản trị.
        const admins = await rows<{ id: number }>(conn, "SELECT id FROM users WHERE role = 'admin' AND is_active = 1 FOR UPDATE");
        if (admins.length <= 1) throw conflict("Bạn là quản trị viên duy nhất. Hãy cấp quyền quản trị cho người khác trước khi xóa tài khoản.");
      }
      // Thứ tự xóa tường minh: giao dịch phải đi trước danh mục (khóa ngoại RESTRICT).
      for (const table of ["transactions", "budgets", "goals", "categories", "sessions"]) await exec(conn, `DELETE FROM ${table} WHERE user_id = ?`, [user.id]);
      await exec(conn, "DELETE FROM users WHERE id = ?", [user.id]);
    });
    clearSessionCookie(res, config);
    res.status(204).end();
  });

  /** Xuất toàn bộ dữ liệu của chính mình (quyền di chuyển dữ liệu). */
  router.get("/me/export", requireAuth, async (req, res) => {
    const user = currentUser(req);
    const [categories, transactions, budgets, goals, contributions] = await Promise.all([
      rows(db, "SELECT id, kind, name, icon, color FROM categories WHERE user_id = ? ORDER BY id", [user.id]),
      rows(db, "SELECT id, category_id AS categoryId, kind, title, amount, occurred_on AS date, note FROM transactions WHERE user_id = ? ORDER BY occurred_on, id", [user.id]),
      rows(db, "SELECT id, category_id AS categoryId, period, amount FROM budgets WHERE user_id = ? ORDER BY period, id", [user.id]),
      rows(db, "SELECT id, title, icon, color, target_amount AS targetAmount, saved_amount AS savedAmount, deadline FROM goals WHERE user_id = ? ORDER BY id", [user.id]),
      rows(db, "SELECT goal_id AS goalId, amount, created_at AS createdAt FROM goal_contributions WHERE user_id = ? ORDER BY id", [user.id]),
    ]);
    res.setHeader("Content-Disposition", 'attachment; filename="ledgerly-du-lieu.json"');
    res.json({ exportedAt: new Date().toISOString(), user, categories, transactions, budgets, goals, goalContributions: contributions });
  });

  return router;
}
