import React from 'react';
import {
  ArrowLeftRight,
  ChevronRight,
  HandCoins,
  Plus,
  Settings,
  Trash2,
  Wallet,
} from 'lucide-react';
import { formatMoney, formatRateDescription } from '../engine/currency';
import type { TripSettlementReport } from '../engine/settlement';
import type { ExpenseTransaction, Trip } from '../types';
import { MemberAvatar } from './MemberAvatar';

interface TripHomeTabProps {
  trip: Trip;
  report: TripSettlementReport;
  onAddExpense: () => void;
  onAddLoan: () => void;
  onAddRepayment: () => void;
  onOpenSettings: () => void;
  onCreateNewTrip: () => void;
  onDeleteSampleTrip?: () => void;
  onNavigateTab: (tab: 'home' | 'history' | 'fund' | 'settlement') => void;
  onEditExpense: (tx: ExpenseTransaction) => void;
}

export const TripHomeTab: React.FC<TripHomeTabProps> = ({
  trip,
  report,
  onAddExpense,
  onAddLoan,
  onAddRepayment,
  onOpenSettings,
  onCreateNewTrip,
  onDeleteSampleTrip,
  onNavigateTab,
  onEditExpense,
}) => {
  const fmt = (minor: number) =>
    formatMoney(minor, trip.baseCurrency, trip.customCurrencies);

  const recentExpenses = trip.transactions
    .filter((t): t is ExpenseTransaction => t.type === 'expense')
    .slice()
    .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
    .slice(0, 5);

  const getPayerLabel = (tx: ExpenseTransaction) => {
    if (tx.payerType === 'member') {
      return trip.members.find((m) => m.id === tx.payerId)?.name ?? '알 수 없음';
    }
    const w = trip.wallets.find((x) => x.id === tx.payerId);
    return w ? `공금(${w.name})` : '공금';
  };

  const dateRange =
    trip.startDate || trip.endDate
      ? `${trip.startDate ?? ''} ~ ${trip.endDate ?? ''}`.trim()
      : '기간 미지정';

  return (
    <div className="space-y-6">
      {trip.isSample && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF] px-4 py-3.5 text-sm">
          <div className="text-[#5C4916] leading-relaxed">
            <strong className="text-[#1B2A3D]">예시 모임</strong>
            <span className="mx-1.5">·</span>
            <span>기능 체험을 위한 샘플 데이터입니다. 확인 후 삭제하거나 새 모임을 시작해보세요.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onCreateNewTrip}
              className="min-h-[40px] rounded-xl bg-[#1B2A3D] px-3.5 text-sm font-semibold text-white hover:bg-[#273B54]"
            >
              내 여행 만들기
            </button>
            {onDeleteSampleTrip && (
              <button
                type="button"
                onClick={onDeleteSampleTrip}
                className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[#F6C8DB] bg-white px-3 text-sm font-semibold text-[#B83268] hover:bg-[#FFF0F6]"
              >
                <Trash2 className="h-4 w-4" />
                예시 삭제
              </button>
            )}
          </div>
        </div>
      )}

      {/* Desktop 2-col split: Hero overview + Quick Actions | Participant summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Left Column */}
        <div className="space-y-6 lg:col-span-7">
          {/* Hero Card */}
          <section className="rounded-3xl border border-[#CBE2F5] bg-white p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#4E6278] leading-relaxed">
                  <span>{dateRange}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>참여 {trip.members.filter((m) => m.active).length}명</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>기준 통화 {trip.baseCurrency}</span>
                </div>
                <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[#1B2A3D] sm:text-3xl break-words">
                  {trip.name}
                </h1>
              </div>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#CBE2F5] bg-[#EAF5FF] text-[#145987] hover:bg-[#DCF0FF] hover:text-[#1B2A3D]"
                aria-label="모임 및 환율 설정"
              >
                <Settings className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3.5">
              <div className="min-w-0 rounded-2xl border border-[#CBE2F5] bg-[#EAF5FF] p-4">
                <div className="text-sm font-medium text-[#4E6278]">총 여행 경비</div>
                <div className="mt-1 font-display text-xl font-extrabold text-[#1B2A3D] tabular-nums break-words sm:text-3xl">
                  {fmt(report.totalTripExpenseMinor)}
                </div>
              </div>
              <div className="min-w-0 rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF] p-4">
                <div className="text-sm font-medium text-[#6B5310]">남은 공금 잔액</div>
                <button
                  type="button"
                  onClick={() => onNavigateTab('fund')}
                  className="mt-1 text-left font-display text-xl font-bold text-[#855A00] tabular-nums break-words hover:underline sm:text-2xl"
                >
                  {trip.wallets.length > 0
                    ? fmt(report.totalFundRemainingMinor)
                    : '공금 없음'}
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onAddExpense}
                className="flex min-h-[50px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#1D70A6] px-5 py-2 text-base font-bold text-white transition-colors hover:bg-[#165A87]"
              >
                <Plus className="h-5 w-5 shrink-0" />
                <span>빠른 지출 추가</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('settlement')}
                className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-2xl border-2 border-[#E36495] bg-[#FFF0F6] px-4 py-2 text-base font-bold text-[#A82A5D] transition-colors hover:bg-[#FFE3EE]"
              >
                <span>정산 결과 보기</span>
              </button>
            </div>
          </section>

          {/* Quick Secondary Actions */}
          <section className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={onAddLoan}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#CBE2F5] bg-[#EAF5FF] px-2 py-2.5 text-center text-xs sm:text-sm leading-snug font-semibold text-[#1B2A3D] hover:bg-[#DCF0FF]"
            >
              <HandCoins className="h-5 w-5 shrink-0 text-[#145987]" />
              <span>개인 간 대여</span>
            </button>
            <button
              type="button"
              onClick={onAddRepayment}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#F6C8DB] bg-[#FFF0F6] px-2 py-2.5 text-center text-xs sm:text-sm leading-snug font-semibold text-[#1B2A3D] hover:bg-[#FFE3EE]"
            >
              <ArrowLeftRight className="h-5 w-5 shrink-0 text-[#B83268]" />
              <span>중간 정산</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('fund')}
              className="flex min-h-[76px] flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF] px-2 py-2.5 text-center text-xs sm:text-sm leading-snug font-semibold text-[#1B2A3D] hover:bg-[#FFF1C2]"
            >
              <Wallet className="h-5 w-5 shrink-0 text-[#855A00]" />
              <span>공금 관리</span>
            </button>
          </section>

          {/* Recent Expenses */}
          <section className="rounded-3xl border border-[#CBE2F5] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#1B2A3D]">최근 지출</h2>
              <button
                type="button"
                onClick={() => onNavigateTab('history')}
                className="inline-flex min-h-[40px] items-center gap-1 text-sm font-semibold text-[#4E6278] hover:text-[#1D70A6]"
              >
                전체 보기
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {recentExpenses.length === 0 ? (
              <div className="py-10 text-center text-base text-[#4E6278]">
                아직 등록된 지출이 없습니다. 첫 지출을 기록해보세요.
              </div>
            ) : (
              <div className="mt-3 divide-y divide-[#E7F1FA]">
                {recentExpenses.map((tx) => {
                  const isForeign =
                    tx.currency.toUpperCase() !== trip.baseCurrency.toUpperCase();
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() => onEditExpense(tx)}
                      className="flex w-full min-h-[68px] items-start justify-between gap-3 py-3.5 text-left transition-colors hover:bg-[#F4FAFF] rounded-xl px-2 -mx-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-base font-bold text-[#1B2A3D] leading-snug break-words">
                          {tx.title}
                        </div>
                        <div className="mt-1 text-sm text-[#4E6278] leading-snug break-words">
                          <span>{tx.category}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{getPayerLabel(tx)} 결제</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{tx.dateTime.slice(0, 10)}</span>
                        </div>
                        {isForeign && (
                          <div className="mt-1 text-xs text-[#4E6278] leading-snug break-words">
                            적용 환율:{' '}
                            {formatRateDescription(
                              tx.currency,
                              trip.baseCurrency,
                              tx.rateSnapshot,
                              trip.customCurrencies
                            )}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0 tabular-nums">
                        {isForeign ? (
                          <>
                            <div className="text-sm font-semibold text-[#4E6278]">
                              {formatMoney(
                                tx.originalAmountMinor,
                                tx.currency,
                                trip.customCurrencies
                              )}
                            </div>
                            <div className="text-base font-bold text-[#1B2A3D]">
                              {fmt(tx.settlementAmountMinor)}
                            </div>
                          </>
                        ) : (
                          <div className="text-base font-bold text-[#1B2A3D]">
                            {fmt(tx.settlementAmountMinor)}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right Column: Participant Profiles & Expected Burden */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-3xl border border-[#CBE2F5] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-[#1B2A3D]">
                참여자별 예상 부담액
              </h2>
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[36px] text-sm font-semibold text-[#1D70A6] hover:underline"
              >
                인원 관리
              </button>
            </div>

            <div className="mt-4 divide-y divide-[#E7F1FA]">
              {report.memberSummaries.map((ms) => {
                const statusText =
                  ms.netBalanceMinor > 0
                    ? `받을 돈 ${fmt(ms.netBalanceMinor)}`
                    : ms.netBalanceMinor < 0
                      ? `보낼 돈 ${fmt(Math.abs(ms.netBalanceMinor))}`
                      : '정산 완료';
                const statusColor =
                  ms.netBalanceMinor > 0
                    ? 'text-[#145987]'
                    : ms.netBalanceMinor < 0
                      ? 'text-[#B83268]'
                      : 'text-[#4E6278]';

                return (
                  <div
                    key={ms.member.id}
                    className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 py-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <MemberAvatar member={ms.member} size="md" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-base font-bold text-[#1B2A3D] break-words">
                            {ms.member.name}
                          </span>
                          {!ms.member.active && (
                            <span className="text-xs text-[#4E6278]">· 비활성</span>
                          )}
                        </div>
                        <div className="text-sm text-[#4E6278] leading-snug tabular-nums">
                          소비 {fmt(ms.consumedMinor)} · 직접결제 {fmt(ms.directPaidMinor)}
                        </div>
                      </div>
                    </div>

                    <div className={`ml-auto text-right text-sm sm:text-base font-bold tabular-nums shrink-0 ${statusColor}`}>
                      {statusText}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Registered FX Rates Summary */}
          {Object.values(trip.exchangeRates).length > 0 && (
            <section className="rounded-3xl border border-[#CBE2F5] bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#1B2A3D]">설정된 협의 환율</h2>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="text-sm font-semibold text-[#4E6278] hover:text-[#1D70A6]"
                >
                  환율 수정
                </button>
              </div>
              <div className="mt-3 space-y-2">
                {Object.values(trip.exchangeRates).map((rate) => (
                  <div
                    key={rate.currencyCode}
                    className="flex items-center justify-between gap-2 text-sm text-[#4E6278] tabular-nums"
                  >
                    <span className="font-semibold text-[#1B2A3D]">
                      {rate.baseUnit.toLocaleString('ko-KR')} {rate.currencyCode}
                    </span>
                    <span>
                      {rate.rateInSettlement.toLocaleString('ko-KR')} {trip.baseCurrency}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
