import { Copy, Pencil, Plus, Trash2, Wallet } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { budgetProgress, dailyAllowance } from "@shared/compute";
import { addMonths, currentPeriod, localDateString } from "@shared/ledger";
import type { Budget } from "@shared/types";
import { useToast } from "@/app/toast";
import { Meter } from "@/charts/Meter";
import { PeriodNav } from "@/components/PeriodNav";
import { BudgetStatus } from "@/components/Status";
import { api } from "@/lib/api";
import { formatMoney, formatPeriod, moneyToInput, parseMoney } from "@/lib/format";
import { CategoryIcon } from "@/lib/icons";
import { useBudgets, useCategories, useInvalidate } from "@/lib/queries";
import { Dialog } from "@/ui/Dialog";
import { useConfirm } from "@/ui/Confirm";
import { Field, FormError, MoneyInput, errorsFrom, focusFirstInvalid } from "@/ui/fields";
import { Empty, ErrorState, PageHeader, PanelSkeleton, SubmitButton, useDocumentTitle } from "@/ui/misc";

export function BudgetsPage() {
  useDocumentTitle("Ngân sách");
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const [period, setPeriod] = useState(currentPeriod());
  const [dialog, setDialog] = useState<{ budget: Budget | null } | null>(null);
  const [copying, setCopying] = useState(false);
  const query = useBudgets(period);
  const today = localDateString();
  const isCurrent = period === currentPeriod();

  const copyFromPrevious = async () => {
    setCopying(true);
    try {
      const r = await api.post<{ copied: number }>("/budgets/copy", { from: addMonths(period, -1), to: period });
      await invalidate.budgets();
      toast(r.copied > 0 ? `Đã sao chép ${r.copied} ngân sách từ ${formatPeriod(addMonths(period, -1)).toLowerCase()}` : "Không có ngân sách mới để sao chép từ tháng trước", r.copied > 0 ? "success" : "info");
    } catch (e) {
      toast(errorsFrom(e).message, "error");
    } finally {
      setCopying(false);
    }
  };

  const remove = async (b: Budget) => {
    const ok = await confirm({ title: "Xóa ngân sách này?", message: `Hạn mức "${b.category.name}" của ${formatPeriod(b.period).toLowerCase()} sẽ bị xóa. Các giao dịch không bị ảnh hưởng.`, confirmLabel: "Xóa ngân sách", danger: true });
    if (!ok) return;
    try {
      await api.del(`/budgets/${b.id}`);
      await invalidate.budgets();
      toast("Đã xóa ngân sách");
    } catch (e) {
      toast(errorsFrom(e).message, "error");
    }
  };

  const budgets = [...(query.data ?? [])].sort((a, b) => budgetProgress(b).ratio - budgetProgress(a).ratio);
  const total = budgets.reduce((s, b) => s + b.amount, 0);
  const spent = budgets.reduce((s, b) => s + b.spent, 0);
  const overall = budgetProgress({ amount: total, spent });
  const allowance = isCurrent && total > 0 ? dailyAllowance(total - spent, period, today) : null;

  return (
    <>
      <PageHeader
        title="Ngân sách"
        subtitle="Đặt hạn mức chi cho từng danh mục theo tháng."
        actions={
          <>
            <PeriodNav period={period} onChange={setPeriod} />
            <button type="button" className="btn" onClick={() => void copyFromPrevious()} disabled={copying}>
              <Copy size={16} aria-hidden="true" /> Sao chép từ tháng trước
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setDialog({ budget: null })}>
              <Plus size={18} aria-hidden="true" /> Thêm ngân sách
            </button>
          </>
        }
      />

      {query.isPending ? (
        <PanelSkeleton rows={4} />
      ) : query.isError ? (
        <div className="panel">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : budgets.length === 0 ? (
        <div className="panel">
          <Empty
            icon={<Wallet size={26} />}
            title={`Chưa có ngân sách cho ${formatPeriod(period).toLowerCase()}`}
            action={
              <div className="row-actions">
                <button type="button" className="btn btn-primary" onClick={() => setDialog({ budget: null })}>
                  <Plus size={18} aria-hidden="true" /> Thêm ngân sách
                </button>
                <button type="button" className="btn" onClick={() => void copyFromPrevious()} disabled={copying}>
                  Sao chép từ tháng trước
                </button>
              </div>
            }
          >
            Ngân sách giúp bạn biết mình còn chi được bao nhiêu trước khi hết tháng. Bắt đầu với vài danh mục hay tiêu nhiều nhất.
          </Empty>
        </div>
      ) : (
        <div className={query.isPlaceholderData ? "is-stale" : undefined}>
          <section className="panel budget-total" aria-labelledby="bt">
            <div>
              <h2 className="panel-title" id="bt">
                Tổng ngân sách {formatPeriod(period).toLowerCase()}
              </h2>
              <p className="budget-total-fig num">
                {formatMoney(spent)} <span className="muted">/ {formatMoney(total)}</span>
              </p>
            </div>
            <div className="budget-total-side">
              <Meter ratio={overall.ratio} state={overall.state} label={`Đã dùng ${overall.pct}% tổng ngân sách`} />
              <p className="small muted">
                {overall.remaining >= 0 ? `Còn lại ${formatMoney(overall.remaining)}` : `Vượt ${formatMoney(-overall.remaining)}`}
                {allowance !== null && allowance > 0 && `, khoảng ${formatMoney(allowance)} mỗi ngày đến hết tháng`}
              </p>
            </div>
          </section>

          <ul className="budget-grid">
            {budgets.map(b => {
              const p = budgetProgress(b);
              const daily = isCurrent ? dailyAllowance(p.remaining, period, today) : null;
              return (
                <li key={b.id} className="panel budget-card">
                  <div className="budget-card-head">
                    <CategoryIcon icon={b.category.icon} color={b.category.color} />
                    <div className="budget-card-title">
                      <h2 className="truncate">{b.category.name}</h2>
                      <BudgetStatus state={p.state} />
                    </div>
                    <div className="row-actions">
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa ngân sách ${b.category.name}`} onClick={() => setDialog({ budget: b })}>
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xóa ngân sách ${b.category.name}`} onClick={() => void remove(b)}>
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <Meter ratio={p.ratio} state={p.state} label={`${b.category.name}: đã dùng ${p.pct}%`} />
                  <dl className="budget-nums">
                    <div>
                      <dt>Đã chi</dt>
                      <dd className="num">{formatMoney(b.spent)}</dd>
                    </div>
                    <div>
                      <dt>Hạn mức</dt>
                      <dd className="num">{formatMoney(b.amount)}</dd>
                    </div>
                    <div>
                      <dt>{p.remaining >= 0 ? "Còn lại" : "Vượt"}</dt>
                      <dd className="num">{formatMoney(Math.abs(p.remaining))}</dd>
                    </div>
                  </dl>
                  {daily !== null && p.state !== "over" && daily > 0 && <p className="small muted">Mỗi ngày còn lại nên chi tối đa khoảng {formatMoney(daily)}.</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Dialog open={dialog !== null} onClose={() => setDialog(null)} title={dialog?.budget ? "Sửa hạn mức" : "Thêm ngân sách"} description={`Áp dụng cho ${formatPeriod(period).toLowerCase()}.`}>
        <BudgetForm key={dialog?.budget?.id ?? "new"} budget={dialog?.budget ?? null} period={period} existing={query.data ?? []} onDone={() => setDialog(null)} />
      </Dialog>
    </>
  );
}

function BudgetForm({ budget, period, existing, onDone }: { budget: Budget | null; period: string; existing: Budget[]; onDone: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const { data: categories = [] } = useCategories();
  const form = useRef<HTMLFormElement>(null);
  const available = categories.filter(c => c.kind === "expense" && !existing.some(b => b.categoryId === c.id));
  const [categoryId, setCategoryId] = useState<string>(budget ? String(budget.categoryId) : "");
  const [amount, setAmount] = useState(budget ? moneyToInput(budget.amount) : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    const value = parseMoney(amount);
    if (!budget && !categoryId) local.categoryId = "Chọn một danh mục chi tiêu.";
    if (value === null || value <= 0) local.amount = "Nhập hạn mức lớn hơn 0, ví dụ 3.000.000 hoặc 3tr.";
    if (Object.keys(local).length) {
      setErrors(local);
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      if (budget) await api.patch(`/budgets/${budget.id}`, { amount: value });
      else await api.post("/budgets", { categoryId: Number(categoryId), period, amount: value });
      await invalidate.budgets();
      toast(budget ? "Đã cập nhật hạn mức" : "Đã thêm ngân sách");
      onDone();
    } catch (error) {
      const r = errorsFrom(error);
      setErrors(r.fields);
      setFormError(Object.keys(r.fields).length ? null : r.message);
      setBusy(false);
      focusFirstInvalid(form.current);
    }
  };

  const nothingToAdd = !budget && available.length === 0;
  return (
    <form ref={form} className="dlg-form" onSubmit={submit} noValidate>
      <div className="dlg-body form">
        <FormError message={formError} />
        {nothingToAdd ? (
          <p className="alert">Mọi danh mục chi tiêu đã có ngân sách trong tháng này. Hãy sửa hạn mức hiện có, hoặc thêm danh mục mới ở trang Danh mục.</p>
        ) : (
          <>
            {budget ? (
              <div className="budget-fixed">
                <CategoryIcon icon={budget.category.icon} color={budget.category.color} />
                <strong>{budget.category.name}</strong>
              </div>
            ) : (
              <Field label="Danh mục" error={errors.categoryId}>
                {p => (
                  <select {...p} className="select" value={categoryId} onChange={e => setCategoryId(e.target.value)} data-autofocus="">
                    <option value="">Chọn danh mục chi tiêu</option>
                    {available.map(c => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <Field label="Hạn mức trong tháng" error={errors.amount}>
              {p => <MoneyInput {...p} big value={amount} onChange={setAmount} autoFocus={!!budget} />}
            </Field>
          </>
        )}
      </div>
      <div className="dlg-foot">
        <button type="button" className="btn" onClick={onDone}>
          Hủy
        </button>
        {!nothingToAdd && <SubmitButton busy={busy}>{budget ? "Lưu hạn mức" : "Thêm ngân sách"}</SubmitButton>}
      </div>
    </form>
  );
}
