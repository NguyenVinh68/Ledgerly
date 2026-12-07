import { ChevronLeft, ChevronRight, Download, Plus, ReceiptText, Search, SearchX, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { addDays, addMonths, currentPeriod, localDateString, periodBounds, type Kind } from "@shared/ledger";
import { useToast } from "@/app/toast";
import { useTransactionDialog } from "@/components/TransactionDialog";
import { TxRow } from "@/components/TxRow";
import { ApiError, download, qs } from "@/lib/api";
import { dayLabel, formatMoney, formatSigned } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { useCategories, useTransactions, type TxFilters } from "@/lib/queries";
import { Empty, ErrorState, PageHeader, PanelSkeleton, useDocumentTitle } from "@/ui/misc";

const PAGE_SIZE = 20;
type RangeKey = "month" | "last" | "30d" | "year" | "all" | "custom";

const RANGES: { key: RangeKey; label: string }[] = [
  { key: "month", label: "Tháng này" },
  { key: "last", label: "Tháng trước" },
  { key: "30d", label: "30 ngày qua" },
  { key: "year", label: "Năm nay" },
  { key: "all", label: "Tất cả" },
  { key: "custom", label: "Tùy chọn..." },
];

function boundsOf(key: RangeKey, custom: { from: string; to: string }): { from?: string; to?: string } {
  const today = localDateString();
  switch (key) {
    case "month": {
      const b = periodBounds(currentPeriod());
      return { from: b.from, to: b.to };
    }
    case "last": {
      const b = periodBounds(addMonths(currentPeriod(), -1));
      return { from: b.from, to: b.to };
    }
    case "30d":
      return { from: addDays(today, -29), to: today };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case "all":
      return {};
    case "custom":
      return { from: custom.from || undefined, to: custom.to || undefined };
  }
}

export function TransactionsPage() {
  useDocumentTitle("Giao dịch");
  const toast = useToast();
  const txDialog = useTransactionDialog();
  const { data: categories = [] } = useCategories();

  const [range, setRange] = useState<RangeKey>("month");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [kind, setKind] = useState<"" | Kind>("");
  const [categoryId, setCategoryId] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<NonNullable<TxFilters["sort"]>>("date_desc");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const q = useDebounced(search.trim(), 300);

  const filters = useMemo<TxFilters>(
    () => ({
      ...boundsOf(range, custom),
      kind: kind || undefined,
      categoryId: categoryId === "" ? undefined : categoryId === "none" ? "none" : Number(categoryId),
      q: q || undefined,
      sort,
    }),
    [range, custom, kind, categoryId, q, sort]
  );
  const customInvalid = range === "custom" && !!custom.from && !!custom.to && custom.from > custom.to;
  const query = useTransactions({ ...filters, limit: PAGE_SIZE, offset: page * PAGE_SIZE });

  /** Mọi thay đổi bộ lọc đưa về trang đầu để không rơi vào trang trống. */
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };

  const filtersActive = range !== "month" || kind !== "" || categoryId !== "" || search !== "";
  const reset = () => {
    setRange("month");
    setCustom({ from: "", to: "" });
    setKind("");
    setCategoryId("");
    setSearch("");
    setSort("date_desc");
    setPage(0);
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      await download(`/transactions/export.csv${qs({ ...filters })}`, "ledgerly-giao-dich.csv");
      toast("Đã tải tệp CSV");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Không tải được tệp.", "error");
    } finally {
      setExporting(false);
    }
  };

  const data = query.data;
  const groupByDay = sort === "date_desc" || sort === "date_asc";
  const today = localDateString();

  return (
    <>
      <PageHeader
        title="Giao dịch"
        subtitle="Tìm, lọc và chỉnh sửa mọi khoản thu chi."
        actions={
          <>
            <button type="button" className="btn" onClick={() => void exportCsv()} disabled={exporting || !data?.total}>
              <Download size={16} aria-hidden="true" /> Xuất CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={() => txDialog.open()}>
              <Plus size={18} aria-hidden="true" /> Thêm giao dịch
            </button>
          </>
        }
      />

      <form className="filters panel" role="search" aria-label="Bộ lọc giao dịch" onSubmit={e => e.preventDefault()}>
        <div className="filter-search">
          <Search size={18} aria-hidden="true" />
          <input className="input" type="search" placeholder="Tìm theo tên, ghi chú hoặc danh mục (gõ không dấu cũng được)" aria-label="Tìm giao dịch" value={search} onChange={e => change(setSearch)(e.target.value)} />
        </div>
        <div className="filter-row">
          <label className="filter">
            <span className="filter-label">Thời gian</span>
            <select className="select select-sm" value={range} onChange={e => change(setRange)(e.target.value as RangeKey)}>
              {RANGES.map(r => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          {range === "custom" && (
            <>
              <label className="filter">
                <span className="filter-label">Từ ngày</span>
                <input className="input input-sm" type="date" value={custom.from} max={custom.to || undefined} onChange={e => change(setCustom)({ ...custom, from: e.target.value })} />
              </label>
              <label className="filter">
                <span className="filter-label">Đến ngày</span>
                <input className="input input-sm" type="date" value={custom.to} min={custom.from || undefined} onChange={e => change(setCustom)({ ...custom, to: e.target.value })} />
              </label>
            </>
          )}
          <div className="filter">
            <span className="filter-label" id="kind-label">
              Loại
            </span>
            <div className="seg" role="radiogroup" aria-labelledby="kind-label">
              {([["", "Tất cả"], ["expense", "Chi"], ["income", "Thu"]] as const).map(([v, label]) => (
                <label key={v}>
                  <input type="radio" name="f-kind" value={v} checked={kind === v} onChange={() => change(setKind)(v)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>
          <label className="filter">
            <span className="filter-label">Danh mục</span>
            <select className="select select-sm" value={categoryId} onChange={e => change(setCategoryId)(e.target.value)}>
              <option value="">Tất cả danh mục</option>
              <option value="none">Chưa phân loại</option>
              <optgroup label="Chi tiêu">
                {categories.filter(c => c.kind === "expense").map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Thu nhập">
                {categories.filter(c => c.kind === "income").map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <label className="filter">
            <span className="filter-label">Sắp xếp</span>
            <select className="select select-sm" value={sort} onChange={e => change(setSort)(e.target.value as typeof sort)}>
              <option value="date_desc">Mới nhất trước</option>
              <option value="date_asc">Cũ nhất trước</option>
              <option value="amount_desc">Số tiền lớn nhất</option>
              <option value="amount_asc">Số tiền nhỏ nhất</option>
            </select>
          </label>
          {filtersActive && (
            <button type="button" className="btn btn-ghost btn-sm filter-reset" onClick={reset}>
              <X size={16} aria-hidden="true" /> Xóa bộ lọc
            </button>
          )}
        </div>
        {customInvalid && (
          <p className="field-error" role="alert">
            Ngày bắt đầu phải trước ngày kết thúc.
          </p>
        )}
      </form>

      {customInvalid ? null : query.isPending ? (
        <PanelSkeleton rows={6} />
      ) : query.isError ? (
        <div className="panel">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : (
        <div className={query.isPlaceholderData ? "is-stale" : undefined}>
          <dl className="summary-strip" aria-label="Tổng hợp theo bộ lọc">
            <div>
              <dt>Thu nhập</dt>
              <dd className="num money-in">{formatMoney(data!.totals.income)}</dd>
            </div>
            <div>
              <dt>Chi tiêu</dt>
              <dd className="num">{formatMoney(data!.totals.expense)}</dd>
            </div>
            <div>
              <dt>Chênh lệch</dt>
              <dd className="num">{formatSigned(data!.totals.income - data!.totals.expense)}</dd>
            </div>
            <div>
              <dt>Số giao dịch</dt>
              <dd className="num">{data!.total.toLocaleString("vi-VN")}</dd>
            </div>
          </dl>

          <div className="panel tx-panel">
            {data!.items.length === 0 ? (
              filtersActive ? (
                <Empty
                  icon={<SearchX size={26} />}
                  title="Không có giao dịch khớp bộ lọc"
                  action={
                    <button type="button" className="btn" onClick={reset}>
                      Xóa bộ lọc
                    </button>
                  }
                >
                  Thử mở rộng khoảng thời gian hoặc bỏ bớt điều kiện.
                </Empty>
              ) : (
                <Empty
                  icon={<ReceiptText size={26} />}
                  title="Chưa có giao dịch nào"
                  action={
                    <button type="button" className="btn btn-primary" onClick={() => txDialog.open()}>
                      <Plus size={18} aria-hidden="true" /> Thêm giao dịch
                    </button>
                  }
                >
                  Giao dịch bạn thêm sẽ hiện ở đây.
                </Empty>
              )
            ) : (
              <ul className="tx-list">
                {data!.items.map((tx, i, all) => (
                  <Fragment key={tx.id}>
                    {groupByDay && (i === 0 || all[i - 1]!.date !== tx.date) && (
                      <li className="tx-day" aria-hidden="true">
                        {dayLabel(tx.date, today)}
                      </li>
                    )}
                    <TxRow tx={tx} onOpen={txDialog.open} showDate={!groupByDay} />
                  </Fragment>
                ))}
              </ul>
            )}
          </div>

          {data!.total > PAGE_SIZE && (
            <nav className="pager" aria-label="Phân trang">
              <button type="button" className="btn btn-sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft size={16} aria-hidden="true" /> Trước
              </button>
              <span className="small muted num" aria-live="polite">
                {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, data!.total)} trong {data!.total.toLocaleString("vi-VN")}
              </span>
              <button type="button" className="btn btn-sm" disabled={(page + 1) * PAGE_SIZE >= data!.total} onClick={() => setPage(p => p + 1)}>
                Sau <ChevronRight size={16} aria-hidden="true" />
              </button>
            </nav>
          )}
        </div>
      )}
    </>
  );
}
