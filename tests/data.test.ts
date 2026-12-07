import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, TEST_DB_URL, categoryId, newUser, resetDatabase, startServer, type TestServer } from "./helpers";

describe.skipIf(!TEST_DB_URL)("dữ liệu nghiệp vụ (MySQL thật)", () => {
  let s: TestServer;
  let a: Awaited<ReturnType<typeof newUser>>;
  let b: Awaited<ReturnType<typeof newUser>>;
  let food: number;
  let salary: number;

  beforeAll(async () => {
    await resetDatabase(TEST_DB_URL!);
    s = await startServer();
    a = await newUser(s.base);
    b = await newUser(s.base);
    food = await categoryId(a.client, "Ăn uống");
    salary = await categoryId(a.client, "Lương");
  });
  afterAll(async () => s?.close());

  const tx = (over: Record<string, unknown> = {}) => ({ kind: "expense", title: "Cơm trưa", amount: 45000, categoryId: food, date: "2026-12-03", ...over });

  describe("bảo mật HTTP", () => {
    it("mọi route nghiệp vụ yêu cầu đăng nhập (401)", async () => {
      const anon = new Client(s.base);
      for (const path of ["/api/transactions", "/api/categories", "/api/budgets?period=2026-12", "/api/goals", "/api/overview?period=2026-12", "/api/reports?from=2026-01-01&to=2026-12-31", "/api/auth/me"]) {
        expect((await anon.get(path)).status, path).toBe(401);
      }
      expect((await anon.get("/api/health")).status).toBe(200);
    });

    it("chặn CSRF: Origin lạ, Sec-Fetch-Site cross-site, và body không phải JSON", async () => {
      const c = a.client;
      expect((await c.req("POST", "/api/transactions", tx(), { origin: "https://evil.example" })).status).toBe(403);
      expect((await c.req("POST", "/api/transactions", tx(), { "sec-fetch-site": "cross-site" })).status).toBe(403);
      expect((await c.req("POST", "/api/transactions", JSON.stringify(tx()), { "content-type": "text/plain" })).status).toBe(415);
      const sameOrigin = new URL(s.base).host;
      expect((await c.req("POST", "/api/transactions", tx({ title: "Origin hợp lệ" }), { origin: `http://${sameOrigin}`, "sec-fetch-site": "same-origin" })).status).toBe(201);
    });

    it("JSON hỏng → 400, body quá lớn → 413, route lạ → 404 JSON, header bảo mật có mặt", async () => {
      expect((await a.client.req("POST", "/api/transactions", "{không phải json")).status).toBe(400);
      expect((await a.client.req("POST", "/api/transactions", JSON.stringify({ title: "x".repeat(200_000) }))).status).toBe(413);
      const nf = await a.client.get("/api/khong-co");
      expect(nf.status).toBe(404);
      expect(nf.body.error).toBeTruthy();
      const h = nf.headers;
      expect(h.get("content-security-policy")).toContain("default-src 'self'");
      expect(h.get("x-content-type-options")).toBe("nosniff");
      expect(h.get("x-frame-options")).toBe("DENY");
      expect(h.get("cache-control")).toBe("no-store");
      expect(h.get("x-powered-by")).toBeNull();
    });

    it("server vẫn sống sau một loạt request độc hại", async () => {
      for (const body of [{ kind: "expense", title: "x", amount: 1, date: "2026-13-45" }, { kind: "expense", title: "x", amount: 1, date: "'; DROP TABLE users; --" }, null, [], "x"]) {
        const r = await a.client.post("/api/transactions", body);
        expect(r.status).toBeLessThan(500);
      }
      expect((await a.client.get("/api/health")).status).toBe(200);
    });
  });

  describe("danh mục", () => {
    it("tên trùng không phân biệt hoa-thường và dấu → 409; sửa thành tên trùng → 409", async () => {
      expect((await a.client.post("/api/categories", { kind: "expense", name: "AN UONG" })).status).toBe(409);
      const created = await a.client.post("/api/categories", { kind: "expense", name: "Thú cưng", icon: "paw-print", color: "#AABBCC" });
      expect(created.status).toBe(201);
      expect(created.body.color).toBe("#aabbcc");
      expect((await a.client.patch(`/api/categories/${created.body.id}`, { name: "ăn uống" })).status).toBe(409);
      const ok = await a.client.patch(`/api/categories/${created.body.id}`, { name: "Thú nuôi" });
      expect(ok.body.name).toBe("Thú nuôi");
    });

    it("icon/màu ngoài danh sách → 400; hai loại (thu/chi) được trùng tên", async () => {
      expect((await a.client.post("/api/categories", { kind: "expense", name: "X", icon: "<script>" })).status).toBe(400);
      expect((await a.client.post("/api/categories", { kind: "expense", name: "X", color: "red" })).status).toBe(400);
      expect((await a.client.post("/api/categories", { kind: "income", name: "Chung" })).status).toBe(201);
      expect((await a.client.post("/api/categories", { kind: "expense", name: "Chung" })).status).toBe(201);
    });

    it("xóa: danh mục đang có giao dịch → 409; chưa dùng → 204; danh mục của người khác → 404", async () => {
      const used = await a.client.post("/api/transactions", tx({ title: "Dùng danh mục" }));
      expect(used.status).toBe(201);
      const blocked = await a.client.del(`/api/categories/${food}`);
      expect(blocked.status).toBe(409);
      expect(blocked.body.error).toMatch(/giao dịch/);
      const spare = await a.client.post("/api/categories", { kind: "expense", name: "Tạm" });
      expect((await a.client.del(`/api/categories/${spare.body.id}`)).status).toBe(204);
      expect((await b.client.del(`/api/categories/${food}`)).status).toBe(404);
      expect((await b.client.patch(`/api/categories/${food}`, { name: "Hack" })).status).toBe(404);
    });

    it("?usage=1 trả số giao dịch và ngân sách đang dùng", async () => {
      const list = (await a.client.get("/api/categories?usage=1")).body as { id: number; transactionCount: number }[];
      expect(list.find(c => c.id === food)!.transactionCount).toBeGreaterThan(0);
    });
  });

  describe("giao dịch", () => {
    it("tạo → đọc → sửa → xóa, kèm thông tin danh mục", async () => {
      const created = await a.client.post("/api/transactions", tx({ title: "  Phở bò  ", note: "  ngon  " }));
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({ title: "Phở bò", note: "ngon", amount: 45000, date: "2026-12-03", kind: "expense", category: { name: "Ăn uống" } });

      const patched = await a.client.patch(`/api/transactions/${created.body.id}`, { amount: "50000.5", date: "2026-12-04", note: null });
      expect(patched.body).toMatchObject({ amount: 50000.5, date: "2026-12-04", note: null, title: "Phở bò" });

      expect((await a.client.del(`/api/transactions/${created.body.id}`)).status).toBe(204);
      expect((await a.client.del(`/api/transactions/${created.body.id}`)).status).toBe(404);
      expect((await a.client.patch(`/api/transactions/${created.body.id}`, { amount: 1 })).status).toBe(404);
    });

    it.each([
      ["ngày không tồn tại 2026-13-45", { date: "2026-13-45" }],
      ["30/02", { date: "2026-02-30" }],
      ["sai định dạng ngày", { date: "03/12/2026" }],
      ["số tiền âm", { amount: -5 }],
      ["số tiền 0", { amount: 0 }],
      ["số tiền = true", { amount: true }],
      ["số tiền là chuỗi chữ", { amount: "abc" }],
      ["số tiền quá lớn", { amount: 1e13 }],
      ["tên rỗng", { title: "   " }],
      ["tên quá dài", { title: "x".repeat(161) }],
      ["loại sai", { kind: "transfer" }],
      ["danh mục không tồn tại", { categoryId: 999999 }],
      ["danh mục sai loại (chi dùng danh mục Lương)", { categoryId: "SALARY" }],
    ])("từ chối dữ liệu xấu: %s → 400", async (_label, over) => {
      // `salary` chỉ có giá trị sau beforeAll, nên phải đổi chỗ giữ chỗ ở đây chứ không phải lúc khai báo bảng test.
      const fields = over as Record<string, unknown>;
      const body = fields.categoryId === "SALARY" ? { ...fields, categoryId: salary } : fields;
      const res = await a.client.post("/api/transactions", tx(body));
      expect(res.status).toBe(400);
      expect(res.body.error).toBeTruthy();
    });

    it("không dùng được danh mục của người khác (kể cả khi đoán đúng id)", async () => {
      const bFood = await categoryId(b.client, "Ăn uống");
      expect((await a.client.post("/api/transactions", tx({ categoryId: bFood }))).status).toBe(400);
    });

    it("tầng CSDL tự chặn gán danh mục của người khác (khóa ngoại ghép), dù code ứng dụng bị bỏ qua", async () => {
      const bFood = await categoryId(b.client, "Ăn uống");
      await expect(
        s.db.query("INSERT INTO transactions (user_id, category_id, kind, title, amount, occurred_on) VALUES (?, ?, 'expense', 'x', 1, '2026-12-01')", [a.user.id, bFood])
      ).rejects.toMatchObject({ code: "ER_NO_REFERENCED_ROW_2" });
      await expect(s.db.query("INSERT INTO transactions (user_id, kind, title, amount, occurred_on) VALUES (?, 'expense', 'x', -1, '2026-12-01')", [a.user.id])).rejects.toBeTruthy(); // CHECK amount > 0
    });

    it("cách ly: người khác không thấy, không sửa, không xóa giao dịch của bạn", async () => {
      const mine = await a.client.post("/api/transactions", tx({ title: "Bí mật của A" }));
      const theirs = await b.client.get("/api/transactions");
      expect(JSON.stringify(theirs.body)).not.toContain("Bí mật của A");
      expect((await b.client.patch(`/api/transactions/${mine.body.id}`, { title: "Hack" })).status).toBe(404);
      expect((await b.client.del(`/api/transactions/${mine.body.id}`)).status).toBe(404);
      expect((await a.client.get("/api/transactions?q=Bí mật")).body.total).toBe(1);
    });

    describe("lọc, tìm kiếm, sắp xếp, phân trang", () => {
      let c: Client;
      beforeAll(async () => {
        c = (await newUser(s.base)).client;
        const cats = {
          food: await categoryId(c, "Ăn uống"),
          move: await categoryId(c, "Di chuyển"),
          salary: await categoryId(c, "Lương"),
        };
        const rows = [
          { kind: "expense", title: "Đồ uống trà sữa", amount: 60000, categoryId: cats.food, date: "2026-11-30" },
          { kind: "expense", title: "Cà phê sáng", amount: 35000, categoryId: cats.food, date: "2026-12-01" },
          { kind: "expense", title: "Grab đi làm", amount: 80000, categoryId: cats.move, date: "2026-12-02" },
          { kind: "expense", title: "Giảm giá 50% voucher", amount: 10000, categoryId: null, date: "2026-12-02" },
          { kind: "expense", title: "Mã a_b", amount: 5000, categoryId: null, date: "2026-12-03" },
          { kind: "income", title: "Lương tháng 12", amount: 20000000, categoryId: cats.salary, date: "2026-12-05" },
        ];
        for (const r of rows) expect((await c.post("/api/transactions", r)).status).toBe(201);
        for (let i = 0; i < 25; i++) await c.post("/api/transactions", { kind: "expense", title: `Lặt vặt ${i}`, amount: 1000 + i, date: "2026-10-15" });
      });

      const list = async (qs: string) => (await c.get(`/api/transactions?${qs}`)).body as { items: { title: string; date: string; amount: number }[]; total: number; totals: { income: number; expense: number; count: number } };

      it("khoảng ngày (gồm cả hai đầu) và loại", async () => {
        const r = await list("from=2026-12-01&to=2026-12-05&sort=date_asc");
        expect(r.items.map(i => i.title)).toEqual(["Cà phê sáng", "Grab đi làm", "Giảm giá 50% voucher", "Mã a_b", "Lương tháng 12"]);
        expect(r.totals).toEqual({ income: 20000000, expense: 130000, count: 5 });
        expect((await list("from=2026-12-01&to=2026-12-05&kind=income")).total).toBe(1);
      });

      it("tìm không dấu và không phân biệt hoa-thường: 'do uong' ra 'Đồ uống', 'CA PHE' ra 'Cà phê'", async () => {
        expect((await list("q=do uong")).items.map(i => i.title)).toEqual(["Đồ uống trà sữa"]);
        expect((await list("q=CA PHE")).items.map(i => i.title)).toEqual(["Cà phê sáng"]);
        expect((await list("q=luong")).items.map(i => i.title)).toContain("Lương tháng 12");
      });

      it("tìm theo tên danh mục; ký tự % và _ được hiểu theo nghĩa đen", async () => {
        expect((await list("q=di chuyen")).items.map(i => i.title)).toEqual(["Grab đi làm"]);
        expect((await list("q=50%25")).items.map(i => i.title)).toEqual(["Giảm giá 50% voucher"]);
        expect((await list("q=a_b")).items.map(i => i.title)).toEqual(["Mã a_b"]);
        expect((await list("q=%25")).items.map(i => i.title)).toEqual(["Giảm giá 50% voucher"]);
      });

      it("lọc danh mục, 'none' = chưa phân loại", async () => {
        // 2 giao dịch cố ý để trống danh mục + 25 dòng "Lặt vặt" cũng chưa phân loại.
        expect((await list("categoryId=none")).total).toBe(27);
        const catFood = await categoryId(c, "Ăn uống");
        expect((await list(`categoryId=${catFood}`)).total).toBe(2);
      });

      it("sắp xếp theo số tiền", async () => {
        expect((await list("sort=amount_desc&limit=2")).items.map(i => i.amount)).toEqual([20000000, 80000]);
        expect((await list("sort=amount_asc&limit=1")).items[0]!.amount).toBe(1000);
      });

      it("phân trang: total là tổng thật, limit/offset cắt đúng, không trùng lặp giữa các trang", async () => {
        const p1 = await list("limit=20&offset=0");
        const p2 = await list("limit=20&offset=20");
        expect(p1.total).toBe(31);
        expect(p1.items).toHaveLength(20);
        expect(p2.items).toHaveLength(11);
        expect(new Set([...p1.items, ...p2.items].map(i => `${i.title}|${i.date}`)).size).toBe(31);
        expect((await c.get("/api/transactions?limit=501")).status).toBe(400);
        expect((await c.get("/api/transactions?from=2026-12-05&to=2026-12-01")).status).toBe(400);
      });

      it("xuất CSV: BOM UTF-8, tiêu đề tiếng Việt, chống CSV injection, theo cùng bộ lọc", async () => {
        await c.post("/api/transactions", { kind: "expense", title: '=HYPERLINK("http://evil")', amount: 1, date: "2026-12-06", note: "-2+3" });
        const res = await c.get("/api/transactions/export.csv?from=2026-12-06&to=2026-12-06");
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("text/csv");
        // fetch().text() tự bỏ BOM nên phải kiểm tra byte thô: EF BB BF.
        const raw = new Uint8Array(await (await fetch(`${s.base}/api/transactions/export.csv?from=2026-12-06&to=2026-12-06`, { headers: { cookie: c.cookie } })).arrayBuffer());
        expect([...raw.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
        expect(res.text).toContain("Ngày,Loại,Tên giao dịch,Danh mục,Số tiền,Ghi chú");
        expect(res.text).toContain("\"'=HYPERLINK(\"\"http://evil\"\")\"");
        expect(res.text).toContain("'-2+3");
        expect(res.text.trim().split("\r\n")).toHaveLength(2);
      });
    });
  });

  describe("ngân sách", () => {
    let c: Client;
    let ids: { food: number; move: number; salary: number };
    beforeAll(async () => {
      const u = await newUser(s.base);
      c = u.client;
      ids = { food: await categoryId(c, "Ăn uống"), move: await categoryId(c, "Di chuyển"), salary: await categoryId(c, "Lương") };
      await c.post("/api/transactions", { kind: "expense", title: "A", amount: 100000, categoryId: ids.food, date: "2026-12-01" });
      await c.post("/api/transactions", { kind: "expense", title: "B", amount: 50000, categoryId: ids.food, date: "2026-12-31" });
      await c.post("/api/transactions", { kind: "expense", title: "Tháng trước", amount: 999999, categoryId: ids.food, date: "2026-11-30" });
      await c.post("/api/transactions", { kind: "expense", title: "Tháng sau", amount: 888888, categoryId: ids.food, date: "2027-01-01" });
      await c.post("/api/transactions", { kind: "expense", title: "Di chuyển", amount: 20000, categoryId: ids.move, date: "2026-12-10" });
    });

    it("chỉ ngân sách cho danh mục chi tiêu; không trùng (409); hợp lệ → 201 với 'đã chi' do server tính đúng trong tháng", async () => {
      expect((await c.post("/api/budgets", { categoryId: ids.salary, period: "2026-12", amount: 1000 })).status).toBe(400);
      expect((await c.post("/api/budgets", { categoryId: ids.food, period: "2026-13", amount: 1000 })).status).toBe(400);
      expect((await c.post("/api/budgets", { categoryId: 999999, period: "2026-12", amount: 1000 })).status).toBe(400);
      const ok = await c.post("/api/budgets", { categoryId: ids.food, period: "2026-12", amount: 500000 });
      expect(ok.status).toBe(201);
      expect(ok.body).toMatchObject({ amount: 500000, spent: 150000, category: { name: "Ăn uống" } });
      expect((await c.post("/api/budgets", { categoryId: ids.food, period: "2026-12", amount: 1 })).status).toBe(409);
    });

    it("sửa/xóa; người khác không đụng được; danh sách theo kỳ", async () => {
      const list = (await c.get("/api/budgets?period=2026-12")).body as { id: number; amount: number }[];
      expect(list).toHaveLength(1);
      expect((await c.patch(`/api/budgets/${list[0]!.id}`, { amount: 700000 })).body.amount).toBe(700000);
      const other = await newUser(s.base);
      expect((await other.client.patch(`/api/budgets/${list[0]!.id}`, { amount: 1 })).status).toBe(404);
      expect((await other.client.del(`/api/budgets/${list[0]!.id}`)).status).toBe(404);
      expect((await c.get("/api/budgets?period=2026-11")).body).toEqual([]);
    });

    it("sao chép từ tháng trước: bỏ qua danh mục đã có ngân sách và báo số đã chép", async () => {
      await c.post("/api/budgets", { categoryId: ids.move, period: "2026-12", amount: 300000 });
      await c.post("/api/budgets", { categoryId: ids.move, period: "2027-01", amount: 111 });
      const res = await c.post("/api/budgets/copy", { from: "2026-12", to: "2027-01" });
      expect(res.body.copied).toBe(1);
      const jan = (await c.get("/api/budgets?period=2027-01")).body as { category: { name: string }; amount: number; spent: number }[];
      expect(jan).toHaveLength(2);
      expect(jan.find(b => b.category.name === "Di chuyển")!.amount).toBe(111); // giữ nguyên cái đã có
      expect(jan.find(b => b.category.name === "Ăn uống")!.spent).toBe(888888);
      expect((await c.post("/api/budgets/copy", { from: "2026-12", to: "2026-12" })).status).toBe(400);
    });

    it("xóa danh mục thì ngân sách của nó tự xóa theo", async () => {
      const spare = await c.post("/api/categories", { kind: "expense", name: "Tạm xóa" });
      await c.post("/api/budgets", { categoryId: spare.body.id, period: "2026-12", amount: 5 });
      expect((await c.del(`/api/categories/${spare.body.id}`)).status).toBe(204);
      expect(((await c.get("/api/budgets?period=2026-12")).body as { category: { name: string } }[]).some(b => b.category.name === "Tạm xóa")).toBe(false);
    });
  });

  describe("mục tiêu tiết kiệm", () => {
    let c: Client;
    beforeAll(async () => {
      c = (await newUser(s.base)).client;
    });

    it("tạo với số dư ban đầu → ghi vào nhật ký; sửa; hạn chót hợp lệ", async () => {
      const g = await c.post("/api/goals", { title: "MacBook", targetAmount: 30000000, savedAmount: 5000000, deadline: "2027-06-30", icon: "briefcase", color: "#5b84e8" });
      expect(g.status).toBe(201);
      expect(g.body).toMatchObject({ savedAmount: 5000000, deadline: "2027-06-30", icon: "briefcase" });
      expect(((await c.get(`/api/goals/${g.body.id}/contributions`)).body as { amount: number }[]).map(x => x.amount)).toEqual([5000000]);
      expect((await c.patch(`/api/goals/${g.body.id}`, { title: "MacBook Pro", deadline: null })).body).toMatchObject({ title: "MacBook Pro", deadline: null, savedAmount: 5000000 });
      expect((await c.post("/api/goals", { title: "Sai", targetAmount: 1000, deadline: "2027-02-30" })).status).toBe(400);
      expect((await c.post("/api/goals", { title: "Sai", targetAmount: 0 })).status).toBe(400);
    });

    it("góp/rút: rút quá số dư bị chặn (400), số dư không bao giờ âm", async () => {
      const g = (await c.post("/api/goals", { title: "Quỹ rút", targetAmount: 1000000 })).body;
      expect((await c.post(`/api/goals/${g.id}/contributions`, { amount: 300000 })).body.savedAmount).toBe(300000);
      expect((await c.post(`/api/goals/${g.id}/contributions`, { amount: -100000 })).body.savedAmount).toBe(200000);
      const over = await c.post(`/api/goals/${g.id}/contributions`, { amount: -200001 });
      expect(over.status).toBe(400);
      expect((await c.post(`/api/goals/${g.id}/contributions`, { amount: 0 })).status).toBe(400);
      expect((await c.get("/api/goals")).body.find((x: { id: number }) => x.id === g.id).savedAmount).toBe(200000);
    });

    it("ĐỒNG THỜI: 25 lần góp song song không mất lần nào (không bị lost update) và nhật ký khớp số dư", async () => {
      const g = (await c.post("/api/goals", { title: "Song song", targetAmount: 100000000 })).body;
      const results = await Promise.all(Array.from({ length: 25 }, () => c.post(`/api/goals/${g.id}/contributions`, { amount: 1000 })));
      expect(results.every(r => r.status === 201)).toBe(true);
      const after = (await c.get("/api/goals")).body.find((x: { id: number }) => x.id === g.id);
      expect(after.savedAmount).toBe(25000);
      const [sum] = (await s.db.query("SELECT SUM(amount) AS total FROM goal_contributions WHERE goal_id = ?", [g.id]))[0] as { total: number }[];
      expect(Number(sum!.total)).toBe(25000);
    });

    it("ĐỒNG THỜI: 10 lần rút 1.000 từ quỹ chỉ có 5.000 → đúng 5 lần thành công, số dư = 0", async () => {
      const g = (await c.post("/api/goals", { title: "Rút tranh", targetAmount: 100000, savedAmount: 5000 })).body;
      const results = await Promise.all(Array.from({ length: 10 }, () => c.post(`/api/goals/${g.id}/contributions`, { amount: -1000 })));
      expect(results.filter(r => r.status === 201)).toHaveLength(5);
      expect(results.filter(r => r.status === 400)).toHaveLength(5);
      expect((await c.get("/api/goals")).body.find((x: { id: number }) => x.id === g.id).savedAmount).toBe(0);
    });

    it("cách ly và xóa (nhật ký xóa theo)", async () => {
      const g = (await c.post("/api/goals", { title: "Riêng tư", targetAmount: 5000, savedAmount: 100 })).body;
      const other = (await newUser(s.base)).client;
      expect((await other.post(`/api/goals/${g.id}/contributions`, { amount: 1 })).status).toBe(404);
      expect((await other.patch(`/api/goals/${g.id}`, { title: "Hack" })).status).toBe(404);
      expect((await other.get(`/api/goals/${g.id}/contributions`)).status).toBe(404);
      expect((await other.del(`/api/goals/${g.id}`)).status).toBe(404);
      expect((await c.del(`/api/goals/${g.id}`)).status).toBe(204);
      const [rows] = (await s.db.query("SELECT COUNT(*) n FROM goal_contributions WHERE goal_id = ?", [g.id])) as [{ n: number }[], unknown];
      expect(rows[0]!.n).toBe(0);
    });
  });

  describe("thời gian", () => {
    it("createdAt là UTC thật (có hậu tố Z, lệch < 2 phút so với giờ hiện tại) dù máy chủ MySQL chạy múi giờ khác", async () => {
      const g = (await a.client.post("/api/goals", { title: "Giờ", targetAmount: 1000 })).body;
      expect(g.createdAt).toMatch(/Z$/);
      expect(Math.abs(Date.now() - Date.parse(g.createdAt))).toBeLessThan(120_000);
    });
  });
});
