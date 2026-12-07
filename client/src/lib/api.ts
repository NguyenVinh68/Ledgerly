import type { ApiErrorBody } from "@shared/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details: { path: string; message: string }[] = []
  ) {
    super(message);
  }
  /** Thông báo lỗi của riêng một trường (server trả về trong `details`). */
  field(path: string): string | undefined {
    return this.details.find(d => d.path === path)?.message;
  }
}

let onUnauthorized: (() => void) | null = null;
/** AuthProvider đăng ký để khi phiên hết hạn (401) giao diện tự quay về trang đăng nhập. */
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

async function parse(res: Response): Promise<unknown> {
  if (res.status === 204) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function request<T>(method: string, path: string, body?: unknown, opts: { silent401?: boolean } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.");
  }
  const data = await parse(res);
  if (!res.ok) {
    const err = (data && typeof data === "object" ? (data as ApiErrorBody) : null) ?? { error: "Đã có lỗi xảy ra." };
    if (res.status === 401 && !opts.silent401) onUnauthorized?.();
    const retry = res.status === 429 && res.headers.get("retry-after");
    throw new ApiError(res.status, err.error + (retry ? ` (thử lại sau ${Math.ceil(Number(retry) / 60)} phút)` : ""), err.details);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, opts?: { silent401?: boolean }) => request<T>("GET", path, undefined, opts),
  post: <T>(path: string, body: unknown = {}, opts?: { silent401?: boolean }) => request<T>("POST", path, body, opts),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  del: <T = null>(path: string, body?: unknown) => request<T>("DELETE", path, body),
};

/** Dựng chuỗi query bỏ qua giá trị rỗng/undefined. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

/** Tải một tệp từ API (xuất JSON/CSV/Excel) bằng cookie phiên rồi lưu xuống máy. */
export async function download(path: string, fallbackName: string): Promise<void> {
  const res = await fetch(`/api${path}`, { credentials: "same-origin" });
  if (!res.ok) {
    const data = (await parse(res)) as ApiErrorBody | null;
    throw new ApiError(res.status, data?.error ?? "Không tải được tệp.");
  }
  const disposition = res.headers.get("content-disposition") ?? "";
  const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
