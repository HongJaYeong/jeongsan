import React from 'react';
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Plus, Wallet } from 'lucide-react';
import { formatMoney, formatRateDescription } from '../engine/currency';
import type { TripSettlementReport, WalletSummary } from '../engine/settlement';
import type { FundWallet, Trip } from '../types';
import { MemberAvatar } from './MemberAvatar';

interface FundTabProps {
  trip: Trip;
  report: TripSettlementReport;
  onCreateWallet: () => void;
  onEditWallet: (wallet: FundWallet) => void;
  onToggleRemainingHandling: (
    walletId: string,
    mode: 'record_return' | 'custodian_keeps'
  ) => void;
  onDepositToWallet: (wallet: FundWallet) => void;
  onReturnFromWallet: (
    wallet: FundWallet,
    presetAmountsOriginalMinor?: Record<string, number>
  ) => void;
  onAddFundExpense: (wallet: FundWallet) => void;
}

export const FundTab: React.FC<FundTabProps> = ({
  trip,
  report,
  onCreateWallet,
  onEditWallet,
  onToggleRemainingHandling,
  onDepositToWallet,
  onReturnFromWallet,
  onAddFundExpense,
}) => {
  const memberById = (id: string) => trip.members.find((m) => m.id === id);

  return (
    <div className="space-y-6">
      {/* Header action */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#CBE2F5] bg-white p-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-xl font-bold text-[#1B2A3D]">공금 지갑 관리</h2>
          <p className="mt-0.5 text-sm text-[#4E6278] leading-relaxed">
            여행 전 모은 공금 납입, 사용, 남은 공금 반환 및 정산 반영을 관리합니다.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateWallet}
          className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-[#1D70A6] px-4 text-sm font-bold text-white hover:bg-[#165A87] shrink-0"
        >
          <Plus className="h-4.5 w-4.5" />
          공금 지갑 만들기
        </button>
      </div>

      {report.walletSummaries.length === 0 ? (
        <div className="rounded-3xl border border-[#CBE2F5] bg-white px-6 py-14 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF8DF] text-[#855A00]">
            <Wallet className="h-6 w-6" />
          </div>
          <div className="font-display text-lg font-bold text-[#1B2A3D]">
            아직 생성된 공금 지갑이 없습니다
          </div>
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-[#4E6278]">
            원화 또는 외화(엔화·달러 등) 공금을 모아서 사용한다면 공금 지갑을 만들어 납입액과
            잔액을 깔끔하게 추적해보세요.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {report.walletSummaries.map((ws: WalletSummary) => {
            const { wallet } = ws;
            const custodian = memberById(wallet.custodianId);
            const isForeign =
              wallet.currency.toUpperCase() !== trip.baseCurrency.toUpperCase();
            const fmtOrig = (m: number) =>
              formatMoney(m, wallet.currency, trip.customCurrencies);
            const fmtSettle = (m: number) =>
              formatMoney(m, trip.baseCurrency, trip.customCurrencies);

            const walletTxs = trip.transactions
              .filter((tx) => {
                if (tx.type === 'expense') {
                  return tx.payerType === 'fund' && tx.payerId === wallet.id;
                }
                if (tx.type === 'fund_deposit' || tx.type === 'fund_return') {
                  return tx.walletId === wallet.id;
                }
                return false;
              })
              .slice()
              .sort((a, b) => b.dateTime.localeCompare(a.dateTime));

            return (
              <section
                key={wallet.id}
                className="rounded-3xl border border-[#CBE2F5] bg-white p-5 space-y-5"
              >
                {/* Wallet Header */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-[#4E6278]">
                      <span>지갑 통화 {wallet.currency}</span>
                      {custodian && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>관리 담당: {custodian.name}</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1 text-xl sm:text-2xl font-bold text-[#1B2A3D] break-words">
                      {wallet.name}
                    </h3>
                    {isForeign && wallet.fixedRate && (
                      <div className="mt-0.5 text-sm text-[#4E6278]">
                        고정 환율:{' '}
                        {formatRateDescription(
                          wallet.currency,
                          trip.baseCurrency,
                          wallet.fixedRate,
                          trip.customCurrencies
                        )}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onEditWallet(wallet)}
                    className="inline-flex min-h-[36px] items-center gap-0.5 text-sm font-semibold text-[#1D70A6] hover:underline shrink-0"
                  >
                    지갑 설정
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* 4 Metrics */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-2xl bg-[#EAF5FF] p-3.5 min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-[#4E6278]">총 납입 금액</div>
                    <div className="mt-1 text-base sm:text-lg font-bold text-[#1B2A3D] tabular-nums break-words">
                      {fmtOrig(ws.depositedOriginalMinor)}
                    </div>
                    {isForeign && (
                      <div className="text-xs text-[#4E6278] tabular-nums break-words">
                        {fmtSettle(ws.depositedSettlementMinor)}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl bg-[#FFF0F6] p-3.5 min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-[#7A3B56]">공금 사용액</div>
                    <div className="mt-1 text-base sm:text-lg font-bold text-[#1B2A3D] tabular-nums break-words">
                      {fmtOrig(ws.usedOriginalMinor)}
                    </div>
                    {isForeign && (
                      <div className="text-xs text-[#7A3B56] tabular-nums break-words">
                        {fmtSettle(ws.usedSettlementMinor)}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[#E7F1FA] bg-[#F4FAFF] p-3.5 min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-[#4E6278]">이미 반환함</div>
                    <div className="mt-1 text-base sm:text-lg font-bold text-[#1B2A3D] tabular-nums break-words">
                      {fmtOrig(ws.returnedOriginalMinor)}
                    </div>
                    {isForeign && (
                      <div className="text-xs text-[#4E6278] tabular-nums break-words">
                        {fmtSettle(ws.returnedSettlementMinor)}
                      </div>
                    )}
                  </div>

                  <div className="rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF] p-3.5 min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-[#6B5310]">현재 공금 잔액</div>
                    <div
                      className={`mt-1 text-base sm:text-lg font-extrabold tabular-nums break-words ${
                        ws.remainingOriginalMinor < 0 ? 'text-[#B83268]' : 'text-[#855A00]'
                      }`}
                    >
                      {fmtOrig(ws.remainingOriginalMinor)}
                    </div>
                    {isForeign && (
                      <div className="text-xs text-[#6B5310] tabular-nums break-words">
                        {fmtSettle(ws.remainingSettlementMinor)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onDepositToWallet(wallet)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1B2A3D] px-4 text-sm font-semibold text-white hover:bg-[#273B54]"
                  >
                    <ArrowDownLeft className="h-4 w-4" />
                    공금 납입 기록
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddFundExpense(wallet)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1D70A6] px-4 text-sm font-semibold text-white hover:bg-[#165A87]"
                  >
                    <Plus className="h-4 w-4" />
                    공금 지출 입력
                  </button>
                  <button
                    type="button"
                    onClick={() => onReturnFromWallet(wallet)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] px-4 text-sm font-semibold text-[#A82A5D] hover:bg-[#FFE3EE]"
                  >
                    <ArrowUpRight className="h-4 w-4" />
                    공금 반환 기록
                  </button>
                </div>

                {/* Per-member deposit & return breakdown */}
                <div className="space-y-2 border-t border-[#E7F1FA] pt-4">
                  <h4 className="text-sm font-bold text-[#4E6278]">참여자별 공금 납입·반환 현황</h4>
                  <div className="divide-y divide-[#E7F1FA]">
                    {trip.members.map((m) => {
                      const dep = ws.memberDepositsOriginalMinor[m.id] ?? 0;
                      const ret = ws.memberReturnsOriginalMinor[m.id] ?? 0;
                      const recRet = ws.recommendedReturnsOriginalMinor[m.id] ?? 0;
                      const usedShare = ws.memberConsumedFromWalletSettlementMinor[m.id] ?? 0;
                      if (dep === 0 && ret === 0 && usedShare === 0 && !m.active) return null;
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <MemberAvatar member={m} size="xs" />
                            <span className="font-bold text-[#1B2A3D]">{m.name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-3 tabular-nums text-[#4E6278]">
                            <span>
                              납입 <strong className="text-[#1B2A3D]">{fmtOrig(dep)}</strong>
                            </span>
                            <span>
                              반환 <strong className="text-[#1B2A3D]">{fmtOrig(ret)}</strong>
                            </span>
                            {ws.remainingOriginalMinor > 0 && recRet > 0 && (
                              <span className="text-[#145987] font-semibold">
                                반환 예정 {fmtOrig(recRet)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Remaining Fund Handling */}
                <div className="rounded-2xl border border-[#CBE2F5] bg-[#F4FAFF] p-4 space-y-3">
                  <div>
                    <div className="font-display text-sm font-bold text-[#1B2A3D]">
                      남은 공금을 어떻게 처리할까요?
                    </div>
                    <p className="mt-0.5 text-xs sm:text-sm text-[#4E6278] leading-relaxed">
                      두 방식 모두 각자의 금액을 공평하게 계산합니다.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() =>
                        onToggleRemainingHandling(wallet.id, 'custodian_keeps')
                      }
                      className={`min-h-[48px] rounded-xl border p-3.5 text-left text-sm transition-colors ${
                        wallet.remainingHandling === 'custodian_keeps'
                          ? 'border-[#1D70A6] bg-white font-semibold text-[#1B2A3D]'
                          : 'border-[#CBE2F5] bg-transparent text-[#4E6278]'
                      }`}
                    >
                      <div className="leading-snug">
                        담당자가 갖고, 정산 송금에 합쳐서 계산하기
                      </div>
                      <div className="mt-1 text-xs font-normal leading-relaxed text-[#4E6278]">
                        남은 돈을 먼저 나눠갖지 않고, 한 번의 정산 송금으로 끝냅니다.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onToggleRemainingHandling(wallet.id, 'record_return')
                      }
                      className={`min-h-[48px] rounded-xl border p-3.5 text-left text-sm transition-colors ${
                        wallet.remainingHandling === 'record_return'
                          ? 'border-[#1D70A6] bg-white font-semibold text-[#1B2A3D]'
                          : 'border-[#CBE2F5] bg-transparent text-[#4E6278]'
                      }`}
                    >
                      <div className="leading-snug">
                        공금은 따로 돌려받고, 나머지 지출만 정산하기
                      </div>
                      <div className="mt-1 text-xs font-normal leading-relaxed text-[#4E6278]">
                        공금 잔액을 직접 돌려줄 때 선택하세요.
                      </div>
                    </button>
                  </div>

                  {wallet.remainingHandling === 'record_return' &&
                    ws.remainingOriginalMinor > 0 && (
                      <div className="flex justify-end border-t border-[#CBE2F5] pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            onReturnFromWallet(wallet, ws.recommendedReturnsOriginalMinor)
                          }
                          className="min-h-[42px] rounded-xl bg-[#1D70A6] px-4 text-sm font-bold text-white hover:bg-[#165A87]"
                        >
                          추천 반환액으로 바로 기록하기
                        </button>
                      </div>
                    )}
                </div>

                {/* Wallet Transaction History */}
                <div className="space-y-2 border-t border-[#E7F1FA] pt-4">
                  <h4 className="text-sm font-bold text-[#4E6278]">
                    이 공금 지갑의 거래 내역 ({walletTxs.length}건)
                  </h4>
                  {walletTxs.length === 0 ? (
                    <p className="py-3 text-sm text-[#4E6278]">거래 내역이 없습니다.</p>
                  ) : (
                    <div className="divide-y divide-[#E7F1FA]">
                      {walletTxs.map((tx) => {
                        let label = '';
                        let origAmt = 0;
                        if (tx.type === 'expense') {
                          label = `[지출] ${tx.title}`;
                          origAmt = -tx.originalAmountMinor;
                        } else if (tx.type === 'fund_deposit') {
                          label = `[납입] ${memberById(tx.memberId)?.name ?? ''}`;
                          origAmt = tx.amountMinor;
                        } else if (tx.type === 'fund_return') {
                          label = `[반환] ${memberById(tx.memberId)?.name ?? ''}`;
                          origAmt = -tx.amountMinor;
                        }
                        return (
                          <div
                            key={tx.id}
                            className="flex items-start justify-between gap-3 py-2.5 text-sm"
                          >
                            <div className="min-w-0 flex-1 break-words">
                              <span className="font-semibold text-[#1B2A3D]">{label}</span>
                              <span className="ml-2 text-xs text-[#4E6278]">
                                {tx.dateTime.replace('T', ' ')}
                              </span>
                            </div>
                            <span
                              className={`font-bold tabular-nums shrink-0 ${
                                origAmt > 0 ? 'text-[#145987]' : 'text-[#1B2A3D]'
                              }`}
                            >
                              {formatMoney(origAmt, tx.currency, trip.customCurrencies, {
                                showSign: true,
                              })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
