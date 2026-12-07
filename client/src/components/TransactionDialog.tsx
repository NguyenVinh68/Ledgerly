import { Trash2 } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { isValidDateString, localDateString, type Kind } from "@shared/ledger";
import type { Category, Transaction } from "@shared/types";
import { api } from "@/lib/api";
import { moneyToInput, parseMoney } from "@/lib/format";
import { CategoryIcon } from "@/lib/icons";
import { useCategories, useInvalidate } from "@/lib/queries";
import { useToast } from "@/app/toast";
import { Dialog } from "@/ui/Dialog";
import { useConfirm } from "@/ui/Confirm";
import { Field, Fieldset, FormError, MoneyInput, errorsFrom, focusFirstInvalid } from "@/ui/fields";
import { SubmitButton } from "@/ui/misc";

interface Preset {
  kind?: Kind;
  date?: string;
  categoryId?: number | null;
}
interface Api {
  /** Không truyền gì = thêm mới; truyền giao dịch = sửa. */
  open: (target?: Transaction | Preset) => void;
}

const Ctx = createContext<Api>({ open: () => {} });
export const useTransactionDialog = (): Api => useContext(Ctx);

function isTransaction(x: Transaction | Preset | undefined): x is Transaction {
  return !!x && "id" in x;
}

export function TransactionDialogProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; target?: Transaction | Preset }>({ open: false });
  const open = useCallback((target?: Transaction | Preset) => setState({ open: true, target }), []);
  const close = useCallback(() => setState(s => ({ ...s, open: false })), []);
  const value = useMemo(() => ({ open }), [open]);
  const editing = isTransaction(state.target) ? state.target : null;
  return (
    <Ctx.Provider value={value}>
      {children}
      <Dialog open={state.open} onClose={close} title={editing ? "Sửa giao dịch" : "Thêm giao dịch"} description={editing ? undefined : "Nhập nhanh: số tiền có thể gõ 50k, 1,5tr."}>
        <TransactionForm key={editing?.id ?? "new"} editing={editing} preset={isTransaction(state.target) ? undefined : state.target} onDone={close} />
      </Dialog>
    </Ctx.Provider>
  );
}

