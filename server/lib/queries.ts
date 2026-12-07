import type { Budget, CategorySlice, Transaction } from "../../shared/types";
import type { IconKey } from "../../shared/ledger";

/** Gấp "đ/Đ" về "d/D" ngay trong SQL; kết hợp collation *_unicode_ci (không phân biệt hoa-thường và dấu) để tìm "do uong" ra "Đồ uống". */
export const sqlFold = (column: string) => `REPLACE(REPLACE(${column}, 'đ', 'd'), 'Đ', 'D')`;

/** Thoát ký tự đặc biệt của LIKE để người dùng gõ "50%" hay "a_b" vẫn tìm đúng nghĩa đen. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

export const TX_SELECT = `SELECT t.id, t.kind, t.title, t.amount, t.occurred_on, t.note, t.category_id,
       c.name AS cat_name, c.icon AS cat_icon, c.color AS cat_color
  FROM transactions t
  LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id`;

export interface TxRow {
  id: number;
  kind: "income" | "expense";
  title: string;
  amount: number;
  occurred_on: string;
  note: string | null;
  category_id: number | null;
  cat_name: string | null;
  cat_icon: string | null;
  cat_color: string | null;
}

export const toTransaction = (r: TxRow): Transaction => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  amount: r.amount,
  date: r.occurred_on,
  note: r.note,
  categoryId: r.category_id,
  category: r.cat_name ? { name: r.cat_name, icon: r.cat_icon as IconKey, color: r.cat_color ?? "#7b8794" } : null,
});

export interface BudgetRow {
  id: number;
  category_id: number;
  period: string;
  amount: number;
  spent: number;
  name: string;
  icon: string;
  color: string;
}

export const toBudget = (r: BudgetRow): Budget => ({
  id: r.id,
  categoryId: r.category_id,
  period: r.period,
  amount: r.amount,
  spent: r.spent,
  category: { name: r.name, icon: r.icon as IconKey, color: r.color },
});

/** Ngân sách của một kỳ kèm "đã chi" do SQL tính (không phụ thuộc số giao dịch nhiều hay ít). */
export const BUDGETS_SQL = `SELECT b.id, b.category_id, b.period, b.amount, c.name, c.icon, c.color,
       COALESCE((SELECT SUM(t.amount) FROM transactions t
                  WHERE t.user_id = b.user_id AND t.category_id = b.category_id AND t.kind = 'expense'
                    AND t.occurred_on >= ? AND t.occurred_on < ?), 0) AS spent
  FROM budgets b
  JOIN categories c ON c.id = b.category_id AND c.user_id = b.user_id
 WHERE b.user_id = ? AND b.period = ?
 ORDER BY c.name`;

export interface SliceRow {
  category_id: number | null;
  name: string | null;
  color: string | null;
  icon: string | null;
  total: number;
}

export const toSlice = (r: SliceRow): CategorySlice => ({
  categoryId: r.category_id,
  name: r.name ?? "Chưa phân loại",
  color: r.color ?? "#9aa3ad",
  icon: (r.icon as IconKey | null) ?? null,
  total: r.total,
});
