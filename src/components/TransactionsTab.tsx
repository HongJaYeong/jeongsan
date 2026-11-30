import React, { useMemo, useState } from 'react';
import { Copy, Edit2, Search, Trash2 } from 'lucide-react';
import { formatMoney, formatRateDescription } from '../engine/currency';
import type {
  ExpenseCategory,
  ExpenseTransaction,
  LoanTransaction,
  RepaymentTransaction,
  Transaction,
  Trip,
} from '../types';

interface TransactionsTabProps {
  trip: Trip;
  onEditExpense: (tx: ExpenseTransaction) => void;
  onDuplicateExpense: (tx: ExpenseTransaction) => void;
  onEditLoanOrRepayment: (tx: LoanTransaction | RepaymentTransaction) => void;
  onDeleteTransaction: (txId: string) => void;
}

type TypeFilter = 'all' | 'expense' | 'loan' | 'repayment' | 'fund';

export const TransactionsTab: React.FC<TransactionsTabProps> = ({
  trip,
  onEditExpense,
  onDuplicateExpense,
  onEditLoanOrRepayment,
  onDeleteTransaction,
}) => {
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [query, setQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const memberName = (id: string) =>
    trip.members.find((m) => m.id === id)?.name ?? '알 수 없음';
  const walletName = (id: string) =>
    trip.wallets.find((w) => w.id === id)?.name ?? '공금 지갑';

  const sortedTxs = useMemo(() => {
    return trip.transactions
      .slice()
      .sort((a, b) => b.dateTime.localeCompare(a.dateTime))
      .filter((tx) => {
        if (typeFilter === 'expense' && tx.type !== 'expense') return false;
        if (typeFilter === 'loan' && tx.type !== 'loan') return false;
        if (typeFilter === 'repayment' && tx.type !== 'repayment') return false;
        if (
          typeFilter === 'fund' &&
          tx.type !== 'fund_deposit' &&
          tx.type !== 'fund_return'
        ) {
          return false;
        }
        if (categoryFilter !== 'all') {
          if (tx.type !== 'expense' || tx.category !== categoryFilter) return false;
        }
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          const text = JSON.stringify(tx).toLowerCase();
          if (tx.type === 'expense') {
            return (
              tx.title.toLowerCase().includes(q) ||
              (tx.memo ?? '').toLowerCase().includes(q) ||
              tx.category.toLowerCase().includes(q)
            );
          }
          return text.includes(q);
        }
        return true;
      });
  }, [trip.transactions, typeFilter, categoryFilter, query]);

  const fmtSettle = (minor: number) =>
    formatMoney(minor, trip.baseCurrency, trip.customCurrencies);

  return (
    <div className="space-y-4">
      {/* Filter & Search */}
      <div className="rounded-3xl border border-[#CBE2F5] bg-white p-4 space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-[#4E6278]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="항목명, 메모, 카테고리 검색"
            className="w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] pl-10.5 pr-4 text-base text-[#1B2A3D] focus:border-[#1D70A6] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', '전체'],
              ['expense', '일반 지출'],
              ['loan', '대여'],
              ['repayment', '중간 정산'],
              ['fund', '공금 입출금'],
            ] as const
          ).map(([val, lbl]) => (
            <button
              key={val}
              type="button"
              onClick={() => setTypeFilter(val)}
              className={`min-h-[40px] rounded-xl px-3.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === val
                  ? 'bg-[#1D70A6] text-white'
                  : 'bg-[#EAF5FF] text-[#4E6278] hover:text-[#1B2A3D]'
              }`}
            >
              {lbl}
            </button>
          ))}

          {(typeFilter === 'all' || typeFilter === 'expense') && (
            <select
              value={categoryFilter}
              onChange={(e) =>
                setCategoryFilter(e.target.value as 'all' | ExpenseCategory)
              }
              className="ml-auto min-h-[40px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-sm font-semibold text-[#1B2A3D]"
              aria-label="카테고리 필터"
            >
              <option value="all">모든 카테고리</option>
              {(['식사', '카페', '숙소', '교통', '관광', '쇼핑', '주류', '기타'] as ExpenseCategory[]).map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                )
              )}
            </select>
          )}
        </div>
      </div>

      {/* Transaction List */}
      <div className="rounded-3xl border border-[#CBE2F5] bg-white divide-y divide-[#E7F1FA]">
        {sortedTxs.length === 0 ? (
          <div className="py-14 text-center text-base text-[#4E6278]">
            조건에 맞는 거래 내역이 없습니다.
          </div>
        ) : (
          sortedTxs.map((tx: Transaction) => {
            const isForeign =
              tx.currency.toUpperCase() !== trip.baseCurrency.toUpperCase();
            const origMinor =
              tx.type === 'expense' ? tx.originalAmountMinor : tx.amountMinor;

            let title = '';
            let meta = '';
            if (tx.type === 'expense') {
              title = tx.title;
              const payerLabel =
                tx.payerType === 'member'
                  ? `${memberName(tx.payerId)} 결제`
                  : `공금(${walletName(tx.payerId)}) 결제`;
              const splitLabel =
                tx.splitMode === 'equal'
                  ? `균등(${tx.beneficiaryIds.length}명)`
                  : tx.splitMode === 'individual'
                    ? '개인별·품목별'
                    : '직접조정';
              meta = `${tx.category} · ${payerLabel} · ${splitLabel} · ${tx.dateTime.replace('T', ' ')}`;
            } else if (tx.type === 'loan') {
              title = `대여 · ${memberName(tx.lenderId)} → ${memberName(tx.borrowerId)}`;
              meta = `개인 간 대여 (여행 경비 미포함) · ${tx.dateTime.replace('T', ' ')}`;
            } else if (tx.type === 'repayment') {
              title = `${tx.isFromSettlementCheck ? '정산 송금 완료' : '중간 정산'} · ${memberName(tx.fromMemberId)} → ${memberName(tx.toMemberId)}`;
              meta = `송금 기록 (여행 경비 미포함) · ${tx.dateTime.replace('T', ' ')}`;
            } else if (tx.type === 'fund_deposit') {
              title = `공금 납입 · ${memberName(tx.memberId)} → ${walletName(tx.walletId)}`;
              meta = `공금 적립 (여행 경비 미포함) · ${tx.dateTime.replace('T', ' ')}`;
            } else {
              title = `공금 반환 · ${walletName(tx.walletId)} → ${memberName(tx.memberId)}`;
              meta = `남은 공금 반환 · ${tx.dateTime.replace('T', ' ')}`;
            }

            return (
              <div key={tx.id} className="p-4 sm:p-5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-base font-bold text-[#1B2A3D] leading-snug break-words">
                      {title}
                    </div>
                    <div className="mt-1 text-sm text-[#4E6278] leading-snug break-words">
                      {meta}
                    </div>
                    {tx.memo && (
                      <div className="mt-1 text-sm text-[#4E6278] leading-snug break-words">
                        메모: {tx.memo}
                      </div>
                    )}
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
                          {formatMoney(origMinor, tx.currency, trip.customCurrencies)}
                        </div>
                        <div className="text-base sm:text-lg font-bold text-[#1B2A3D]">
                          {fmtSettle(tx.settlementAmountMinor)}
                        </div>
                      </>
                    ) : (
                      <div className="text-base sm:text-lg font-bold text-[#1B2A3D]">
                        {fmtSettle(tx.settlementAmountMinor)}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action row */}
                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {tx.type === 'expense' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onDuplicateExpense(tx)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#EAF5FF] px-3 text-sm font-semibold text-[#145987] hover:bg-[#DCF0FF]"
                      >
                        <Copy className="h-4 w-4" />
                        복제
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditExpense(tx)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#FFF8DF] px-3 text-sm font-semibold text-[#855A00] hover:bg-[#FFF1C2]"
                      >
                        <Edit2 className="h-4 w-4" />
                        수정
                      </button>
                    </>
                  )}
                  {(tx.type === 'loan' || tx.type === 'repayment') && (
                    <button
                      type="button"
                      onClick={() => onEditLoanOrRepayment(tx)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#FFF8DF] px-3 text-sm font-semibold text-[#855A00] hover:bg-[#FFF1C2]"
                    >
                      <Edit2 className="h-4 w-4" />
                      수정
                    </button>
                  )}

                  {confirmDeleteId === tx.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[38px] rounded-lg border border-[#CBE2F5] px-3 text-sm font-semibold text-[#4E6278]"
                      >
                        취소
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteTransaction(tx.id);
                          setConfirmDeleteId(null);
                        }}
                        className="min-h-[38px] rounded-lg bg-[#B83268] px-3 text-sm font-semibold text-white"
                      >
                        삭제 확인
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(tx.id)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#FFF0F6] px-3 text-sm font-semibold text-[#B83268] hover:bg-[#FFE3EE]"
                    >
                      <Trash2 className="h-4 w-4" />
                      삭제
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
