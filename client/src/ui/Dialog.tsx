import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  wide?: boolean;
  children: ReactNode;
}

/**
 * Hộp thoại dùng thẻ <dialog> gốc của trình duyệt: showModal() lo sẵn bẫy tiêu điểm, phím Esc,
 * vô hiệu hóa phần nền (inert) và trả tiêu điểm về nút đã mở. Nội dung chỉ được dựng khi mở,
 * nên mỗi lần mở là một form sạch. Phần tử có data-autofocus sẽ nhận tiêu điểm đầu tiên.
 */
export function Dialog({ open, onClose, title, description, wide, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`dlg${wide ? " dlg-wide" : ""}`}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onClose={onClose}
      // Nhấn vào nền mờ (chính phần tử dialog, vì phần nội dung phủ kín) thì đóng.
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {open && (
        <>
          <div className="dlg-head">
            <div>
              <h2 className="dlg-title" id={titleId}>
                {title}
              </h2>
              {description && (
                <p className="dlg-desc" id={descId}>
                  {description}
                </p>
              )}
            </div>
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Đóng" onClick={onClose}>
              <X size={18} />
            </button>
          </div>
          {children}
        </>
      )}
    </dialog>
  );
}
