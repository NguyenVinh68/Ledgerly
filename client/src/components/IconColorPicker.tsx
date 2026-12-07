import { useId } from "react";
import { GOAL_COLORS, ICON_KEYS, type IconKey } from "@shared/ledger";
import { ICONS, ICON_LABELS } from "@/lib/icons";
import { Fieldset } from "@/ui/fields";

export interface Swatch {
  hex: string;
  name: string;
}

export const CATEGORY_SWATCHES: Swatch[] = [
  { hex: "#e5484d", name: "Đỏ" },
  { hex: "#e9805f", name: "Cam đất" },
  { hex: "#d9a03f", name: "Vàng nghệ" },
  { hex: "#2f9e6f", name: "Xanh lá" },
  { hex: "#00a888", name: "Ngọc lam" },
  { hex: "#3f9ac9", name: "Xanh da trời" },
  { hex: "#5b84e8", name: "Xanh dương" },
  { hex: "#7c6fe0", name: "Tím chàm" },
  { hex: "#a35ad6", name: "Tím hồng" },
  { hex: "#e2689a", name: "Hồng" },
  { hex: "#8a6d3b", name: "Nâu" },
  { hex: "#7b8794", name: "Xám" },
];

const GOAL_NAMES = ["Xanh lá", "Xanh dương", "Cam đất", "Tím chàm", "Vàng nghệ", "Hồng", "Xanh da trời"];
export const GOAL_SWATCHES: Swatch[] = GOAL_COLORS.map((hex, i) => ({ hex, name: GOAL_NAMES[i] ?? hex }));

interface Props {
  icon: IconKey;
  color: string;
  onIcon: (icon: IconKey) => void;
  onColor: (color: string) => void;
  swatches: Swatch[];
}

/** Chọn biểu tượng + màu bằng radio thật (bàn phím mũi tên hoạt động, trình đọc màn hình đọc được tên). */
export function IconColorPicker({ icon, color, onIcon, onColor, swatches }: Props) {
  const group = useId();
  // Màu cũ không còn nằm trong bảng màu hiện tại vẫn phải chọn được/giữ nguyên, nên thêm vào đầu danh sách.
  const list = swatches.some(s => s.hex.toLowerCase() === color.toLowerCase()) ? swatches : [{ hex: color, name: "Màu hiện tại" }, ...swatches];
  return (
    <>
      <Fieldset legend="Biểu tượng">
        <div className="icon-grid">
          {ICON_KEYS.map(k => {
            const Cmp = ICONS[k];
            return (
              <label className="icon-opt" key={k}>
                <input type="radio" name={`${group}-icon`} aria-label={ICON_LABELS[k]} checked={icon === k} onChange={() => onIcon(k)} />
                <span>
                  <Cmp size={18} aria-hidden="true" />
                </span>
              </label>
            );
          })}
        </div>
      </Fieldset>
      <Fieldset legend="Màu">
        <div className="swatches">
          {list.map(s => (
            <label className="swatch" key={s.hex}>
              <input type="radio" name={`${group}-color`} aria-label={s.name} checked={color.toLowerCase() === s.hex.toLowerCase()} onChange={() => onColor(s.hex)} />
              <span style={{ background: s.hex }} />
            </label>
          ))}
        </div>
      </Fieldset>
    </>
  );
}
