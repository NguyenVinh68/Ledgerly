import { Download, Trash2 } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { useAuth, useUser } from "@/app/auth";
import { THEME_LABELS, useTheme, type ThemeChoice } from "@/app/theme";
import { useToast } from "@/app/toast";
import { ApiError, api, download } from "@/lib/api";
import { formatDate, formatPercent } from "@/lib/format";
import type { User } from "@shared/types";
import { Dialog } from "@/ui/Dialog";
import { Field, FormError, errorsFrom, focusFirstInvalid } from "@/ui/fields";
import { PageHeader, SubmitButton, useDocumentTitle } from "@/ui/misc";

export function SettingsPage() {
  useDocumentTitle("Cài đặt");
  const user = useUser();
  return (
    <>
      <PageHeader title="Cài đặt" subtitle="Thông tin tài khoản, giao diện và dữ liệu của bạn." />
      <div className="settings">
        <ProfileCard user={user} />
        <AppearanceCard />
        <PasswordCard />
        <DataCard user={user} />
      </div>
    </>
  );
}

function ProfileCard({ user }: { user: User }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(user.name);
  const [target, setTarget] = useState(Math.round(user.savingsTarget * 100));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = name.trim() !== user.name || target !== Math.round(user.savingsTarget * 100);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Nhập tên hiển thị." });
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      const r = await api.patch<{ user: User }>("/auth/me", { name: name.trim(), savingsTarget: target / 100 });
      setUser(r.user);
      toast("Đã lưu hồ sơ");
    } catch (error) {
      const r = errorsFrom(error);
      setErrors(r.fields);
      setFormError(Object.keys(r.fields).length ? null : r.message);
      focusFirstInvalid(form.current);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="s-profile">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="s-profile">
            Hồ sơ
          </h2>
          <p className="panel-sub">Tham gia từ {formatDate(user.createdAt.slice(0, 10))}</p>
        </div>
      </div>
      <form ref={form} className="form" onSubmit={submit} noValidate>
        <FormError message={formError} />
        <Field label="Email đăng nhập" hint="Email không đổi được. Cần đổi thì hãy tạo tài khoản mới và xuất dữ liệu sang.">
          {p => <input {...p} className="input" value={user.email} readOnly />}
        </Field>
        <Field label="Tên hiển thị" error={errors.name}>
          {p => <input {...p} className="input" value={name} maxLength={100} onChange={e => setName(e.target.value)} />}
        </Field>
        <Field label={`Mục tiêu tỷ lệ tiết kiệm: ${formatPercent(target / 100)}`} hint="Tỷ lệ phần thu nhập bạn muốn giữ lại mỗi tháng. Tổng quan sẽ so với mức này." error={errors.savingsTarget}>
          {p => <input {...p} className="range" type="range" min={5} max={70} step={1} value={target} onChange={e => setTarget(Number(e.target.value))} />}
        </Field>
        <div>
          <SubmitButton busy={busy}>Lưu hồ sơ</SubmitButton>
          {!dirty && <span className="small muted" style={{ marginLeft: 12 }}>Chưa có thay đổi</span>}
        </div>
      </form>
    </section>
  );
}

function AppearanceCard() {
  const [theme, setTheme] = useTheme();
  return (
    <section className="panel" aria-labelledby="s-theme">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="s-theme">
            Giao diện
          </h2>
          <p className="panel-sub">Lưu trên trình duyệt này.</p>
        </div>
      </div>
      <div className="seg" role="radiogroup" aria-labelledby="s-theme">
        {(["system", "light", "dark"] as ThemeChoice[]).map(t => (
          <label key={t}>
            <input type="radio" name="settings-theme" value={t} checked={theme === t} onChange={() => setTheme(t)} />
            <span>{THEME_LABELS[t]}</span>
          </label>
        ))}
      </div>
    </section>
  );
}

