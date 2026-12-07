import { Download, FileSpreadsheet, Printer } from "lucide-react";
import { useMemo, useState } from "react";
import { savingsRate } from "@shared/compute";
import { addMonths, currentPeriod, localDateString, periodBounds } from "@shared/ledger";
import { useToast } from "@/app/toast";
import { CategoryBars } from "@/charts/CategoryBars";
import { MonthlyChart } from "@/charts/MonthlyChart";
import { TxRow } from "@/components/TxRow";
import { useTransactionDialog } from "@/components/TransactionDialog";
import { ApiError, download, qs } from "@/lib/api";
import { formatDate, formatMoney, formatPercent, formatSigned } from "@/lib/format";
import { useCategories, useReport } from "@/lib/queries";
import { Empty, ErrorState, PageHeader, PanelSkeleton, useDocumentTitle } from "@/ui/misc";

type Preset = "3" | "6" | "12" | "year" | "custom";
const PRESETS: { key: Preset; label: string }[] = [
  { key: "3", label: "3 tháng gần nhất" },
  { key: "6", label: "6 tháng gần nhất" },
  { key: "12", label: "12 tháng gần nhất" },
  { key: "year", label: "Năm nay" },
  { key: "custom", label: "Tùy chọn..." },
];

function boundsOf(preset: Preset, custom: { from: string; to: string }): { from: string; to: string } | null {
  const now = currentPeriod();
  if (preset === "year") return { from: `${now.slice(0, 4)}-01-01`, to: `${now.slice(0, 4)}-12-31` };
  if (preset === "custom") return custom.from && custom.to && custom.from <= custom.to ? custom : null;
  return { from: periodBounds(addMonths(now, -(Number(preset) - 1))).from, to: periodBounds(now).to };
}

