import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from "../server/auth/password";
import { csvCell, toCsv } from "../server/lib/csv";
import { RateLimiter } from "../server/lib/rateLimit";
import { buildXlsx } from "../server/lib/xlsx";
import { budgetProgress, changeRatio, dailyAllowance, forecastMonthExpense, goalPlan, savingsRate } from "../shared/compute";
import { addDays, addMonths, daysInMonth, diffDays, foldVietnamese, isValidDateString, isValidPeriod, lastPeriods, localDateString, monthSpan, periodBounds, roundMoney, todayIn } from "../shared/ledger";
import { readZip, zipMap } from "./zip";

describe("shared/ledger — ngày tháng", () => {
  it("isValidDateString từ chối ngày không có thật, kể cả năm nhuận", () => {
    expect(isValidDateString("2026-02-28")).toBe(true);
    expect(isValidDateString("2028-02-29")).toBe(true); // 2028 nhuận
    expect(isValidDateString("2026-02-29")).toBe(false);
    expect(isValidDateString("2026-04-31")).toBe(false);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("2026-1-1")).toBe(false);
    expect(isValidDateString("2026-12-01T00:00:00Z")).toBe(false);
    expect(isValidDateString(20261201)).toBe(false);
    expect(isValidDateString(null)).toBe(false);
  });

  it("isValidPeriod", () => {
    expect(isValidPeriod("2026-12")).toBe(true);
    expect(isValidPeriod("2026-00")).toBe(false);
    expect(isValidPeriod("2026-13")).toBe(false);
    expect(isValidPeriod("26-12")).toBe(false);
  });

  it("daysInMonth / addMonths / lastPeriods qua ranh giới năm", () => {
    expect(daysInMonth("2026-02")).toBe(28);
    expect(daysInMonth("2028-02")).toBe(29);
    expect(daysInMonth("2026-12")).toBe(31);
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-03", -15)).toBe("2024-12");
    expect(lastPeriods("2026-02", 4)).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });

  it("periodBounds trả đầu/cuối tháng và tháng kế", () => {
    expect(periodBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28", next: "2026-03-01", days: 28 });
    expect(periodBounds("2026-12")).toMatchObject({ to: "2026-12-31", next: "2027-01-01" });
  });

  it("addDays / diffDays không bị lệch vì múi giờ hoặc giờ mùa hè", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffDays("2026-12-01", "2026-12-31")).toBe(30);
    expect(diffDays("2026-12-31", "2026-12-01")).toBe(-30);
    expect(diffDays("2026-03-08", "2026-03-09")).toBe(1); // ngày chuyển giờ DST của Mỹ
    expect(diffDays("1899-12-30", "2026-12-06")).toBe(46_362); // số ngày kiểu Excel
  });

  it("monthSpan đếm số tháng chạm tới (gồm cả hai đầu)", () => {
    expect(monthSpan("2026-12-31", "2026-12-31")).toBe(1);
    expect(monthSpan("2026-11-30", "2027-01-01")).toBe(3);
  });

  it("localDateString dùng giờ địa phương, todayIn dùng múi giờ chỉ định (không phải UTC)", () => {
    const d = new Date(2026, 11, 31, 23, 59); // 31/12/2026 23:59 giờ máy
    expect(localDateString(d)).toBe("2026-12-31");
    const instant = new Date("2026-12-31T20:00:00Z"); // = 01/01/2027 03:00 ở Hà Nội, vẫn 31/12 ở UTC
    expect(todayIn("Asia/Bangkok", instant)).toBe("2027-01-01");
    expect(todayIn("UTC", instant)).toBe("2026-12-31");
  });

  it("roundMoney xử lý lỗi dấu phẩy động", () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(1.005)).toBe(1.01);
  });

  it("foldVietnamese bỏ dấu, đ→d", () => {
    expect(foldVietnamese("Đồ uống Cà phê")).toBe("do uong ca phe");
    expect(foldVietnamese("ĐƯỜNG")).toBe("duong");
  });
});

