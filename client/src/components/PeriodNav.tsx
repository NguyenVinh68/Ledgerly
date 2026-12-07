import { ChevronLeft, ChevronRight } from "lucide-react";
import { addMonths, currentPeriod } from "@shared/ledger";
import { formatPeriod } from "@/lib/format";

export function PeriodNav({ period, onChange }: { period: string; onChange: (period: string) => void }) {
  const now = currentPeriod();
  return (
    <div className="period-nav">
      <button type="button" className="btn btn-icon btn-sm" aria-label="Tháng trước" onClick={() => onChange(addMonths(period, -1))} disabled={period <= "2000-01"}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <span className="period-label" aria-live="polite">
        {formatPeriod(period)}
      </span>
      <button type="button" className="btn btn-icon btn-sm" aria-label="Tháng sau" onClick={() => onChange(addMonths(period, 1))} disabled={period >= "2099-12"}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      {period !== now && (
        <button type="button" className="btn btn-sm" onClick={() => onChange(now)}>
          Tháng này
        </button>
      )}
    </div>
  );
}
