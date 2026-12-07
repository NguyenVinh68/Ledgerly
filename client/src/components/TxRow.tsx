import type { Transaction } from "@shared/types";
import { formatDayMonth, formatMoney } from "@/lib/format";
import { CategoryIcon } from "@/lib/icons";

/** Một dòng giao dịch; cả dòng là nút mở hộp thoại sửa (vùng bấm lớn, bàn phím dùng được). */
export function TxRow({ tx, onOpen, showDate = false }: { tx: Transaction; onOpen: (tx: Transaction) => void; showDate?: boolean }) {
  const income = tx.kind === "income";
  return (
    <li>
      <button type="button" className="tx-row" onClick={() => onOpen(tx)}>
        <CategoryIcon icon={tx.category?.icon ?? "circle"} color={tx.category?.color} />
        <span className="tx-main">
          <span className="tx-title truncate">{tx.title}</span>
          <span className="tx-sub truncate">
            {tx.category?.name ?? "Chưa phân loại"}
            {tx.note ? ` · ${tx.note}` : ""}
          </span>
        </span>
        {showDate && <span className="tx-date faint small num">{formatDayMonth(tx.date)}</span>}
        <span className={`tx-amount num${income ? " money-in" : ""}`}>
          <span className="sr-only">{income ? "Thu nhập " : "Chi tiêu "}</span>
          {income ? "+" : "−"}
          {formatMoney(tx.amount)}
        </span>
      </button>
    </li>
  );
}