describe("shared/compute — nghiệp vụ", () => {
  it("budgetProgress: ok < 80% ≤ warn ≤ 100% < over", () => {
    expect(budgetProgress({ amount: 100, spent: 79 }).state).toBe("ok");
    expect(budgetProgress({ amount: 100, spent: 80 }).state).toBe("warn");
    expect(budgetProgress({ amount: 100, spent: 100 }).state).toBe("warn");
    expect(budgetProgress({ amount: 100, spent: 100.01 }).state).toBe("over");
    expect(budgetProgress({ amount: 100, spent: 130 })).toMatchObject({ pct: 130, remaining: -30 });
    expect(budgetProgress({ amount: 0, spent: 5 }).ratio).toBe(0); // không chia cho 0
  });

  it("dailyAllowance chỉ có nghĩa trong tháng đang diễn ra", () => {
    expect(dailyAllowance(310_000, "2026-12", "2026-12-22")).toBe(31_000); // còn 10 ngày gồm hôm nay
    expect(dailyAllowance(-5, "2026-12", "2026-12-22")).toBe(0);
    expect(dailyAllowance(100, "2026-11", "2026-12-22")).toBeNull();
    expect(dailyAllowance(100, "2027-01", "2026-12-22")).toBeNull();
    expect(dailyAllowance(100, "2026-12", "2026-12-31")).toBe(100); // ngày cuối: còn 1 ngày
  });

  it("goalPlan: tiến độ, hạn, số tiền cần góp mỗi tháng", () => {
    const p = goalPlan({ targetAmount: 1_000_000, savedAmount: 250_000, deadline: "2027-03-06" }, "2026-12-06");
    expect(p).toMatchObject({ pct: 25, remaining: 750_000, done: false, overdue: false, daysLeft: 90, monthlyNeeded: 250_000 });
    expect(goalPlan({ targetAmount: 100, savedAmount: 100, deadline: null }, "2026-12-06")).toMatchObject({ done: true, pct: 100, monthlyNeeded: null });
    expect(goalPlan({ targetAmount: 100, savedAmount: 150, deadline: null }, "2026-12-06")).toMatchObject({ pct: 100, remaining: 0 }); // góp vượt không phá thanh tiến độ
    expect(goalPlan({ targetAmount: 100, savedAmount: 10, deadline: "2026-12-01" }, "2026-12-06")).toMatchObject({ overdue: true, daysLeft: -5, monthlyNeeded: null });
    expect(goalPlan({ targetAmount: 100, savedAmount: 10, deadline: null }, "2026-12-06").daysLeft).toBeNull();
    expect(goalPlan({ targetAmount: 100, savedAmount: 99.99, deadline: null }, "2026-12-06").pct).toBe(99); // không làm tròn lên thành 100% khi chưa đủ
  });

  it("forecastMonthExpense cần ≥ 3 ngày dữ liệu và đúng tháng", () => {
    expect(forecastMonthExpense(100, "2026-12", "2026-12-02")).toBeNull();
    expect(forecastMonthExpense(300_000, "2026-12", "2026-12-10")).toBe(930_000); // 30k/ngày × 31
    expect(forecastMonthExpense(300_000, "2026-11", "2026-12-10")).toBeNull();
  });

  it("savingsRate / changeRatio trả null khi mẫu số = 0", () => {
    expect(savingsRate(1000, 700)).toBeCloseTo(0.3);
    expect(savingsRate(1000, 1500)).toBeCloseTo(-0.5);
    expect(savingsRate(0, 100)).toBeNull();
    expect(changeRatio(150, 100)).toBeCloseTo(0.5);
    expect(changeRatio(5, 0)).toBeNull();
  });
});

describe("server/auth/password", () => {
  it("băm có salt, đúng định dạng, xác minh đúng/sai, nhận biết cần băm lại", async () => {
    const h1 = await hashPassword("Mat-khau-du-manh-1");
    const h2 = await hashPassword("Mat-khau-du-manh-1");
    expect(h1).not.toBe(h2); // salt ngẫu nhiên
    expect(h1).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9+/]+=*\$[A-Za-z0-9+/]+=*$/);
    expect(await verifyPassword("Mat-khau-du-manh-1", h1)).toBe(true);
    expect(await verifyPassword("mat-khau-du-manh-1", h1)).toBe(false);
    expect(needsRehash(h1)).toBe(false);
    expect(needsRehash(h1.replace("$32768$", "$16384$"))).toBe(true);
  });

  it("chuỗi băm hỏng → false, không ném lỗi", async () => {
    for (const bad of ["", "plain", "scrypt$x$y", "bcrypt$10$abc$def$ghi$jkl"]) expect(await verifyPassword("abc", bad)).toBe(false);
  });

  it("passwordProblem", () => {
    expect(passwordProblem("short")).toMatch(/8 ký tự/);
    expect(passwordProblem("a".repeat(129))).toMatch(/128/);
    expect(passwordProblem("Password")).toMatch(/phổ biến/);
    expect(passwordProblem("aaaaaaaaaa")).toMatch(/lặp/);
    expect(passwordProblem("minhtuan-2026", "minhtuan@example.com")).toMatch(/tên đăng nhập/);
    expect(passwordProblem("ngựa-gỗ-chạy-nhanh")).toBeNull(); // cụm từ dài, có dấu: hợp lệ
  });
});

