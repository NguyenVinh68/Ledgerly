import { ArrowDownRight, ArrowUpRight, CircleAlert, RefreshCw } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { formatPercent } from "@/lib/format";

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Ledgerly` : "Ledgerly";
  }, [title]);
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-sub">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-art" aria-hidden="true">
        {icon}
      </div>
      <p className="empty-title">{title}</p>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <div className="empty-art" aria-hidden="true" style={{ background: "var(--danger-wash)", color: "var(--danger-text)" }}>
        <CircleAlert size={26} />
      </div>
      <p className="empty-title">Không tải được dữ liệu</p>
      <p>{error instanceof Error ? error.message : "Đã có lỗi xảy ra."}</p>
      {onRetry && (
        <button type="button" className="btn" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" /> Thử lại
        </button>
      )}
    </div>
  );
}

export function Skeleton({ height = 16, width = "100%" }: { height?: number; width?: number | string }) {
  return <div className="skeleton" style={{ height, width }} aria-hidden="true" />;
}

export function PanelSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="panel" aria-busy="true" aria-label="Đang tải">
      <div style={{ display: "grid", gap: 12 }}>
        <Skeleton height={20} width="40%" />
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} height={34} />
        ))}
      </div>
    </div>
  );
}

/**
 * Mức thay đổi so với kỳ trước. Màu = hướng × việc tăng là tốt hay xấu; luôn kèm mũi tên và dấu +/− để
 * không chỉ dựa vào màu. `upIsGood`: thu nhập/tiết kiệm tăng là tốt, chi tiêu tăng là xấu.
 */
export function Delta({ ratio, upIsGood, label }: { ratio: number | null; upIsGood: boolean; label: string }) {
  if (ratio === null) return <span className="delta delta-none">Chưa có dữ liệu {label}</span>;
  const rounded = Math.round(ratio * 100);
  if (rounded === 0) return <span className="delta delta-none">Không đổi so với {label}</span>;
  const up = ratio > 0;
  const good = up === upIsGood;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`delta ${good ? "delta-good" : "delta-bad"}`}>
      <Icon size={14} aria-hidden="true" />
      <span>
        {up ? "+" : "−"}
        {formatPercent(Math.abs(ratio))} so với {label}
      </span>
    </span>
  );
}

export function Spinner() {
  return <span className="spinner" role="status" aria-label="Đang xử lý" />;
}

export function SubmitButton({ busy, children, className = "btn btn-primary" }: { busy: boolean; children: ReactNode; className?: string }) {
  return (
    <button type="submit" className={className} disabled={busy}>
      {busy && <span className="spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}
