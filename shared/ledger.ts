/**
 * Các hàm thuần (không phụ thuộc DOM/Node) dùng chung cho client và server:
 * ngày/kỳ (YYYY-MM), tiền, danh sách biểu tượng và danh mục mặc định.
 *
 * Quy ước quan trọng: NGÀY được truyền đi dưới dạng chuỗi "YYYY-MM-DD" và KỲ là "YYYY-MM".
 * Không bao giờ dùng `toISOString()` để lấy "hôm nay": nó trả về ngày theo UTC, nên ở Việt Nam
 * (UTC+7) trước 07:00 sáng sẽ cho ra ngày/tháng của hôm qua.
 */

export type Kind = "income" | "expense";

export const MAX_AMOUNT = 999_999_999_999; // < 10^12, nằm gọn trong DECIMAL(15,2)

/* ----------------------------------------------------------------- ngày & kỳ */

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "2026-02-30" → false: kiểm tra theo lịch thật chứ không chỉ theo định dạng. */
export function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  if (y < 1900 || y > 2999 || m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(`${y}-${pad2(m)}`);
}

export function isValidPeriod(value: unknown): value is string {
  return typeof value === "string" && /^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/.test(value);
}

/** Ngày theo giờ ĐỊA PHƯƠNG của máy đang chạy (trình duyệt của người dùng). */
export function localDateString(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function currentPeriod(date: Date = new Date()): string {
  return localDateString(date).slice(0, 7);
}

/** Ngày hiện tại ở một múi giờ IANA (dùng ở server: APP_TIMEZONE). */
export function todayIn(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function daysInMonth(period: string): number {
  const [y, m] = period.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Cộng/trừ tháng cho một kỳ: addMonths("2026-12", 1) = "2027-01". */
export function addMonths(period: string, delta: number): string {
  const [y, m] = period.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${pad2((index % 12) + 1)}`;
}

/** n kỳ kết thúc ở `period`, từ cũ đến mới. */
export function lastPeriods(period: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addMonths(period, i - (n - 1)));
}

/** from = ngày đầu tháng, to = ngày cuối tháng (gồm cả hai), next = ngày đầu tháng sau (cận trên loại trừ). */
export function periodBounds(period: string): { from: string; to: string; next: string; days: number } {
  const days = daysInMonth(period);
  return { from: `${period}-01`, to: `${period}-${pad2(days)}`, next: `${addMonths(period, 1)}-01`, days };
}

export function addDays(date: string, delta: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
}

/** Số ngày từ a đến b (b - a); dương nếu b ở sau a. */
export function diffDays(a: string, b: string): number {
  const toUtc = (s: string) => {
    const [y, m, d] = s.split("-").map(Number) as [number, number, number];
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

/** Số tháng (kể cả tháng đầu và cuối) giữa hai ngày. */
export function monthSpan(from: string, to: string): number {
  const [fy, fm] = from.split("-").map(Number) as [number, number];
  const [ty, tm] = to.split("-").map(Number) as [number, number];
  return (ty - fy) * 12 + (tm - fm) + 1;
}

/* ------------------------------------------------------------------------ tiền */

export const roundMoney = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/* -------------------------------------------------------- biểu tượng & danh mục */

/** Bộ biểu tượng cho phép (khớp icon của lucide-react ở client). Server chỉ nhận giá trị trong danh sách này. */
export const ICON_KEYS = [
  "circle", "utensils", "car", "home", "shopping-bag", "heart-pulse", "graduation-cap", "film", "plane", "gift",
  "briefcase", "sparkles", "trending-up", "wallet", "coffee", "smartphone", "zap", "baby", "paw-print", "wrench",
  "banknote", "piggy-bank", "shield", "gamepad",
] as const;
export type IconKey = (typeof ICON_KEYS)[number];

export const DEFAULT_CATEGORIES: ReadonlyArray<{ kind: Kind; name: string; icon: IconKey; color: string }> = [
  { kind: "income", name: "Lương", icon: "briefcase", color: "#2f9e6f" },
  { kind: "income", name: "Làm thêm", icon: "sparkles", color: "#4aa8a0" },
  { kind: "income", name: "Đầu tư", icon: "trending-up", color: "#7c6fe0" },
  { kind: "income", name: "Thu nhập khác", icon: "banknote", color: "#8aa05a" },
  { kind: "expense", name: "Ăn uống", icon: "utensils", color: "#e9805f" },
  { kind: "expense", name: "Di chuyển", icon: "car", color: "#5b84e8" },
  { kind: "expense", name: "Nhà cửa", icon: "home", color: "#d9a03f" },
  { kind: "expense", name: "Hóa đơn & tiện ích", icon: "zap", color: "#c27ad6" },
  { kind: "expense", name: "Mua sắm", icon: "shopping-bag", color: "#e2689a" },
  { kind: "expense", name: "Sức khỏe", icon: "heart-pulse", color: "#d95f5f" },
  { kind: "expense", name: "Giáo dục", icon: "graduation-cap", color: "#3f9ac9" },
  { kind: "expense", name: "Giải trí", icon: "film", color: "#9b7be0" },
  { kind: "expense", name: "Chi tiêu khác", icon: "circle", color: "#7b8794" },
];

export const GOAL_COLORS = ["#2f9e6f", "#5b84e8", "#e9805f", "#7c6fe0", "#d9a03f", "#e2689a", "#3f9ac9"] as const;

/** Bỏ dấu tiếng Việt để tìm kiếm: "Cà phê" → "ca phe", "Đồ uống" → "do uong". */
export function foldVietnamese(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}
