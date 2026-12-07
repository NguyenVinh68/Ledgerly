import { Router } from "express";
import type { Category, CategoryWithUsage } from "../../shared/types";
import type { IconKey, Kind } from "../../shared/ledger";
import { currentUser, requireAuth } from "../auth/middleware";
import { exec, one, rows } from "../db";
import { ApiError, conflict, idParam, notFound, validate } from "../lib/http";
import type { AppContext } from "../lib/context";
import { createCategoryBody, updateCategoryBody } from "../lib/schemas";

interface CatRow {
  id: number;
  kind: Kind;
  name: string;
  icon: IconKey;
  color: string;
  transaction_count?: number;
  budget_count?: number;
}

const toCategory = (r: CatRow): Category => ({ id: r.id, kind: r.kind, name: r.name, icon: r.icon, color: r.color });
const toUsage = (r: CatRow): CategoryWithUsage => ({ ...toCategory(r), transactionCount: r.transaction_count ?? 0, budgetCount: r.budget_count ?? 0 });

export function categoriesRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth);

  /** ?usage=1 → kèm số giao dịch/ngân sách đang dùng danh mục (cho trang quản lý danh mục). */
  router.get("/", async (req, res) => {
    const user = currentUser(req);
    if (req.query.usage === "1") {
      const list = await rows<CatRow>(
        db,
        `SELECT c.id, c.kind, c.name, c.icon, c.color,
                (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id AND t.user_id = c.user_id) AS transaction_count,
                (SELECT COUNT(*) FROM budgets b WHERE b.category_id = c.id AND b.user_id = c.user_id) AS budget_count
           FROM categories c WHERE c.user_id = ? ORDER BY c.kind DESC, c.name`,
        [user.id]
      );
      return void res.json(list.map(toUsage));
    }
    const list = await rows<CatRow>(db, "SELECT id, kind, name, icon, color FROM categories WHERE user_id = ? ORDER BY kind DESC, name", [user.id]);
    res.json(list.map(toCategory));
  });

  router.post("/", async (req, res) => {
    const user = currentUser(req);
    const body = validate(createCategoryBody, req.body);
    try {
      const result = await exec(db, "INSERT INTO categories (user_id, kind, name, icon, color) VALUES (?, ?, ?, ?, ?)", [user.id, body.kind, body.name, body.icon, body.color]);
      res.status(201).json(toCategory((await one<CatRow>(db, "SELECT id, kind, name, icon, color FROM categories WHERE id = ?", [result.insertId]))!));
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new ApiError(409, "Bạn đã có danh mục cùng loại với tên này.", [{ path: "name", message: "Tên danh mục đã tồn tại." }]);
      throw error;
    }
  });

  router.patch("/:id", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    const body = validate(updateCategoryBody, req.body);
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [column, value] of [["name", body.name], ["icon", body.icon], ["color", body.color]] as const) {
      if (value !== undefined) (sets.push(`${column} = ?`), params.push(value));
    }
    try {
      await exec(db, `UPDATE categories SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`, [...params, id, user.id]);
      // affectedRows = 0 khi không có dòng khớp HOẶC giá trị không đổi nên phải đọc lại để phân biệt "không tìm thấy".
      const row = await one<CatRow>(db, "SELECT id, kind, name, icon, color FROM categories WHERE id = ? AND user_id = ?", [id, user.id]);
      if (!row) throw notFound("Không tìm thấy danh mục.");
      res.json(toCategory(row));
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new ApiError(409, "Bạn đã có danh mục cùng loại với tên này.", [{ path: "name", message: "Tên danh mục đã tồn tại." }]);
      throw error;
    }
  });

  router.delete("/:id", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    const usage = await one<{ n: number }>(db, "SELECT COUNT(*) n FROM transactions WHERE category_id = ? AND user_id = ?", [id, user.id]);
    if ((usage?.n ?? 0) > 0) throw conflict(`Danh mục đang có ${usage!.n} giao dịch. Hãy chuyển các giao dịch sang danh mục khác trước khi xóa.`);
    const result = await exec(db, "DELETE FROM categories WHERE id = ? AND user_id = ?", [id, user.id]); // ngân sách của danh mục tự xóa theo (ON DELETE CASCADE)
    if (result.affectedRows === 0) throw notFound("Không tìm thấy danh mục.");
    res.status(204).end();
  });

  return router;
}
