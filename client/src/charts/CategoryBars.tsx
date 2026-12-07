import type { CategorySlice } from "@shared/types";
import { CategoryIcon } from "@/lib/icons";
import { formatMoney, formatPercent } from "@/lib/format";

interface Props {
  slices: CategorySlice[];
  /** Số dòng hiển thị trước khi gộp phần còn lại thành "Khác". */
  limit?: number;
}

/**
 * Danh mục xếp hạng theo số tiền: thanh ngang một màu (danh mục là tên gọi, không phải thang đo nên không tô
 * gradient theo giá trị), giá trị ở đầu thanh, tên và tỷ trọng ở nhãn dòng. Danh mục nhận diện bằng biểu tượng + tên.
 */
export function CategoryBars({ slices, limit = 6 }: Props) {
  const total = slices.reduce((s, x) => s + x.total, 0);
  if (total <= 0) return null;
  const sorted = [...slices].sort((a, b) => b.total - a.total);
  const head = sorted.slice(0, limit);
  const tail = sorted.slice(limit);
  const rows = [...head.map(s => ({ key: String(s.categoryId ?? "none"), name: s.name, total: s.total, icon: s.icon, color: s.color }))];
  if (tail.length) rows.push({ key: "other", name: `Khác (${tail.length} danh mục)`, total: tail.reduce((s, x) => s + x.total, 0), icon: null, color: "#7b8794" });
  const max = Math.max(...rows.map(r => r.total));

  return (
    <ul className="cat-bars">
      {rows.map(r => (
        <li key={r.key} className="cat-bar">
          <CategoryIcon icon={r.icon} color={r.color} size="sm" />
          <div className="cat-bar-main">
            <div className="cat-bar-head">
              <span className="cat-bar-name truncate">{r.name}</span>
              <span className="faint small num">{formatPercent(r.total / total)}</span>
              <span className="cat-bar-value num">{formatMoney(r.total)}</span>
            </div>
            <div className="bar-track" aria-hidden="true">
              <div className="bar-fill" style={{ width: `${Math.max(2, (r.total / max) * 100)}%` }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
