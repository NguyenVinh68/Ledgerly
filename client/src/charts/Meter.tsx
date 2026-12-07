interface Props {
  /** Tỷ lệ 0..n; phần vượt 1 vẫn vẽ đầy thanh (trạng thái "over" nói phần còn lại). */
  ratio: number;
  state?: "ok" | "warn" | "over" | "done";
  /** Màu tô riêng (mục tiêu có màu người dùng chọn). Mặc định theo trạng thái. */
  color?: string;
  /** Vạch mốc 0..1 (ví dụ tỷ lệ tiết kiệm mục tiêu). */
  mark?: number;
  label: string;
  size?: "md" | "sm";
}

/**
 * Thanh tiến độ. Màu thể hiện mức độ (ok → cảnh báo → vượt) nhưng trạng thái luôn có thêm chữ/biểu tượng
 * ở chỗ dùng nên không dựa vào màu đơn thuần. Nền thanh là bậc nhạt của cùng tông màu.
 */
export function Meter({ ratio, state = "ok", color, mark, label, size = "md" }: Props) {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div
      className={`meter meter-${state}${size === "sm" ? " meter-sm" : ""}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(ratio, 1) * 100)}
      style={color ? ({ "--meter-color": color } as React.CSSProperties) : undefined}
    >
      <div className="meter-fill" style={{ width: `${pct}%` }} />
      {mark !== undefined && <div className="meter-mark" style={{ left: `${Math.max(0, Math.min(1, mark)) * 100}%` }} />}
    </div>
  );
}
