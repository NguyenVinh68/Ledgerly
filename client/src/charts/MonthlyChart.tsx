import { useState } from "react";
import type { MonthPoint } from "@shared/types";
import { formatCompact, formatMoney, formatPeriod, formatPeriodShort, formatSigned } from "@/lib/format";
import { Legend, Tip, TableView, barPath, niceScale, useWidth, type TipState } from "./shared";

const PAD = { top: 10, right: 6, bottom: 26, left: 46 };
const INCOME = "var(--s-income)";
const EXPENSE = "var(--s-expense)";

interface Props {
  months: MonthPoint[];
  /** Tháng đang xem (được tô nền). */
  selected?: string;
  onSelect?: (period: string) => void;
  height?: number;
  caption: string;
}

/** Cột ghép thu/chi theo tháng. Mỗi tháng là một vùng bắt chuột/tiêu điểm rộng, không phải chỉ phần cột. */
export function MonthlyChart({ months, selected, onSelect, height = 240, caption }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState | null>(null);
  const [active, setActive] = useState<number | null>(null);

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const scale = niceScale(Math.max(0, ...months.flatMap(m => [m.income, m.expense])));
  const band = months.length ? plotW / months.length : 0;
  const barW = Math.max(3, Math.min(20, (band - 10 - 2) / 2));
  const y = (v: number) => PAD.top + plotH - (v / scale.max) * plotH;
  const everyOther = band < 30;

  const show = (i: number) => {
    const m = months[i]!;
    setActive(i);
    setTip({
      x: PAD.left + band * (i + 0.5),
      y: PAD.top,
      title: formatPeriod(m.period),
      rows: [
        { label: "Thu nhập", value: formatMoney(m.income), color: INCOME },
        { label: "Chi tiêu", value: formatMoney(m.expense), color: EXPENSE },
        { label: "Chênh lệch", value: formatSigned(m.income - m.expense) },
      ],
    });
  };
  const hide = () => {
    setActive(null);
    setTip(null);
  };

  return (
    <figure className="chart">
      <Legend
        items={[
          { label: "Thu nhập", color: INCOME },
          { label: "Chi tiêu", color: EXPENSE },
        ]}
      />
      <div ref={ref} className="chart-area" onPointerLeave={hide}>
        {width > 0 && (
          <svg width={width} height={height} role="group" aria-label={caption}>
            {scale.ticks.map(t => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? "ch-axis" : "ch-grid"} />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="ch-tick">
                  {formatCompact(t)}
                </text>
              </g>
            ))}
            {months.map((m, i) => {
              const x0 = PAD.left + band * i;
              const cx = x0 + band / 2;
              const isSelected = m.period === selected;
              const label = `${formatPeriod(m.period)}: thu nhập ${formatMoney(m.income)}, chi tiêu ${formatMoney(m.expense)}`;
              return (
                <g
                  key={m.period}
                  className={`ch-band${onSelect ? " ch-band-click" : ""}${active === i ? " is-active" : ""}${isSelected ? " is-selected" : ""}`}
                  tabIndex={0}
                  role={onSelect ? "button" : "img"}
                  aria-label={label}
                  aria-pressed={onSelect ? isSelected : undefined}
                  onPointerMove={() => show(i)}
                  onFocus={() => show(i)}
                  onBlur={hide}
                  onClick={() => onSelect?.(m.period)}
                  onKeyDown={e => {
                    if (onSelect && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      onSelect(m.period);
                    }
                  }}
                >
                  <rect className="ch-band-bg" x={x0 + 2} y={PAD.top} width={Math.max(0, band - 4)} height={plotH} rx={6} />
                  <path d={barPath(cx - barW - 1, y(m.income), barW, PAD.top + plotH - y(m.income))} fill={INCOME} />
                  <path d={barPath(cx + 1, y(m.expense), barW, PAD.top + plotH - y(m.expense))} fill={EXPENSE} />
                  {(!everyOther || i % 2 === months.length % 2 || isSelected) && (
                    <text x={cx} y={height - 8} textAnchor="middle" className={`ch-tick${isSelected ? " ch-tick-strong" : ""}`}>
                      {formatPeriodShort(m.period)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
        <Tip tip={tip} width={width} />
      </div>
      <TableView
        caption={caption}
        head={["Tháng", "Thu nhập", "Chi tiêu", "Chênh lệch"]}
        rows={months.map(m => [formatPeriod(m.period), formatMoney(m.income), formatMoney(m.expense), formatSigned(m.income - m.expense)])}
      />
    </figure>
  );
}