export function ReportsPage() {
  useDocumentTitle("Báo cáo");
  const toast = useToast();
  const txDialog = useTransactionDialog();
  const { data: categories = [] } = useCategories();
  const [preset, setPreset] = useState<Preset>("6");
  const today = localDateString();
  const [custom, setCustom] = useState({ from: `${today.slice(0, 4)}-01-01`, to: today });
  const [categoryId, setCategoryId] = useState("");
  const [busy, setBusy] = useState<"xlsx" | "csv" | null>(null);

  const bounds = useMemo(() => boundsOf(preset, custom), [preset, custom]);
  const filters = bounds ? { ...bounds, categoryId: categoryId === "" ? undefined : categoryId === "none" ? ("none" as const) : Number(categoryId) } : null;
  const query = useReport(filters ?? { from: today, to: today });
  const customInvalid = preset === "custom" && !bounds;

  const exportFile = async (type: "xlsx" | "csv") => {
    if (!filters) return;
    setBusy(type);
    try {
      const params = { from: filters.from, to: filters.to, categoryId: filters.categoryId };
      if (type === "xlsx") await download(`/reports/export.xlsx${qs(params)}`, "ledgerly-bao-cao.xlsx");
      else await download(`/transactions/export.csv${qs(params)}`, "ledgerly-giao-dich.csv");
      toast(type === "xlsx" ? "Đã tải báo cáo Excel" : "Đã tải tệp CSV");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Không tải được tệp.", "error");
    } finally {
      setBusy(null);
    }
  };

  const r = query.data;
  const rate = r ? savingsRate(r.totals.income, r.totals.expense) : null;
  const monthsCount = Math.max(1, r?.months.length ?? 1);

  return (
    <>
      <PageHeader
        title="Báo cáo"
        subtitle="Xem thu chi theo khoảng thời gian, rồi xuất ra Excel, CSV hoặc PDF."
        actions={
          <div className="row-actions no-print">
            <button type="button" className="btn" onClick={() => void exportFile("xlsx")} disabled={!filters || busy !== null}>
              <FileSpreadsheet size={16} aria-hidden="true" /> Excel
            </button>
            <button type="button" className="btn" onClick={() => void exportFile("csv")} disabled={!filters || busy !== null}>
              <Download size={16} aria-hidden="true" /> CSV
            </button>
            <button type="button" className="btn" onClick={() => window.print()} disabled={!r}>
              <Printer size={16} aria-hidden="true" /> In / lưu PDF
            </button>
          </div>
        }
      />

      <form className="filters panel no-print" aria-label="Bộ lọc báo cáo" onSubmit={e => e.preventDefault()}>
        <div className="filter-row">
          <label className="filter">
            <span className="filter-label">Khoảng thời gian</span>
            <select className="select select-sm" value={preset} onChange={e => setPreset(e.target.value as Preset)}>
              {PRESETS.map(p => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {preset === "custom" && (
            <>
              <label className="filter">
                <span className="filter-label">Từ ngày</span>
                <input className="input input-sm" type="date" value={custom.from} max={custom.to || undefined} onChange={e => setCustom({ ...custom, from: e.target.value })} />
              </label>
              <label className="filter">
                <span className="filter-label">Đến ngày</span>
                <input className="input input-sm" type="date" value={custom.to} min={custom.from || undefined} onChange={e => setCustom({ ...custom, to: e.target.value })} />
              </label>
            </>
          )}
          <label className="filter">
            <span className="filter-label">Danh mục</span>
            <select className="select select-sm" value={categoryId} onChange={e => setCategoryId(e.target.value)}>
              <option value="">Tất cả danh mục</option>
              <option value="none">Chưa phân loại</option>
              {categories.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.kind === "expense" ? "chi" : "thu"})
                </option>
              ))}
            </select>
          </label>
        </div>
        {customInvalid && (
          <p className="field-error" role="alert">
            Chọn đủ hai ngày và ngày bắt đầu phải trước ngày kết thúc.
          </p>
        )}
      </form>

      {customInvalid ? null : query.isPending ? (
        <PanelSkeleton rows={5} />
      ) : query.isError ? (
        <div className="panel">
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : (
        <div className={`report${query.isPlaceholderData ? " is-stale" : ""}`}>
          <p className="print-only report-range">
            Báo cáo thu chi từ {formatDate(r!.from)} đến {formatDate(r!.to)}
          </p>
          <p className="report-range no-print muted small">
            {formatDate(r!.from)} đến {formatDate(r!.to)}
          </p>
          {r!.totals.count === 0 ? (
            <div className="panel">
              <Empty icon={<FileSpreadsheet size={26} />} title="Không có giao dịch trong khoảng này" action={<button type="button" className="btn" onClick={() => txDialog.open()}>Thêm giao dịch</button>}>
                Chọn khoảng thời gian khác hoặc bỏ lọc danh mục.
              </Empty>
            </div>
          ) : (
            <>
              <section className="tiles tiles-4" aria-label="Tổng hợp">
                <div className="tile">
                  <p className="tile-label">Thu nhập</p>
                  <p className="tile-value">{formatMoney(r!.totals.income)}</p>
                  <p className="delta delta-none">Trung bình {formatMoney(r!.totals.income / monthsCount)}/tháng</p>
                </div>
                <div className="tile">
                  <p className="tile-label">Chi tiêu</p>
                  <p className="tile-value">{formatMoney(r!.totals.expense)}</p>
                  <p className="delta delta-none">Trung bình {formatMoney(r!.totals.expense / monthsCount)}/tháng</p>
                </div>
                <div className="tile">
                  <p className="tile-label">Chênh lệch</p>
                  <p className="tile-value">{formatSigned(r!.totals.income - r!.totals.expense)}</p>
                  <p className="delta delta-none">{r!.totals.count.toLocaleString("vi-VN")} giao dịch</p>
                </div>
                <div className="tile">
                  <p className="tile-label">Tỷ lệ tiết kiệm</p>
                  <p className="tile-value">{rate === null ? "Chưa có" : formatPercent(rate)}</p>
                  <p className="delta delta-none">{rate === null ? "Không có khoản thu trong khoảng này" : "(Thu − chi) / thu"}</p>
                </div>
              </section>

              {r!.months.length > 1 && (
                <section className="panel" aria-labelledby="r-months">
                  <div className="panel-head">
                    <h2 className="panel-title" id="r-months">
                      Thu và chi theo tháng
                    </h2>
                  </div>
                  <MonthlyChart months={r!.months} caption={`Thu nhập và chi tiêu theo tháng từ ${formatDate(r!.from)} đến ${formatDate(r!.to)}`} />
                </section>
              )}

              <div className="grid-2">
                <section className="panel" aria-labelledby="r-exp">
                  <div className="panel-head">
                    <div>
                      <h2 className="panel-title" id="r-exp">
                        Chi tiêu theo danh mục
                      </h2>
                      <p className="panel-sub">Tổng {formatMoney(r!.totals.expense)}</p>
                    </div>
                  </div>
                  {r!.expenseByCategory.length ? <CategoryBars slices={r!.expenseByCategory} limit={8} /> : <p className="muted small">Không có khoản chi.</p>}
                </section>
                <section className="panel" aria-labelledby="r-inc">
                  <div className="panel-head">
                    <div>
                      <h2 className="panel-title" id="r-inc">
                        Thu nhập theo danh mục
                      </h2>
                      <p className="panel-sub">Tổng {formatMoney(r!.totals.income)}</p>
                    </div>
                  </div>
                  {r!.incomeByCategory.length ? <CategoryBars slices={r!.incomeByCategory} limit={8} /> : <p className="muted small">Không có khoản thu.</p>}
                </section>
              </div>

              {r!.topExpenses.length > 0 && (
                <section className="panel" aria-labelledby="r-top">
                  <div className="panel-head">
                    <div>
                      <h2 className="panel-title" id="r-top">
                        Khoản chi lớn nhất
                      </h2>
                      <p className="panel-sub">{r!.topExpenses.length} khoản cao nhất trong khoảng đã chọn</p>
                    </div>
                  </div>
                  <ul className="tx-list">
                    {r!.topExpenses.map(tx => (
                      <TxRow key={tx.id} tx={tx} onOpen={txDialog.open} showDate />
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
