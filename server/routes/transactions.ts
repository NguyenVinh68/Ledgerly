import { Router } from "express";
import type { Request } from "express";
import { foldVietnamese } from "../../shared/ledger";
import type { Kind } from "../../shared/ledger";
import type { Transaction, TransactionTotals } from "../../shared/types";
import { currentUser, requireAuth } from "../auth/middleware";
import { exec, one, rows, type Queryable } from "../db";
import { toCsv } from "../lib/csv";
import { ApiError, idParam, notFound, validate } from "../lib/http";
import type { AppContext } from "../lib/context";
import { TX_SELECT, escapeLike, sqlFold, toTransaction, type TxRow } from "../lib/queries";
import { createTransactionBody, transactionQuery, updateTransactionBody } from "../lib/schemas";

type Filters = ReturnType<typeof transactionQuery.parse>;

/** Ghép mệnh đề WHERE từ bộ lọc. Mọi giá trị đi qua dấu ? (tham số hóa), không bao giờ nối chuỗi từ người dùng. */
function buildWhere(userId: number, f: Filters): { sql: string; params: unknown[] } {
  const clauses = ["t.user_id = ?"];
  const params: unknown[] = [userId];
  if (f.from) (clauses.push("t.occurred_on >= ?"), params.push(f.from));
  if (f.to) (clauses.push("t.occurred_on <= ?"), params.push(f.to));
  if (f.kind) (clauses.push("t.kind = ?"), params.push(f.kind));
  if (f.categoryId === "none") clauses.push("t.category_id IS NULL");
  else if (f.categoryId !== undefined) (clauses.push("t.category_id = ?"), params.push(f.categoryId));
  if (f.q) {
    const like = `%${escapeLike(foldVietnamese(f.q))}%`;
    clauses.push(`(${sqlFold("t.title")} LIKE ? OR ${sqlFold("IFNULL(t.note, '')")} LIKE ? OR ${sqlFold("IFNULL(c.name, '')")} LIKE ?)`);
    params.push(like, like, like);
  }
  return { sql: clauses.join(" AND "), params };
}

const ORDER: Record<Filters["sort"], string> = {
  date_desc: "t.occurred_on DESC, t.id DESC",
  date_asc: "t.occurred_on ASC, t.id ASC",
  amount_desc: "t.amount DESC, t.id DESC",
  amount_asc: "t.amount ASC, t.id ASC",
};

/** Danh mục phải thuộc về người dùng và cùng loại (thu/chi) với giao dịch. */
async function assertCategory(db: Queryable, userId: number, categoryId: number | null | undefined, kind: Kind) {
  if (categoryId === null || categoryId === undefined) return;
  const cat = await one<{ kind: Kind }>(db, "SELECT kind FROM categories WHERE id = ? AND user_id = ?", [categoryId, userId]);
  if (!cat) throw new ApiError(400, "Danh mục không tồn tại.", [{ path: "categoryId", message: "Danh mục không tồn tại." }]);
  if (cat.kind !== kind) throw new ApiError(400, "Danh mục không khớp với loại giao dịch (thu/chi).", [{ path: "categoryId", message: "Danh mục không khớp với loại giao dịch." }]);
}

async function fetchOne(db: Queryable, userId: number, id: number): Promise<Transaction | undefined> {
  const row = await one<TxRow>(db, `${TX_SELECT} WHERE t.user_id = ? AND t.id = ?`, [userId, id]);
  return row ? toTransaction(row) : undefined;
}

export function transactionsRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth);

  const parseFilters = (req: Request): Filters => validate(transactionQuery, req.query, "Bộ lọc không hợp lệ.");

  router.get("/", async (req, res) => {
    const user = currentUser(req);
    const f = parseFilters(req);
    const where = buildWhere(user.id, f);
    const [items, totalsRow] = await Promise.all([
      rows<TxRow>(db, `${TX_SELECT} WHERE ${where.sql} ORDER BY ${ORDER[f.sort]} LIMIT ? OFFSET ?`, [...where.params, f.limit, f.offset]),
      one<{ income: number; expense: number; count: number }>(
        db,
        `SELECT COALESCE(SUM(CASE WHEN t.kind = 'income' THEN t.amount END), 0) AS income,
                COALESCE(SUM(CASE WHEN t.kind = 'expense' THEN t.amount END), 0) AS expense,
                COUNT(*) AS count
           FROM transactions t LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
          WHERE ${where.sql}`,
        where.params
      ),
    ]);
    const totals: TransactionTotals = { income: totalsRow?.income ?? 0, expense: totalsRow?.expense ?? 0, count: totalsRow?.count ?? 0 };
    res.json({ items: items.map(toTransaction), total: totals.count, totals });
  });

  /** Xuất CSV theo cùng bộ lọc (bỏ phân trang, tối đa 100.000 dòng). */
  router.get("/export.csv", async (req, res) => {
    const user = currentUser(req);
    const f = parseFilters(req);
    const where = buildWhere(user.id, f);
    const list = await rows<TxRow>(db, `${TX_SELECT} WHERE ${where.sql} ORDER BY ${ORDER[f.sort]} LIMIT 100000`, where.params);
    const csv = toCsv(
      ["Ngày", "Loại", "Tên giao dịch", "Danh mục", "Số tiền", "Ghi chú"],
      list.map(r => [r.occurred_on, r.kind === "income" ? "Thu" : "Chi", r.title, r.cat_name ?? "Chưa phân loại", r.amount, r.note])
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="giao-dich.csv"');
    res.send(csv);
  });

  router.post("/", async (req, res) => {
    const user = currentUser(req);
    const body = validate(createTransactionBody, req.body, "Thông tin giao dịch chưa hợp lệ.");
    await assertCategory(db, user.id, body.categoryId, body.kind);
    const result = await exec(db, "INSERT INTO transactions (user_id, category_id, kind, title, amount, occurred_on, note) VALUES (?, ?, ?, ?, ?, ?, ?)", [
      user.id,
      body.categoryId ?? null,
      body.kind,
      body.title,
      body.amount,
      body.date,
      body.note || null,
    ]);
    res.status(201).json(await fetchOne(db, user.id, result.insertId));
  });

  router.patch("/:id", async (req, res) => {
    const user = currentUser(req);
    const id = idParam(req);
    const body = validate(updateTransactionBody, req.body, "Thông tin giao dịch chưa hợp lệ.");
    const current = await fetchOne(db, user.id, id);
    if (!current) throw notFound("Không tìm thấy giao dịch.");

    const next = {
      kind: body.kind ?? current.kind,
      categoryId: body.categoryId !== undefined ? body.categoryId : current.categoryId,
      title: body.title ?? current.title,
      amount: body.amount ?? current.amount,
      date: body.date ?? current.date,
      note: body.note !== undefined ? body.note || null : current.note,
    };
    await assertCategory(db, user.id, next.categoryId, next.kind);
    await exec(db, "UPDATE transactions SET kind = ?, category_id = ?, title = ?, amount = ?, occurred_on = ?, note = ? WHERE id = ? AND user_id = ?", [
      next.kind,
      next.categoryId,
      next.title,
      next.amount,
      next.date,
      next.note,
      id,
      user.id,
    ]);
    res.json(await fetchOne(db, user.id, id));
  });

  router.delete("/:id", async (req, res) => {
    const user = currentUser(req);
    const result = await exec(db, "DELETE FROM transactions WHERE id = ? AND user_id = ?", [idParam(req), user.id]);
    if (result.affectedRows === 0) throw notFound("Không tìm thấy giao dịch.");
    res.status(204).end();
  });

  return router;
}
