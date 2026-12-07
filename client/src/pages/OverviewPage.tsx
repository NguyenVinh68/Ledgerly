import { ArrowDownRight, ArrowUpRight, CircleCheck, Plus, ReceiptText, TriangleAlert, Wallet, Target } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { budgetProgress, dailyAllowance, forecastMonthExpense, goalPlan, savingsRate, changeRatio } from "@shared/compute";
import { currentPeriod, diffDays, localDateString } from "@shared/ledger";
import { useUser } from "@/app/auth";
import { CategoryBars } from "@/charts/CategoryBars";
import { DailyChart } from "@/charts/DailyChart";
import { Meter } from "@/charts/Meter";
import { MonthlyChart } from "@/charts/MonthlyChart";
import { PeriodNav } from "@/components/PeriodNav";
import { BudgetStatus } from "@/components/Status";
import { useTransactionDialog } from "@/components/TransactionDialog";
import { TxRow } from "@/components/TxRow";
import { formatMoney, formatPercent, formatPeriod, formatSigned } from "@/lib/format";
import { CategoryIcon } from "@/lib/icons";
import { useOverview } from "@/lib/queries";
import { Delta, Empty, ErrorState, PageHeader, PanelSkeleton, Skeleton, useDocumentTitle } from "@/ui/misc";

