import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@shared/types";
import { ApiError, api, setUnauthorizedHandler } from "@/lib/api";

type Status = "loading" | "authed" | "anon" | "error";

interface AuthValue {
  status: Status;
  user: User | null;
  errorMessage: string | null;
  retry: () => void;
  login: (email: string, password: string) => Promise<void>;
  register: (input: { email: string; name: string; password: string }) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
  /** Gọi sau khi xóa tài khoản: xóa mọi dữ liệu cache và quay về trang đăng nhập. */
  signedOut: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải nằm trong <AuthProvider>.");
  return ctx;
}

/** Trong vùng đã đăng nhập: luôn có user. */
export function useUser(): User {
  const { user } = useAuth();
  if (!user) throw new Error("useUser chỉ dùng trong vùng đã đăng nhập.");
  return user;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [user, setUserState] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    api
      .get<{ user: User }>("/auth/me", { silent401: true })
      .then(r => {
        if (cancelled) return;
        setUserState(r.user);
        setStatus("authed");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 401) {
          setStatus("anon");
        } else {
          // Mất mạng hoặc máy chủ lỗi: KHÔNG coi là đã đăng xuất, để người dùng thử lại.
          setErrorMessage(e instanceof Error ? e.message : "Không tải được phiên đăng nhập.");
          setStatus("error");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const signedOut = useCallback(() => {
    qc.clear();
    setUserState(null);
    setStatus("anon");
  }, [qc]);

  // Phiên hết hạn giữa chừng (401 từ bất kỳ API nào): quay về đăng nhập, không để trang trắng.
  useEffect(() => {
    setUnauthorizedHandler(signedOut);
    return () => setUnauthorizedHandler(null);
  }, [signedOut]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      errorMessage,
      retry: () => setAttempt(n => n + 1),
      async login(email, password) {
        const r = await api.post<{ user: User }>("/auth/login", { email, password }, { silent401: true });
        qc.clear();
        setUserState(r.user);
        setStatus("authed");
      },
      async register(input) {
        const r = await api.post<{ user: User }>("/auth/register", input, { silent401: true });
        qc.clear();
        setUserState(r.user);
        setStatus("authed");
      },
      async logout() {
        try {
          await api.post("/auth/logout");
        } catch {
          /* dù server không trả lời, vẫn xóa trạng thái cục bộ; cookie sẽ tự hết hạn */
        }
        signedOut();
      },
      setUser: setUserState,
      signedOut,
    }),
    [status, user, errorMessage, qc, signedOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
