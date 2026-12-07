import { Router } from "express";
import { addMonths, lastPeriods, periodBounds } from "../../shared/ledger";
import { budgetProgress, savingsRate } from "../../shared/compute";
import type { Budget, CategorySlice, DayPoint, MonthPoint, Overview, Report } from "../../shared/types";
import { currentUser, requireAuth } from "../auth/middleware";
import { one, rows, type Queryable } from "../db";
import { buildXlsx, dateCell, moneyCell, type CellInput, type Sheet } from "../lib/xlsx";
import { validate } from "../lib/http";
import type { AppContext } from "../lib/context";
import { TX_SELECT, toSlice, toTransaction, type SliceRow, type TxRow } from "../lib/queries";
import { reportQuery, summaryQuery } from "../lib/schemas";
import { listBudgets } from "./budgets";
import { listGoals } from "./goals";

type CategoryFilter = number | "none" | undefined;

const categoryClause = (filter: CategoryFilter, alias = "t"): { sql: string; params: unknown[] } =>
  filter === "none" ? { sql: ` AND ${alias}.category_id IS NULL`, params: [] } : filter !== undefined ? { sql: ` AND ${alias}.category_id = ?`, params: [filter] } : { sql: "", params: [] };

/** Tổng thu/chi theo tháng trong [from, toExclusive) — tháng không có giao dịch được điền 0 để biểu đồ liên tục. */
async function monthlyTotals(db: Queryable, userId: number, periods: string[], filter: CategoryFilter = undefined, fromDate?: string, toDate?: string): Promise<MonthPoint[]> {
  const first = periods[0]!;
  const last = periods[periods.length - 1]!;
  const from = fromDate ?? periodBounds(first).from;
  const to = toDate ?? periodBounds(last).to;
  const cat = categoryClause(filter);
  const list = await rows<{ ym: string; kind: "income" | "expense"; total: number }>(
    db,
    `SELECT DATE_FORMAT(t.occurred_on, '%Y-%m') AS ym, t.kind, SUM(t.amount) AS total
       FROM transactions t WHERE t.user_id = ? AND t.occurred_on >= ? AND t.occurred_on <= ?${cat.sql}
      GROUP BY ym, t.kind`,
    [userId, from, to, ...cat.params]
  );
  const map = new Map(periods.map(p => [p, { period: p, income: 0, expense: 0 } as MonthPoint]));
  for (const r of list) {
    const point = map.get(r.ym);
    if (point) point[r.kind] = r.total;
  }
  return [...map.values()];
}

async function slicesBy(db: Queryable, userId: number, kind: "income" | "expense", from: string, to: string, filter: CategoryFilter): Promise<CategorySlice[]> {
  const cat = categoryClause(filter);
  const list = await rows<SliceRow>(
    db,
    `SELECT t.category_id, c.name, c.color, c.icon, SUM(t.amount) AS total
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
      WHERE t.user_id = ? AND t.kind = ? AND t.occurred_on >= ? AND t.occurred_on <= ?${cat.sql}
      GROUP BY t.category_id, c.name, c.color, c.icon ORDER BY total DESC`,
    [userId, kind, from, to, ...cat.params]
  );
  return list.map(toSlice);
}

async function countIn(db: Queryable, userId: number, from: string, to: string, filter: CategoryFilter): Promise<number> {
  const cat = categoryClause(filter);
  return (await one<{ n: number }>(db, `SELECT COUNT(*) n FROM transactions t WHERE t.user_id = ? AND t.occurred_on >= ? AND t.occurred_on <= ?${cat.sql}`, [userId, from, to, ...cat.params]))?.n ?? 0;
}

