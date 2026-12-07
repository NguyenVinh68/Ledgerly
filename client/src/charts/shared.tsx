import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

/** Đo bề rộng thật của khung chứa để vẽ SVG đúng cỡ pixel (chữ không bị co theo viewBox trên màn hình nhỏ). */
export function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.round(el.clientWidth));
    const observer = new ResizeObserver(entries => setWidth(Math.round(entries[0]!.contentRect.width)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** Trục "tròn số": 0, 5tr, 10tr... Trả về giá trị trần và các mốc. */
export function niceScale(max: number, target = 4): { max: number; ticks: number[] } {
  if (!(max > 0)) return { max: 1_000_000, ticks: [0, 500_000, 1_000_000] };
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const f = raw / pow;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * pow;
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1000; v += step) ticks.push(Math.round(v * 100) / 100);
  return { max: top, ticks };
}

/** Cột bo tròn 4px ở đầu dữ liệu, vuông ở đường nền (đúng quy cách cột của dataviz). */
export function barPath(x: number, y: number, w: number, h: number, radius = 4): string {
  if (h <= 0 || w <= 0) return "";
  const r = Math.min(radius, w / 2, h);
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
}

export interface TipState {
  /** Tọa độ so với khung biểu đồ. */
  x: number;
  y: number;
  title: string;
  rows: { label: string; value: string; color?: string }[];
}

/** Tooltip: giá trị in đậm đứng trước, tên chuỗi số liệu đứng sau, khóa là một vạch ngắn cùng màu. */
export function Tip({ tip, width }: { tip: TipState | null; width: number }) {
  if (!tip) return null;
  const flip = tip.x > width / 2;
  return (
    <div className="chart-tip" role="presentation" style={{ left: tip.x, top: Math.max(0, tip.y), transform: `translate(${flip ? "calc(-100% - 12px)" : "12px"}, 0)` }}>
      <div className="chart-tip-title">{tip.title}</div>
      {tip.rows.map(r => (
        <div className="chart-tip-row" key={r.label}>
          {r.color && <span className="chart-tip-key" style={{ background: r.color }} aria-hidden="true" />}
          <strong className="num">{r.value}</strong>
          <span>{r.label}</span>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="chart-legend" aria-label="Chú giải">
      {items.map(i => (
        <li key={i.label}>
          <span className="chart-legend-key" style={{ background: i.color }} aria-hidden="true" />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Mọi biểu đồ đều có bản bảng: thông tin không bao giờ chỉ nằm trong tooltip hay màu sắc. */
export function TableView({ caption, head, rows }: { caption: string; head: string[]; rows: ReactNode[][] }) {
  return (
    <details className="chart-table">
      <summary>Xem dạng bảng</summary>
      <div className="table-scroll">
        <table className="table">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={i > 0 ? "num-col" : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (j === 0 ? <th key={j} scope="row">{c}</th> : <td key={j} className="num-col num">{c}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
