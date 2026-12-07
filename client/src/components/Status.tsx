import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import type { BudgetState } from "@shared/compute";

/** Trạng thái ngân sách = biểu tượng + chữ (+ màu), để người khiếm sắc không phải đoán qua màu. */
export function BudgetStatus({ state }: { state: BudgetState }) {
  if (state === "over")
    return (
      <span className="badge badge-danger">
        <CircleAlert size={13} aria-hidden="true" /> Vượt ngân sách
      </span>
    );
  if (state === "warn")
    return (
      <span className="badge badge-warn">
        <TriangleAlert size={13} aria-hidden="true" /> Sắp hết
      </span>
    );
  return (
    <span className="badge badge-good">
      <CircleCheck size={13} aria-hidden="true" /> Trong hạn mức
    </span>
  );
}
