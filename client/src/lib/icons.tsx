import type { IconKey } from "@shared/ledger";
import {
  Baby, Banknote, Briefcase, Car, Circle, Coffee, Film, Gamepad2, Gift, GraduationCap, HeartPulse, House, PawPrint, PiggyBank, Plane, ShieldCheck, ShoppingBag, Smartphone, Sparkles, TrendingUp, Utensils, Wallet, Wrench, Zap,
  type LucideIcon,
} from "lucide-react";

/** Khóa icon lưu trong CSDL → component lucide. Khóa lạ (dữ liệu cũ) rơi về hình tròn, không làm vỡ trang. */
export const ICONS: Record<IconKey, LucideIcon> = {
  circle: Circle,
  utensils: Utensils,
  car: Car,
  home: House,
  "shopping-bag": ShoppingBag,
  "heart-pulse": HeartPulse,
  "graduation-cap": GraduationCap,
  film: Film,
  plane: Plane,
  gift: Gift,
  briefcase: Briefcase,
  sparkles: Sparkles,
  "trending-up": TrendingUp,
  wallet: Wallet,
  coffee: Coffee,
  smartphone: Smartphone,
  zap: Zap,
  baby: Baby,
  "paw-print": PawPrint,
  wrench: Wrench,
  banknote: Banknote,
  "piggy-bank": PiggyBank,
  shield: ShieldCheck,
  gamepad: Gamepad2,
};

export const ICON_LABELS: Record<IconKey, string> = {
  circle: "Chung",
  utensils: "Ăn uống",
  car: "Xe cộ",
  home: "Nhà",
  "shopping-bag": "Mua sắm",
  "heart-pulse": "Sức khỏe",
  "graduation-cap": "Học tập",
  film: "Giải trí",
  plane: "Du lịch",
  gift: "Quà tặng",
  briefcase: "Công việc",
  sparkles: "Thu nhập thêm",
  "trending-up": "Đầu tư",
  wallet: "Ví",
  coffee: "Cà phê",
  smartphone: "Điện thoại",
  zap: "Điện nước",
  baby: "Con nhỏ",
  "paw-print": "Thú cưng",
  wrench: "Sửa chữa",
  banknote: "Tiền mặt",
  "piggy-bank": "Tiết kiệm",
  shield: "Bảo hiểm",
  gamepad: "Trò chơi",
};

export function CategoryIcon({ icon, color, size = "md" }: { icon: IconKey | string | null | undefined; color?: string; size?: "sm" | "md" | "lg" }) {
  const Cmp = (icon && (ICONS as Record<string, LucideIcon>)[icon]) || Circle;
  const px = size === "sm" ? 14 : size === "lg" ? 22 : 18;
  return (
    <span className={`cat-icon${size === "sm" ? " cat-icon-sm" : size === "lg" ? " cat-icon-lg" : ""}`} style={{ "--c": color ?? "#7b8794" } as React.CSSProperties} aria-hidden="true">
      <Cmp size={px} strokeWidth={2} />
    </span>
  );
}
