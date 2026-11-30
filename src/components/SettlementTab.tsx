import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSpreadsheet,
  Image as ImageIcon,
  Share2,
  Undo2,
  Upload,
  Wallet,
} from 'lucide-react';
import { formatMoney } from '../engine/currency';
import type {
  MemberSettlementSummary,
  SettlementTransfer,
  TripSettlementReport,
} from '../engine/settlement';
import type { ExpenseCategory, Trip } from '../types';
import {
  buildSettlementShareText,
  buildTripCsv,
  generateSettlementCardPng,
  triggerFileDownload,
} from '../utils/exportUtils';
import { MemberAvatar } from './MemberAvatar';

interface SettlementTabProps {
  trip: Trip;
  report: TripSettlementReport;
  onCompleteTransfer: (transfer: SettlementTransfer) => void;
  onUndoCompletedTransfer: (repaymentTxId: string) => void;
  onRecordPendingWalletReturn?: (
    walletId: string,
    presetAmountsOriginalMinor: Record<string, number>
  ) => void;
  onOpenBackupModal: () => void;
}

export const SettlementTab: React.FC<SettlementTabProps> = ({
  trip,
  report,
  onCompleteTransfer,
  onUndoCompletedTransfer,
  onRecordPendingWalletReturn,
  onOpenBackupModal,
}) => {
  const [expandedMemberId, setExpandedMemberId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isExportingImage, setIsExportingImage] = useState(false);

  const fmt = (minor: number) =>
    formatMoney(minor, trip.baseCurrency, trip.customCurrencies);

  const memberById = (id: string) => trip.members.find((m) => m.id === id);

  const showFeedback = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2600);
  };

  const handleCopyText = async (format: 'kakao' | 'plain') => {
    const text = buildSettlementShareText(trip, report, format);
    try {
      await navigator.clipboard.writeText(text);
      showFeedback(
        format === 'kakao'
          ? '메신저 공유용 정산 결과를 복사했습니다.'
          : '정산 요약 텍스트를 복사했습니다.'
      );
    } catch {
      showFeedback('클립보드 복사를 지원하지 않는 환경입니다.');
    }
  };

  const handleSaveImage = async () => {
    setIsExportingImage(true);
    try {
      const blob = await generateSettlementCardPng(trip, report);
      if (!blob) {
        showFeedback('이미지 생성에 실패했습니다.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = trip.name.replace(/[^\w가-힣-]+/g, '_');
      a.download = `정산부탁_${safeName}_정산서.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showFeedback('정산 결과 이미지를 저장했습니다.');
    } finally {
      setIsExportingImage(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildTripCsv(trip);
    const safeName = trip.name.replace(/[^\w가-힣-]+/g, '_');
    triggerFileDownload(
      `정산부탁_${safeName}_지출내역.csv`,
      csv,
      'text/csv;charset=utf-8'
    );
    showFeedback('전체 지출 내역 CSV를 다운로드했습니다.');
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) {
      await handleCopyText('kakao');
      return;
    }
    const text = buildSettlementShareText(trip, report, 'kakao');
    try {
      await navigator.share({
        title: `${trip.name} 정산 결과`,
        text,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const categoryEntries = (
    Object.entries(report.categoryTotalsMinor) as [ExpenseCategory, number][]
  )
    .filter(([, amt]) => amt > 0)
    .sort((a, b) => b[1] - a[1]);

  const categoryBarColors = ['bg-[#4BA3E3]', 'bg-[#E87EA8]', 'bg-[#EAB938]'];

  return (
    <div className="space-y-6">
      {toastMsg && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-[#1B2A3D] px-4 py-2.5 text-sm font-semibold text-white shadow-lg md:bottom-8">
          {toastMsg}
        </div>
      )}

      {/* Top 2-column desktop split: Recommended Transfers | Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Final Transfer Guide (Primary Anchor) */}
        <section className="rounded-3xl border border-[#CBE2F5] bg-white p-6 space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-[#1B2A3D]">최종 송금 안내</h2>
              <p className="mt-0.5 text-sm text-[#4E6278] leading-relaxed">
                직접 거래가 없던 사이도 전체 채권·채무를 상계하여 송금 횟수를 줄였습니다.
              </p>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#145987] tabular-nums">
              {report.isBalanced
                ? `검산 완료 (순정산 합계 ${fmt(report.netSumCheckMinor)})`
                : `검산 오차: ${fmt(report.netSumCheckMinor)}`}
            </div>
          </div>

          {report.recommendedTransfers.length === 0 ? (
            <div className="rounded-2xl border border-[#CBE2F5] bg-[#EAF5FF] px-4 py-10 text-center space-y-2">
              <CheckCircle2 className="mx-auto h-9 w-9 text-[#1D70A6]" />
              <div className="font-display text-lg font-bold text-[#1B2A3D]">
                모든 정산이 완료되었습니다
              </div>
              <p className="text-sm text-[#4E6278]">
                더 이상 주고받을 금액이 없습니다.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {report.recommendedTransfers.map((tr) => {
                const from = memberById(tr.fromMemberId);
                const to = memberById(tr.toMemberId);
                if (!from || !to) return null;
                return (
                  <div
                    key={tr.key}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBE2F5] bg-[#EAF5FF]/70 p-4"
                  >
                    <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <MemberAvatar member={from} size="sm" />
                        <span className="text-base font-bold text-[#1B2A3D]">{from.name}</span>
                      </div>
                      <ArrowRight className="h-4 w-4 shrink-0 text-[#1D70A6]" />
                      <div className="flex items-center gap-1.5">
                        <MemberAvatar member={to} size="sm" />
                        <span className="text-base font-bold text-[#1B2A3D]">{to.name}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 ml-auto">
                      <span className="font-display text-lg font-extrabold text-[#145987] tabular-nums">
                        {fmt(tr.amountMinor)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCompleteTransfer(tr)}
                        className="inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-[#1D70A6] px-3.5 text-sm font-bold text-white hover:bg-[#165A87]"
                      >
                        <Check className="h-4 w-4" />
                        송금 완료
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Separate Pending Wallet Returns (when remainingHandling === 'record_return') */}
          {report.pendingWalletReturns.length > 0 && (
            <div className="border-t border-[#E7F1FA] pt-4 space-y-3">
              <div>
                <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-[#855A00]">
                  <Wallet className="h-4.5 w-4.5 shrink-0" />
                  공금 지갑에서 따로 돌려받을 금액
                </h3>
                <p className="mt-0.5 text-xs sm:text-sm text-[#6B5310] leading-relaxed">
                  아래 공금 잔액은 위 최종 송금에서 제외되었으며, 공금 지갑에서 직접 나눠 가지면 됩니다.
                </p>
              </div>

              <div className="space-y-3">
                {report.pendingWalletReturns.map((pw) => {
                  const custodian = memberById(pw.custodianId);
                  const isForeign =
                    pw.currency.toUpperCase() !== trip.baseCurrency.toUpperCase();
                  const fmtOrig = (minor: number) =>
                    formatMoney(minor, pw.currency, trip.customCurrencies);
                  const presetMap: Record<string, number> = {};
                  for (const mr of pw.memberReturns) {
                    presetMap[mr.memberId] = mr.originalAmountMinor;
                  }

                  return (
                    <div
                      key={pw.walletId}
                      className="rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF]/80 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-base font-bold text-[#1B2A3D] break-words">
                            {pw.walletName}
                          </div>
                          <div className="text-xs sm:text-sm text-[#6B5310]">
                            {custodian ? `보관 담당: ${custodian.name} · ` : ''}
                            남은 공금 {fmtOrig(pw.remainingOriginalMinor)}
                            {isForeign ? ` (${fmt(pw.remainingSettlementMinor)})` : ''}
                          </div>
                        </div>
                        {onRecordPendingWalletReturn && (
                          <button
                            type="button"
                            onClick={() =>
                              onRecordPendingWalletReturn(pw.walletId, presetMap)
                            }
                            className="min-h-[38px] rounded-xl border border-[#EED37A] bg-white px-3 text-xs sm:text-sm font-bold text-[#855A00] hover:bg-[#FFF5CC] shrink-0"
                          >
                            반환 완료 기록하기
                          </button>
                        )}
                      </div>

                      <div className="divide-y divide-[#F3DF9B]/70 rounded-xl bg-white/90 px-3">
                        {pw.memberReturns.map((mr) => {
                          const member = memberById(mr.memberId);
                          if (!member) return null;
                          return (
                            <div
                              key={mr.memberId}
                              className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                            >
                              <div className="flex items-center gap-2">
                                <MemberAvatar member={member} size="xs" />
                                <span className="font-bold text-[#1B2A3D]">
                                  {member.name}
                                </span>
                              </div>
                              <div className="font-display font-bold text-[#855A00] tabular-nums">
                                {fmtOrig(mr.originalAmountMinor)} 수령
                                {isForeign && (
                                  <span className="ml-1.5 text-xs font-medium text-[#6B5310]">
                                    ({fmt(mr.settlementAmountMinor)})
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Completed Settlement Checkoffs */}
          {report.completedSettlementTransfers.length > 0 && (
            <div className="border-t border-[#E7F1FA] pt-4 space-y-2">
              <div className="text-sm font-bold text-[#4E6278]">
                완료 체크된 송금 ({report.completedSettlementTransfers.length}건)
              </div>
              <div className="space-y-1.5">
                {report.completedSettlementTransfers.map((rep) => {
                  const from = memberById(rep.fromMemberId);
                  const to = memberById(rep.toMemberId);
                  return (
                    <div
                      key={rep.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F3DF9B] bg-[#FFF8DF] px-3.5 py-2.5 text-sm"
                    >
                      <span className="text-[#5C4916] min-w-0 break-words">
                        <strong className="text-[#1B2A3D]">{from?.name}</strong> →{' '}
                        <strong className="text-[#1B2A3D]">{to?.name}</strong>
                        <span className="mx-1.5">·</span>
                        <span className="font-bold text-[#855A00] tabular-nums">
                          {fmt(rep.settlementAmountMinor)} 완료됨
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onUndoCompletedTransfer(rep.id)}
                        className="inline-flex min-h-[36px] items-center gap-1 text-sm font-semibold text-[#4E6278] hover:text-[#B83268] shrink-0"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        취소
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Trip Overall Stats */}
        <section className="rounded-3xl border border-[#CBE2F5] bg-white p-6 space-y-5 lg:col-span-5">
          <div>
            <h2 className="text-lg font-bold text-[#1B2A3D]">모임 전체 현황</h2>
            <p className="mt-0.5 text-sm text-[#4E6278] leading-relaxed">
              공금 납입·대여·중간정산은 총 여행 경비에 중복 포함되지 않습니다.
            </p>
          </div>

          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[#CBE2F5] bg-[#EAF5FF] p-3.5 min-w-0">
              <div className="text-xs sm:text-sm font-medium text-[#4E6278]">
                총 여행 경비 ({trip.baseCurrency})
              </div>
              <div className="mt-1 font-display text-lg sm:text-xl font-extrabold text-[#1B2A3D] tabular-nums break-words">
                {fmt(report.totalTripExpenseMinor)}
              </div>
            </div>
            <div className="rounded-2xl border border-[#F3DF9B] bg-[#FFF8DF] p-3.5 min-w-0">
              <div className="text-xs sm:text-sm font-medium text-[#6B5310]">공금 사용 / 잔액</div>
              <div className="mt-1 text-base font-bold text-[#1B2A3D] tabular-nums break-words">
                {fmt(report.totalFundUsedMinor)} /{' '}
                <span className="text-[#855A00]">{fmt(report.totalFundRemainingMinor)}</span>
              </div>
            </div>
          </div>

          {/* Currency Totals */}
          {report.currencyTotals.length > 0 && (
            <div className="space-y-2 border-t border-[#E7F1FA] pt-4">
              <h3 className="text-sm font-bold text-[#4E6278]">통화별 결제 합계</h3>
              <div className="space-y-1.5">
                {report.currencyTotals.map((ct) => (
                  <div
                    key={ct.currency}
                    className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums"
                  >
                    <span className="font-semibold text-[#1B2A3D]">
                      {ct.currency} ({ct.count}건)
                    </span>
                    <span className="text-[#4E6278]">
                      {formatMoney(ct.originalTotalMinor, ct.currency, trip.customCurrencies)}
                      {ct.currency !== trip.baseCurrency && (
                        <strong className="ml-1.5 text-[#1B2A3D]">
                          ({fmt(ct.settlementTotalMinor)})
                        </strong>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Category Totals */}
          {categoryEntries.length > 0 && (
            <div className="space-y-2.5 border-t border-[#E7F1FA] pt-4">
              <h3 className="text-sm font-bold text-[#4E6278]">카테고리별 지출</h3>
              <div className="space-y-2.5">
                {categoryEntries.map(([cat, amt], idx) => {
                  const pct =
                    report.totalTripExpenseMinor > 0
                      ? Math.round((amt / report.totalTripExpenseMinor) * 100)
                      : 0;
                  const barColor = categoryBarColors[idx % categoryBarColors.length];
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-sm tabular-nums">
                        <span className="font-semibold text-[#1B2A3D]">
                          {cat} · {pct}%
                        </span>
                        <span className="font-bold text-[#1B2A3D]">{fmt(amt)}</span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EAF5FF]">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Per-Member Detailed Status + Expandable Ledger Calculation Proof */}
      <section className="rounded-3xl border border-[#CBE2F5] bg-white p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#1B2A3D]">참여자별 정산 상세</h2>
          <p className="mt-0.5 text-sm text-[#4E6278] leading-relaxed">
            각 참여자를 누르면 최종 송금액이 산출된 결제·부담 내역 근거를 확인할 수 있습니다.
          </p>
        </div>

        <div className="divide-y divide-[#E7F1FA]">
          {report.memberSummaries.map((ms: MemberSettlementSummary) => {
            const expanded = expandedMemberId === ms.member.id;
            const netLabel =
              ms.netBalanceMinor > 0
                ? `받을 돈 ${fmt(ms.netBalanceMinor)}`
                : ms.netBalanceMinor < 0
                  ? `보낼 돈 ${fmt(Math.abs(ms.netBalanceMinor))}`
                  : '정산 완료';
            const netColor =
              ms.netBalanceMinor > 0
                ? 'text-[#145987]'
                : ms.netBalanceMinor < 0
                  ? 'text-[#B83268]'
                  : 'text-[#4E6278]';

            return (
              <div key={ms.member.id} className="py-4">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedMemberId(expanded ? null : ms.member.id)
                  }
                  className="flex w-full flex-wrap items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <MemberAvatar member={ms.member} size="md" />
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[#1B2A3D] break-words">
                        {ms.member.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-[#4E6278] tabular-nums">
                        <span>직접 결제 {fmt(ms.directPaidMinor)}</span>
                        <span>실제 소비 {fmt(ms.consumedMinor)}</span>
                        {(ms.fundDepositedMinor > 0 || ms.fundReturnedMinor > 0) && (
                          <span>
                            공금 납입/반환 {fmt(ms.fundDepositedMinor)}/{fmt(ms.fundReturnedMinor)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="ml-auto flex items-center gap-2 shrink-0">
                    <span className={`font-display text-base font-extrabold tabular-nums ${netColor}`}>
                      {netLabel}
                    </span>
                    {expanded ? (
                      <ChevronUp className="h-4.5 w-4.5 text-[#4E6278]" />
                    ) : (
                      <ChevronDown className="h-4.5 w-4.5 text-[#4E6278]" />
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="mt-3 rounded-2xl border border-[#CBE2F5] bg-[#F4FAFF] p-4 space-y-3">
                    <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 tabular-nums">
                      <div>
                        <span className="text-xs sm:text-sm text-[#4E6278]">대여 / 차입</span>
                        <div className="font-bold text-[#1B2A3D]">
                          {fmt(ms.lentMinor)} / {fmt(ms.borrowedMinor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs sm:text-sm text-[#4E6278]">송금 / 수령</span>
                        <div className="font-bold text-[#1B2A3D]">
                          {fmt(ms.repaidOutMinor)} / {fmt(ms.repaidInMinor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs sm:text-sm text-[#4E6278]">
                          {ms.pendingFundReturnMinor > 0 ? '공금 보유 / 별도 반환' : '공금 잔액 보유'}
                        </span>
                        <div className="font-bold text-[#1B2A3D]">
                          {ms.pendingFundReturnMinor > 0
                            ? `${fmt(ms.custodianHeldMinor)} / ${fmt(ms.pendingFundReturnMinor)}`
                            : fmt(ms.custodianHeldMinor)}
                        </div>
                      </div>
                      <div>
                        <span className="text-xs sm:text-sm text-[#4E6278]">최종 순정산액</span>
                        <div className={`font-extrabold ${netColor}`}>
                          {formatMoney(
                            ms.netBalanceMinor,
                            trip.baseCurrency,
                            trip.customCurrencies,
                            { showSign: true }
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="border-t border-[#CBE2F5] pt-3 space-y-2">
                      <div className="text-xs sm:text-sm font-bold text-[#4E6278]">
                        계산 근거 상세 내역 ({ms.ledgerLines.length}건)
                      </div>
                      {ms.ledgerLines.map((line, i) => (
                        <div
                          key={`${line.txId}-${i}`}
                          className="flex items-start justify-between gap-3 text-sm"
                        >
                          <span className="text-[#4E6278] min-w-0 flex-1 leading-snug break-words">
                            <strong className="text-[#1B2A3D]">{line.categoryLabel}</strong>
                            <span className="mx-1.5">·</span>
                            {line.label}
                          </span>
                          <span
                            className={`font-bold tabular-nums shrink-0 ${
                              line.deltaSettlementMinor >= 0
                                ? 'text-[#145987]'
                                : 'text-[#B83268]'
                            }`}
                          >
                            {formatMoney(
                              line.deltaSettlementMinor,
                              trip.baseCurrency,
                              trip.customCurrencies,
                              { showSign: true }
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Share & Export */}
      <section className="rounded-3xl border border-[#CBE2F5] bg-white p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#1B2A3D]">정산 결과 공유 및 내보내기</h2>
          <p className="mt-0.5 text-sm text-[#4E6278] leading-relaxed">
            메신저 공유용 요약 복사, 정산서 이미지 저장, 엑셀 호환 CSV 및 JSON 백업을 지원합니다.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          <button
            type="button"
            onClick={() => handleCopyText('kakao')}
            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl bg-[#1D70A6] px-3 py-2 text-center text-sm font-semibold text-white hover:bg-[#165A87]"
          >
            <Copy className="h-4 w-4 shrink-0" />
            <span>카톡용 복사</span>
          </button>
          <button
            type="button"
            onClick={() => handleCopyText('plain')}
            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[#CBE2F5] bg-[#EAF5FF] px-3 py-2 text-center text-sm font-semibold text-[#1B2A3D] hover:bg-[#DCF0FF]"
          >
            <Copy className="h-4 w-4 shrink-0 text-[#145987]" />
            <span>텍스트 복사</span>
          </button>
          <button
            type="button"
            onClick={handleSaveImage}
            disabled={isExportingImage}
            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] px-3 py-2 text-center text-sm font-semibold text-[#A82A5D] hover:bg-[#FFE3EE] disabled:opacity-50"
          >
            <ImageIcon className="h-4 w-4 shrink-0" />
            <span>이미지 저장</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[#F3DF9B] bg-[#FFF8DF] px-3 py-2 text-center text-sm font-semibold text-[#6B5310] hover:bg-[#FFF1C2]"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#855A00]" />
            <span>CSV 저장</span>
          </button>
          <button
            type="button"
            onClick={handleNativeShare}
            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl border border-[#CBE2F5] bg-[#EAF5FF] px-3 py-2 text-center text-sm font-semibold text-[#1B2A3D] hover:bg-[#DCF0FF]"
          >
            <Share2 className="h-4 w-4 shrink-0 text-[#145987]" />
            <span>공유하기</span>
          </button>
          <button
            type="button"
            onClick={onOpenBackupModal}
            className="flex min-h-[50px] items-center justify-center gap-1.5 rounded-xl bg-[#1B2A3D] px-3 py-2 text-center text-sm font-semibold text-white hover:bg-[#273B54]"
          >
            <Upload className="h-4 w-4 shrink-0" />
            <span>JSON 백업·복원</span>
          </button>
        </div>
      </section>
    </div>
  );
};