export function overviewRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth);

  /** Mọi số liệu trang Tổng quan trong MỘT request (các truy vấn chạy song song). */
  router.get("/", async (req, res) => {
    const user = currentUser(req);
    const { period } = validate(summaryQuery, req.query, "Kỳ không hợp lệ.");
    const { from, to } = periodBounds(period);
    const periods = lastPeriods(period, 12);

    const [months, daily, expenseByCategory, budgets, recent, goals, count] = await Promise.all([
      monthlyTotals(db, user.id, periods),
      rows<{ d: string; kind: "income" | "expense"; total: number }>(
        db,
        "SELECT t.occurred_on AS d, t.kind, SUM(t.amount) AS total FROM transactions t WHERE t.user_id = ? AND t.occurred_on >= ? AND t.occurred_on <= ? GROUP BY t.occurred_on, t.kind ORDER BY t.occurred_on",
        [user.id, from, to]
      ),
      slicesBy(db, user.id, "expense", from, to, undefined),
      listBudgets(db, user.id, period),
      rows<TxRow>(db, `${TX_SELECT} WHERE t.user_id = ? AND t.occurred_on >= ? AND t.occurred_on <= ? ORDER BY t.occurred_on DESC, t.id DESC LIMIT 6`, [user.id, from, to]),
      listGoals(db, user.id),
      countIn(db, user.id, from, to, undefined),
    ]);

    const byDay = new Map<string, DayPoint>();
    for (const r of daily) {
      const point = byDay.get(r.d) ?? { date: r.d, income: 0, expense: 0 };
      point[r.kind] = r.total;
      byDay.set(r.d, point);
    }
    const current = months[months.length - 1]!;
    const previous = months[months.length - 2]!;
    const body: Overview = {
      period,
      current: { income: current.income, expense: current.expense, count },
      previous: { income: previous.income, expense: previous.expense },
      months,
      daily: [...byDay.values()],
      expenseByCategory,
      budgets,
      recent: recent.map(toTransaction),
      goals: goals.slice(0, 20),
    };
    res.json(body);
  });

  return router;
}

async function buildReport(db: Queryable, userId: number, q: { from: string; to: string; categoryId?: CategoryFilter }): Promise<Report> {
  const periods: string[] = [];
  for (let p = q.from.slice(0, 7); p <= q.to.slice(0, 7); p = addMonths(p, 1)) periods.push(p);
  const [months, expenseByCategory, incomeByCategory, topExpenses, count] = await Promise.all([
    monthlyTotals(db, userId, periods, q.categoryId, q.from, q.to),
    slicesBy(db, userId, "expense", q.from, q.to, q.categoryId),
    slicesBy(db, userId, "income", q.from, q.to, q.categoryId),
    rows<TxRow>(db, `${TX_SELECT} WHERE t.user_id = ? AND t.kind = 'expense' AND t.occurred_on >= ? AND t.occurred_on <= ?${categoryClause(q.categoryId).sql} ORDER BY t.amount DESC, t.id DESC LIMIT 5`, [userId, q.from, q.to, ...categoryClause(q.categoryId).params]),
    countIn(db, userId, q.from, q.to, q.categoryId),
  ]);
  return {
    from: q.from,
    to: q.to,
    categoryId: q.categoryId === undefined ? null : q.categoryId === "none" ? null : q.categoryId,
    totals: { income: months.reduce((s, m) => s + m.income, 0), expense: months.reduce((s, m) => s + m.expense, 0), count },
    months,
    expenseByCategory,
    incomeByCategory,
    topExpenses: topExpenses.map(toTransaction),
  };
}

const vnDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const vnMonth = (p: string) => `${p.slice(5, 7)}/${p.slice(0, 4)}`;

