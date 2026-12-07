import { useMemo, useState } from "react";
import type { DayPoint } from "@shared/types";
import { daysInMonth } from "@shared/ledger";
import { formatCompact, formatDate, formatMoney, weekday } from "@/lib/format";
import { Tip, TableView, barPath, niceScale, useWidth, type TipState } from "./shared";

const PAD = { top: 10, right: 6, bottom: 26, left: 46 };
const EXPENSE = "var(--s-expense)";

interface Props {
  daily: DayPoint[];
  period: string;
  /** Ngày hôm nay; các ngày sau đó trong tháng hiện tại được vẽ nhạt hơn nhãn "chưa tới". */
  today: string;
  height?: number;
  caption: string;
}

/** Chi tiêu từng ngày trong tháng. Một chuỗi số liệu nên không cần chú giải; tiêu đề khung đã nói rõ. */
export function DailyChart({ daily, period, today, height = 200, caption }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState | null>(null);
  const [active, setActive] = useState<number | null>(null);

  const days = useMemo(() => {
    const byDate = new Map(daily.map(d => [d.date, d.expense]));
    return Array.from({ length: daysInMonth(period) }, (_, i) => {
      const date = `${period}-${String(i + 1).padStart(2, "0")}`;
      return { date, day: i + 1, expense: byDate.get(date) ?? 0, future: date > today };
    });
  }, [daily, period, today]);

  const plotW = Math.max(0, width - PAD.left - PAD.right);
  const plotH = height - PAD.top - PAD.bottom;
  const scale = niceScale(Math.max(0, ...days.map(d => d.expense)));
  const band = plotW / days.length;
  const barW = Math.max(2, Math.min(18, band - 3));
  const y = (v: number) => PAD.top + plotH - (v / scale.max) * plotH;
  const labelEvery = band >= 22 ? 1 : band >= 11 ? 5 : 7;
  // Nhãn trục: ngày 1, các bội số của bước, và ngày cuối nếu không dính nhãn trước đó.
  const labelled = new Set<number>([1]);
  let lastLabel = 1;
  for (let d = labelEvery; d <= days.length; d += labelEvery) {
    labelled.add(d);
    lastLabel = d;
  }
  if (days.length - lastLabel >= 3) labelled.add(days.length);

  const show = (i: number) => {
    const d = days[i]!;
    setActive(i);
    setTip({
      x: PAD.left + band * (i + 0.5),
      y: PAD.top,
      title: `${weekday(d.date)}, ${formatDate(d.date)}`,
      rows: [{ label: d.future ? "Chưa tới ngày" : "Chi tiêu", value: formatMoney(d.expense), color: EXPENSE }],
    });
  };
  const hide = () => {
    setActive(null);
    setTip(null);
  };

  const total = days.reduce((s, d) => s + d.expense, 0);
  return (
    <figure className="chart">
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
            {days.map((d, i) => {
              const cx = PAD.left + band * (i + 0.5);
              const isToday = d.date === today;
              return (
                <g
                  key={d.date}
                  className={`ch-band${active === i ? " is-active" : ""}`}
                  tabIndex={d.expense > 0 || isToday ? 0 : -1}
                  role="img"
                  aria-label={`${formatDate(d.date)}: chi tiêu ${formatMoney(d.expense)}`}
                  onPointerMove={() => show(i)}
                  onFocus={() => show(i)}
                  onBlur={hide}
                >
                  <rect className="ch-band-bg" x={PAD.left + band * i} y={PAD.top} width={band} height={plotH} rx={4} />
                  <path d={barPath(cx - barW / 2, y(d.expense), barW, PAD.top + plotH - y(d.expense), Math.min(4, barW / 2))} fill={EXPENSE} opacity={d.future ? 0.35 : 1} />
                  {labelled.has(d.day) && (
                    <text x={cx} y={height - 8} textAnchor="middle" className={`ch-tick${isToday ? " ch-tick-strong" : ""}`}>
                      {d.day}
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
        head={["Ngày", "Chi tiêu"]}
        rows={[...days.filter(d => d.expense > 0).map(d => [formatDate(d.date), formatMoney(d.expense)]), ["Tổng", formatMoney(total)]]}
      />
    </figure>
  );
}
