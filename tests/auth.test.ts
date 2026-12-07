import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, TEST_DB_URL, newUser, resetDatabase, startServer, type TestServer } from "./helpers";

describe.skipIf(!TEST_DB_URL)("auth (MySQL thật)", () => {
  let s: TestServer;
  beforeAll(async () => {
    await resetDatabase(TEST_DB_URL!);
    s = await startServer();
  });
  afterAll(async () => s?.close());

  it("đăng ký: tạo user, cấp cookie HttpOnly + SameSite=Lax, seed 13 danh mục mặc định, không lộ password_hash", async () => {
    const c = new Client(s.base);
    const res = await c.post("/api/auth/register", { email: "An@Example.com", name: "Nguyễn An", password: "Mat-khau-du-manh-1" });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: "an@example.com", name: "Nguyễn An", role: "user", savingsTarget: 0.2 });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);
    const cookie = res.setCookies.find(x => x.startsWith("lg_sid="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\//);
    const cats = await c.get("/api/categories");
    expect(cats.body).toHaveLength(13);
    expect((await c.get("/api/auth/me")).body.user.email).toBe("an@example.com");
  });

  it("đăng ký trùng email (không phân biệt hoa/thường) → 409 gắn với trường email", async () => {
    const res = await new Client(s.base).post("/api/auth/register", { email: "AN@example.com", name: "Trùng", password: "Mat-khau-du-manh-1" });
    expect(res.status).toBe(409);
    expect(res.body.details[0].path).toBe("email");
  });

  it.each([
    ["mật khẩu ngắn", { email: "a1@example.com", name: "A", password: "1234567" }, "password"],
    ["mật khẩu phổ biến", { email: "a2@example.com", name: "A", password: "password" }, "password"],
    ["mật khẩu chứa tên đăng nhập", { email: "nguyenvan@example.com", name: "A", password: "nguyenvan-123" }, "password"],
    ["email sai", { email: "khong-phai-email", name: "A", password: "Mat-khau-du-manh-1" }, "email"],
    ["thiếu tên", { email: "a3@example.com", name: "  ", password: "Mat-khau-du-manh-1" }, "name"],
  ])("đăng ký không hợp lệ: %s → 400", async (_label, body, field) => {
    const res = await new Client(s.base).post("/api/auth/register", body);
    expect(res.status).toBe(400);
    expect(res.body.details.map((d: { path: string }) => d.path)).toContain(field);
  });

  it("email trùng với ADMIN_EMAIL được cấp quyền admin", async () => {
    const { user } = await newUser(s.base, { email: "boss@example.com" });
    expect(user.role).toBe("admin");
  });

  it("đăng nhập/đăng xuất: sai mật khẩu và sai email cho cùng một thông báo; đăng xuất hủy phiên ở server", async () => {
    const { email, password } = await newUser(s.base);
    const c = new Client(s.base);
    const bad = await c.post("/api/auth/login", { email, password: "sai-mat-khau-1" });
    const unknown = await c.post("/api/auth/login", { email: "khong-ton-tai@example.com", password: "sai-mat-khau-1" });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bad.body.error).toBe(unknown.body.error);

    expect((await c.post("/api/auth/login", { email: email.toUpperCase(), password })).status).toBe(200);
    expect((await c.get("/api/auth/me")).status).toBe(200);
    const stolen = c.cookie; // kẻ gian đã chép được cookie
    expect((await c.post("/api/auth/logout")).status).toBe(204);
    expect((await c.get("/api/auth/me")).status).toBe(401);
    // Cookie cũ không dùng lại được dù trình duyệt không xóa: phiên đã bị hủy ở DB.
    const thief = new Client(s.base);
    thief.cookie = stolen;
    expect((await thief.get("/api/auth/me")).status).toBe(401);
  });

  it("token trong DB là băm SHA-256, không phải token gốc", async () => {
    const { client } = await newUser(s.base);
    const token = client.cookie.split("=")[1]!;
    const [found] = (await s.db.query("SELECT id FROM sessions WHERE id = ?", [token]))[0] as unknown[];
    expect(found).toBeUndefined();
  });

  it("giới hạn đăng nhập sai: sau 8 lần → 429 kèm Retry-After, kể cả khi mật khẩu đúng", async () => {
    const { email, password } = await newUser(s.base);
    const c = new Client(s.base);
    for (let i = 0; i < 8; i++) expect((await c.post("/api/auth/login", { email, password: "sai-mat-khau-1" })).status).toBe(401);
    const blocked = await c.post("/api/auth/login", { email, password });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("đổi mật khẩu: sai mật khẩu cũ → 400; thành công thì đăng xuất thiết bị khác nhưng giữ thiết bị hiện tại", async () => {
    const { client: a, email, password } = await newUser(s.base);
    const b = new Client(s.base);
    expect((await b.post("/api/auth/login", { email, password })).status).toBe(200);

    expect((await a.post("/api/auth/me/password", { currentPassword: "sai-mat-khau-1", newPassword: "Mat-khau-moi-123" })).status).toBe(400);
    expect((await a.post("/api/auth/me/password", { currentPassword: password, newPassword: "short" })).status).toBe(400);
    expect((await a.post("/api/auth/me/password", { currentPassword: password, newPassword: "Mat-khau-moi-123" })).status).toBe(204);

    expect((await a.get("/api/auth/me")).status).toBe(200);
    expect((await b.get("/api/auth/me")).status).toBe(401);
    expect((await new Client(s.base).post("/api/auth/login", { email, password })).status).toBe(401);
    expect((await new Client(s.base).post("/api/auth/login", { email, password: "Mat-khau-moi-123" })).status).toBe(200);
  });

  it("cập nhật hồ sơ: tên và mục tiêu tiết kiệm (5–70%)", async () => {
    const { client } = await newUser(s.base);
    const ok = await client.patch("/api/auth/me", { name: "Tên mới", savingsTarget: 0.35 });
    expect(ok.body.user).toMatchObject({ name: "Tên mới", savingsTarget: 0.35 });
    expect((await client.patch("/api/auth/me", { savingsTarget: 0.9 })).status).toBe(400);
    expect((await client.patch("/api/auth/me", {})).status).toBe(400);
  });

  it("xóa tài khoản: cần mật khẩu, xóa sạch dữ liệu của người đó và không đụng người khác", async () => {
    const a = await newUser(s.base);
    const b = await newUser(s.base);
    const cat = (await a.client.get("/api/categories")).body.find((x: { kind: string }) => x.kind === "expense").id;
    await a.client.post("/api/transactions", { kind: "expense", title: "Cà phê", amount: 30000, categoryId: cat, date: "2026-12-01" });
    await a.client.post("/api/goals", { title: "Quỹ", targetAmount: 1000000, savedAmount: 100000 });
    await b.client.post("/api/transactions", { kind: "expense", title: "Của B", amount: 1000, date: "2026-12-01" });

    expect((await a.client.del("/api/auth/me", { password: "sai-mat-khau-1" })).status).toBe(400);
    expect((await a.client.del("/api/auth/me", { password: a.password })).status).toBe(204);
    expect((await a.client.get("/api/auth/me")).status).toBe(401);

    for (const table of ["transactions", "categories", "goals", "goal_contributions", "sessions", "budgets"]) {
      const [rows] = (await s.db.query(`SELECT COUNT(*) n FROM ${table} WHERE user_id = ?`, [a.user.id])) as [{ n: number }[], unknown];
      expect(rows[0]!.n, `${table} còn dữ liệu của user đã xóa`).toBe(0);
    }
    expect((await b.client.get("/api/transactions")).body.total).toBe(1);
  });

  it("quản trị viên duy nhất không tự xóa tài khoản được", async () => {
    await resetDatabase(TEST_DB_URL!);
    const boss = await newUser(s.base, { email: "boss@example.com" });
    const res = await boss.client.del("/api/auth/me", { password: boss.password });
    expect(res.status).toBe(409);
  });

  it("đăng ký bị đóng khi ALLOW_REGISTRATION=false", async () => {
    const closed = await startServer({ ALLOW_REGISTRATION: "false" });
    try {
      const res = await new Client(closed.base).post("/api/auth/register", { email: "x@example.com", name: "X", password: "Mat-khau-du-manh-1" });
      expect(res.status).toBe(403);
    } finally {
      await closed.close();
    }
  });
});
