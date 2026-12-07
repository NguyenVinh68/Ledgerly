import type { ErrorRequestHandler, Request, Response } from "express";
import { ZodError, type ZodType, z } from "zod";
import type { ApiErrorBody } from "../../shared/types";

/**
 * Lỗi nghiệp vụ có mã HTTP rõ ràng. `message` được trả thẳng cho người dùng nên phải là tiếng Việt thân thiện
 * và KHÔNG chứa chi tiết nội bộ (SQL, đường dẫn…).
 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: ApiErrorBody["details"]
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const badRequest = (message: string) => new ApiError(400, message);
export const unauthorized = (message = "Bạn cần đăng nhập.") => new ApiError(401, message);
export const forbidden = (message = "Bạn không có quyền thực hiện thao tác này.") => new ApiError(403, message);
export const notFound = (message = "Không tìm thấy dữ liệu.") => new ApiError(404, message);
export const conflict = (message: string) => new ApiError(409, message);

/** Validate bằng zod; sai thì ném 400 kèm danh sách trường lỗi để giao diện hiển thị đúng ô nhập. */
export function validate<T>(schema: ZodType<T>, value: unknown, message = "Dữ liệu chưa hợp lệ."): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new ApiError(400, message, issuesOf(parsed.error));
}

const issuesOf = (error: ZodError) => error.issues.map(i => ({ path: i.path.join("."), message: i.message }));

/** :id trên URL. Chỉ chấp nhận số nguyên dương. */
export const idParam = (req: Request, name = "id"): number => validate(z.coerce.number().int().positive().max(2_147_483_647), req.params[name], "Mã không hợp lệ.");

export function sendError(res: Response, status: number, error: string, details?: ApiErrorBody["details"]) {
  const body: ApiErrorBody = details ? { error, details } : { error };
  res.status(status).json(body);
}

interface MysqlLikeError {
  code?: string;
  errno?: number;
  sqlMessage?: string;
}

/**
 * Điểm DUY NHẤT biến mọi lỗi thành phản hồi. Express 5 tự chuyển lỗi của handler async về đây
 * (Express 4 thì không, và một lỗi async chưa bắt có thể làm sập cả tiến trình).
 */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ApiError) return sendError(res, error.status, error.message, error.details);
  if (error instanceof ZodError) return sendError(res, 400, "Dữ liệu chưa hợp lệ.", issuesOf(error));

  const e = error as MysqlLikeError & { type?: string; status?: number };
  if (e.type === "entity.parse.failed") return sendError(res, 400, "Nội dung JSON không hợp lệ.");
  if (e.type === "entity.too.large") return sendError(res, 413, "Dữ liệu gửi lên quá lớn.");

  // Lỗi do ràng buộc của CSDL: là lỗi của request chứ không phải lỗi máy chủ.
  switch (e.code) {
    case "ER_DUP_ENTRY":
      return sendError(res, 409, "Dữ liệu này đã tồn tại.");
    case "ER_ROW_IS_REFERENCED_2":
    case "ER_ROW_IS_REFERENCED":
      return sendError(res, 409, "Không thể xóa vì dữ liệu này đang được sử dụng.");
    case "ER_NO_REFERENCED_ROW_2":
    case "ER_NO_REFERENCED_ROW":
      return sendError(res, 400, "Danh mục không hợp lệ.");
    case "ER_CHECK_CONSTRAINT_VIOLATED":
    case "ER_CONSTRAINT_FAILED":
    case "ER_WARN_DATA_OUT_OF_RANGE":
    case "ER_DATA_OUT_OF_RANGE":
      return sendError(res, 400, "Giá trị nằm ngoài phạm vi cho phép.");
  }

  // Còn lại: lỗi thật của máy chủ. Ghi log đầy đủ nhưng chỉ trả thông điệp chung (không lộ chi tiết nội bộ).
  console.error(
    JSON.stringify({
      level: "error",
      msg: "unhandled",
      method: req.method,
      path: req.path,
      error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error),
    })
  );
  sendError(res, 500, "Máy chủ gặp lỗi. Vui lòng thử lại sau.");
};
