import { Router } from "express";
import { periodBounds } from "../../shared/ledger";
import type { Budget } from "../../shared/types";
import { currentUser, requireAuth } from "../auth/middleware";
import { exec, one, rows, type Queryable } from "../db";
import { ApiError, idParam, notFound, validate } from "../lib/http";
import type { AppContext } from "../lib/context";
import { BUDGETS_SQL, toBudget, type BudgetRow } from "../lib/queries";
import { budgetQuery, copyBudgetsBody, createBudgetBody, updateBudgetBody } from "../lib/schemas";

export async function listBudgets(db: Queryable, userId: number, period: string): Promise<Budget[]> {
  const { from, next } = periodBounds(period);
  return (await rows<BudgetRow>(db, BUDGETS_SQL, [from, next, userId, period])).map(toBudget);
}

async function fetchBudget(db: Queryable, userId: number, id: number): Promise<Budget | undefined> {
  const row = await one<{ period: string }>(db, "SELECT period FROM budgets WHERE id = ? AND user_id = ?", [id, userId]);
  if (!row) return undefined;
  return (await listBudgets(db, userId, row.period)).find(b => b.id === id);
}

export function budgetsRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res) => {
    const user = currentUser(req);
    const { period } = validate(budgetQuery, req.query, "Kỳ không hợp lệ.");
    res.json(await listBudgets(db, user.id, period));
  });

  router.post("/", async (req, res) => {
    const user = currentUser(req);
    const body = validate(createBudgetBody, req.body, "Thông tin ngân sách chưa hợp lệ.");
    const cat = await one<{ kind: string }>(db, "SELECT kind FROM categories WHERE id = ? AND user_id = ?", [body.categoryId, user.id]);
    if (!cat) throw new ApiError(400, "Danh mục không tồn tại.", [{ path: "categoryId", message: "Danh mục không tồn tại." }]);
    if (cat.kind !== "expense") throw new ApiError(400, "Chỉ đặt ngân sách cho danh mục chi tiêu.", [{ path: "categoryId", message: "Chỉ đặt ngân sách cho danh mục chi tiêu." }]);
    try {
      const result = await exec(db, "INSERT INTO budgets (user_id, category_id, period, amount) VALUES (?, ?, ?, ?)", [user.id, body.categoryId, body.period, body.amount]);
      res.status(201).json(await fetchBudget(db, user.id, result.insertId));
    } catch (error) {
      if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new ApiError(409, "Danh mục này đã có ngân sách trong tháng. Hãy sửa ngân sách hiện có.", [{ path: "categoryId", message: "Đã có ngân sách cho danh mục này." }]);
      throw error;
    }
  });

  /** Sao chép toàn bộ ngân sách từ tháng `from` sang `to`, bỏ qua danh mục đã có ngân sách ở `to`. */
  router.post("/copy", async (req, res) => {
    const user = currentUser(req);
    const body = validate(copyBudgetsBody, req.body, "Kỳ không hợp lệ.");
    const result = await exec(
      db,
      `INSERT INTO budgets (user_id, category_id, period, amount)
       SELECT b.user_id, b.category_id, ?, b.amount FROM budgets b
        WHERE b.user_id = ? AND b.period = ?
          AND NOT EXISTS (SELECT 1 FROM budgets x WHERE x.user_id = b.user_id AND x.category_id = b.category_id AND x.period = ?)`,
      [body.to, user.id, body.from, body.to]
    );
    res.json({ copied: result.affectedRows });
  });

  router.patch("/:id", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    const { amount } = validate(updateBudgetBody, req.body, "Thông tin ngân sách chưa hợp lệ.");
    await exec(db, "UPDATE budgets SET amount = ? WHERE id = ? AND user_id = ?", [amount, id, user.id]);
    const budget = await fetchBudget(db, user.id, id);
    if (!budget) throw notFound("Không tìm thấy ngân sách.");
    res.json(budget);
  });

  router.delete("/:id", async (req, res) => {
    const user = currentUser(req);
    const result = await exec(db, "DELETE FROM budgets WHERE id = ? AND user_id = ?", [idParam(req), user.id]);
    if (result.affectedRows === 0) throw notFound("Không tìm thấy ngân sách.");
    res.status(204).end();
  });

  return router;
}
