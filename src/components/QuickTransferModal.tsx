import React, { useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import {
  convertMinorToSettlement,
  formatMinorInput,
  formatMoney,
  getAllCurrencies,
  getCurrencyMeta,
  parseToMinorUnits,
} from '../engine/currency';
import { createId } from '../storage/tripStorage';
import type {
  ExchangeRateSnapshot,
  LoanTransaction,
  RepaymentTransaction,
  Trip,
} from '../types';
import { MemberAvatar } from './MemberAvatar';

function nowLocalInputValue(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface QuickTransferModalProps {
  trip: Trip;
  mode: 'loan' | 'repayment';
  initialTx?: LoanTransaction | RepaymentTransaction | null;
  onSave: (tx: LoanTransaction | RepaymentTransaction) => void;
  onClose: () => void;
}

export const QuickTransferModal: React.FC<QuickTransferModalProps> = ({
  trip,
  mode,
  initialTx,
  onSave,
  onClose,
}) => {
  const activeMembers = useMemo(
    () => trip.members.filter((m) => m.active),
    [trip.members]
  );
  const allCurrencies = useMemo(
    () => getAllCurrencies(trip.customCurrencies),
    [trip.customCurrencies]
  );

  const [fromId, setFromId] = useState<string>(() => {
    if (initialTx) {
      return initialTx.type === 'loan' ? initialTx.lenderId : initialTx.fromMemberId;
    }
    return activeMembers[0]?.id ?? '';
  });
  const [toId, setToId] = useState<string>(() => {
    if (initialTx) {
      return initialTx.type === 'loan' ? initialTx.borrowerId : initialTx.toMemberId;
    }
    return activeMembers[1]?.id ?? activeMembers[0]?.id ?? '';
  });
  const [currency, setCurrency] = useState<string>(
    initialTx?.currency ?? trip.lastUsedCurrency ?? trip.baseCurrency
  );
  const txMeta = getCurrencyMeta(currency, trip.customCurrencies);

  const [amountInput, setAmountInput] = useState<string>(
    initialTx ? formatMinorInput(initialTx.amountMinor, txMeta.decimals) : ''
  );

  const initRate =
    initialTx?.rateSnapshot ??
    (currency.toUpperCase() === trip.baseCurrency.toUpperCase()
      ? { baseUnit: 1 as const, rateInSettlement: 1, isManualSettlementAmount: false }
      : trip.exchangeRates[currency.toUpperCase()]);

  const [rateBaseUnit, setRateBaseUnit] = useState<1 | 100 | 1000>(
    initRate?.baseUnit ?? txMeta.defaultBaseUnit
  );
  const [rateInput, setRateInput] = useState<string>(
    initRate ? String(initRate.rateInSettlement) : ''
  );
  const [dateTime, setDateTime] = useState<string>(
    initialTx?.dateTime ?? nowLocalInputValue()
  );
  const [memo, setMemo] = useState<string>(initialTx?.memo ?? '');

  const isForeign = currency.toUpperCase() !== trip.baseCurrency.toUpperCase();
  const parsedRate = parseFloat(rateInput);
  const rateValid = !isForeign || (!Number.isNaN(parsedRate) && parsedRate > 0);
  const amountMinor = parseToMinorUnits(amountInput || '0', txMeta.decimals);

  const rateSnapshot: ExchangeRateSnapshot = isForeign
    ? {
        baseUnit: rateBaseUnit,
        rateInSettlement: rateValid ? parsedRate : 0,
        isManualSettlementAmount: false,
      }
    : { baseUnit: 1, rateInSettlement: 1, isManualSettlementAmount: false };

  const settlementAmountMinor = rateValid
    ? convertMinorToSettlement(
        amountMinor,
        currency,
        trip.baseCurrency,
        rateSnapshot,
        trip.customCurrencies
      )
    : 0;

  const handleCurrencyChange = (nextCur: string) => {
    setCurrency(nextCur);
    if (nextCur.toUpperCase() === trip.baseCurrency.toUpperCase()) {
      setRateBaseUnit(1);
      setRateInput('1');
      return;
    }
    const reg = trip.exchangeRates[nextCur.toUpperCase()];
    if (reg) {
      setRateBaseUnit(reg.baseUnit);
      setRateInput(String(reg.rateInSettlement));
    } else {
      setRateBaseUnit(getCurrencyMeta(nextCur, trip.customCurrencies).defaultBaseUnit);
      setRateInput('');
    }
  };

  const errors: string[] = [];
  if (!fromId || !toId) errors.push('참여자를 선택해주세요.');
  if (fromId && toId && fromId === toId) errors.push('보내는 사람과 받는 사람이 같을 수 없습니다.');
  if (amountMinor <= 0) errors.push('금액을 0보다 크게 입력해주세요.');
  if (isForeign && !rateValid) errors.push('적용할 환율을 입력해주세요.');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (errors.length > 0) return;
    if (mode === 'loan') {
      onSave({
        id: initialTx?.id ?? createId('tx'),
        type: 'loan',
        lenderId: fromId,
        borrowerId: toId,
        currency,
        amountMinor,
        rateSnapshot,
        settlementAmountMinor,
        dateTime,
        memo: memo.trim() || undefined,
        createdAt: initialTx?.createdAt ?? new Date().toISOString(),
      });
    } else {
      onSave({
        id: initialTx?.id ?? createId('tx'),
        type: 'repayment',
        fromMemberId: fromId,
        toMemberId: toId,
        currency,
        amountMinor,
        rateSnapshot,
        settlementAmountMinor,
        dateTime,
        memo: memo.trim() || undefined,
        isFromSettlementCheck:
          initialTx?.type === 'repayment' ? initialTx.isFromSettlementCheck : false,
        createdAt: initialTx?.createdAt ?? new Date().toISOString(),
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex max-h-[90vh] w-full flex-col rounded-t-3xl border border-[#CBE2F5] bg-[#F4FAFF] shadow-2xl md:max-w-lg md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#CBE2F5] bg-white px-5 py-4 rounded-t-3xl">
          <h2 className="text-xl font-bold text-[#1B2A3D]">
            {mode === 'loan' ? '개인 간 대여 기록' : '중간 정산 (송금) 기록'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#4E6278] hover:bg-[#EAF5FF]"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-[#F3DF9B] bg-[#FFF8DF] p-3.5 text-sm leading-relaxed text-[#5C4916]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#855A00]" />
            <span>
              {mode === 'loan'
                ? '현금을 빌려주거나 개인 비용을 대신 내준 경우 입력하세요. 총 여행 소비 경비에는 포함되지 않으며, 이미 일반 지출로 등록한 금액을 중복 등록하지 않도록 주의하세요.'
                : '여행 중 실제로 돈을 보냈거나 빌린 돈을 갚은 경우에만 입력하세요. 총 여행 경비에는 포함되지 않고 최종 정산 잔액에만 반영됩니다.'}
            </span>
          </div>

          <div className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-4">
            <div>
              <span className="text-sm font-semibold text-[#4E6278]">
                {mode === 'loan' ? '빌려준 사람' : '송금한 사람'}
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFromId(m.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold ${
                      fromId === m.id
                        ? 'border-[#1D70A6] bg-[#EAF5FF] text-[#1B2A3D]'
                        : 'border-[#CBE2F5] bg-white text-[#4E6278]'
                    }`}
                  >
                    <MemberAvatar member={m} size="xs" />
                    <span>{m.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="text-sm font-semibold text-[#4E6278]">
                {mode === 'loan' ? '빌린 사람' : '받은 사람'}
              </span>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setToId(m.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold ${
                      toId === m.id
                        ? 'border-[#E36495] bg-[#FFF0F6] text-[#A82A5D]'
                        : 'border-[#CBE2F5] bg-white text-[#4E6278]'
                    }`}
                  >
                    <MemberAvatar member={m} size="xs" />
                    <span>{m.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="text-sm font-semibold text-[#4E6278]">통화</span>
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="mt-1 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base font-semibold text-[#1B2A3D]"
                >
                  {allCurrencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block sm:col-span-2">
                <span className="text-sm font-semibold text-[#4E6278]">
                  금액 ({txMeta.code})
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0"
                  className="mt-1 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3.5 text-right text-lg font-bold text-[#1B2A3D] tabular-nums"
                />
              </label>
            </div>

            {isForeign && (
              <div className="space-y-2.5 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3.5">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={rateBaseUnit}
                    onChange={(e) =>
                      setRateBaseUnit(Number(e.target.value) as 1 | 100 | 1000)
                    }
                    className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-semibold text-[#1B2A3D]"
                  >
                    <option value={1}>1 {currency}</option>
                    <option value={100}>100 {currency}</option>
                    <option value={1000}>1,000 {currency}</option>
                  </select>
                  <span className="text-sm font-bold text-[#4E6278]">=</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={rateInput}
                    onChange={(e) => setRateInput(e.target.value)}
                    placeholder="환율"
                    className="w-32 min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                  />
                  <span className="text-sm font-semibold text-[#1B2A3D]">{trip.baseCurrency}</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span className="text-[#4E6278]">정산 통화 환산</span>
                  <span className="font-bold text-[#145987] tabular-nums">
                    {formatMoney(settlementAmountMinor, trip.baseCurrency, trip.customCurrencies)}
                  </span>
                </div>
              </div>
            )}

            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">거래 일시</span>
              <input
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base text-[#1B2A3D]"
              />
            </label>

            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">메모 (선택)</span>
              <input
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="예: 현금 대여, 중간 계좌이체"
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base text-[#1B2A3D]"
              />
            </label>
          </div>

          {errors.length > 0 && (
            <div className="rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 text-sm text-[#A82A5D]">
              {errors[0]}
            </div>
          )}
        </form>

        <div className="flex gap-3 border-t border-[#CBE2F5] bg-white px-5 py-3.5 pb-safe">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] flex-1 rounded-xl border border-[#CBE2F5] text-base font-semibold text-[#4E6278]"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={errors.length > 0}
            className="min-h-[48px] flex-[2] rounded-xl bg-[#1D70A6] text-base font-bold text-white hover:bg-[#165A87] disabled:opacity-45"
          >
            저장하기
          </button>
        </div>
      </div>
    </div>
  );
};
