import { CircleCheck, History, MinusCircle, Pencil, PlusCircle, Plus, Target, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { goalPlan } from "@shared/compute";
import { localDateString, type IconKey } from "@shared/ledger";
import type { Goal } from "@shared/types";
import { useToast } from "@/app/toast";
import { Meter } from "@/charts/Meter";
import { GOAL_SWATCHES, IconColorPicker } from "@/components/IconColorPicker";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney, formatPercent, moneyToInput, parseMoney } from "@/lib/format";
import { CategoryIcon } from "@/lib/icons";
import { useContributions, useGoals, useInvalidate } from "@/lib/queries";
import { Dialog } from "@/ui/Dialog";
import { useConfirm } from "@/ui/Confirm";
import { Field, FormError, MoneyInput, errorsFrom, focusFirstInvalid } from "@/ui/fields";
import { Empty, ErrorState, PageHeader, PanelSkeleton, SubmitButton, useDocumentTitle } from "@/ui/misc";

type DialogState = { kind: "edit"; goal: Goal | null } | { kind: "add" | "withdraw"; goal: Goal } | { kind: "history"; goal: Goal } | null;

export function GoalsPage() {
  useDocumentTitle("Mục tiêu");
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const query = useGoals();
  const [dialog, setDialog] = useState<DialogState>(null);
  const today = localDateString();
  const close = () => setDialog(null);

  const remove = async (g: Goal) => {
    const ok = await confirm({
      title: "Xóa mục tiêu này?",
      message: `"${g.title}"${g.savedAmount > 0 ? ` đang có ${formatMoney(g.savedAmount)}. Xóa mục tiêu sẽ xóa cả lịch sử góp.` : " sẽ bị xóa cùng lịch sử góp."}`,
      confirmLabel: "Xóa mục tiêu",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/goals/${g.id}`);
      await invalidate.goals();
      toast("Đã xóa mục tiêu");
    } catch (e) {
      toast(errorsFrom(e).message, "error");
    }
  };

  const goals = query.data ?? [];
  return (
    <>
      <PageHeader
        title="Mục tiêu tiết kiệm"
        subtitle="Đặt đích, góp dần từng tháng và xem còn thiếu bao nhiêu."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: "edit", goal: null })}>
            <Plus size={18} aria-hidden="true" /> Thêm mục tiêu
          </button>
        }
      />
      {query.isPending ? (
        <PanelSkeleton rows={3} />
      ) : query.isError ? (
        <div className="panel">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : goals.length === 0 ? (
        <div className="panel">
          <Empty
            icon={<Target size={26} />}
            title="Chưa có mục tiêu nào"
            action={
              <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: "edit", goal: null })}>
                <Plus size={18} aria-hidden="true" /> Thêm mục tiêu đầu tiên
              </button>
            }
          >
            Ví dụ: quỹ khẩn cấp 3 tháng chi tiêu, mua laptop, chuyến đi cuối năm. Mỗi lần góp được ghi lại để bạn xem lại sau.
          </Empty>
        </div>
      ) : (
        <ul className="goal-grid">
          {goals.map(g => {
            const plan = goalPlan(g, today);
            return (
              <li key={g.id} className="panel goal-card">
                <div className="goal-head">
                  <CategoryIcon icon={g.icon} color={g.color} size="lg" />
                  <div className="goal-title">
                    <h2 className="truncate">{g.title}</h2>
                    {plan.done ? (
                      <span className="badge badge-good">
                        <CircleCheck size={13} aria-hidden="true" /> Đã đạt mục tiêu
                      </span>
                    ) : plan.overdue ? (
                      <span className="badge badge-danger">Quá hạn {Math.abs(plan.daysLeft!)} ngày</span>
                    ) : plan.daysLeft !== null ? (
                      <span className="badge badge-muted">Còn {plan.daysLeft} ngày · hạn {formatDate(g.deadline!)}</span>
                    ) : (
                      <span className="badge badge-muted">Không đặt hạn</span>
                    )}
                  </div>
                  <div className="row-actions">
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa mục tiêu ${g.title}`} onClick={() => setDialog({ kind: "edit", goal: g })}>
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Xóa mục tiêu ${g.title}`} onClick={() => void remove(g)}>
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <div>
                  <p className="goal-fig num">
                    {formatMoney(g.savedAmount)} <span className="muted">/ {formatMoney(g.targetAmount)}</span>
                  </p>
                  <Meter ratio={plan.ratio} state={plan.done ? "done" : "ok"} color={g.color} label={`${g.title}: đạt ${plan.pct}%`} />
                  <p className="small muted goal-note">
                    {plan.done
                      ? `Đã đủ ${formatPercent(g.savedAmount / g.targetAmount)} mục tiêu.`
                      : plan.monthlyNeeded !== null
                        ? `Còn thiếu ${formatMoney(plan.remaining)}. Góp khoảng ${formatMoney(plan.monthlyNeeded)} mỗi tháng để kịp hạn.`
                        : `Còn thiếu ${formatMoney(plan.remaining)} (${plan.pct}% đã xong).`}
                  </p>
                </div>
                <div className="goal-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setDialog({ kind: "add", goal: g })}>
                    <PlusCircle size={16} aria-hidden="true" /> Góp tiền
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setDialog({ kind: "withdraw", goal: g })} disabled={g.savedAmount <= 0}>
                    <MinusCircle size={16} aria-hidden="true" /> Rút
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDialog({ kind: "history", goal: g })}>
                    <History size={16} aria-hidden="true" /> Lịch sử
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={dialog?.kind === "edit"} onClose={close} title={dialog?.kind === "edit" && dialog.goal ? "Sửa mục tiêu" : "Thêm mục tiêu"}>
        {dialog?.kind === "edit" && <GoalForm key={dialog.goal?.id ?? "new"} goal={dialog.goal} onDone={close} />}
      </Dialog>
      <Dialog
        open={dialog?.kind === "add" || dialog?.kind === "withdraw"}
        onClose={close}
        title={dialog?.kind === "withdraw" ? "Rút tiền khỏi mục tiêu" : "Góp tiền vào mục tiêu"}
        description={dialog && "goal" in dialog && dialog.goal ? `${dialog.goal.title}: hiện có ${formatMoney(dialog.goal.savedAmount)}` : undefined}
      >
        {(dialog?.kind === "add" || dialog?.kind === "withdraw") && <ContributeForm key={`${dialog.kind}${dialog.goal.id}`} goal={dialog.goal} mode={dialog.kind} onDone={close} />}
      </Dialog>
      <Dialog open={dialog?.kind === "history"} onClose={close} title="Lịch sử góp" description={dialog?.kind === "history" ? dialog.goal.title : undefined}>
        {dialog?.kind === "history" && <ContributionHistory goalId={dialog.goal.id} onDone={close} />}
      </Dialog>
    </>
  );
}

function GoalForm({ goal, onDone }: { goal: Goal | null; onDone: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const form = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState(goal?.title ?? "");
  const [target, setTarget] = useState(goal ? moneyToInput(goal.targetAmount) : "");
  const [saved, setSaved] = useState("");
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [icon, setIcon] = useState<IconKey>(goal?.icon ?? "piggy-bank");
  const [color, setColor] = useState(goal?.color ?? GOAL_SWATCHES[0]!.hex);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    const targetValue = parseMoney(target);
    const savedValue = saved.trim() ? parseMoney(saved) : 0;
    if (!title.trim()) local.title = "Đặt tên cho mục tiêu.";
    if (targetValue === null || targetValue <= 0) local.targetAmount = "Nhập số tiền cần đạt lớn hơn 0.";
    if (savedValue === null || savedValue < 0) local.savedAmount = "Số tiền đã có không hợp lệ.";
    if (Object.keys(local).length) {
      setErrors(local);
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      const body = { title: title.trim(), icon, color, targetAmount: targetValue, deadline: deadline || null };
      if (goal) await api.patch(`/goals/${goal.id}`, body);
      else await api.post("/goals", { ...body, savedAmount: savedValue });
      await invalidate.goals();
      toast(goal ? "Đã lưu mục tiêu" : "Đã thêm mục tiêu");
      onDone();
    } catch (error) {
      const r = errorsFrom(error);
      setErrors(r.fields);
      setFormError(Object.keys(r.fields).length ? null : r.message);
      setBusy(false);
      focusFirstInvalid(form.current);
    }
  };

  return (
    <form ref={form} className="dlg-form" onSubmit={submit} noValidate>
      <div className="dlg-body form">
        <FormError message={formError} />
        <Field label="Tên mục tiêu" error={errors.title}>
          {p => <input {...p} className="input" value={title} maxLength={160} placeholder="Ví dụ: Quỹ khẩn cấp" onChange={e => setTitle(e.target.value)} data-autofocus="" />}
        </Field>
        <div className="field-row">
          <Field label="Số tiền cần đạt" error={errors.targetAmount}>
            {p => <MoneyInput {...p} value={target} onChange={setTarget} />}
          </Field>
          {!goal && (
            <Field label="Đã có sẵn (không bắt buộc)" error={errors.savedAmount}>
              {p => <MoneyInput {...p} value={saved} onChange={setSaved} />}
            </Field>
          )}
        </div>
        <Field label="Hạn hoàn thành (không bắt buộc)" error={errors.deadline}>
          {p => <input {...p} className="input" type="date" value={deadline} onChange={e => setDeadline(e.target.value)} />}
        </Field>
        <IconColorPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} swatches={GOAL_SWATCHES} />
      </div>
      <div className="dlg-foot">
        <button type="button" className="btn" onClick={onDone}>
          Hủy
        </button>
        <SubmitButton busy={busy}>{goal ? "Lưu mục tiêu" : "Thêm mục tiêu"}</SubmitButton>
      </div>
    </form>
  );
}

function ContributeForm({ goal, mode, onDone }: { goal: Goal; mode: "add" | "withdraw"; onDone: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const form = useRef<HTMLFormElement>(null);
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const remaining = Math.max(0, goal.targetAmount - goal.savedAmount);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = parseMoney(amount);
    if (value === null || value <= 0) {
      setError("Nhập số tiền lớn hơn 0.");
      focusFirstInvalid(form.current);
      return;
    }
    if (mode === "withdraw" && value > goal.savedAmount) {
      setError(`Chỉ rút được tối đa ${formatMoney(goal.savedAmount)}.`);
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setError(undefined);
    setFormError(null);
    try {
      await api.post(`/goals/${goal.id}/contributions`, { amount: mode === "withdraw" ? -value : value });
      await invalidate.goals();
      toast(mode === "withdraw" ? "Đã rút tiền khỏi mục tiêu" : "Đã góp tiền vào mục tiêu");
      onDone();
    } catch (err) {
      const r = errorsFrom(err);
      setError(r.fields.amount);
      setFormError(r.fields.amount ? null : r.message);
      setBusy(false);
      focusFirstInvalid(form.current);
    }
  };

  return (
    <form ref={form} className="dlg-form" onSubmit={submit} noValidate>
      <div className="dlg-body form">
        <FormError message={formError} />
        <Field label="Số tiền" error={error} hint={mode === "add" ? (remaining > 0 ? `Còn thiếu ${formatMoney(remaining)} để đạt mục tiêu.` : "Mục tiêu đã đủ, bạn vẫn có thể góp thêm.") : `Tối đa ${formatMoney(goal.savedAmount)}.`}>
          {p => <MoneyInput {...p} big value={amount} onChange={setAmount} autoFocus />}
        </Field>
        {mode === "add" && remaining > 0 && (
          <div className="chips">
            {[remaining, ...[100_000, 500_000, 1_000_000].filter(v => v < remaining)].slice(0, 4).map((v, i) => (
              <button key={v} type="button" className="btn btn-sm" onClick={() => setAmount(moneyToInput(v))}>
                {i === 0 ? `Đủ mục tiêu (${formatMoney(v)})` : formatMoney(v)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="dlg-foot">
        <button type="button" className="btn" onClick={onDone}>
          Hủy
        </button>
        <SubmitButton busy={busy}>{mode === "withdraw" ? "Rút tiền" : "Góp tiền"}</SubmitButton>
      </div>
    </form>
  );
}

function ContributionHistory({ goalId, onDone }: { goalId: number; onDone: () => void }) {
  const { data, isPending, isError, error, refetch } = useContributions(goalId);
  return (
    <>
      <div className="dlg-body">
        {isPending ? (
          <PanelSkeleton rows={3} />
        ) : isError ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data.length === 0 ? (
          <Empty icon={<History size={22} />} title="Chưa có lần góp nào">
            Mỗi lần góp hoặc rút tiền sẽ được ghi lại tại đây.
          </Empty>
        ) : (
          <ul className="history">
            {data.map(c => (
              <li key={c.id}>
                <span className="muted small num">{formatDateTime(c.createdAt)}</span>
                <span className={`num${c.amount > 0 ? " money-in" : ""}`}>
                  {c.amount > 0 ? "+" : "−"}
                  {formatMoney(Math.abs(c.amount))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="dlg-foot">
        <button type="button" className="btn" onClick={onDone} data-autofocus="">
          Đóng
        </button>
      </div>
    </>
  );
}
