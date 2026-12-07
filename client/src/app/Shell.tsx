import { Bell, ChartColumn, LayoutDashboard, LogOut, Plus, ReceiptText, Settings, ShieldCheck, Tags, Target, Wallet, TriangleAlert, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { budgetProgress, goalPlan } from "@shared/compute";
import { currentPeriod, localDateString } from "@shared/ledger";
import { Popover } from "@/components/Popover";
import { useTransactionDialog } from "@/components/TransactionDialog";
import { formatMoney } from "@/lib/format";
import { useBudgets, useGoals } from "@/lib/queries";
import { THEME_LABELS, useTheme, type ThemeChoice } from "./theme";
import { useAuth, useUser } from "./auth";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const PRIMARY: NavItem[] = [
  { to: "/", label: "Tổng quan", icon: LayoutDashboard },
  { to: "/giao-dich", label: "Giao dịch", icon: ReceiptText },
  { to: "/ngan-sach", label: "Ngân sách", icon: Wallet },
  { to: "/muc-tieu", label: "Mục tiêu", icon: Target },
  { to: "/bao-cao", label: "Báo cáo", icon: ChartColumn },
];

const isActive = (location: string, to: string) => (to === "/" ? location === "/" : location === to || location.startsWith(`${to}/`));

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--accent)" />
      <path d="M9 6v20M11.5 6v20" stroke="#ff7a7e" strokeWidth="1.2" opacity=".9" />
      <path d="M17 9v11h6" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
}

