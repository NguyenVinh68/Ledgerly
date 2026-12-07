import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface Props {
  /** Nhãn đọc được cho nút mở (nút chỉ có biểu tượng). */
  label: string;
  button: ReactNode;
  buttonClassName?: string;
  /** Panel căn mép phải (mặc định) hay trái của nút. */
  align?: "end" | "start";
  children: (close: () => void) => ReactNode;
}

/** Bảng nổi nhỏ (chuông thông báo, menu người dùng): đóng bằng Esc, bấm ra ngoài hoặc chọn một mục; Esc trả tiêu điểm về nút. */
export function Popover({ label, button, buttonClassName = "btn btn-ghost btn-icon", align = "end", children }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="pop" ref={root}>
      <button ref={trigger} type="button" className={buttonClassName} aria-label={label} aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(o => !o)}>
        {button}
      </button>
      {open && (
        <div className={`pop-panel pop-${align}`} id={panelId} role="region" aria-label={label}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
