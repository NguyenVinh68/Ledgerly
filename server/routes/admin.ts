import { Router } from "express";
import type { AdminOverview, AdminUser } from "../../shared/types";
import { currentUser, requireAdmin, requireAuth } from "../auth/middleware";
import { deleteUserSessions } from "../auth/sessions";
import { exec, one, rows, utcToIso } from "../db";
import { ApiError, idParam, notFound, validate } from "../lib/http";
import type { AppContext } from "../lib/context";
import { escapeLike } from "../lib/queries";
import { adminUpdateUserBody, adminUsersQuery } from "../lib/schemas";

interface AdminUserRow {
  id: number;
  email: string;
  name: string;
  role: "user" | "admin";
  is_active: number;
  created_at: string;
  last_login_at: string | null;
  transaction_count: number;
}

const toAdminUser = (r: AdminUserRow): AdminUser => ({
  id: r.id,
  email: r.email,
  name: r.name,
  role: r.role,
  isActive: r.is_active === 1,
  createdAt: utcToIso(r.created_at)!,
  lastLoginAt: utcToIso(r.last_login_at),
  transactionCount: r.transaction_count,
});

const USER_SELECT = `SELECT u.id, u.email, u.name, u.role, u.is_active, u.created_at, u.last_login_at,
       (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) AS transaction_count
  FROM users u`;

export function adminRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth, requireAdmin); // kiểm tra quyền Ở SERVER cho mọi route admin, không dựa vào việc ẩn nút

  router.get("/overview", async (_req, res) => {
    const row = await one<Record<string, number>>(
      db,
      `SELECT (SELECT COUNT(*) FROM users) AS users,
              (SELECT COUNT(*) FROM users WHERE is_active = 1) AS activeUsers,
              (SELECT COUNT(*) FROM users WHERE role = 'admin') AS admins,
              (SELECT COUNT(*) FROM users WHERE created_at >= UTC_TIMESTAMP() - INTERVAL 7 DAY) AS newUsers7d,
              (SELECT COUNT(*) FROM transactions) AS transactions,
              (SELECT COUNT(*) FROM budgets) AS budgets,
              (SELECT COUNT(*) FROM goals) AS goals`
    );
    const body: AdminOverview = {
      users: row?.users ?? 0,
      activeUsers: row?.activeUsers ?? 0,
      admins: row?.admins ?? 0,
      newUsers7d: row?.newUsers7d ?? 0,
      transactions: row?.transactions ?? 0,
      budgets: row?.budgets ?? 0,
      goals: row?.goals ?? 0,
    };
    res.json(body);
  });

  router.get("/users", async (req, res) => {
    const f = validate(adminUsersQuery, req.query, "Bộ lọc không hợp lệ.");
    const like = f.q ? `%${escapeLike(f.q)}%` : null;
    const where = like ? "WHERE u.email LIKE ? OR u.name LIKE ?" : "";
    const params = like ? [like, like] : [];
    const [list, total] = await Promise.all([
      rows<AdminUserRow>(db, `${USER_SELECT} ${where} ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?`, [...params, f.limit, f.offset]),
      one<{ n: number }>(db, `SELECT COUNT(*) n FROM users u ${where}`, params),
    ]);
    res.json({ items: list.map(toAdminUser), total: total?.n ?? 0 });
  });

  router.patch("/users/:id", async (req, res) => {
    const me = currentUser(req);
    const id = idParam(req);
    const body = validate(adminUpdateUserBody, req.body, "Dữ liệu chưa hợp lệ.");
    // Không cho tự hạ quyền/khóa chính mình: đảm bảo luôn còn ít nhất một quản trị viên đang hoạt động (chính người đang thao tác).
    if (id === me.id) throw new ApiError(400, "Bạn không thể đổi quyền hoặc khóa chính tài khoản của mình.");

    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.role !== undefined) (sets.push("role = ?"), params.push(body.role));
    if (body.isActive !== undefined) (sets.push("is_active = ?"), params.push(body.isActive ? 1 : 0));
    await exec(db, `UPDATE users SET ${sets.join(", ")} WHERE id = ?`, [...params, id]);
    const row = await one<AdminUserRow>(db, `${USER_SELECT} WHERE u.id = ?`, [id]);
    if (!row) throw notFound("Không tìm thấy người dùng.");
    if (body.isActive === false) await deleteUserSessions(db, id); // khóa xong là mất phiên ngay
    res.json(toAdminUser(row));
  });

  return router;
}
