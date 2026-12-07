import { CircleAlert } from "lucide-react";
import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { formatMoney, groupDigits, parseMoney } from "@/lib/format";

export interface FieldControlProps {
  id: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}

/** Nhãn + ô nhập + gợi ý + lỗi, nối đúng id để trình đọc màn hình đọc được nhãn và lỗi của từng ô. */
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: string; children: (props: FieldControlProps) => ReactNode }) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      )}
      {error && (
        <p className="field-error" id={errorId}>
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  );
}

/** Nhóm lựa chọn (radio) có nhãn: dùng cho chip/segmented/biểu tượng/màu. */
export function Fieldset({ legend, error, children }: { legend: ReactNode; error?: string; children: ReactNode }) {
  return (
    <fieldset className="fieldset">
      <legend className="field-label">{legend}</legend>
      {children}
      {error && (
        <p className="field-error">
          <CircleAlert size={14} aria-hidden="true" />
          {error}
        </p>
      )}
    </fieldset>
  );
}

interface MoneyInputProps extends FieldControlProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  big?: boolean;
  autoFocus?: boolean;
}

/**
 * Ô nhập tiền kiểu Việt Nam: tự chèn dấu chấm hàng nghìn khi gõ ("1500000" → "1.500.000"),
 * hiểu cả cách viết tắt "1,5tr", "250k", "2tr5", và hiện số đã hiểu để người dùng kiểm tra trước khi lưu.
 * Cố ý KHÔNG đổi lại chữ khi mất tiêu điểm: dòng gợi ý biến mất sẽ kéo nút Lưu lên giữa lúc nhấn và nhả chuột,
 * khiến cú nhấp đầu tiên vào "Lưu" bị mất. Số được hiểu lại bằng parseMoney lúc gửi.
 */
export function MoneyInput({ value, onChange, placeholder = "0", big, autoFocus, ...aria }: MoneyInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  // Sau khi chèn dấu chấm, đặt lại con trỏ theo số chữ số đứng trước nó để sửa giữa chừng không bị nhảy.
  useLayoutEffect(() => {
    if (caret.current === null || !ref.current) return;
    const digitsBefore = caret.current;
    caret.current = null;
    let seen = 0;
    let pos = 0;
    while (pos < value.length && seen < digitsBefore) {
      if (/[\d,]/.test(value[pos]!)) seen++;
      pos++;
    }
    ref.current.setSelectionRange(pos, pos);
  }, [value]);

  const parsed = parseMoney(value);
  const hasUnit = /[a-zđ₫]/i.test(value);

  return (
    <>
      <div className="money-wrap">
        <input
          {...aria}
          ref={ref}
          className={`input input-money${big ? "" : " input-money-sm"}`}
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          data-autofocus={autoFocus ? "" : undefined}
          onChange={e => {
            const raw = e.target.value;
            if (/[a-zđ₫]/i.test(raw)) {
              onChange(raw);
              return;
            }
            const start = e.target.selectionStart ?? raw.length;
            caret.current = raw.slice(0, start).replace(/[^\d,]/g, "").length;
            onChange(groupDigits(raw));
          }}
        />
        <span className="money-unit" aria-hidden="true">
          ₫
        </span>
      </div>
      {hasUnit && parsed !== null && <p className="field-hint">= {formatMoney(parsed)}</p>}
    </>
  );
}

/** Đổi lỗi từ API thành lỗi theo từng trường + một thông báo chung. */
export function errorsFrom(error: unknown): { fields: Record<string, string>; message: string } {
  if (error instanceof ApiError) {
    const fields: Record<string, string> = {};
    for (const d of error.details) if (!(d.path in fields)) fields[d.path] = d.message;
    return { fields, message: error.message };
  }
  return { fields: {}, message: "Đã có lỗi xảy ra. Vui lòng thử lại." };
}

/** Đưa tiêu điểm tới ô lỗi đầu tiên sau khi gửi form thất bại. */
export function focusFirstInvalid(form: HTMLFormElement | null): void {
  requestAnimationFrame(() => form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="form-error" role="alert">
      <CircleAlert size={16} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
      <span>{message}</span>
    </div>
  );
}
