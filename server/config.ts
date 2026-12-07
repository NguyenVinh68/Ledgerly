import { existsSync } from "node:fs";
import { z } from "zod";

// Nạp .env nếu có (Node >= 20.12). Biến môi trường thật của hệ thống luôn được ưu tiên.
if (existsSync(".env") && typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile(".env");
  } catch {
    /* .env hỏng thì bỏ qua, schema bên dưới sẽ báo thiếu biến cụ thể */
  }
}

const bool = (fallback: boolean) =>
  z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform(v => (v === undefined ? fallback : v === "true" || v === "1"));

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** mysql://user:pass@host:3306/dbname */
  DATABASE_URL: z.string().min(1, "Thiếu DATABASE_URL (ví dụ mysql://user:pass@localhost:3306/ledgerly)"),
  /** Múi giờ dùng cho "hôm nay" ở phía server (mặc định khi client không gửi ngày). */
  APP_TIMEZONE: z.string().default("Asia/Ho_Chi_Minh"),
  /** Đặt cookie Secure. Mặc định bật khi NODE_ENV=production; tắt nếu bạn chạy http thuần để thử. */
  COOKIE_SECURE: z.enum(["true", "false", "1", "0"]).optional(),
  /** Số lớp proxy phía trước (Nginx, Cloudflare…). 0 = không có proxy. Cần đúng để rate limit lấy được IP thật. */
  TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
  /** Cho phép đăng ký tài khoản mới. Đặt false sau khi bạn đã tạo xong tài khoản của mình. */
  ALLOW_REGISTRATION: bool(true),
  /** Email này khi đăng ký sẽ tự thành quản trị viên (tùy chọn). Cũng có thể dùng `npm run create-admin`. */
  ADMIN_EMAIL: z.string().email().optional().or(z.literal("").transform(() => undefined)),
  SESSION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(100).default(10),
});

export type Config = ReturnType<typeof loadConfig>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map(i => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Cấu hình không hợp lệ:\n${lines}`);
  }
  const v = parsed.data;
  const secure = v.COOKIE_SECURE === undefined ? v.NODE_ENV === "production" : v.COOKIE_SECURE === "true" || v.COOKIE_SECURE === "1";
  return {
    env: v.NODE_ENV,
    isProd: v.NODE_ENV === "production",
    port: v.PORT,
    databaseUrl: v.DATABASE_URL,
    timeZone: v.APP_TIMEZONE,
    cookieSecure: secure,
    trustProxy: v.TRUST_PROXY,
    allowRegistration: v.ALLOW_REGISTRATION,
    adminEmail: v.ADMIN_EMAIL?.toLowerCase(),
    sessionDays: v.SESSION_DAYS,
    dbPoolSize: v.DB_POOL_SIZE,
  };
}
