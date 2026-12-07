import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, TEST_DB_URL, categoryId, newUser, resetDatabase, startServer, type TestServer } from "./helpers";
import { zipMap } from "./zip";

describe.skipIf(!TEST_DB_URL)("tổng quan & báo cáo (MySQL thật)", () => {
  let s: TestServer;
  let c: Client;
  let ids: { food: number; move: number; salary: number };

  beforeAll(async () => {
    await resetDatabase(TEST_DB_URL!);
    s = await startServer();
    c = (await newUser(s.base, { name: "Trần <Bình> & Co" })).client;
    ids = { food: await categoryId(c, "Ăn uống"), move: await categoryId(c, "Di chuyển"), salary: await categoryId(c, "Lương") };
    const tx = (kind: string, title: string, amount: number, date: string, categoryId: number | null = null) => c.post("/api/transactions", { kind, title, amount, date, categoryId });
    const all = [
      tx("income", "Lương T10", 5_000_000, "2026-10-05", ids.salary),
      tx("expense", "Ăn T10", 100_000, "2026-10-10", ids.food),
      tx("income", "Lương T11", 6_000_000, "2026-11-05", ids.salary),
      tx("expense", "Ăn T11", 150_000, "2026-11-10", ids.food),
      tx("expense", "Xe T11", 50_000, "2026-11-12", ids.move),
      tx("expense", "Ăn T12", 40_000, "2026-12-01", ids.food),
      tx("expense", "Xe T12", 60_000, "2026-12-02", ids.move),
      tx("expense", "Lặt vặt T12", 10_000, "2026-12-03"),
      tx("income", "Lương T12", 7_000_000, "2026-12-05", ids.salary),
    ];
    for (const r of await Promise.all(all)) expect(r.status).toBe(201);
    expect((await c.post("/api/budgets", { categoryId: ids.food, period: "2026-12", amount: 100_000 })).status).toBe(201);
    expect((await c.post("/api/goals", { title: "Quỹ", targetAmount: 1_000_000, savedAmount: 250_000 })).status).toBe(201);
  });
  afterAll(async () => s?.close());

  describe("GET /api/overview", () => {
    it("một request trả đủ số liệu của kỳ: tổng, kỳ trước, 12 tháng, theo ngày, theo danh mục, ngân sách, gần đây, mục tiêu", async () => {
      const res = await c.get("/api/overview?period=2026-12");
      expect(res.status).toBe(200);
      const o = res.body;
      expect(o.period).toBe("2026-12");
      expect(o.current).toEqual({ income: 7_000_000, expense: 110_000, count: 4 });
      expect(o.previous).toEqual({ income: 6_000_000, expense: 200_000 });

      expect(o.months).toHaveLength(12);
      expect(o.months[0].period).toBe("2026-01");
      expect(o.months[11]).toEqual({ period: "2026-12", income: 7_000_000, expense: 110_000 });
      expect(o.months[9]).toEqual({ period: "2026-10", income: 5_000_000, expense: 100_000 });
      expect(o.months[3]).toEqual({ period: "2026-04", income: 0, expense: 0 }); // tháng trống được điền 0 để biểu đồ liên tục

      expect(o.daily.map((d: { date: string }) => d.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"]);
      expect(o.expenseByCategory.map((x: { name: string; total: number }) => [x.name, x.total])).toEqual([
        ["Di chuyển", 60_000],
        ["Ăn uống", 40_000],
        ["Chưa phân loại", 10_000],
      ]);
      expect(o.budgets).toHaveLength(1);
      expect(o.budgets[0]).toMatchObject({ amount: 100_000, spent: 40_000, period: "2026-12" });
      expect(o.recent.map((t: { title: string }) => t.title)).toEqual(["Lương T12", "Lặt vặt T12", "Xe T12", "Ăn T12"]);
      expect(o.goals).toHaveLength(1);
      expect(o.goals[0]).toMatchObject({ title: "Quỹ", savedAmount: 250_000 });
    });

    it("kỳ chưa có dữ liệu trả về số 0, không lỗi chia cho 0", async () => {
      const empty = (await newUser(s.base)).client;
      const o = (await empty.get("/api/overview?period=2026-12")).body;
      expect(o.current).toEqual({ income: 0, expense: 0, count: 0 });
      expect(o.months).toHaveLength(12);
      expect(o.expenseByCategory).toEqual([]);
      expect(o.recent).toEqual([]);
    });

    it("kỳ sai định dạng → 400; chưa đăng nhập → 401", async () => {
      expect((await c.get("/api/overview?period=2026-13")).status).toBe(400);
      expect((await c.get("/api/overview")).status).toBe(400);
      expect((await new Client(s.base).get("/api/overview?period=2026-12")).status).toBe(401);
    });

    it("dữ liệu người khác không lẫn vào tổng của bạn", async () => {
      const other = (await newUser(s.base)).client;
      await other.post("/api/transactions", { kind: "expense", title: "Của người khác", amount: 999_000, date: "2026-12-02" });
      expect((await c.get("/api/overview?period=2026-12")).body.current.expense).toBe(110_000);
    });
  });

  describe("GET /api/reports", () => {
    it("tổng hợp theo khoảng ngày: từng tháng, theo danh mục thu và chi, top khoản chi lớn", async () => {
      const r = (await c.get("/api/reports?from=2026-10-01&to=2026-12-31")).body;
      expect(r.totals).toEqual({ income: 18_000_000, expense: 410_000, count: 9 });
      expect(r.months.map((m: { period: string }) => m.period)).toEqual(["2026-10", "2026-11", "2026-12"]);
      expect(r.expenseByCategory[0]).toMatchObject({ name: "Ăn uống", total: 290_000 });
      expect(r.incomeByCategory).toHaveLength(1);
      expect(r.incomeByCategory[0]).toMatchObject({ name: "Lương", total: 18_000_000 });
      expect(r.topExpenses.map((t: { amount: number }) => t.amount)).toEqual([150_000, 100_000, 60_000, 50_000, 40_000]);
    });

    it("ranh giới ngày tính cả hai đầu và cắt đúng giữa tháng", async () => {
      const r = (await c.get("/api/reports?from=2026-11-10&to=2026-12-01")).body;
      expect(r.totals.count).toBe(3); // Ăn T11 (10/11), Xe T11 (12/11), Ăn T12 (01/12)
      expect(r.totals.expense).toBe(240_000);
      expect(r.months.map((m: { period: string }) => m.period)).toEqual(["2026-11", "2026-12"]);
    });

    it("lọc theo danh mục và 'none' (chưa phân loại)", async () => {
      const food = (await c.get(`/api/reports?from=2026-10-01&to=2026-12-31&categoryId=${ids.food}`)).body;
      expect(food.totals).toEqual({ income: 0, expense: 290_000, count: 3 });
      expect(food.categoryId).toBe(ids.food);
      const none = (await c.get("/api/reports?from=2026-10-01&to=2026-12-31&categoryId=none")).body;
      expect(none.totals).toEqual({ income: 0, expense: 10_000, count: 1 });
    });

    it.each([
      ["from sau to", "from=2026-12-31&to=2026-01-01"],
      ["thiếu from", "to=2026-12-31"],
      ["ngày không tồn tại", "from=2026-02-30&to=2026-03-01"],
      ["quá 5 năm", "from=2015-01-01&to=2026-12-31"],
      ["categoryId lạ", "from=2026-01-01&to=2026-12-31&categoryId=abc"],
    ])("bộ lọc xấu: %s → 400", async (_label, qs) => {
      expect((await c.get(`/api/reports?${qs}`)).status).toBe(400);
    });

    it("categoryId của người khác không rò rỉ dữ liệu (kết quả rỗng)", async () => {
      const other = await newUser(s.base);
      const otherFood = await categoryId(other.client, "Ăn uống");
      const r = (await c.get(`/api/reports?from=2026-10-01&to=2026-12-31&categoryId=${otherFood}`)).body;
      expect(r.totals).toEqual({ income: 0, expense: 0, count: 0 });
    });
  });

  describe("GET /api/reports/export.xlsx", () => {
    it("tạo file .xlsx hợp lệ: đúng header tải về, ZIP nguyên vẹn (CRC), đủ 5 sheet theo thứ tự", async () => {
      const res = await c.bytes("/api/reports/export.xlsx?from=2026-10-01&to=2026-12-31");
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      expect(res.headers.get("content-disposition")).toContain('attachment; filename="ledgerly-bao-cao-2026-10-01_2026-12-31.xlsx"');
      expect(res.data.subarray(0, 4).toString("hex")).toBe("504b0304"); // "PK\3\4"

      const files = zipMap(res.data); // ném lỗi nếu CRC/kích thước sai
      expect([...files.keys()]).toEqual(expect.arrayContaining(["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet5.xml"]));
      const wb = files.get("xl/workbook.xml")!;
      const names = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1]);
      expect(names).toEqual(["Tổng quan", "Theo tháng", "Theo danh mục", "Giao dịch", "Ngân sách"]);
    });

    it("mọi tệp XML bên trong đều well-formed và dữ liệu khớp báo cáo; tên người dùng có ký tự đặc biệt được escape", async () => {
      const files = zipMap((await c.bytes("/api/reports/export.xlsx?from=2026-10-01&to=2026-12-31")).data);
      for (const [name, xml] of files) {
        if (!name.endsWith(".xml") && !name.endsWith(".rels")) continue;
        expect(xml.startsWith("<?xml"), name).toBe(true);
        // Không còn dấu < > & chưa escape trong nội dung văn bản.
        const text = [...xml.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map(m => m[1]!);
        for (const t of text) expect(t, name).not.toMatch(/&(?!amp;|lt;|gt;|quot;|apos;|#)/);
      }
      const sheet1 = files.get("xl/worksheets/sheet1.xml")!;
      expect(sheet1).toContain("Trần &lt;Bình&gt; &amp; Co");
      expect(sheet1).toContain("<v>18000000</v>");
      expect(sheet1).toContain("<v>410000</v>");
      const sheet4 = files.get("xl/worksheets/sheet4.xml")!;
      expect((sheet4.match(/<row /g) ?? []).length).toBe(10); // 1 tiêu đề + 9 giao dịch
      expect(sheet4).toContain("<autoFilter");
      expect(files.get("xl/worksheets/sheet2.xml")).toContain("<pane");
    });

    it("bộ lọc sai → 400 (không trả file hỏng); chưa đăng nhập → 401", async () => {
      expect((await c.bytes("/api/reports/export.xlsx?from=2026-12-31&to=2026-01-01")).status).toBe(400);
      expect((await new Client(s.base).bytes("/api/reports/export.xlsx?from=2026-01-01&to=2026-12-31")).status).toBe(401);
    });

    it("kỳ rỗng vẫn tạo được file hợp lệ", async () => {
      const empty = (await newUser(s.base)).client;
      const res = await empty.bytes("/api/reports/export.xlsx?from=2020-01-01&to=2020-01-31");
      expect(res.status).toBe(200);
      expect(zipMap(res.data).size).toBeGreaterThanOrEqual(7);
    });
  });
});
