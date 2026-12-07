import { Pencil, Plus, Tags, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import type { IconKey, Kind } from "@shared/ledger";
import type { CategoryWithUsage } from "@shared/types";
import { useToast } from "@/app/toast";
import { CATEGORY_SWATCHES, IconColorPicker } from "@/components/IconColorPicker";
import { api } from "@/lib/api";
import { CategoryIcon } from "@/lib/icons";
import { useCategoriesUsage, useInvalidate } from "@/lib/queries";
import { Dialog } from "@/ui/Dialog";
import { useConfirm } from "@/ui/Confirm";
import { Field, FormError, errorsFrom, focusFirstInvalid } from "@/ui/fields";
import { Empty, ErrorState, PageHeader, PanelSkeleton, SubmitButton, useDocumentTitle } from "@/ui/misc";

type DialogState = { category: CategoryWithUsage | null; kind: Kind } | null;

export function CategoriesPage() {
  useDocumentTitle("Danh mục");
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const query = useCategoriesUsage();
  const [dialog, setDialog] = useState<DialogState>(null);

  const remove = async (c: CategoryWithUsage) => {
    const ok = await confirm({
      title: `Xóa danh mục "${c.name}"?`,
      message: c.budgetCount > 0 ? `Danh mục này đang có ${c.budgetCount} ngân sách, các ngân sách đó sẽ bị xóa theo.` : "Danh mục chưa dùng ở đâu nên xóa không ảnh hưởng dữ liệu nào.",
      confirmLabel: "Xóa danh mục",
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/categories/${c.id}`);
      await invalidate.categories();
      toast("Đã xóa danh mục");
    } catch (e) {
      toast(errorsFrom(e).message, "error");
    }
  };

  const section = (kind: Kind, title: string) => {
    const list = (query.data ?? []).filter(c => c.kind === kind);
    return (
      <section className="panel" aria-labelledby={`cat-${kind}`}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title" id={`cat-${kind}`}>
              {title}
            </h2>
            <p className="panel-sub">{list.length} danh mục</p>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => setDialog({ category: null, kind })}>
            <Plus size={16} aria-hidden="true" /> Thêm
          </button>
        </div>
        {list.length === 0 ? (
          <p className="muted small">Chưa có danh mục nào.</p>
        ) : (
          <ul className="cat-list">
            {list.map(c => (
              <li key={c.id} className="cat-row">
                <CategoryIcon icon={c.icon} color={c.color} />
                <div className="cat-row-main">
                  <span className="truncate">{c.name}</span>
                  <span className="small muted">
                    {c.transactionCount > 0 ? `${c.transactionCount.toLocaleString("vi-VN")} giao dịch` : "Chưa dùng"}
                    {c.budgetCount > 0 ? `, ${c.budgetCount} ngân sách` : ""}
                  </span>
                </div>
                <div className="row-actions">
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Sửa danh mục ${c.name}`} onClick={() => setDialog({ category: c, kind })}>
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon btn-sm"
                    aria-label={c.transactionCount > 0 ? `Không thể xóa ${c.name} vì đang có ${c.transactionCount} giao dịch` : `Xóa danh mục ${c.name}`}
                    title={c.transactionCount > 0 ? "Đang có giao dịch, hãy chuyển chúng sang danh mục khác trước" : undefined}
                    disabled={c.transactionCount > 0}
                    onClick={() => void remove(c)}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  return (
    <>
      <PageHeader title="Danh mục" subtitle="Nhóm các khoản thu chi theo cách của bạn. Danh mục đang có giao dịch thì chưa xóa được." />
      {query.isPending ? (
        <PanelSkeleton rows={6} />
      ) : query.isError ? (
        <div className="panel">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : query.data.length === 0 ? (
        <div className="panel">
          <Empty icon={<Tags size={26} />} title="Chưa có danh mục nào" />
        </div>
      ) : (
        <div className="grid-2">
          {section("expense", "Chi tiêu")}
          {section("income", "Thu nhập")}
        </div>
      )}
      <Dialog open={dialog !== null} onClose={() => setDialog(null)} title={dialog?.category ? "Sửa danh mục" : dialog?.kind === "income" ? "Thêm danh mục thu nhập" : "Thêm danh mục chi tiêu"}>
        {dialog && <CategoryForm key={dialog.category?.id ?? `new-${dialog.kind}`} category={dialog.category} kind={dialog.kind} onDone={() => setDialog(null)} />}
      </Dialog>
    </>
  );
}

function CategoryForm({ category, kind, onDone }: { category: CategoryWithUsage | null; kind: Kind; onDone: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(category?.name ?? "");
  const [icon, setIcon] = useState<IconKey>(category?.icon ?? "circle");
  const [color, setColor] = useState(category?.color ?? CATEGORY_SWATCHES[6]!.hex);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Đặt tên cho danh mục." });
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      if (category) await api.patch(`/categories/${category.id}`, { name: name.trim(), icon, color });
      else await api.post("/categories", { kind, name: name.trim(), icon, color });
      await invalidate.categories();
      toast(category ? "Đã lưu danh mục" : "Đã thêm danh mục");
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
        <Field label="Tên danh mục" error={errors.name}>
          {p => <input {...p} className="input" value={name} maxLength={60} onChange={e => setName(e.target.value)} data-autofocus="" />}
        </Field>
        <IconColorPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} swatches={CATEGORY_SWATCHES} />
      </div>
      <div className="dlg-foot">
        <button type="button" className="btn" onClick={onDone}>
          Hủy
        </button>
        <SubmitButton busy={busy}>{category ? "Lưu danh mục" : "Thêm danh mục"}</SubmitButton>
      </div>
    </form>
  );
}
