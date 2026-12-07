import { ChevronLeft, ChevronRight, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { AdminUser } from "@shared/types";
import { useUser } from "@/app/auth";
import { useToast } from "@/app/toast";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { useAdminOverview, useAdminUsers, useInvalidate } from "@/lib/queries";
import { useConfirm } from "@/ui/Confirm";
import { errorsFrom } from "@/ui/fields";
import { Empty, ErrorState, PageHeader, PanelSkeleton, useDocumentTitle } from "@/ui/misc";

const PAGE_SIZE = 20;

export function AdminPage() {
  useDocumentTitle("Quản trị");
  const me = useUser();
  const toast = useToast();
  const confirm = useConfirm();
  const invalidate = useInvalidate();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const q = useDebounced(search.trim(), 300);
  const stats = useAdminOverview();
  const users = useAdminUsers({ q, limit: PAGE_SIZE, offset: page * PAGE_SIZE });

  // Quyền thật nằm ở server (mọi route /api/admin đều kiểm tra); đây chỉ là giao diện cho người không phải quản trị.
  if (me.role !== "admin")
    return (
      <div className="panel">
        <Empty icon={<ShieldCheck size={26} />} title="Bạn không có quyền xem trang này">
          Trang quản trị chỉ dành cho quản trị viên.
        </Empty>
      </div>
    );

  const update = async (u: AdminUser, patch: { role?: "user" | "admin"; isActive?: boolean }, message: string) => {
    try {
      await api.patch(`/admin/users/${u.id}`, patch);
      await invalidate.admin();
      toast(message);
    } catch (e) {
      toast(errorsFrom(e).message, "error");
    }
  };

  const toggleActive = async (u: AdminUser) => {
    if (u.isActive) {
      const ok = await confirm({ title: `Khóa tài khoản ${u.email}?`, message: "Người này sẽ bị đăng xuất ngay và không đăng nhập lại được cho đến khi bạn mở khóa. Dữ liệu vẫn được giữ.", confirmLabel: "Khóa tài khoản", danger: true });
      if (!ok) return;
    }
    await update(u, { isActive: !u.isActive }, u.isActive ? "Đã khóa tài khoản" : "Đã mở khóa tài khoản");
  };

  const changeRole = async (u: AdminUser, role: "user" | "admin") => {
    if (role === "admin") {
      const ok = await confirm({ title: `Cấp quyền quản trị cho ${u.email}?`, message: "Người này sẽ xem được số liệu tổng và khóa/mở khóa tài khoản người khác. Họ không xem được giao dịch của bạn hay của ai khác.", confirmLabel: "Cấp quyền quản trị" });
      if (!ok) return;
    }
    await update(u, { role }, role === "admin" ? "Đã cấp quyền quản trị" : "Đã thu hồi quyền quản trị");
  };

  const s = stats.data;
  const data = users.data;
  return (
    <>
      <PageHeader title="Quản trị" subtitle="Số liệu hệ thống và quản lý tài khoản. Quản trị viên không đọc được nội dung giao dịch của người dùng." />

      <section className="tiles tiles-4" aria-label="Số liệu hệ thống">
        {stats.isError ? (
          <div className="panel" style={{ gridColumn: "1 / -1" }}>
            <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
          </div>
        ) : (
          (
            [
              ["Tài khoản", s?.users],
              ["Đang hoạt động", s?.activeUsers],
              ["Quản trị viên", s?.admins],
              ["Mới trong 7 ngày", s?.newUsers7d],
              ["Giao dịch", s?.transactions],
              ["Ngân sách", s?.budgets],
              ["Mục tiêu", s?.goals],
            ] as const
          ).map(([label, value]) => (
            <div className="tile" key={label}>
              <p className="tile-label">{label}</p>
              <p className="tile-value">{value === undefined ? "…" : value.toLocaleString("vi-VN")}</p>
            </div>
          ))
        )}
      </section>

      <section className="panel" aria-labelledby="a-users" style={{ marginTop: 16 }}>
        <div className="panel-head">
          <div>
            <h2 className="panel-title" id="a-users">
              Tài khoản
            </h2>
            <p className="panel-sub">{data ? `${data.total.toLocaleString("vi-VN")} tài khoản` : "Đang tải"}</p>
          </div>
          <div className="filter-search" style={{ maxWidth: 320 }}>
            <Search size={18} aria-hidden="true" />
            <input
              className="input input-sm"
              type="search"
              placeholder="Tìm theo email hoặc tên"
              aria-label="Tìm tài khoản"
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </div>
        </div>
        {users.isPending ? (
          <PanelSkeleton rows={4} />
        ) : users.isError ? (
          <ErrorState error={users.error} onRetry={() => void users.refetch()} />
        ) : data!.items.length === 0 ? (
          <Empty icon={<Search size={22} />} title="Không tìm thấy tài khoản nào" />
        ) : (
          <div className={`table-scroll${users.isPlaceholderData ? " is-stale" : ""}`}>
            <table className="table admin-table">
              <caption className="sr-only">Danh sách tài khoản</caption>
              <thead>
                <tr>
                  <th scope="col">Tài khoản</th>
                  <th scope="col">Quyền</th>
                  <th scope="col" className="num-col">
                    Giao dịch
                  </th>
                  <th scope="col">Đăng nhập gần nhất</th>
                  <th scope="col">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {data!.items.map(u => {
                  const self = u.id === me.id;
                  return (
                    <tr key={u.id}>
                      <th scope="row">
                        <span className="truncate admin-name">{u.name}</span>
                        <span className="small muted truncate admin-email">{u.email}</span>
                      </th>
                      <td>
                        <select
                          className="select select-sm"
                          aria-label={`Quyền của ${u.email}`}
                          value={u.role}
                          disabled={self}
                          title={self ? "Bạn không thể đổi quyền của chính mình" : undefined}
                          onChange={e => void changeRole(u, e.target.value as "user" | "admin")}
                        >
                          <option value="user">Người dùng</option>
                          <option value="admin">Quản trị viên</option>
                        </select>
                      </td>
                      <td className="num-col num">{u.transactionCount.toLocaleString("vi-VN")}</td>
                      <td className="small muted nowrap">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Chưa đăng nhập"}</td>
                      <td>
                        <div className="row-actions">
                          <span className={`badge ${u.isActive ? "badge-good" : "badge-danger"}`}>{u.isActive ? "Hoạt động" : "Đã khóa"}</span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={self}
                            title={self ? "Bạn không thể khóa chính mình" : undefined}
                            aria-label={`${u.isActive ? "Khóa" : "Mở khóa"} tài khoản ${u.email}`}
                            onClick={() => void toggleActive(u)}
                          >
                            {u.isActive ? "Khóa" : "Mở khóa"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > PAGE_SIZE && (
          <nav className="pager" aria-label="Phân trang tài khoản">
            <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
              <ChevronLeft size={16} aria-hidden="true" /> Trước
            </button>
            <span className="small muted num" aria-live="polite">
              {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, data.total)} trong {data.total}
            </span>
            <button type="button" className="btn btn-sm" disabled={(page + 1) * PAGE_SIZE >= data.total} onClick={() => setPage(p => p + 1)}>
              Sau <ChevronRight size={16} aria-hidden="true" />
            </button>
          </nav>
        )}
      </section>
    </>
  );
}
