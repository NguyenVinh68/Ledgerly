import type { AddressInfo } from "node:net";
import mysql from "mysql2/promise";
import { createApp, createLimiters } from "../server/app";
import { loadConfig } from "../server/config";
import { createPool, type Db } from "../server/db";
import { migrate } from "../server/migrate";

export const TEST_DB_URL = process.env.TEST_DATABASE_URL;

/** Xóa sạch mọi bảng rồi migrate lại từ đầu: mỗi file test bắt đầu từ trạng thái trống và kiểm luôn migration. */
export async function resetDatabase(url: string) {
  const conn = await mysql.createConnection(url);
  try {
    await conn.query("SET FOREIGN_KEY_CHECKS = 0");
    const [tables] = (await conn.query("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE()")) as [{ t: string }[], unknown];
    for (const { t } of tables) await conn.query(`DROP TABLE IF EXISTS \`${t}\``);
    await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  } finally {
    await conn.end();
  }
  await migrate(url);
}

export interface TestServer {
  base: string;
  db: Db;
  close: () => Promise<void>;
}

export async function startServer(env: Record<string, string> = {}, limits: Parameters<typeof createLimiters>[0] = { register: 10_000, api: 1_000_000, loginIp: 10_000 }): Promise<TestServer> {
  if (!TEST_DB_URL) throw new Error("Thiếu TEST_DATABASE_URL");
  const config = loadConfig({ NODE_ENV: "test", DATABASE_URL: TEST_DB_URL, ADMIN_EMAIL: "boss@example.com", ...env } as NodeJS.ProcessEnv);
  const db = createPool(TEST_DB_URL, 10);
  const limiters = createLimiters(limits);
  const app = createApp({ config, db, limiters });
  const server = await new Promise<import("node:http").Server>(resolve => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    db,
    close: async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      Object.values(limiters).forEach(l => l.stop());
      await db.end();
    },
  };
}

export interface Res<T = any> {
  status: number;
  body: T;
  text: string;
  headers: Headers;
  setCookies: string[];
}

/** HTTP client có "cookie jar" riêng: mỗi Client là một trình duyệt/một người dùng. */
export class Client {
  cookie = "";
  constructor(public base: string) {}

  async req<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Res<T>> {
    const init: RequestInit = { method, headers: { ...headers } };
    if (body !== undefined) {
      (init.headers as Record<string, string>)["content-type"] ??= "application/json";
      init.body = typeof body === "string" ? body : JSON.stringify(body);
    }
    if (this.cookie) (init.headers as Record<string, string>).cookie = this.cookie;
    const res = await fetch(this.base + path, init);
    const text = await res.text();
    const setCookies = res.headers.getSetCookie();
    for (const sc of setCookies) {
      const [pair] = sc.split(";");
      const [name, ...rest] = pair!.split("=");
      if (/max-age=0/i.test(sc) || /expires=thu, 01 jan 1970/i.test(sc)) this.cookie = "";
      else if (name === "lg_sid") this.cookie = `${name}=${rest.join("=")}`;
    }
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      /* không phải JSON (CSV, xlsx…) */
    }
    return { status: res.status, body: parsed as T, text, headers: res.headers, setCookies };
  }

  /** Tải nội dung nhị phân (xlsx…) — `req` đọc thành chuỗi nên sẽ làm hỏng byte. */
  async bytes(path: string): Promise<{ status: number; data: Buffer; headers: Headers }> {
    const res = await fetch(this.base + path, { headers: this.cookie ? { cookie: this.cookie } : {} });
    return { status: res.status, data: Buffer.from(await res.arrayBuffer()), headers: res.headers };
  }

  get = <T = any>(path: string) => this.req<T>("GET", path);
  post = <T = any>(path: string, body?: unknown) => this.req<T>("POST", path, body ?? {});
  patch = <T = any>(path: string, body: unknown) => this.req<T>("PATCH", path, body);
  del = <T = any>(path: string, body?: unknown) => this.req<T>("DELETE", path, body);
}

let counter = 0;
/** Đăng ký một người dùng mới và trả về client đã đăng nhập. */
export async function newUser(base: string, opts: { email?: string; name?: string } = {}) {
  const email = opts.email ?? `user${++counter}-${Date.now() % 100000}@example.com`;
  const client = new Client(base);
  const res = await client.post("/api/auth/register", { email, name: opts.name ?? `Người dùng ${counter}`, password: "Mat-khau-du-manh-1" });
  if (res.status !== 201) throw new Error(`Đăng ký thất bại: ${res.status} ${res.text}`);
  return { client, user: res.body.user as { id: number; email: string; role: string }, email, password: "Mat-khau-du-manh-1" };
}

export const categoryId = async (c: Client, name: string): Promise<number> => {
  const list = (await c.get("/api/categories")).body as { id: number; name: string }[];
  const found = list.find(x => x.name === name);
  if (!found) throw new Error(`Không có danh mục ${name}`);
  return found.id;
};