export function OverviewPage() {
  useDocumentTitle("Tổng quan");
  const user = useUser();
  const [period, setPeriod] = useState(currentPeriod());
  const { data, isPending, isError, error, refetch, isPlaceholderData } = useOverview(period);
  const txDialog = useTransactionDialog();
  const today = localDateString();
  const isCurrent = period === currentPeriod();

  const header = <PageHeader title={`Xin chào, ${user.name.split(" ").slice(-1)[0] ?? user.name}`} subtitle="Sổ thu chi của bạn trong tháng." actions={<PeriodNav period={period} onChange={setPeriod} />} />;

  if (isPending)
    return (
      <>
        {header}
        <div className="grid-overview" aria-busy="true">
          <div className="panel span-all">
            <Skeleton height={64} width="50%" />
          </div>
          <PanelSkeleton />
          <PanelSkeleton />
        </div>
      </>
    );
  if (isError)
    return (
      <>
        {header}
        <div className="panel">
          <ErrorState error={error} onRetry={() => void refetch()} />
        </div>
      </>
    );

  const { current, previous } = data;
  const net = current.income - current.expense;
  const prevNet = previous.income - previous.expense;
  const netDiff = net - prevNet;
  const rate = savingsRate(current.income, current.expense);
  const forecast = isCurrent ? forecastMonthExpense(current.expense, period, today) : null;
  const elapsed = diffDays(`${period}-01`, today) + 1;
  const hasAnything = current.count > 0 || data.months.some(m => m.income > 0 || m.expense > 0);

  const budgets = [...data.budgets].sort((a, b) => budgetProgress(b).ratio - budgetProgress(a).ratio);
  const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0);
  const budgetSpent = budgets.reduce((s, b) => s + b.spent, 0);
  const allowance = isCurrent && budgets.length ? dailyAllowance(budgetTotal - budgetSpent, period, today) : null;
  const goals = data.goals.filter(g => g.savedAmount < g.targetAmount).slice(0, 3);

  return (
    <>
      {header}
      {!hasAnything && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <Empty
            icon={<ReceiptText size={26} />}
            title="Sổ của bạn còn trống"
            action={
              <button type="button" className="btn btn-primary" onClick={() => txDialog.open()}>
                <Plus size={18} aria-hidden="true" /> Thêm giao dịch đầu tiên
              </button>
            }
          >
            Ghi khoản chi hoặc thu đầu tiên, các biểu đồ và ngân sách sẽ tự hiện ra. Có thể gõ nhanh số tiền như 50k hoặc 1,5tr.
          </Empty>
        </div>
      )}

      <div className={`grid-overview${isPlaceholderData ? " is-stale" : ""}`}>
        <section className="panel hero span-all" aria-labelledby="hero-label">
          <div className="hero-main">
            <p className="hero-label" id="hero-label">
              Còn lại trong {formatPeriod(period).toLowerCase()}
            </p>
            <p className="hero-figure">{formatSigned(net)}</p>
            <p className={`delta ${netDiff === 0 ? "delta-none" : netDiff > 0 ? "delta-good" : "delta-bad"}`}>
              {netDiff !== 0 && (netDiff > 0 ? <ArrowUpRight size={14} aria-hidden="true" /> : <ArrowDownRight size={14} aria-hidden="true" />)}
              <span>
                {netDiff === 0 ? "Bằng tháng trước" : `${netDiff > 0 ? "Cao hơn" : "Thấp hơn"} tháng trước ${formatMoney(Math.abs(netDiff))}`}
              </span>
            </p>
          </div>
          <div className="hero-side">
            {rate === null ? (
              <>
                <p className="hero-label">Tỷ lệ tiết kiệm</p>
                <p className="muted small">Chưa có khoản thu nào trong tháng, nên chưa tính được tỷ lệ tiết kiệm.</p>
              </>
            ) : (
              <>
                <div className="hero-rate">
                  <p className="hero-label">Tỷ lệ tiết kiệm</p>
                  <p className="hero-rate-value">{formatPercent(rate, 0)}</p>
                </div>
                <Meter ratio={Math.max(0, rate)} mark={user.savingsTarget} state={rate >= user.savingsTarget ? "ok" : "warn"} label={`Tỷ lệ tiết kiệm ${formatPercent(rate)}, mục tiêu ${formatPercent(user.savingsTarget)}`} />
                <p className="small muted hero-rate-note">
                  {rate >= user.savingsTarget ? <CircleCheck size={14} aria-hidden="true" /> : <TriangleAlert size={14} aria-hidden="true" />}
                  {rate >= user.savingsTarget ? "Đạt" : "Chưa đạt"} mục tiêu {formatPercent(user.savingsTarget)}
                </p>
              </>
            )}
          </div>
        </section>

        <section className="tiles span-all" aria-label="Số liệu trong tháng">
          <div className="tile">
            <p className="tile-label">Thu nhập</p>
            <p className="tile-value">{formatMoney(current.income)}</p>
            <Delta ratio={changeRatio(current.income, previous.income)} upIsGood label="tháng trước" />
          </div>
          <div className="tile">
            <p className="tile-label">Chi tiêu</p>
            <p className="tile-value">{formatMoney(current.expense)}</p>
            <Delta ratio={changeRatio(current.expense, previous.expense)} upIsGood={false} label="tháng trước" />
          </div>
          {forecast !== null ? (
            <div className="tile">
              <p className="tile-label">Dự báo chi cả tháng</p>
              <p className="tile-value">{formatMoney(forecast)}</p>
              <p className="delta delta-none">Theo nhịp chi trung bình {elapsed} ngày qua</p>
            </div>
          ) : (
            <div className="tile">
              <p className="tile-label">Số giao dịch</p>
              <p className="tile-value">{current.count.toLocaleString("vi-VN")}</p>
              <p className="delta delta-none">Trong {formatPeriod(period).toLowerCase()}</p>
            </div>
          )}
        </section>

        <section className="panel span-2" aria-labelledby="p-months">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="p-months">
                Thu và chi 12 tháng
              </h2>
              <p className="panel-sub">Bấm vào một tháng để xem chi tiết tháng đó.</p>
            </div>
          </div>
          <MonthlyChart months={data.months} selected={period} onSelect={setPeriod} height={270} caption="Thu nhập và chi tiêu theo tháng trong 12 tháng gần nhất" />
        </section>

        <section className="panel" aria-labelledby="p-cats">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="p-cats">
                Chi tiêu theo danh mục
              </h2>
              <p className="panel-sub">{formatPeriod(period)}</p>
            </div>
          </div>
          {data.expenseByCategory.length ? (
            <CategoryBars slices={data.expenseByCategory} />
          ) : (
            <Empty icon={<ReceiptText size={22} />} title="Chưa có khoản chi">
              Khi bạn ghi chi tiêu trong tháng này, từng danh mục sẽ xuất hiện ở đây.
            </Empty>
          )}
        </section>

        <section className="panel span-2" aria-labelledby="p-days">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="p-days">
                Chi tiêu từng ngày
              </h2>
              <p className="panel-sub">{formatPeriod(period)}</p>
            </div>
          </div>
          <DailyChart daily={data.daily} period={period} today={today} height={270} caption={`Chi tiêu từng ngày trong ${formatPeriod(period)}`} />
        </section>

        <section className="panel" aria-labelledby="p-budgets">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="p-budgets">
                Ngân sách
              </h2>
              <p className="panel-sub">{budgets.length ? `${formatMoney(budgetSpent)} / ${formatMoney(budgetTotal)}` : formatPeriod(period)}</p>
            </div>
            <Link href="/ngan-sach" className="link-btn">
              Xem tất cả
            </Link>
          </div>
          {budgets.length === 0 ? (
            <Empty icon={<Wallet size={22} />} title="Chưa đặt ngân sách">
              Đặt hạn mức cho từng danh mục để biết mình còn chi được bao nhiêu.
            </Empty>
          ) : (
            <>
              <ul className="mini-list">
                {budgets.slice(0, 4).map(b => {
                  const p = budgetProgress(b);
                  return (
                    <li key={b.id} className="mini-row">
                      <div className="mini-head">
                        <CategoryIcon icon={b.category.icon} color={b.category.color} size="sm" />
                        <span className="truncate">{b.category.name}</span>
                        <BudgetStatus state={p.state} />
                      </div>
                      <Meter ratio={p.ratio} state={p.state} size="sm" label={`${b.category.name}: đã dùng ${p.pct}% ngân sách`} />
                      <p className="small muted num">
                        {formatMoney(b.spent)} / {formatMoney(b.amount)}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {allowance !== null && (
                <p className="small muted allowance">{allowance > 0 ? `Để giữ trong hạn mức, mỗi ngày còn lại nên chi tối đa khoảng ${formatMoney(allowance)}.` : "Tổng các ngân sách đã dùng hết."}</p>
              )}
            </>
          )}
        </section>

        <section className="panel span-2" aria-labelledby="p-recent">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="p-recent">
                Giao dịch gần đây
              </h2>
              <p className="panel-sub">{formatPeriod(period)}</p>
            </div>
            <Link href="/giao-dich" className="link-btn">
              Xem tất cả
            </Link>
          </div>
          {data.recent.length === 0 ? (
            <Empty
              icon={<ReceiptText size={22} />}
              title="Chưa có giao dịch trong tháng này"
              action={
                <button type="button" className="btn" onClick={() => txDialog.open()}>
                  <Plus size={16} aria-hidden="true" /> Thêm giao dịch
                </button>
              }
            />
          ) : (
            <ul className="tx-list">
              {data.recent.map(tx => (
                <TxRow key={tx.id} tx={tx} onOpen={txDialog.open} showDate />
              ))}
            </ul>
          )}
        </section>

        <section className="panel" aria-labelledby="p-goals">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="p-goals">
                Mục tiêu tiết kiệm
              </h2>
            </div>
            <Link href="/muc-tieu" className="link-btn">
              Xem tất cả
            </Link>
          </div>
          {goals.length === 0 ? (
            <Empty icon={<Target size={22} />} title="Chưa có mục tiêu đang chạy">
              Đặt một mục tiêu như quỹ khẩn cấp hay chuyến đi, rồi góp dần từng tháng.
            </Empty>
          ) : (
            <ul className="mini-list">
              {goals.map(g => {
                const plan = goalPlan(g, today);
                return (
                  <li key={g.id} className="mini-row">
                    <div className="mini-head">
                      <CategoryIcon icon={g.icon} color={g.color} size="sm" />
                      <span className="truncate">{g.title}</span>
                      <span className="small num muted">{plan.pct}%</span>
                    </div>
                    <Meter ratio={plan.ratio} color={g.color} size="sm" label={`${g.title}: đạt ${plan.pct}%`} />
                    <p className="small muted num">
                      {formatMoney(g.savedAmount)} / {formatMoney(g.targetAmount)}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
