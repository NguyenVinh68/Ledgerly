import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type Kind = "success" | "error" | "info";
interface Item {
  id: number;
  kind: Kind;
  message: string;
}
type Push = (message: string, kind?: Kind) => void;

const ToastContext = createContext<Push>(() => {});
export const useToast = (): Push => useContext(ToastContext);

/** Thông báo tự viết: không cần thư viện, vùng aria-live luôn có mặt trong DOM nên trình đọc màn hình đọc được. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setItems(list => list.filter(t => t.id !== id));
  }, []);

  const push = useCallback<Push>(
    (message, kind = "success") => {
      const id = nextId.current++;
      setItems(list => [...list.slice(-3), { id, kind, message }]);
      timers.current.set(id, window.setTimeout(() => dismiss(id), kind === "error" ? 8000 : 4500));
    },
    [dismiss]
  );

  useEffect(() => {
    const map = timers.current;
    return () => map.forEach(t => window.clearTimeout(t));
  }, []);

  const value = useMemo(() => push, [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-host" aria-live="polite" aria-atomic="false">
        {items.map(t => (
          <div key={t.id} className={`toast${t.kind === "error" ? " toast-error" : ""}`} role={t.kind === "error" ? "alert" : "status"}>
            {t.kind === "error" ? <CircleAlert size={18} /> : t.kind === "info" ? <Info size={18} /> : <CircleCheck size={18} />}
            <span>{t.message}</span>
            <button type="button" aria-label="Đóng thông báo" onClick={() => dismiss(t.id)}>
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