export function reportsRouter({ db }: AppContext): Router {
  const router = Router();
  router.use(requireAuth);

  router.get("/", async (req, res) => {
    const user = currentUser(req);
    const q = validate(reportQuery, req.query, "Bộ lọc báo cáo không hợp lệ.");
    res.json(await buildReport(db, user.id, q));
  });

  router.get("/export.xlsx", async (req, res) => {
    const user = currentUser(req);
    const q = validate(reportQuery, req.query, "Bộ lọc báo cáo không hợp lệ.");
    const cat = categoryClause(q.categoryId);
    const [report, txs, budgets, catRow] = await Promise.all([
      buildReport(db, user.id, q),
      rows<TxRow>(db, `${TX_SELECT} WHERE t.user_id = ? AND t.occurred_on >= ? AND t.occurred_on <= ?${cat.sql} ORDER BY t.occurred_on DESC, t.id DESC LIMIT 50000`, [user.id, q.from, q.to, ...cat.params]),
      listBudgets(db, user.id, q.to.slice(0, 7)),
      typeof q.categoryId === "number" ? one<{ name: string }>(db, "SELECT name FROM categories WHERE id = ? AND user_id = ?", [q.categoryId, user.id]) : Promise.resolve(undefined),
    ]);

    const { income, expense, count } = report.totals;
    const rate = savingsRate(income, expense);
    const filterLabel = q.categoryId === "none" ? "Chưa phân loại" : (catRow?.name ?? "Tất cả danh mục");
    const monthsCount = Math.max(1, report.months.length);
    const header = (...labels: string[]): CellInput[] => labels.map(v => ({ v, s: "header" as const }));

    const sheets: Sheet[] = [
      {
        name: "Tổng quan",
        widths: [28, 26],
        showGridLines: false,
        rows: [
          [{ v: "Báo cáo thu chi · Ledgerly", s: "title" }],
          [{ v: `Từ ${vnDate(q.from)} đến ${vnDate(q.to)} · ${filterLabel} · ${user.name}`, s: "muted" }],
          [],
          header("Chỉ số", "Giá trị"),
          ["Tổng thu nhập", moneyCell(income)],
          ["Tổng chi tiêu", moneyCell(expense)],
          [{ v: "Chênh lệch (tiết kiệm ròng)", s: "bold" }, moneyCell(income - expense, true)],
          ["Tỷ lệ tiết kiệm", rate === null ? "—" : { v: rate, s: "percent" }],
          ["Số giao dịch", { v: count, s: "int" }],
          ["Chi tiêu trung bình / tháng", moneyCell(Math.round(expense / monthsCount))],
        ],
      },
      {
        name: "Theo tháng",
        widths: [14, 20, 20, 22],
        freezeRows: 1,
        rows: [header("Tháng", "Thu nhập", "Chi tiêu", "Chênh lệch"), ...report.months.map((m): CellInput[] => [vnMonth(m.period), moneyCell(m.income), moneyCell(m.expense), moneyCell(m.income - m.expense)])],
      },
      {
        name: "Theo danh mục",
        widths: [12, 28, 20, 12],
        freezeRows: 1,
        rows: [
          header("Loại", "Danh mục", "Số tiền", "Tỷ trọng"),
          ...report.expenseByCategory.map((c): CellInput[] => ["Chi", c.name, moneyCell(c.total), { v: expense > 0 ? c.total / expense : 0, s: "percent" }]),
          ...report.incomeByCategory.map((c): CellInput[] => ["Thu", c.name, moneyCell(c.total), { v: income > 0 ? c.total / income : 0, s: "percent" }]),
        ],
      },
      {
        name: "Giao dịch",
        widths: [13, 8, 38, 22, 20, 36],
        freezeRows: 1,
        filterRow: 1,
        rows: [
          header("Ngày", "Loại", "Tên giao dịch", "Danh mục", "Số tiền", "Ghi chú"),
          ...txs.map((r): CellInput[] => [dateCell(r.occurred_on), r.kind === "income" ? "Thu" : "Chi", r.title, r.cat_name ?? "Chưa phân loại", moneyCell(r.amount), r.note]),
        ],
      },
      {
        name: "Ngân sách",
        widths: [28, 20, 20, 20, 12],
        freezeRows: 2,
        rows: [
          [{ v: `Ngân sách tháng ${vnMonth(q.to.slice(0, 7))} (không phụ thuộc bộ lọc danh mục)`, s: "muted" }],
          header("Danh mục", "Hạn mức", "Đã chi", "Còn lại", "Đã dùng"),
          ...budgets.map((b: Budget): CellInput[] => {
            const p = budgetProgress(b);
            return [b.category.name, moneyCell(b.amount), moneyCell(b.spent), moneyCell(p.remaining), { v: p.ratio, s: "percent" }];
          }),
        ],
      },
    ];

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="ledgerly-bao-cao-${q.from}_${q.to}.xlsx"`);
    res.send(buildXlsx(sheets));
  });

  return router;
}

