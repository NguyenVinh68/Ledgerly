import { Eye, EyeOff } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Logo } from "@/app/Shell";
import { useAuth } from "@/app/auth";
import { Field, FormError, errorsFrom, focusFirstInvalid, type FieldControlProps } from "@/ui/fields";
import { SubmitButton, useDocumentTitle } from "@/ui/misc";

/** Trang giấy kẻ ô minh họa một dòng sổ cái: chỉ để trang trí, ẩn khỏi trình đọc màn hình. */
function LedgerSheet() {
  return (
    <div className="sheet" aria-hidden="true">
      <div className="sheet-row">
        <span>Cà phê sáng</span>
        <span className="num">−35.000</span>
      </div>
      <div className="sheet-row">
        <span>Tiền điện</span>
        <span className="num">−640.000</span>
      </div>
      <div className="sheet-row">
        <span>Lương tháng 12</span>
        <span className="num sheet-in">+18.500.000</span>
      </div>
      <div className="sheet-row sheet-total">
        <span>Còn lại</span>
        <span className="num">17.825.000</span>
      </div>
    </div>
  );
}

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="brand">
          <Logo size={36} />
          <span className="brand-name">Ledgerly</span>
        </div>
        <div>
          <h2 className="auth-claim">Sổ thu chi của riêng bạn.</h2>
          <p className="auth-claim-sub">Ghi từng khoản, đặt hạn mức, nhìn thấy tiền đi đâu. Dữ liệu nằm trên máy chủ của bạn.</p>
        </div>
        <LedgerSheet />
      </aside>
      <main id="main" className="auth-main">
        <div className="auth-card">
          <div className="brand auth-brand-mobile">
            <Logo size={32} />
            <span className="brand-name">Ledgerly</span>
          </div>
          <h1 className="auth-title">{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
          <p className="auth-switch">{footer}</p>
        </div>
      </main>
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, ...aria }: FieldControlProps & { value: string; onChange: (v: string) => void; autoComplete: string }) {
  const [shown, setShown] = useState(false);
  return (
    <div className="pw-wrap">
      <input {...aria} className="input" type={shown ? "text" : "password"} value={value} autoComplete={autoComplete} maxLength={128} onChange={e => onChange(e.target.value)} />
      <button type="button" className="pw-toggle" aria-label={shown ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={shown} onClick={() => setShown(s => !s)}>
        {shown ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  );
}

export function LoginPage() {
  useDocumentTitle("Đăng nhập");
  const { login } = useAuth();
  const [, navigate] = useLocation();
  const form = useRef<HTMLFormElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!email.trim()) local.email = "Nhập email của bạn.";
    if (!password) local.password = "Nhập mật khẩu.";
    if (Object.keys(local).length) {
      setErrors(local);
      setFormError(null);
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      await login(email.trim(), password);
      navigate("/");
    } catch (error) {
      const r = errorsFrom(error);
      setErrors(r.fields);
      setFormError(Object.keys(r.fields).length ? null : r.message);
      setBusy(false);
      focusFirstInvalid(form.current);
    }
  };

  return (
    <AuthLayout
      title="Đăng nhập"
      subtitle="Chào mừng quay lại. Nhập email và mật khẩu để mở sổ của bạn."
      footer={
        <>
          Chưa có tài khoản? <Link href="/dang-ky">Tạo tài khoản</Link>
        </>
      }
    >
      <form ref={form} className="form" onSubmit={submit} noValidate>
        <FormError message={formError} />
        <Field label="Email" error={errors.email}>
          {p => <input {...p} className="input" type="email" autoComplete="username" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} autoFocus />}
        </Field>
        <Field label="Mật khẩu" error={errors.password}>
          {p => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="current-password" />}
        </Field>
        <SubmitButton busy={busy}>Đăng nhập</SubmitButton>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  useDocumentTitle("Tạo tài khoản");
  const { register } = useAuth();
  const [, navigate] = useLocation();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!name.trim()) local.name = "Nhập tên hiển thị.";
    if (!email.trim()) local.email = "Nhập email của bạn.";
    if (password.length < 8) local.password = "Mật khẩu cần ít nhất 8 ký tự.";
    if (Object.keys(local).length) {
      setErrors(local);
      setFormError(null);
      focusFirstInvalid(form.current);
      return;
    }
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      await register({ name: name.trim(), email: email.trim(), password });
      navigate("/");
    } catch (error) {
      const r = errorsFrom(error);
      setErrors(r.fields);
      setFormError(Object.keys(r.fields).length ? null : r.message);
      setBusy(false);
      focusFirstInvalid(form.current);
    }
  };

  return (
    <AuthLayout
      title="Tạo tài khoản"
      subtitle="Mất chưa đến một phút. Mỗi tài khoản có sổ riêng, người khác không xem được."
      footer={
        <>
          Đã có tài khoản? <Link href="/dang-nhap">Đăng nhập</Link>
        </>
      }
    >
      <form ref={form} className="form" onSubmit={submit} noValidate>
        <FormError message={formError} />
        <Field label="Tên hiển thị" error={errors.name}>
          {p => <input {...p} className="input" autoComplete="name" value={name} maxLength={100} onChange={e => setName(e.target.value)} autoFocus />}
        </Field>
        <Field label="Email" error={errors.email}>
          {p => <input {...p} className="input" type="email" autoComplete="username" inputMode="email" value={email} onChange={e => setEmail(e.target.value)} />}
        </Field>
        <Field label="Mật khẩu" hint="Ít nhất 8 ký tự. Một cụm từ dài dễ nhớ an toàn hơn một chuỗi ngắn đầy ký hiệu." error={errors.password}>
          {p => <PasswordInput {...p} value={password} onChange={setPassword} autoComplete="new-password" />}
        </Field>
        <SubmitButton busy={busy}>Tạo tài khoản</SubmitButton>
      </form>
    </AuthLayout>
  );
}