function PasswordCard() {
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!current) local.currentPassword = "Nhập mật khẩu hiện tại.";
    if (next.length < 8) local.newPassword = "Mật khẩu mới cần ít nhất 8 ký tự.";
    if (Object.keys(local).length) {
      setErrors(local);
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      await api.post("/auth/me/password", { currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      toast("Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.");
    } catch (error) {
      const r = errorsFrom(error);
      setErrors(r.fields);
      setFormError(Object.keys(r.fields).length ? null : r.message);
      focusFirstInvalid(form.current);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="s-password">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="s-password">
            Đổi mật khẩu
          </h2>
          <p className="panel-sub">Đổi xong, mọi thiết bị khác sẽ bị đăng xuất.</p>
        </div>
      </div>
      <form ref={form} className="form" onSubmit={submit} noValidate>
        <FormError message={formError} />
        {/* Trường tên đăng nhập ẩn giúp trình quản lý mật khẩu gắn đúng tài khoản. */}
        <input type="text" name="username" autoComplete="username" className="sr-only" tabIndex={-1} aria-hidden="true" readOnly />
        <Field label="Mật khẩu hiện tại" error={errors.currentPassword}>
          {p => <input {...p} className="input" type="password" autoComplete="current-password" value={current} maxLength={128} onChange={e => setCurrent(e.target.value)} />}
        </Field>
        <Field label="Mật khẩu mới" hint="Ít nhất 8 ký tự." error={errors.newPassword}>
          {p => <input {...p} className="input" type="password" autoComplete="new-password" value={next} maxLength={128} onChange={e => setNext(e.target.value)} />}
        </Field>
        <div>
          <SubmitButton busy={busy}>Đổi mật khẩu</SubmitButton>
        </div>
      </form>
    </section>
  );
}

function DataCard({ user }: { user: User }) {
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const exportAll = async () => {
    setExporting(true);
    try {
      await download("/auth/me/export", "ledgerly-du-lieu.json");
      toast("Đã tải toàn bộ dữ liệu của bạn");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Không tải được dữ liệu.", "error");
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="s-data">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="s-data">
            Dữ liệu của bạn
          </h2>
          <p className="panel-sub">Bạn sở hữu dữ liệu: tải về bất cứ lúc nào, hoặc xóa vĩnh viễn.</p>
        </div>
      </div>
      <div className="setting-actions">
        <div>
          <strong>Tải toàn bộ dữ liệu (JSON)</strong>
          <p className="small muted">Giao dịch, danh mục, ngân sách và mục tiêu trong một tệp.</p>
        </div>
        <button type="button" className="btn" onClick={() => void exportAll()} disabled={exporting}>
          <Download size={16} aria-hidden="true" /> Tải về
        </button>
      </div>
      <div className="setting-actions danger-zone">
        <div>
          <strong>Xóa tài khoản</strong>
          <p className="small muted">Xóa vĩnh viễn tài khoản và mọi dữ liệu. Không thể khôi phục.</p>
        </div>
        <button type="button" className="btn btn-danger" onClick={() => setDeleting(true)}>
          <Trash2 size={16} aria-hidden="true" /> Xóa tài khoản
        </button>
      </div>
      <Dialog open={deleting} onClose={() => setDeleting(false)} title="Xóa tài khoản vĩnh viễn?" description={`Mọi giao dịch, ngân sách và mục tiêu của ${user.email} sẽ bị xóa ngay.`}>
        <DeleteForm onDone={() => setDeleting(false)} />
      </Dialog>
    </section>
  );
}

function DeleteForm({ onDone }: { onDone: () => void }) {
  const { signedOut } = useAuth();
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Nhập mật khẩu để xác nhận.");
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setError(undefined);
    setFormError(null);
    try {
      await api.del("/auth/me", { password });
      signedOut();
      toast("Tài khoản đã được xóa.", "info");
    } catch (err) {
      const r = errorsFrom(err);
      setError(r.fields.password);
      setFormError(r.fields.password ? null : r.message);
      setBusy(false);
      focusFirstInvalid(form.current);
    }
  };

  return (
    <form ref={form} className="dlg-form" onSubmit={submit} noValidate>
      <div className="dlg-body form">
        <FormError message={formError} />
        <Field label="Nhập mật khẩu để xác nhận" error={error}>
          {p => <input {...p} className="input" type="password" autoComplete="current-password" value={password} maxLength={128} onChange={e => setPassword(e.target.value)} data-autofocus="" />}
        </Field>
      </div>
      <div className="dlg-foot">
        <button type="button" className="btn" onClick={onDone}>
          Hủy
        </button>
        <SubmitButton busy={busy} className="btn btn-danger">
          Xóa vĩnh viễn
        </SubmitButton>
      </div>
    </form>
  );
}
