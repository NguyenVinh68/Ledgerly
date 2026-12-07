import { z } from "zod";
import { ICON_KEYS, MAX_AMOUNT, isValidDateString, isValidPeriod, roundMoney } from "../../shared/ledger";

/**
 * Số từ JSON hoặc chuỗi số ("1500000"). Cố ý KHÔNG dùng z.coerce.number(): nó biến true → 1,
 * null → 0, "" → 0 nên dữ liệu rác lọt qua validate mà không ai hay.
 */
const numeric = z
  .union([z.number(), z.string().trim().regex(/^-?\d+(\.\d+)?$/, "Phải là một số.")])
  .transform(Number)
  .pipe(z.number().finite("Phải là một số."));

export const positiveMoney = numeric
  .pipe(z.number().positive("Số tiền phải lớn hơn 0.").max(MAX_AMOUNT, "Số tiền quá lớn."))
  .transform(roundMoney)
  .pipe(z.number().positive("Số tiền phải lớn hơn 0."));

export const nonNegativeMoney = numeric.pipe(z.number().min(0, "Số tiền không được âm.").max(MAX_AMOUNT, "Số tiền quá lớn.")).transform(roundMoney);

export const signedMoney = numeric
  .pipe(z.number().min(-MAX_AMOUNT, "Số tiền quá lớn.").max(MAX_AMOUNT, "Số tiền quá lớn."))
  .transform(roundMoney)
  .pipe(z.number().refine(n => n !== 0, "Số tiền phải khác 0."));

export const dateString = z.string().refine(isValidDateString, "Ngày không hợp lệ (định dạng YYYY-MM-DD).");
export const periodString = z.string().refine(isValidPeriod, "Kỳ không hợp lệ (định dạng YYYY-MM).");
export const kindSchema = z.enum(["income", "expense"]);
export const iconSchema = z.enum(ICON_KEYS);
export const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Màu phải có dạng #RRGGBB.").transform(c => c.toLowerCase());
const id = z.number().int().positive().max(2_147_483_647);
const idFromQuery = z.string().regex(/^\d+$/).transform(Number).pipe(id);
const text = (max: number, empty: string) => z.string().trim().min(1, empty).max(max, `Tối đa ${max} ký tự.`);

/* ----------------------------------------------------------------------- auth */

export const emailSchema = z.string().trim().toLowerCase().max(190).email("Email không hợp lệ.");

export const registerBody = z.object({
  email: emailSchema,
  name: text(100, "Cần nhập tên hiển thị."),
  password: z.string().max(128, "Mật khẩu tối đa 128 ký tự."),
});
export const loginBody = z.object({ email: emailSchema, password: z.string().min(1, "Cần nhập mật khẩu.").max(128) });
export const profileBody = z
  .object({
    name: text(100, "Cần nhập tên hiển thị."),
    savingsTarget: numeric.pipe(z.number().min(0.05, "Tối thiểu 5%.").max(0.7, "Tối đa 70%.")).transform(n => Math.round(n * 1000) / 1000),
  })
  .partial()
  .refine(v => Object.keys(v).length > 0, "Không có trường nào để cập nhật.");
export const passwordBody = z.object({ currentPassword: z.string().min(1, "Cần nhập mật khẩu hiện tại.").max(128), newPassword: z.string().max(128) });
export const deleteAccountBody = z.object({ password: z.string().min(1, "Cần nhập mật khẩu để xác nhận.").max(128) });

/* ----------------------------------------------------------------- categories */

export const createCategoryBody = z.object({
  kind: kindSchema,
  name: text(60, "Cần nhập tên danh mục."),
  icon: iconSchema.default("circle"),
  color: colorSchema.default("#7b8794"),
});
export const updateCategoryBody = z
  .object({ name: text(60, "Cần nhập tên danh mục."), icon: iconSchema, color: colorSchema })
  .partial()
  .refine(v => Object.keys(v).length > 0, "Không có trường nào để cập nhật.");

/* --------------------------------------------------------------- transactions */

const nullableCategoryId = z.number().int().positive().max(2_147_483_647).nullable();

export const createTransactionBody = z.object({
  kind: kindSchema,
  title: text(160, "Cần nhập tên giao dịch."),
  amount: positiveMoney,
  categoryId: nullableCategoryId.optional(),
  date: dateString,
  note: z.string().trim().max(500, "Tối đa 500 ký tự.").nullable().optional(),
});

export const updateTransactionBody = z
  .object({
    kind: kindSchema,
    title: text(160, "Cần nhập tên giao dịch."),
    amount: positiveMoney,
    categoryId: nullableCategoryId,
    date: dateString,
    note: z.string().trim().max(500, "Tối đa 500 ký tự.").nullable(),
  })
  .partial()
  .refine(v => Object.keys(v).length > 0, "Không có trường nào để cập nhật.");

export const transactionQuery = z
  .object({
    from: dateString.optional(),
    to: dateString.optional(),
    kind: kindSchema.optional(),
    categoryId: z.union([idFromQuery, z.literal("none")]).optional(),
    q: z.string().trim().max(100).optional(),
    sort: z.enum(["date_desc", "date_asc", "amount_desc", "amount_asc"]).default("date_desc"),
    limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(500)).default(20),
    offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(1_000_000)).default(0),
  })
  .refine(v => !v.from || !v.to || v.from <= v.to, { message: "Ngày bắt đầu phải trước ngày kết thúc.", path: ["from"] });

/* -------------------------------------------------------------------- budgets */

export const budgetQuery = z.object({ period: periodString });
export const createBudgetBody = z.object({ categoryId: id, period: periodString, amount: positiveMoney });
export const updateBudgetBody = z.object({ amount: positiveMoney });
export const copyBudgetsBody = z
  .object({ from: periodString, to: periodString })
  .refine(v => v.from !== v.to, { message: "Kỳ nguồn và kỳ đích phải khác nhau.", path: ["to"] });

/* ---------------------------------------------------------------------- goals */

export const createGoalBody = z.object({
  title: text(160, "Cần nhập tên mục tiêu."),
  icon: iconSchema.default("piggy-bank"),
  color: colorSchema.default("#2f9e6f"),
  targetAmount: positiveMoney,
  savedAmount: nonNegativeMoney.default(0),
  deadline: dateString.nullable().optional(),
});
export const updateGoalBody = z
  .object({ title: text(160, "Cần nhập tên mục tiêu."), icon: iconSchema, color: colorSchema, targetAmount: positiveMoney, deadline: dateString.nullable() })
  .partial()
  .refine(v => Object.keys(v).length > 0, "Không có trường nào để cập nhật.");
export const contributionBody = z.object({ amount: signedMoney });

/* -------------------------------------------------------------------- reports */

export const summaryQuery = z.object({ period: periodString });
export const reportQuery = z
  .object({ from: dateString, to: dateString, categoryId: z.union([idFromQuery, z.literal("none")]).optional() })
  .refine(v => v.from <= v.to, { message: "Ngày bắt đầu phải trước ngày kết thúc.", path: ["from"] })
  .refine(v => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 366 * 5, { message: "Khoảng thời gian tối đa 5 năm.", path: ["to"] });

/* ---------------------------------------------------------------------- admin */

export const adminUsersQuery = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(1).max(100)).default(20),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(1_000_000)).default(0),
});
export const adminUpdateUserBody = z
  .object({ role: z.enum(["user", "admin"]), isActive: z.boolean() })
  .partial()
  .refine(v => Object.keys(v).length > 0, "Không có trường nào để cập nhật.");
