/** Kiểu dữ liệu của API: cả server (khi trả JSON) và client (khi đọc) cùng dùng, nên không thể lệch nhau. */
import type { IconKey, Kind } from "./ledger";

export type Role = "user" | "admin";

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  /** Tỷ lệ tiết kiệm tối thiểu mong muốn, 0.05–0.70. */
  savingsTarget: number;
  createdAt: string;
}

export interface Category {
  id: number;
  kind: Kind;
  name: string;
  icon: IconKey;
  color: string;
}

export interface CategoryWithUsage extends Category {
  transactionCount: number;
  budgetCount: number;
}

export interface Transaction {
  id: number;
  kind: Kind;
  title: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  note: string | null;
  categoryId: number | null;
  category: Pick<Category, "name" | "icon" | "color"> | null;
}

export interface TransactionTotals {
  income: number;
  expense: number;
  count: number;
}

export interface Budget {
  id: number;
  categoryId: number;
  period: string;
  amount: number;
  /** Đã chi trong kỳ (server tính bằng SUM). */
  spent: number;
  category: Pick<Category, "name" | "icon" | "color">;
}

export interface Goal {
  id: number;
  title: string;
  icon: IconKey;
  color: string;
  targetAmount: number;
  savedAmount: number;
  deadline: string | null;
  createdAt: string;
}

export interface GoalContribution {
  id: number;
  amount: number;
  createdAt: string;
}

export interface PeriodTotals {
  income: number;
  expense: number;
}

export interface MonthPoint extends PeriodTotals {
  period: string;
}

export interface CategorySlice {
  categoryId: number | null;
  name: string;
  color: string;
  icon: IconKey | null;
  total: number;
}

export interface DayPoint {
  date: string;
  expense: number;
  income: number;
}

/** Một lần gọi cho trang Tổng quan. */
export interface Overview {
  period: string;
  current: PeriodTotals & { count: number };
  previous: PeriodTotals;
  /** 12 tháng kết thúc ở `period`, từ cũ đến mới (tháng không có dữ liệu = 0). */
  months: MonthPoint[];
  daily: DayPoint[];
  expenseByCategory: CategorySlice[];
  budgets: Budget[];
  recent: Transaction[];
  goals: Goal[];
}

export interface Report {
  from: string;
  to: string;
  categoryId: number | null;
  totals: PeriodTotals & { count: number };
  months: MonthPoint[];
  expenseByCategory: CategorySlice[];
  incomeByCategory: CategorySlice[];
  topExpenses: Transaction[];
}

export interface AdminOverview {
  users: number;
  activeUsers: number;
  admins: number;
  newUsers7d: number;
  transactions: number;
  budgets: number;
  goals: number;
}

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  transactionCount: number;
}

export interface ApiErrorBody {
  error: string;
  details?: { path: string; message: string }[];
}
