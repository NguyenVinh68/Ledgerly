import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { AdminOverview, AdminUser, Budget, Category, CategoryWithUsage, Goal, GoalContribution, Overview, Report, Transaction, TransactionTotals } from "@shared/types";
import { api, qs } from "./api";

export interface TxFilters {
  from?: string;
  to?: string;
  kind?: "income" | "expense";
  categoryId?: number | "none";
  q?: string;
  sort?: "date_desc" | "date_asc" | "amount_desc" | "amount_asc";
  limit?: number;
  offset?: number;
}

export interface TxPage {
  items: Transaction[];
  total: number;
  totals: TransactionTotals;
}

export interface ReportFilters {
  from: string;
  to: string;
  categoryId?: number | "none";
}

export function useCategories() {
  return useQuery({ queryKey: ["categories", "plain"], queryFn: () => api.get<Category[]>("/categories"), staleTime: 5 * 60_000 });
}

export function useCategoriesUsage() {
  return useQuery({ queryKey: ["categories", "usage"], queryFn: () => api.get<CategoryWithUsage[]>("/categories?usage=1") });
}

export function useOverview(period: string) {
  return useQuery({ queryKey: ["overview", period], queryFn: () => api.get<Overview>(`/overview${qs({ period })}`), placeholderData: keepPreviousData });
}

export function useTransactions(filters: TxFilters) {
  return useQuery({
    queryKey: ["transactions", filters],
    queryFn: () => api.get<TxPage>(`/transactions${qs({ ...filters })}`),
    placeholderData: keepPreviousData,
  });
}

export function useBudgets(period: string) {
  return useQuery({ queryKey: ["budgets", period], queryFn: () => api.get<Budget[]>(`/budgets${qs({ period })}`), placeholderData: keepPreviousData });
}

export function useGoals() {
  return useQuery({ queryKey: ["goals"], queryFn: () => api.get<Goal[]>("/goals") });
}

export function useContributions(goalId: number | null) {
  return useQuery({
    queryKey: ["goal-contributions", goalId],
    queryFn: () => api.get<GoalContribution[]>(`/goals/${goalId}/contributions`),
    enabled: goalId !== null,
  });
}

export function useReport(filters: ReportFilters) {
  return useQuery({ queryKey: ["report", filters], queryFn: () => api.get<Report>(`/reports${qs({ ...filters })}`), placeholderData: keepPreviousData });
}

export function useAdminOverview() {
  return useQuery({ queryKey: ["admin", "overview"], queryFn: () => api.get<AdminOverview>("/admin/overview") });
}

export function useAdminUsers(params: { q: string; limit: number; offset: number }) {
  return useQuery({
    queryKey: ["admin", "users", params],
    queryFn: () => api.get<{ items: AdminUser[]; total: number }>(`/admin/users${qs({ ...params })}`),
    placeholderData: keepPreviousData,
  });
}

/**
 * Sau khi thay đổi dữ liệu, làm mới đúng những màn hình bị ảnh hưởng.
 * Giao dịch ảnh hưởng tổng quan, ngân sách (số "đã chi"), báo cáo và số lần dùng của danh mục.
 */
export function useInvalidate() {
  const qc = useQueryClient();
  return {
    transactions: useCallback(
      () => Promise.all(["transactions", "overview", "budgets", "report", "categories"].map(k => qc.invalidateQueries({ queryKey: [k] }))),
      [qc]
    ),
    budgets: useCallback(() => Promise.all(["budgets", "overview"].map(k => qc.invalidateQueries({ queryKey: [k] }))), [qc]),
    goals: useCallback(() => Promise.all(["goals", "goal-contributions", "overview"].map(k => qc.invalidateQueries({ queryKey: [k] }))), [qc]),
    categories: useCallback(() => Promise.all(["categories", "transactions", "budgets", "overview", "report"].map(k => qc.invalidateQueries({ queryKey: [k] }))), [qc]),
    admin: useCallback(() => qc.invalidateQueries({ queryKey: ["admin"] }), [qc]),
  };
}
