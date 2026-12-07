import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { ApiError } from "@/lib/api";
import { AuthProvider, useAuth } from "@/app/auth";
import { Shell } from "@/app/Shell";
import { ToastProvider } from "@/app/toast";
import { TransactionDialogProvider } from "@/components/TransactionDialog";
import { ConfirmProvider } from "@/ui/Confirm";
import { AdminPage } from "@/pages/AdminPage";
import { LoginPage, RegisterPage } from "@/pages/AuthPages";
import { BudgetsPage } from "@/pages/BudgetsPage";
import { CategoriesPage } from "@/pages/CategoriesPage";
import { GoalsPage } from "@/pages/GoalsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { ReportsPage } from "@/pages/ReportsPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { TransactionsPage } from "@/pages/TransactionsPage";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      // Chỉ thử lại khi là lỗi mạng/máy chủ; lỗi 4xx (sai dữ liệu, không có quyền) thử lại cũng vô ích.
      retry: (count, error) => count < 2 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
  },
});

function Splash({ message, onRetry }: { message?: string | null; onRetry?: () => void }) {
  return (
    <div className="splash" role={message ? "alert" : "status"}>
      {message ? (
        <>
          <p>{message}</p>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            Thử lại
          </button>
        </>
      ) : (
        <span className="spinner" aria-label="Đang tải" />
      )}
    </div>
  );
}

function Routes() {
  const { status, errorMessage, retry } = useAuth();
  const [location] = useLocation();

  if (status === "loading") return <Splash />;
  if (status === "error") {
    return (
      <>
        <div role="alert" className="notice">
          {errorMessage} <button type="button" onClick={retry}>Thử kết nối lại</button>
        </div>
        {location === "/dang-ky" ? <RegisterPage /> : <LoginPage />}
      </>
    );
  }

  if (status === "anon") {
    return (
      <Switch>
        <Route path="/dang-nhap" component={LoginPage} />
        <Route path="/dang-ky" component={RegisterPage} />
        <Route>
          <Redirect to="/dang-nhap" replace />
        </Route>
      </Switch>
    );
  }

  if (location === "/dang-nhap" || location === "/dang-ky") return <Redirect to="/" replace />;

  return (
    <TransactionDialogProvider>
      <Shell>
        <Switch>
          <Route path="/" component={OverviewPage} />
          <Route path="/giao-dich" component={TransactionsPage} />
          <Route path="/ngan-sach" component={BudgetsPage} />
          <Route path="/muc-tieu" component={GoalsPage} />
          <Route path="/bao-cao" component={ReportsPage} />
          <Route path="/danh-muc" component={CategoriesPage} />
          <Route path="/cai-dat" component={SettingsPage} />
          <Route path="/quan-tri" component={AdminPage} />
          <Route component={NotFoundPage} />
        </Switch>
      </Shell>
    </TransactionDialogProvider>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <Routes />
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
