/**
 * Tính toán nghiệp vụ thuần (không I/O): tiến độ ngân sách, kế hoạch mục tiêu, dự báo chi tiêu, gợi ý.
 * Nằm ở shared/ để test được dễ dàng và để server (xuất Excel) và client dùng cùng một công thức.
 */
import { addDays, daysInMonth, diffDays, periodBounds, roundMoney } from "./ledger";
import type { Budget, Goal } from "./types";

export type BudgetState = "ok" | "warn" | "over";

/** Ngưỡng cảnh báo: dùng từ 80% hạn mức trở lên là "sắp hết". */
export const BUDGET_WARN_RATIO = 0.8;

export function budgetProgress(b: Pick<Budget, "amount" | "spent">): { ratio: number; pct: number; remaining: number; state: BudgetState } {
  const ratio = b.amount > 0 ? b.spent / b.amount : 0;
  const state: BudgetState = ratio > 1 ? "over" : ratio >= BUDGET_WARN_RATIO ? "warn" : "ok";
  return { ratio, pct: Math.round(ratio * 100), remaining: roundMoney(b.amount - b.spent), state };
}

/**
 * Trong tháng đang diễn ra: mỗi ngày còn lại được chi bao nhiêu để không vượt hạn mức.
 * Với tháng đã qua hoặc chưa tới: không có ý nghĩa → null.
 */
export function dailyAllowance(remaining: number, period: string, today: string): number | null {
  const { from, to } = periodBounds(period);
  if (today < from || today > to) return null;
  if (remaining <= 0) return 0;
  const daysLeft = diffDays(today, to) + 1; // gồm cả hôm nay
  return Math.floor(remaining / daysLeft);
}

export interface GoalPlan {
  ratio: number;
  pct: number;
  remaining: number;
  done: boolean;
  /** Số ngày đến hạn; âm nếu quá hạn; null nếu không đặt hạn. */
  daysLeft: number | null;
  overdue: boolean;
  /** Cần góp bao nhiêu mỗi tháng để kịp hạn (null nếu không có hạn hoặc đã xong/quá hạn). */
  monthlyNeeded: number | null;
}

export function goalPlan(g: Pick<Goal, "targetAmount" | "savedAmount" | "deadline">, today: string): GoalPlan {
  const ratio = g.targetAmount > 0 ? g.savedAmount / g.targetAmount : 0;
  const remaining = Math.max(0, roundMoney(g.targetAmount - g.savedAmount));
  const done = g.savedAmount >= g.targetAmount;
  const daysLeft = g.deadline ? diffDays(today, g.deadline) : null;
  const overdue = !done && daysLeft !== null && daysLeft < 0;
  let monthlyNeeded: number | null = null;
  if (!done && daysLeft !== null && daysLeft >= 0) {
    const months = Math.max(1, Math.ceil(daysLeft / 30));
    monthlyNeeded = Math.ceil(remaining / months);
  }
  return { ratio: Math.min(ratio, 1), pct: Math.min(100, Math.floor(ratio * 100)), remaining, done, daysLeft, overdue, monthlyNeeded };
}

/**
 * Dự báo tổng chi cả tháng theo tốc độ chi trung bình của những ngày đã qua.
 * Chỉ có ý nghĩa với tháng hiện tại và khi đã có ít nhất 3 ngày dữ liệu; ngược lại trả null.
 */
export function forecastMonthExpense(spentSoFar: number, period: string, today: string): number | null {
  const { from, to } = periodBounds(period);
  if (today < from || today > to) return null;
  const elapsed = diffDays(from, today) + 1;
  if (elapsed < 3) return null;
  return Math.round((spentSoFar / elapsed) * daysInMonth(period));
}

/** Tỷ lệ tiết kiệm = (thu − chi) / thu; null nếu không có thu nhập. */
export function savingsRate(income: number, expense: number): number | null {
  return income > 0 ? (income - expense) / income : null;
}

/** % thay đổi so với kỳ trước; null nếu kỳ trước bằng 0 (không so sánh được). */
export function changeRatio(current: number, previous: number): number | null {
  return previous > 0 ? (current - previous) / previous : null;
}

export { addDays };
