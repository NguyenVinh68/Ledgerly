import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { Dialog } from "./Dialog";

interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  /** Hành động không hoàn tác được (xóa...) → nút đỏ. */
  danger?: boolean;
}
type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm>(() => Promise.resolve(false));
export const useConfirm = (): Confirm => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok); // chỉ giải quyết một lần; lần gọi thứ hai (do onClose của dialog) là no-op
    resolver.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback<Confirm>(opts => {
    resolver.current?.(false);
    return new Promise<boolean>(resolve => {
      resolver.current = resolve;
      setOptions(opts);
    });
  }, []);

  const value = useMemo(() => confirm, [confirm]);
  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog open={options !== null} onClose={() => settle(false)} title={options?.title ?? ""}>
        <div className="dlg-body">
          <p>{options?.message}</p>
        </div>
        <div className="dlg-foot">
          <button type="button" className="btn" onClick={() => settle(false)}>
            Hủy
          </button>
          <button type="button" className={`btn ${options?.danger ? "btn-danger" : "btn-primary"}`} data-autofocus onClick={() => settle(true)}>
            {options?.confirmLabel}
          </button>
        </div>
      </Dialog>
    </ConfirmContext.Provider>
  );
}
