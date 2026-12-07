import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, TEST_DB_URL, newUser, resetDatabase, startServer, type TestServer } from "./helpers";

describe.skipIf(!TEST_DB_URL)("quản trị (MySQL thật)", () => {
  let s: TestServer;
  let admin: Awaited<ReturnType<typeof newUser>>;
  let alice: Awaited<ReturnType<typeof newUser>>;
  let bob: Awaited<ReturnType<typeof newUser>>;

  beforeAll(async () => {
    await resetDatabase(TEST_DB_URL!);
    s = await startServer();
    admin = await newUser(s.base, { email: "boss@example.com", name: "Sếp" }); // trùng ADMIN_EMAIL nên tự là admin
    alice = await newUser(s.base, { email: "alice@example.com", name: "Alice Nguyễn" });
    bob = await newUser(s.base, { email: "bob@example.com", name: "Bob" });
    await alice.client.post("/api/transactions", { kind: "expense", title: "x", amount: 1000, date: "2026-12-01" });
    await alice.client.post("/api/transactions", { kind: "expense", title: "y", amount: 2000, date: "2026-12-02" });
  });
  afterAll(async () => s?.close());

  it("người dùng thường bị chặn 403 ở MỌI route admin; chưa đăng nhập bị 401", async () => {
    const anon = new Client(s.base);
    for (const [method, path, body] of [
      ["GET", "/api/admin/overview"],
      ["GET", "/api/admin/users"],
      ["PATCH", `/api/admin/users/${bob.user.id}`, { role: "admin" }],
    ] as const) {
      expect((await alice.client.req(method, path, body)).status, `${method} ${path} với user thường`).toBe(403);
      expect((await anon.req(method, path, body)).status, `${method} ${path} khi chưa đăng nhập`).toBe(401);
    }
    // Không thể tự nâng quyền bằng cách nhét role vào cập nhật hồ sơ.
    const sneaky = await alice.client.patch("/api/auth/me", { role: "admin", isActive: true });
    expect(sneaky.status).toBe(400); // trường lạ bị bỏ đi → không còn gì để cập nhật
    expect((await alice.client.get("/api/auth/me")).body.user.role).toBe("user");
  });

  it("tổng quan: đếm người dùng, quản trị, giao dịch", async () => {
    const o = (await admin.client.get("/api/admin/overview")).body;
    expect(o).toMatchObject({ users: 3, activeUsers: 3, admins: 1, newUsers7d: 3, transactions: 2 });
  });

  it("danh sách người dùng: phân trang, tìm theo email/tên không dấu phân biệt chữ hoa, đếm giao dịch, không lộ mật khẩu", async () => {
    const all = await admin.client.get("/api/admin/users");
    expect(all.body.total).toBe(3);
    expect(JSON.stringify(all.body)).not.toMatch(/password|hash|scrypt/i);
    const aliceRow = all.body.items.find((u: { email: string }) => u.email === "alice@example.com");
    expect(aliceRow).toMatchObject({ name: "Alice Nguyễn", role: "user", isActive: true, transactionCount: 2 });
    expect(aliceRow.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);

    expect((await admin.client.get("/api/admin/users?q=ALICE")).body.items.map((u: { email: string }) => u.email)).toEqual(["alice@example.com"]);
    expect((await admin.client.get("/api/admin/users?q=bob@")).body.total).toBe(1);
    expect((await admin.client.get("/api/admin/users?q=%25")).body.total).toBe(0); // '%' là ký tự thường, không phải ký tự đại diện
    const page = await admin.client.get("/api/admin/users?limit=2&offset=2");
    expect(page.body.items).toHaveLength(1);
    expect(page.body.total).toBe(3);
    expect((await admin.client.get("/api/admin/users?limit=101")).status).toBe(400);
  });

  it("đổi vai trò: lên admin rồi xuống user; dữ liệu sai bị từ chối; id không tồn tại → 404", async () => {
    const up = await admin.client.patch(`/api/admin/users/${bob.user.id}`, { role: "admin" });
    expect(up.status).toBe(200);
    expect(up.body.role).toBe("admin");
    expect((await bob.client.get("/api/admin/overview")).status).toBe(200); // có hiệu lực ngay, không cần đăng nhập lại
    expect((await admin.client.patch(`/api/admin/users/${bob.user.id}`, { role: "user" })).body.role).toBe("user");
    expect((await bob.client.get("/api/admin/overview")).status).toBe(403);

    expect((await admin.client.patch(`/api/admin/users/${bob.user.id}`, { role: "root" })).status).toBe(400);
    expect((await admin.client.patch(`/api/admin/users/${bob.user.id}`, {})).status).toBe(400);
    expect((await admin.client.patch("/api/admin/users/99999999", { role: "user" })).status).toBe(404);
    expect((await admin.client.patch("/api/admin/users/abc", { role: "user" })).status).toBe(400);
  });

  it("admin không tự hạ quyền hoặc tự khóa chính mình", async () => {
    expect((await admin.client.patch(`/api/admin/users/${admin.user.id}`, { role: "user" })).status).toBe(400);
    expect((await admin.client.patch(`/api/admin/users/${admin.user.id}`, { isActive: false })).status).toBe(400);
    expect((await admin.client.get("/api/admin/overview")).status).toBe(200);
  });

  it("khóa tài khoản: mất phiên ngay, không đăng nhập lại được; mở khóa thì đăng nhập lại bình thường", async () => {
    const victim = await newUser(s.base, { email: "victim@example.com" });
    expect((await victim.client.get("/api/auth/me")).status).toBe(200);

    expect((await admin.client.patch(`/api/admin/users/${victim.user.id}`, { isActive: false })).body.isActive).toBe(false);
    expect((await victim.client.get("/api/auth/me")).status).toBe(401); // phiên cũ bị hủy
    const login = await new Client(s.base).post("/api/auth/login", { email: victim.email, password: victim.password });
    expect(login.status).toBe(403);
    expect((await admin.client.get("/api/admin/overview")).body.activeUsers).toBe(3);

    expect((await admin.client.patch(`/api/admin/users/${victim.user.id}`, { isActive: true })).body.isActive).toBe(true);
    expect((await new Client(s.base).post("/api/auth/login", { email: victim.email, password: victim.password })).status).toBe(200);
  });
});