describe("server/lib/rateLimit", () => {
  it("chặn sau khi vượt ngưỡng, báo Retry-After, mở lại khi hết cửa sổ", () => {
    const rl = new RateLimiter(1000, 3);
    try {
      const t0 = 1_000_000;
      expect([1, 2, 3].map(() => rl.hit("k", t0).ok)).toEqual([true, true, true]);
      const blocked = rl.hit("k", t0 + 100);
      expect(blocked.ok).toBe(false);
      expect(blocked.retryAfterSec).toBe(1);
      expect(rl.hit("other", t0 + 100).ok).toBe(true); // khóa khác không bị ảnh hưởng
      expect(rl.hit("k", t0 + 1001).ok).toBe(true); // cửa sổ mới
      rl.reset("k");
      expect(rl.hit("k", t0 + 1002).ok).toBe(true);
    } finally {
      rl.stop();
    }
  });

  it("tự vệ khi số khóa vượt maxKeys (không phình bộ nhớ)", () => {
    const rl = new RateLimiter(60_000, 5, 10);
    try {
      for (let i = 0; i < 100; i++) rl.hit(`k${i}`, 1);
      expect((rl as unknown as { hits: Map<string, unknown> }).hits.size).toBeLessThanOrEqual(10);
    } finally {
      rl.stop();
    }
  });
});

describe("server/lib/csv", () => {
  it("chống CSV injection và escape đúng", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+84 90")).toBe("'+84 90");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(csvCell("\tabc")).toBe("'\tabc");
    expect(csvCell(-5)).toBe("-5"); // số thật không bị thêm dấu '
    expect(csvCell('có "ngoặc", phẩy')).toBe('"có ""ngoặc"", phẩy"');
    expect(csvCell("dòng 1\ndòng 2")).toBe('"dòng 1\ndòng 2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("toCsv: BOM + CRLF + dòng cuối", () => {
    const out = toCsv(["a", "b"], [["1", 2], ["x,y", null]]);
    expect(out.charCodeAt(0)).toBe(0xfeff);
    expect(out.slice(1)).toBe('a,b\r\n1,2\r\n"x,y",\r\n');
  });
});

describe("server/lib/xlsx — bộ ghi ZIP/OOXML", () => {
  const sample = () =>
    buildXlsx([
      { name: "A", widths: [10, 20], freezeRows: 1, filterRow: 1, rows: [[{ v: "Tiêu đề", s: "header" }, { v: "Số", s: "header" }], ["Xin chào <&>", { v: 1234.5, s: "money" }], [null, 7]] },
      { name: "B", rows: [["\u0000\u0007ctrl", "tiếng Việt: Đồ uống"]] },
    ]);

  it("tạo ZIP hợp lệ với CRC và kích thước đúng", () => {
    const entries = readZip(sample()); // ném lỗi nếu có sai lệch
    expect(entries.map(e => e.name)).toContain("xl/worksheets/sheet2.xml");
    for (const e of entries) expect(crc32(e.data)).toBeGreaterThanOrEqual(0);
  });

  it("escape XML và loại ký tự điều khiển (Excel sẽ báo file hỏng nếu còn)", () => {
    const files = zipMap(sample());
    expect(files.get("xl/worksheets/sheet1.xml")).toContain("Xin chào &lt;&amp;&gt;");
    const b = files.get("xl/worksheets/sheet2.xml")!;
    expect(b).not.toMatch(/[\u0000-\u0008]/);
    expect(b).toContain("ctrl");
    expect(b).toContain("tiếng Việt: Đồ uống");
  });

  it("tên sheet không hợp lệ (ký tự cấm / quá dài) bị làm sạch", () => {
    const wb = zipMap(buildXlsx([{ name: "a/b*c?[d]:e".padEnd(50, "x"), rows: [["x"]] }])).get("xl/workbook.xml")!;
    const name = /<sheet name="([^"]+)"/.exec(wb)![1]!;
    expect(name).not.toMatch(/[\\/*?:[\]]/);
    expect(name.length).toBeLessThanOrEqual(31);
  });

  it("xử lý số cột > 26 (AA, AB…) và sheet lớn", () => {
    const wide = Array.from({ length: 30 }, (_, i) => i);
    const big = Array.from({ length: 5000 }, (_, i) => [i, `dòng ${i}`]);
    const files = zipMap(buildXlsx([{ name: "W", rows: [wide] }, { name: "Big", rows: big }]));
    expect(files.get("xl/worksheets/sheet1.xml")).toContain('r="AD1"');
    expect((files.get("xl/worksheets/sheet2.xml")!.match(/<row /g) ?? []).length).toBe(5000);
  });
});