function TransactionForm({ editing, preset, onDone }: { editing: Transaction | null; preset?: Preset; onDone: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const { data: categories = [] } = useCategories();
  const formRef = useRef<HTMLFormElement>(null);

  const [kind, setKind] = useState<Kind>(editing?.kind ?? preset?.kind ?? "expense");
  const [amount, setAmount] = useState(editing ? moneyToInput(editing.amount) : "");
  const [title, setTitle] = useState(editing?.title ?? "");
  const [categoryId, setCategoryId] = useState<number | null>(editing ? editing.categoryId : (preset?.categoryId ?? null));
  const [date, setDate] = useState(editing?.date ?? preset?.date ?? localDateString());
  const [note, setNote] = useState(editing?.note ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const options = categories.filter((c: Category) => c.kind === kind);

  const changeKind = (next: Kind) => {
    setKind(next);
    // Danh mục đã chọn thuộc loại kia thì bỏ chọn, tránh gửi cặp (thu nhập, danh mục chi) bị server từ chối.
    if (categories.find(c => c.id === categoryId)?.kind !== next) setCategoryId(null);
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const again = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "again";
    const errors: Record<string, string> = {};
    const value = parseMoney(amount);
    if (value === null || value <= 0) errors.amount = "Nhập số tiền lớn hơn 0, ví dụ 50.000 hoặc 50k.";
    const finalTitle = title.trim() || categories.find(c => c.id === categoryId)?.name || "";
    if (!finalTitle) errors.title = "Nhập tên giao dịch hoặc chọn một danh mục.";
    if (!isValidDateString(date)) errors.date = "Chọn ngày hợp lệ.";
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      setFormError(null);
      focusFirstInvalid(formRef.current);
      return;
    }
    setBusy(true);
    setFieldErrors({});
    setFormError(null);
    const body = { kind, title: finalTitle, amount: value, categoryId, date, note: note.trim() || null };
    try {
      if (editing) await api.patch(`/transactions/${editing.id}`, body);
      else await api.post("/transactions", body);
      await invalidate.transactions();
      toast(editing ? "Đã lưu thay đổi" : "Đã thêm giao dịch");
      if (again) {
        setAmount("");
        setTitle("");
        setNote("");
        setBusy(false);
        formRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
      } else {
        onDone();
      }
    } catch (error) {
      const { fields, message } = errorsFrom(error);
      setFieldErrors(fields);
      setFormError(Object.keys(fields).length ? null : message);
      setBusy(false);
      focusFirstInvalid(formRef.current);
    }
  };

  const remove = async () => {
    if (!editing) return;
    const ok = await confirm({ title: "Xóa giao dịch này?", message: `"${editing.title}" sẽ bị xóa vĩnh viễn và không thể khôi phục.`, confirmLabel: "Xóa giao dịch", danger: true });
    if (!ok) return;
    setBusy(true);
    try {
      await api.del(`/transactions/${editing.id}`);
      await invalidate.transactions();
      toast("Đã xóa giao dịch");
      onDone();
    } catch (error) {
      setFormError(errorsFrom(error).message);
      setBusy(false);
    }
  };

  return (
    <form ref={formRef} className="dlg-form" onSubmit={submit} noValidate>
      <div className="dlg-body form">
        <FormError message={formError} />
        <div className="seg seg-block" role="radiogroup" aria-label="Loại giao dịch">
          {(["expense", "income"] as const).map(k => (
            <label key={k}>
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => changeKind(k)} />
              <span>{k === "expense" ? "Chi tiêu" : "Thu nhập"}</span>
            </label>
          ))}
        </div>
        <Field label="Số tiền" error={fieldErrors.amount}>
          {p => <MoneyInput {...p} big value={amount} onChange={setAmount} autoFocus />}
        </Field>
        <Fieldset legend="Danh mục" error={fieldErrors.categoryId}>
          <div className="chips">
            <label className="chip">
              <input type="radio" name="category" checked={categoryId === null} onChange={() => setCategoryId(null)} />
              <span>
                <CategoryIcon icon="circle" size="sm" />
                Chưa phân loại
              </span>
            </label>
            {options.map(c => (
              <label className="chip" key={c.id}>
                <input type="radio" name="category" checked={categoryId === c.id} onChange={() => setCategoryId(c.id)} />
                <span>
                  <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                  {c.name}
                </span>
              </label>
            ))}
          </div>
        </Fieldset>
        <div className="field-row">
          <Field label="Tên giao dịch" hint="Để trống sẽ lấy tên danh mục." error={fieldErrors.title}>
            {p => <input {...p} className="input" value={title} maxLength={160} onChange={e => setTitle(e.target.value)} placeholder={kind === "expense" ? "Ví dụ: Cà phê với bạn" : "Ví dụ: Lương tháng 12"} />}
          </Field>
          <Field label="Ngày" error={fieldErrors.date}>
            {p => <input {...p} className="input" type="date" value={date} onChange={e => setDate(e.target.value)} />}
          </Field>
        </div>
        <Field label="Ghi chú (không bắt buộc)" error={fieldErrors.note}>
          {p => <textarea {...p} className="textarea" rows={2} maxLength={500} value={note} onChange={e => setNote(e.target.value)} />}
        </Field>
      </div>
      <div className="dlg-foot">
        {editing && (
          <button type="button" className="btn btn-ghost spread" onClick={remove} disabled={busy}>
            <Trash2 size={16} aria-hidden="true" /> Xóa
          </button>
        )}
        <button type="button" className="btn" onClick={onDone}>
          Hủy
        </button>
        {!editing && (
          <button type="submit" value="again" className="btn" disabled={busy}>
            Lưu và thêm tiếp
          </button>
        )}
        <SubmitButton busy={busy}>{editing ? "Lưu thay đổi" : "Thêm giao dịch"}</SubmitButton>
      </div>
    </form>
  );
}
