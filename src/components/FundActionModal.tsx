import React, { useMemo, useState } from 'react';
import { X } from 'lucide-react';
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
  FundDepositTransaction,
  FundReturnTransaction,
  FundWallet,
  Trip,
} from '../types';
import { MemberAvatar } from './MemberAvatar';

function nowLocalInputValue(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface WalletModalProps {
  trip: Trip;
  initialWallet?: FundWallet | null;
  onSave: (wallet: FundWallet) => void;
  onDelete?: (walletId: string) => void;
  onClose: () => void;
}

function getDefaultWalletName(existingWallets: FundWallet[]): string {
  const base = '여행 공금 지갑';
  const existing = new Set(existingWallets.map((w) => w.name.trim().toLowerCase()));
  if (!existing.has(base.toLowerCase())) return base;
  let idx = 2;
  while (existing.has(`${base} ${idx}`.toLowerCase())) {
    idx += 1;
  }
  return `${base} ${idx}`;
}

export const WalletModal: React.FC<WalletModalProps> = ({
  trip,
  initialWallet,
  onSave,
  onDelete,
  onClose,
}) => {
  const activeMembers = trip.members.filter((m) => m.active);
  const allCurrencies = getAllCurrencies(trip.customCurrencies);

  const [name, setName] = useState(
    () => initialWallet?.name ?? getDefaultWalletName(trip.wallets)
  );
  const [custodianId, setCustodianId] = useState(
    initialWallet?.custodianId ?? activeMembers[0]?.id ?? ''
  );
  const [currency, setCurrency] = useState(initialWallet?.currency ?? trip.baseCurrency);
  const curMeta = getCurrencyMeta(currency, trip.customCurrencies);
  const isForeign = currency.toUpperCase() !== trip.baseCurrency.toUpperCase();

  const regRate = trip.exchangeRates[currency.toUpperCase()];
  const [baseUnit, setBaseUnit] = useState<1 | 100 | 1000>(
    initialWallet?.fixedRate?.baseUnit ?? regRate?.baseUnit ?? curMeta.defaultBaseUnit
  );
  const [rateInput, setRateInput] = useState<string>(
    initialWallet?.fixedRate
      ? String(initialWallet.fixedRate.rateInSettlement)
      : regRate
        ? String(regRate.rateInSettlement)
        : ''
  );
  const [remainingHandling, setRemainingHandling] = useState<
    'record_return' | 'custodian_keeps'
  >(initialWallet?.remainingHandling ?? 'custodian_keeps');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const linkedTxCount = useMemo(() => {
    if (!initialWallet) return 0;
    return trip.transactions.filter((tx) => {
      if (tx.type === 'expense') {
        return tx.payerType === 'fund' && tx.payerId === initialWallet.id;
      }
      if (tx.type === 'fund_deposit' || tx.type === 'fund_return') {
        return tx.walletId === initialWallet.id;
      }
      return false;
    }).length;
  }, [initialWallet, trip.transactions]);

  const trimmedName = name.trim();
  const isDuplicateName =
    trimmedName.length > 0 &&
    trip.wallets.some(
      (w) =>
        w.id !== initialWallet?.id &&
        w.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );

  const parsedRate = parseFloat(rateInput);
  const valid =
    trimmedName.length > 0 &&
    !isDuplicateName &&
    Boolean(custodianId) &&
    (!isForeign || (!Number.isNaN(parsedRate) && parsedRate > 0));

  const handleCurrencyChange = (nextCur: string) => {
    setCurrency(nextCur);
    if (nextCur.toUpperCase() === trip.baseCurrency.toUpperCase()) return;
    const r = trip.exchangeRates[nextCur.toUpperCase()];
    if (r) {
      setBaseUnit(r.baseUnit);
      setRateInput(String(r.rateInSettlement));
    } else {
      setBaseUnit(getCurrencyMeta(nextCur, trip.customCurrencies).defaultBaseUnit);
      setRateInput('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    onSave({
      id: initialWallet?.id ?? createId('wallet'),
      name: name.trim(),
      custodianId,
      currency,
      fixedRate: isForeign
        ? {
            baseUnit,
            rateInSettlement: parsedRate,
            isManualSettlementAmount: false,
          }
        : undefined,
      remainingHandling,
      createdAt: initialWallet?.createdAt ?? new Date().toISOString(),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4">
      <div className="flex max-h-[90vh] w-full flex-col rounded-t-3xl border border-[#CBE2F5] bg-[#F4FAFF] shadow-2xl md:max-w-lg md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#CBE2F5] bg-white px-5 py-4 rounded-t-3xl">
          <h2 className="text-xl font-bold text-[#1B2A3D]">
            {initialWallet ? '공금 지갑 수정' : '새 공금 지갑 만들기'}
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
          <div className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-4">
            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">지갑 이름</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 오사카 엔화 공금, 식비 공금"
                aria-invalid={isDuplicateName}
                className={`mt-1.5 w-full min-h-[46px] rounded-xl border px-3.5 text-base font-medium text-[#1B2A3D] ${
                  isDuplicateName
                    ? 'border-[#E36495] bg-[#FFF0F6]'
                    : 'border-[#CBE2F5] bg-[#F4FAFF]'
                }`}
              />
              {isDuplicateName && (
                <p className="mt-1.5 text-xs sm:text-sm font-semibold text-[#B83268]">
                  이미 같은 이름의 공금 지갑이 있습니다. 다른 이름을 입력해 주세요.
                </p>
              )}
            </label>

            <div>
              <span className="text-sm font-semibold text-[#4E6278]">공금 관리 담당자</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {activeMembers.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setCustodianId(m.id)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold ${
                      custodianId === m.id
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

            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">지갑 통화</span>
              <select
                value={currency}
                onChange={(e) => handleCurrencyChange(e.target.value)}
                disabled={Boolean(initialWallet)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base font-semibold text-[#1B2A3D] disabled:opacity-60"
              >
                {allCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} ({c.symbol})
                  </option>
                ))}
              </select>
            </label>

            {isForeign && (
              <div className="space-y-2.5 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3.5">
                <span className="text-sm font-semibold text-[#1B2A3D]">
                  공금 지갑 고정 협의 환율
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={baseUnit}
                    onChange={(e) =>
                      setBaseUnit(Number(e.target.value) as 1 | 100 | 1000)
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
              </div>
            )}

            <div>
              <span className="text-sm font-semibold text-[#4E6278]">
                남은 공금을 어떻게 처리할까요?
              </span>
              <p className="mt-0.5 text-xs sm:text-sm text-[#4E6278]">
                두 방식 모두 각자의 금액을 공평하게 계산합니다.
              </p>
              <div className="mt-2 space-y-2.5">
                <label className="flex items-start gap-2.5 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3.5 text-sm">
                  <input
                    type="radio"
                    name="remHandling"
                    checked={remainingHandling === 'custodian_keeps'}
                    onChange={() => setRemainingHandling('custodian_keeps')}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#1D70A6]"
                  />
                  <div>
                    <strong className="text-[#1B2A3D] leading-snug">
                      담당자가 갖고, 정산 송금에 합쳐서 계산하기
                    </strong>
                    <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[#4E6278]">
                      남은 돈을 먼저 나눠갖지 않고, 한 번의 정산 송금으로 끝냅니다.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-2.5 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3.5 text-sm">
                  <input
                    type="radio"
                    name="remHandling"
                    checked={remainingHandling === 'record_return'}
                    onChange={() => setRemainingHandling('record_return')}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#1D70A6]"
                  />
                  <div>
                    <strong className="text-[#1B2A3D] leading-snug">
                      공금은 따로 돌려받고, 나머지 지출만 정산하기
                    </strong>
                    <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[#4E6278]">
                      공금 잔액을 직접 돌려줄 때 선택하세요.
                    </p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {initialWallet && onDelete && (
            <div className="rounded-2xl border border-[#F6C8DB] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#A82A5D]">공금 지갑 삭제</div>
                  <p className="mt-0.5 text-xs sm:text-sm text-[#4E6278]">
                    삭제한 지갑과 연결된 공금 내역은 복구할 수 없습니다.
                  </p>
                </div>
                {!confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-[42px] rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] px-3.5 text-sm font-semibold text-[#A82A5D] hover:bg-[#FFE3EE] shrink-0"
                  >
                    지갑 삭제
                  </button>
                )}
              </div>

              {confirmDelete && (
                <div className="rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 space-y-2.5 text-sm text-[#A82A5D]">
                  <p className="font-semibold leading-relaxed">
                    "{initialWallet.name}" 지갑을 삭제하면 복구할 수 없습니다.
                    {linkedTxCount > 0 &&
                      ` 이 지갑과 연결된 납입·반환·공금 지출 ${linkedTxCount}건도 함께 영구 삭제됩니다.`}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[38px] rounded-lg bg-white px-3.5 text-sm font-semibold text-[#4E6278]"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(initialWallet.id)}
                      className="min-h-[38px] rounded-lg bg-[#B83268] px-3.5 text-sm font-semibold text-white"
                    >
                      삭제 확인
                    </button>
                  </div>
                </div>
              )}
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
            disabled={!valid}
            className="min-h-[48px] flex-[2] rounded-xl bg-[#1D70A6] text-base font-bold text-white hover:bg-[#165A87] disabled:opacity-45"
          >
            {initialWallet ? '수정 저장' : '공금 지갑 만들기'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface FundBatchEntryModalProps {
  trip: Trip;
  wallet: FundWallet;
  actionType: 'deposit' | 'return';
  presetAmountsOriginalMinor?: Record<string, number>;
  onSaveBatch: (
    txs: (FundDepositTransaction | FundReturnTransaction)[]
  ) => void;
  onClose: () => void;
}

export const FundBatchEntryModal: React.FC<FundBatchEntryModalProps> = ({
  trip,
  wallet,
  actionType,
  presetAmountsOriginalMinor,
  onSaveBatch,
  onClose,
}) => {
  const activeMembers = trip.members.filter((m) => m.active);
  const meta = getCurrencyMeta(wallet.currency, trip.customCurrencies);

  const [inputs, setInputs] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    if (presetAmountsOriginalMinor) {
      for (const [mId, minor] of Object.entries(presetAmountsOriginalMinor)) {
        if (minor > 0) out[mId] = formatMinorInput(minor, meta.decimals);
      }
    }
    return out;
  });
  const [dateTime, setDateTime] = useState(nowLocalInputValue());
  const [memo, setMemo] = useState(
    actionType === 'deposit' ? `${wallet.name} 납입` : `${wallet.name} 잔액 반환`
  );

  const rateSnapshot = useMemo(() => {
    if (wallet.currency.toUpperCase() === trip.baseCurrency.toUpperCase()) {
      return { baseUnit: 1 as const, rateInSettlement: 1, isManualSettlementAmount: false };
    }
    return (
      wallet.fixedRate ?? {
        baseUnit: trip.exchangeRates[wallet.currency.toUpperCase()]?.baseUnit ?? 1,
        rateInSettlement:
          trip.exchangeRates[wallet.currency.toUpperCase()]?.rateInSettlement ?? 1,
        isManualSettlementAmount: false,
      }
    );
  }, [wallet, trip.baseCurrency, trip.exchangeRates]);

  const parsedAmounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of activeMembers) {
      out[m.id] = parseToMinorUnits(inputs[m.id] || '0', meta.decimals);
    }
    return out;
  }, [activeMembers, inputs, meta.decimals]);

  const totalMinor = Object.values(parsedAmounts).reduce((a, b) => a + b, 0);

  const handleApplySameToAll = () => {
    const firstNonZero = activeMembers.find((m) => (inputs[m.id] ?? '').trim() !== '');
    if (!firstNonZero) return;
    const val = inputs[firstNonZero.id];
    const next: Record<string, string> = {};
    for (const m of activeMembers) next[m.id] = val;
    setInputs(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (totalMinor <= 0) return;

    const now = new Date().toISOString();
    const txs: (FundDepositTransaction | FundReturnTransaction)[] = [];
    for (const m of activeMembers) {
      const amt = parsedAmounts[m.id] ?? 0;
      if (amt <= 0) continue;
      const settleAmt = convertMinorToSettlement(
        amt,
        wallet.currency,
        trip.baseCurrency,
        rateSnapshot,
        trip.customCurrencies
      );
      if (actionType === 'deposit') {
        txs.push({
          id: createId('tx'),
          type: 'fund_deposit',
          walletId: wallet.id,
          memberId: m.id,
          currency: wallet.currency,
          amountMinor: amt,
          rateSnapshot,
          settlementAmountMinor: settleAmt,
          dateTime,
          memo: memo.trim() || undefined,
          createdAt: now,
        });
      } else {
        txs.push({
          id: createId('tx'),
          type: 'fund_return',
          walletId: wallet.id,
          memberId: m.id,
          currency: wallet.currency,
          amountMinor: amt,
          rateSnapshot,
          settlementAmountMinor: settleAmt,
          dateTime,
          memo: memo.trim() || undefined,
          createdAt: now,
        });
      }
    }
    onSaveBatch(txs);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4">
      <div className="flex max-h-[90vh] w-full flex-col rounded-t-3xl border border-[#CBE2F5] bg-[#F4FAFF] shadow-2xl md:max-w-lg md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#CBE2F5] bg-white px-5 py-4 rounded-t-3xl">
          <div className="min-w-0 pr-2">
            <h2 className="text-xl font-bold text-[#1B2A3D]">
              {actionType === 'deposit' ? '공금 납입 기록' : '남은 공금 반환 기록'}
            </h2>
            <p className="text-sm text-[#4E6278] break-words">
              {wallet.name} · {wallet.currency}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[#4E6278] hover:bg-[#EAF5FF]"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#4E6278]">
                참여자별 {actionType === 'deposit' ? '납입' : '반환'} 금액 ({wallet.currency})
              </span>
              <button
                type="button"
                onClick={handleApplySameToAll}
                className="min-h-[36px] rounded-lg bg-[#EAF5FF] px-3 text-xs sm:text-sm font-semibold text-[#145987] hover:bg-[#DCF0FF] whitespace-nowrap"
              >
                첫 입력값 모두 적용
              </button>
            </div>

            {activeMembers.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <MemberAvatar member={m} size="xs" />
                  <span className="text-base font-semibold text-[#1B2A3D] break-words">{m.name}</span>
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={inputs[m.id] ?? ''}
                  onChange={(e) =>
                    setInputs((prev) => ({ ...prev, [m.id]: e.target.value }))
                  }
                  placeholder="0"
                  className="min-h-[42px] w-32 sm:w-36 rounded-lg border border-[#CBE2F5] bg-white px-3 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                />
              </div>
            ))}

            <div className="flex items-center justify-between border-t border-[#CBE2F5] pt-3 text-base">
              <span className="font-semibold text-[#4E6278]">합계</span>
              <span className="font-bold text-[#145987] tabular-nums">
                {formatMoney(totalMinor, wallet.currency, trip.customCurrencies)}
              </span>
            </div>

            <label className="block pt-1">
              <span className="text-sm font-semibold text-[#4E6278]">일시</span>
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
                className="mt-1 w-full min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base text-[#1B2A3D]"
              />
            </label>
          </div>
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
            disabled={totalMinor <= 0}
            className="min-h-[48px] flex-[2] rounded-xl bg-[#1D70A6] text-base font-bold text-white hover:bg-[#165A87] disabled:opacity-45"
          >
            {actionType === 'deposit' ? '납입 저장' : '반환 저장'}
          </button>
        </div>
      </div>
    </div>
  );
};