export function Shell({ children }: { children: ReactNode }) {
  const user = useUser();
  const [location] = useLocation();
  const txDialog = useTransactionDialog();
  const main = useRef<HTMLElement>(null);
  const firstRender = useRef(true);

  // Phím tắt N = thêm giao dịch (không kích hoạt khi đang gõ hay đang mở hộp thoại).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "n" || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || isTyping(e.target) || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      txDialog.open();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [txDialog]);

  // Chuyển trang kiểu SPA: đưa tiêu điểm về vùng nội dung để người dùng bàn phím/đọc màn hình biết trang đã đổi.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [location]);

  const secondary: NavItem[] = [
    { to: "/danh-muc", label: "Danh mục", icon: Tags },
    { to: "/cai-dat", label: "Cài đặt", icon: Settings },
    ...(user.role === "admin" ? [{ to: "/quan-tri", label: "Quản trị", icon: ShieldCheck }] : []),
  ];

  return (
    <div className="app">
      <a className="skip-link" href="#main" onClick={e => (e.preventDefault(), main.current?.focus())}>
        Bỏ qua điều hướng
      </a>

      <aside className="sidebar">
        <Link href="/" className="brand" aria-label="Ledgerly, về trang tổng quan">
          <Logo />
          <span className="brand-name">Ledgerly</span>
        </Link>
        <button type="button" className="btn btn-primary side-add" onClick={() => txDialog.open()}>
          <Plus size={18} aria-hidden="true" /> Thêm giao dịch <kbd>N</kbd>
        </button>
        <nav aria-label="Chính">
          <ul className="nav">
            {PRIMARY.map(item => (
              <NavLink key={item.to} item={item} active={isActive(location, item.to)} />
            ))}
          </ul>
        </nav>
        <nav aria-label="Quản lý" className="nav-secondary">
          <ul className="nav">
            {secondary.map(item => (
              <NavLink key={item.to} item={item} active={isActive(location, item.to)} />
            ))}
          </ul>
        </nav>
      </aside>

      <div className="app-body">
        <header className="topbar">
          <Link href="/" className="brand brand-mobile" aria-label="Ledgerly, về trang tổng quan">
            <Logo size={28} />
            <span className="brand-name">Ledgerly</span>
          </Link>
          <div className="topbar-actions">
            <Alerts />
            <UserMenu secondary={secondary} />
          </div>
        </header>
        <main id="main" ref={main} tabIndex={-1} className="main">
          {children}
        </main>
      </div>

      <nav className="tabbar" aria-label="Điều hướng nhanh">
        <ul>
          {PRIMARY.map(item => {
            const active = isActive(location, item.to);
            return (
              <li key={item.to}>
                <Link href={item.to} className={`tab${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>
                  <item.icon size={22} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <button type="button" className="fab" aria-label="Thêm giao dịch" onClick={() => txDialog.open()}>
        <Plus size={26} aria-hidden="true" />
      </button>
    </div>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <li>
      <Link href={item.to} className={`nav-link${active ? " is-active" : ""}`} aria-current={active ? "page" : undefined}>
        <item.icon size={19} aria-hidden="true" />
        {item.label}
      </Link>
    </li>
  );
}

/** Chuông: gom những gì cần chú ý ngay (ngân sách sắp hết/vượt, mục tiêu sắp tới hạn) từ dữ liệu đã có. */
function Alerts() {
  const period = currentPeriod();
  const today = localDateString();
  const budgets = useBudgets(period);
  const goals = useGoals();

  const items: { key: string; tone: "danger" | "warn"; text: string; to: string }[] = [];
  for (const b of budgets.data ?? []) {
    const p = budgetProgress(b);
    if (p.state === "over") items.push({ key: `b${b.id}`, tone: "danger", text: `${b.category.name} đã vượt ngân sách ${formatMoney(-p.remaining)}`, to: "/ngan-sach" });
    else if (p.state === "warn") items.push({ key: `b${b.id}`, tone: "warn", text: `${b.category.name} đã dùng ${p.pct}% ngân sách, còn ${formatMoney(p.remaining)}`, to: "/ngan-sach" });
  }
  for (const g of goals.data ?? []) {
    const plan = goalPlan(g, today);
    if (plan.overdue) items.push({ key: `g${g.id}`, tone: "danger", text: `Mục tiêu "${g.title}" đã quá hạn, còn thiếu ${formatMoney(plan.remaining)}`, to: "/muc-tieu" });
    else if (!plan.done && plan.daysLeft !== null && plan.daysLeft <= 14) items.push({ key: `g${g.id}`, tone: "warn", text: `Mục tiêu "${g.title}" còn ${plan.daysLeft} ngày, cần góp thêm ${formatMoney(plan.remaining)}`, to: "/muc-tieu" });
  }

  return (
    <Popover
      label={items.length ? `Thông báo, ${items.length} mục cần chú ý` : "Thông báo, không có mục nào cần chú ý"}
      button={
        <>
          <Bell size={20} aria-hidden="true" />
          {items.length > 0 && <span className="bell-badge" aria-hidden="true">{items.length}</span>}
        </>
      }
      buttonClassName="btn btn-ghost btn-icon bell"
    >
      {close => (
        <div className="pop-body">
          <h2 className="pop-title">Cần chú ý</h2>
          {items.length === 0 ? (
            <p className="muted small">Mọi thứ đang ổn: chưa có ngân sách nào sắp hết và chưa có mục tiêu nào sắp đến hạn.</p>
          ) : (
            <ul className="alert-list">
              {items.map(i => (
                <li key={i.key}>
                  <Link href={i.to} className={`alert alert-${i.tone}`} onClick={close}>
                    <TriangleAlert size={16} aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />
                    <span>{i.text}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Popover>
  );
}

function UserMenu({ secondary }: { secondary: NavItem[] }) {
  const user = useUser();
  const { logout } = useAuth();
  const [theme, setTheme] = useTheme();
  const initial = (user.name.trim()[0] ?? user.email[0] ?? "?").toUpperCase();

  return (
    <Popover label={`Tài khoản của ${user.name}`} button={<span className="avatar" aria-hidden="true">{initial}</span>} buttonClassName="btn btn-ghost btn-icon avatar-btn">
      {close => (
        <div className="pop-body">
          <div className="pop-user">
            <strong className="truncate">{user.name}</strong>
            <span className="muted small truncate">{user.email}</span>
          </div>
          <div className="pop-section">
            <p className="field-label" id="theme-label">
              Giao diện
            </p>
            <div className="seg seg-block" role="radiogroup" aria-labelledby="theme-label">
              {(["system", "light", "dark"] as ThemeChoice[]).map(t => (
                <label key={t}>
                  <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => setTheme(t)} />
                  <span>{THEME_LABELS[t]}</span>
                </label>
              ))}
            </div>
          </div>
          <ul className="pop-links only-mobile">
            {secondary.map(item => (
              <li key={item.to}>
                <Link href={item.to} className="pop-link" onClick={close}>
                  <item.icon size={18} aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" className="pop-link pop-logout" onClick={() => void logout()}>
            <LogOut size={18} aria-hidden="true" /> Đăng xuất
          </button>
        </div>
      )}
    </Popover>
  );
}
