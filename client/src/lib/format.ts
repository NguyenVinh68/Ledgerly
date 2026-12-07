import { daysInMonth, localDateString } from "@shared/ledger";

const grouped = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/** 1500000 → "1.500.000" (giữ phần lẻ nếu có). */
export const formatNumber = (n: number): string => grouped.format(n);
/** 1500000 → "1.500.000 ₫". Hiển thị làm tròn đến đồng; dữ liệu gốc vẫn giữ phần lẻ. */
export const formatMoney = (n: number): string => `${integer.format(n)} ₫`;
export const formatSigned = (n: number): string => `${n > 0 ? "+" : n < 0 ? "−" : ""}${integer.format(Math.abs(n))} ₫`;

/** Rút gọn kiểu người Việt cho trục biểu đồ: 1500000 → "1,5tr", 250000 → "250k", 2300000000 → "2,3 tỷ". */
export function formatCompact(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  const trim = (v: number) => grouped.format(Math.round(v * 10) / 10);
  if (abs >= 1e9) return `${sign}${trim(abs / 1e9)} tỷ`;
  if (abs >= 1e6) return `${sign}${trim(abs / 1e6)}tr`;
  if (abs >= 1e3) return `${sign}${trim(abs / 1e3)}k`;
  return `${sign}${integer.format(abs)}`;
}

export const formatPercent = (ratio: number, digits = 0): string => `${(ratio * 100).toLocaleString("vi-VN", { maximumFractionDigits: digits })}%`;

/** "2026-12-04" → "04/12/2026" */
export const formatDate = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const formatDayMonth = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** "2026-12" → "Tháng 12/2026" */
export const formatPeriod = (p: string): string => `Tháng ${p.slice(5, 7)}/${p.slice(0, 4)}`;
export const formatPeriodShort = (p: string): string => `T${Number(p.slice(5, 7))}`;

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"];
export const weekday = (iso: string): string => WEEKDAYS[new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10))).getUTCDay()]!;

/** Nhãn nhóm ngày trong danh sách giao dịch: "Hôm nay", "Hôm qua", hoặc "Thứ sáu, 04/12/2026". */
export function dayLabel(iso: string, today = localDateString()): string {
  if (iso === today) return "Hôm nay";
  const y = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10) - 1)).toISOString().slice(0, 10);
  if (iso === y) return "Hôm qua";
  return `${weekday(iso)}, ${formatDate(iso)}`;
}

export const formatDateTime = (iso: string): string => {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Ngày cuối của tháng "YYYY-MM" dưới dạng YYYY-MM-DD. */
export const endOfMonth = (p: string): string => `${p}-${String(daysInMonth(p)).padStart(2, "0")}`;

export const pluralDays = (n: number): string => `${Math.abs(n)} ngày`;

/* ------------------------------------------------------------ nhập số tiền */

/**
 * Đọc số tiền người dùng gõ: "1.500.000", "1500000", "1,5tr", "250k", "2tr5", "3 tỷ".
 * Trả null nếu không hiểu (để form báo lỗi thay vì đoán).
 */
export function parseMoney(input: string): number | null {
  const s = input.trim().toLowerCase().replace(/\s+/g, "").replace(/₫|đ|vnd/g, "");
  if (!s) return null;
  const unit = /^(.*?)(tỷ|ty|tr|m|k)(\d*)$/.exec(s);
  const mult = (u: string) => (u === "tỷ" || u === "ty" ? 1e9 : u === "tr" || u === "m" ? 1e6 : 1e3);
  const toNum = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
  if (unit) {
    const [, head, u, tail] = unit;
    if (!head || !/^[\d.,]+$/.test(head)) return null;
    // "2tr5" nghĩa là 2,5 triệu
    const base = tail ? Number(`${head.replace(/\./g, "").replace(",", ".")}.${tail}`) : toNum(head);
    const value = base * mult(u!);
    return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
  }
  if (!/^[\d.,]+$/.test(s)) return null;
  // Dấu chấm là phân cách hàng nghìn (kiểu Việt); dấu phẩy là thập phân.
  const value = toNum(s);
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

/** Định dạng lại chuỗi đang gõ thành "1.500.000" (giữ phần thập phân nếu có). */
export function groupDigits(text: string): string {
  const cleaned = text.replace(/[^\d,]/g, "");
  const [int = "", ...rest] = cleaned.split(",");
  const dec = rest.join("").slice(0, 2);
  const withDots = int.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rest.length ? `${withDots},${dec}` : withDots;
}

export const moneyToInput = (n: number): string => groupDigits(String(n).replace(".", ","));
