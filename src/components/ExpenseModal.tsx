import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatMinorInput,
  formatMoney,
  getAllCurrencies,
  getCurrencyMeta,
  parseToMinorUnits,
} from '../engine/currency';
import type { WalletSummary } from '../engine/settlement';
import { computeExpenseSplit } from '../engine/split';
import { createId } from '../storage/tripStorage';
import type {
  ExchangeRateConfig,
  ExchangeRateSnapshot,
  ExpenseCategory,
  ExpenseExtra,
  ExpenseTransaction,
  ExtraBasis,
  ExtraSplitMethod,
  ExtraType,
  SharedLineItem,
  Trip,
} from '../types';
import { MemberAvatar } from './MemberAvatar';

const CATEGORIES: ExpenseCategory[] = [
  '식사',
  '카페',
  '숙소',
  '교통',
  '관광',
  '쇼핑',
  '주류',
  '기타',
];

const EXTRA_TYPE_LABELS: Record<ExtraType, string> = {
  vat: '부가가치세',
  tip: '팁',
  service_charge: '서비스차지',
  shipping: '배송비',
  card_fee: '카드 수수료',
  other: '기타 비용',
  discount: '할인 및 쿠폰',
};

const EXTRA_BASIS_LABELS: Record<ExtraBasis, string> = {
  base_subtotal: '기본 금액 기준',
  after_discount: '할인 후 금액 기준',
  after_tax: '세후 금액 기준',
};

const EXTRA_SPLIT_LABELS: Record<ExtraSplitMethod, string> = {
  equal: '균등 분배',
  proportional: '주문금액 비례',
  exact: '직접 금액 지정',
  single: '특정인 전액 부담',
};

function nowLocalInputValue(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface ExpenseModalProps {
  trip: Trip;
  walletSummaries: WalletSummary[];
  initialExpense?: ExpenseTransaction | null;
  isDuplicate?: boolean;
  onSave: (
    tx: ExpenseTransaction,
    saveDefaultRate?: ExchangeRateConfig
  ) => void;
  onClose: () => void;
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  trip,
  walletSummaries,
  initialExpense,
  isDuplicate = false,
  onSave,
  onClose,
}) => {
  const activeMembers = useMemo(
    () => trip.members.filter((m) => m.active || (initialExpense && initialExpense.beneficiaryIds.includes(m.id))),
    [trip.members, initialExpense]
  );
  const allCurrencies = useMemo(
    () => getAllCurrencies(trip.customCurrencies),
    [trip.customCurrencies]
  );

  // Initial values
  const defaultPayer = useMemo(() => {
    if (initialExpense) {
      return { payerType: initialExpense.payerType, payerId: initialExpense.payerId };
    }
    if (trip.lastUsedPayer) {
      return trip.lastUsedPayer;
    }
    return {
      payerType: 'member' as const,
      payerId: activeMembers[0]?.id ?? trip.members[0]?.id ?? '',
    };
  }, [initialExpense, trip.lastUsedPayer, activeMembers, trip.members]);

  const defaultCurrency =
    initialExpense?.currency ?? trip.lastUsedCurrency ?? trip.baseCurrency;

  const [title, setTitle] = useState(
    initialExpense
      ? isDuplicate
        ? `${initialExpense.title} (복사)`
        : initialExpense.title
      : ''
  );
  const [category, setCategory] = useState<ExpenseCategory>(
    initialExpense?.category ?? '식사'
  );
  const [dateTime, setDateTime] = useState(
    initialExpense && !isDuplicate ? initialExpense.dateTime : nowLocalInputValue()
  );
  const [payerType, setPayerType] = useState<'member' | 'fund'>(defaultPayer.payerType);
  const [payerId, setPayerId] = useState<string>(defaultPayer.payerId);
  const [currency, setCurrency] = useState<string>(defaultCurrency);

  const initialBaseMinor = useMemo(() => {
    if (!initialExpense) return 0;
    if (initialExpense.splitMode === 'individual') return 0;
    return initialExpense.baseSubtotalOriginalMinor ?? initialExpense.originalAmountMinor;
  }, [initialExpense]);

  const initCurrencyMeta = getCurrencyMeta(defaultCurrency, trip.customCurrencies);
  const [baseAmountInput, setBaseAmountInput] = useState(
    initialExpense && initialBaseMinor > 0
      ? formatMinorInput(initialBaseMinor, initCurrencyMeta.decimals)
      : ''
  );

  // Exchange rate states
  const getRateForCurrency = (cur: string): ExchangeRateConfig | null => {
    if (cur.toUpperCase() === trip.baseCurrency.toUpperCase()) {
      return { currencyCode: cur, baseUnit: 1, rateInSettlement: 1, updatedAt: '' };
    }
    return trip.exchangeRates[cur.toUpperCase()] ?? null;
  };

  const initRate = initialExpense?.rateSnapshot ?? getRateForCurrency(defaultCurrency);
  const [rateBaseUnit, setRateBaseUnit] = useState<1 | 100 | 1000>(
    initRate?.baseUnit ?? getCurrencyMeta(defaultCurrency, trip.customCurrencies).defaultBaseUnit
  );
  const [rateInput, setRateInput] = useState<string>(
    initRate ? String(initRate.rateInSettlement) : ''
  );
  const [useManualCardSettlement, setUseManualCardSettlement] = useState<boolean>(
    initialExpense?.rateSnapshot.isManualSettlementAmount ?? false
  );
  const settleMeta = getCurrencyMeta(trip.baseCurrency, trip.customCurrencies);
  const [manualSettlementInput, setManualSettlementInput] = useState<string>(
    initialExpense && initialExpense.rateSnapshot.isManualSettlementAmount
      ? formatMinorInput(initialExpense.settlementAmountMinor, settleMeta.decimals)
      : ''
  );
  const [saveAsDefaultRate, setSaveAsDefaultRate] = useState(false);

  // Beneficiaries & split mode
  const [beneficiaryIds, setBeneficiaryIds] = useState<string[]>(
    initialExpense?.beneficiaryIds ?? activeMembers.map((m) => m.id)
  );
  const [splitMode, setSplitMode] = useState<'equal' | 'individual' | 'manual'>(
    initialExpense?.splitMode ?? 'equal'
  );

  // Individual amounts & notes
  const [individualInputs, setIndividualInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initialExpense?.individualAmountsMinor) {
      const m = getCurrencyMeta(initialExpense.currency, trip.customCurrencies);
      for (const [id, minor] of Object.entries(initialExpense.individualAmountsMinor)) {
        map[id] = formatMinorInput(minor, m.decimals);
      }
    }
    return map;
  });
  const [individualNotes, setIndividualNotes] = useState<Record<string, string>>(
    initialExpense?.individualItemNotes ?? {}
  );
  const [sharedItems, setSharedItems] = useState<SharedLineItem[]>(
    initialExpense?.sharedItems ?? []
  );

  // Manual original shares
  const [manualInputs, setManualInputs] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initialExpense?.splitMode === 'manual') {
      const m = getCurrencyMeta(initialExpense.currency, trip.customCurrencies);
      for (const [id, minor] of Object.entries(initialExpense.finalSharesOriginalMinor)) {
        map[id] = formatMinorInput(minor, m.decimals);
      }
    }
    return map;
  });

  // Extras
  const [showExtrasSection, setShowExtrasSection] = useState<boolean>(
    (initialExpense?.extras?.length ?? 0) > 0
  );
  const [extras, setExtras] = useState<ExpenseExtra[]>(initialExpense?.extras ?? []);
  const [taxIncludedInBase, setTaxIncludedInBase] = useState<boolean>(
    initialExpense?.taxIncludedNotice ?? false
  );

  const [memo, setMemo] = useState(initialExpense?.memo ?? '');
  const [negativeConfirmed, setNegativeConfirmed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const txMeta = getCurrencyMeta(currency, trip.customCurrencies);
  const isForeign = currency.toUpperCase() !== trip.baseCurrency.toUpperCase();
  const hasRegisteredRate = Boolean(getRateForCurrency(currency));

  const handleCurrencyChange = (nextCur: string) => {
    setCurrency(nextCur);
    setUseManualCardSettlement(false);
    setManualSettlementInput('');
    if (nextCur.toUpperCase() === trip.baseCurrency.toUpperCase()) {
      setRateBaseUnit(1);
      setRateInput('1');
      return;
    }
    // Check if paying from a fund wallet matching that currency
    if (payerType === 'fund') {
      const w = trip.wallets.find((x) => x.id === payerId);
      if (w && w.currency.toUpperCase() === nextCur.toUpperCase() && w.fixedRate) {
        setRateBaseUnit(w.fixedRate.baseUnit);
        setRateInput(String(w.fixedRate.rateInSettlement));
        return;
      }
    }
    const reg = getRateForCurrency(nextCur);
    if (reg) {
      setRateBaseUnit(reg.baseUnit);
      setRateInput(String(reg.rateInSettlement));
    } else {
      setRateBaseUnit(getCurrencyMeta(nextCur, trip.customCurrencies).defaultBaseUnit);
      setRateInput('');
    }
  };

  const handleSelectPayer = (type: 'member' | 'fund', id: string) => {
    setPayerType(type);
    setPayerId(id);
    if (type === 'fund') {
      const w = trip.wallets.find((x) => x.id === id);
      if (w) {
        setCurrency(w.currency);
        if (w.currency.toUpperCase() === trip.baseCurrency.toUpperCase()) {
          setRateBaseUnit(1);
          setRateInput('1');
        } else if (w.fixedRate) {
          setRateBaseUnit(w.fixedRate.baseUnit);
          setRateInput(String(w.fixedRate.rateInSettlement));
        }
      }
    }
  };

  const toggleBeneficiary = (id: string) => {
    setBeneficiaryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const parsedRateNum = parseFloat(rateInput);
  const rateIsValid =
    !isForeign ||
    useManualCardSettlement ||
    (!Number.isNaN(parsedRateNum) && parsedRateNum > 0);

  const effectiveRateSnapshot: ExchangeRateSnapshot = useMemo(() => {
    if (!isForeign) {
      return { baseUnit: 1, rateInSettlement: 1, isManualSettlementAmount: false };
    }
    const baseAmount = parseToMinorUnits(baseAmountInput || '0', txMeta.decimals);
    const manualSettle = parseToMinorUnits(
      manualSettlementInput || '0',
      settleMeta.decimals
    );
    if (useManualCardSettlement) {
      const impliedRate =
        baseAmount > 0 && manualSettle > 0
          ? Number(
              (
                ((manualSettle / 10 ** settleMeta.decimals) * rateBaseUnit) /
                (baseAmount / 10 ** txMeta.decimals)
              ).toFixed(4)
            )
          : parsedRateNum || 0;
      return {
        baseUnit: rateBaseUnit,
        rateInSettlement: impliedRate,
        isManualSettlementAmount: true,
      };
    }
    return {
      baseUnit: rateBaseUnit,
      rateInSettlement: !Number.isNaN(parsedRateNum) && parsedRateNum > 0 ? parsedRateNum : 0,
      isManualSettlementAmount: false,
    };
  }, [
    isForeign,
    useManualCardSettlement,
    baseAmountInput,
    manualSettlementInput,
    txMeta.decimals,
    settleMeta.decimals,
    rateBaseUnit,
    parsedRateNum,
  ]);

  const parsedIndividualMinor = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of activeMembers) {
      out[m.id] = parseToMinorUnits(individualInputs[m.id] || '0', txMeta.decimals);
    }
    return out;
  }, [activeMembers, individualInputs, txMeta.decimals]);

  const parsedManualMinor = useMemo(() => {
    const out: Record<string, number> = {};
    for (const m of activeMembers) {
      out[m.id] = parseToMinorUnits(manualInputs[m.id] || '0', txMeta.decimals);
    }
    return out;
  }, [activeMembers, manualInputs, txMeta.decimals]);

  const splitResult = useMemo(() => {
    const baseMinor = parseToMinorUnits(baseAmountInput || '0', txMeta.decimals);
    const manualSettleMinor =
      isForeign && useManualCardSettlement
        ? parseToMinorUnits(manualSettlementInput || '0', settleMeta.decimals)
        : undefined;

    return computeExpenseSplit({
      splitMode,
      baseAmountMinor: baseMinor,
      beneficiaryIds,
      individualAmountsMinor: parsedIndividualMinor,
      sharedItems,
      extras,
      manualSharesOriginalMinor: parsedManualMinor,
      txCurrency: currency,
      settlementCurrency: trip.baseCurrency,
      rateSnapshot: effectiveRateSnapshot,
      manualSettlementAmountMinor: manualSettleMinor,
      customCurrencies: trip.customCurrencies,
      allMemberIds: trip.members.map((m) => m.id),
      taxIncludedInBase,
    });
  }, [
    baseAmountInput,
    txMeta.decimals,
    isForeign,
    useManualCardSettlement,
    manualSettlementInput,
    settleMeta.decimals,
    splitMode,
    beneficiaryIds,
    parsedIndividualMinor,
    sharedItems,
    extras,
    parsedManualMinor,
    currency,
    trip.baseCurrency,
    effectiveRateSnapshot,
    trip.customCurrencies,
    trip.members,
    taxIncludedInBase,
  ]);

  // Check insufficient fund wallet balance
  const selectedWalletSummary = useMemo(() => {
    if (payerType !== 'fund') return null;
    return walletSummaries.find((w) => w.wallet.id === payerId) ?? null;
  }, [payerType, payerId, walletSummaries]);

  const fundInsufficient = useMemo(() => {
    if (!selectedWalletSummary) return false;
    const prevContribution =
      initialExpense &&
      !isDuplicate &&
      initialExpense.payerType === 'fund' &&
      initialExpense.payerId === payerId
        ? initialExpense.settlementAmountMinor
        : 0;
    return (
      splitResult.totalSettlementMinor >
      selectedWalletSummary.remainingSettlementMinor + prevContribution
    );
  }, [selectedWalletSummary, initialExpense, isDuplicate, payerId, splitResult.totalSettlementMinor]);

  const allBlockingErrors = useMemo(() => {
    const errs: string[] = [];
    if (!title.trim()) errs.push('지출 항목명을 입력해주세요.');
    if (!payerId) errs.push('결제자를 선택해주세요.');
    if (isForeign && !rateIsValid) {
      errs.push('등록된 환율이 없습니다. 합의한 환율 또는 실제 결제액을 직접 입력해주세요.');
    }
    if (isForeign && useManualCardSettlement) {
      const mSettle = parseToMinorUnits(manualSettlementInput || '0', settleMeta.decimals);
      if (mSettle <= 0) errs.push('실제 정산 통화 결제 금액을 입력해주세요.');
    }
    errs.push(...splitResult.validationErrors);
    if (splitResult.hasNegativeMemberShare && !negativeConfirmed) {
      errs.push('할인으로 인해 부담액이 마이너스(-)인 참여자가 있습니다. 아래 확인란을 체크해주세요.');
    }
    return errs;
  }, [
    title,
    payerId,
    isForeign,
    rateIsValid,
    useManualCardSettlement,
    manualSettlementInput,
    settleMeta.decimals,
    splitResult.validationErrors,
    splitResult.hasNegativeMemberShare,
    negativeConfirmed,
  ]);

  const addSharedItem = () => {
    setSharedItems((prev) => [
      ...prev,
      {
        id: createId('item'),
        name: '',
        amountMinor: 0,
        beneficiaryIds: activeMembers.map((m) => m.id),
      },
    ]);
  };

  const addExtra = (type: ExtraType) => {
    setShowExtrasSection(true);
    setExtras((prev) => [
      ...prev,
      {
        id: createId('extra'),
        type,
        label: EXTRA_TYPE_LABELS[type],
        inputMode: type === 'vat' || type === 'tip' ? 'percent' : 'fixed',
        percent: type === 'vat' ? 10 : type === 'tip' ? 15 : 0,
        fixedAmountMinor: 0,
        basis: 'base_subtotal',
        splitMethod:
          type === 'vat' && splitMode === 'individual' ? 'proportional' : 'equal',
        beneficiaryIds:
          beneficiaryIds.length > 0 ? beneficiaryIds : activeMembers.map((m) => m.id),
      },
    ]);
  };

  const updateExtra = (id: string, patch: Partial<ExpenseExtra>) => {
    setExtras((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || allBlockingErrors.length > 0) return;
    setIsSaving(true);

    const activeBeneficiaries = Object.keys(splitResult.finalSharesOriginalMinor);
    const tx: ExpenseTransaction = {
      id: initialExpense && !isDuplicate ? initialExpense.id : createId('tx'),
      type: 'expense',
      title: title.trim(),
      dateTime,
      category,
      payerType,
      payerId,
      currency,
      baseSubtotalOriginalMinor: splitResult.baseSubtotalMinor,
      originalAmountMinor: splitResult.totalOriginalMinor,
      rateSnapshot: effectiveRateSnapshot,
      settlementAmountMinor: splitResult.totalSettlementMinor,
      splitMode,
      beneficiaryIds: activeBeneficiaries,
      individualAmountsMinor:
        splitMode === 'individual' ? parsedIndividualMinor : undefined,
      individualItemNotes:
        splitMode === 'individual' ? individualNotes : undefined,
      sharedItems: splitMode === 'individual' ? sharedItems : undefined,
      extras: extras.length > 0 ? extras : undefined,
      taxIncludedNotice: taxIncludedInBase,
      finalSharesOriginalMinor: splitResult.finalSharesOriginalMinor,
      finalSharesSettlementMinor: splitResult.finalSharesSettlementMinor,
      memo: memo.trim() || undefined,
      createdAt:
        initialExpense && !isDuplicate
          ? initialExpense.createdAt
          : new Date().toISOString(),
    };

    const rateToSave: ExchangeRateConfig | undefined =
      isForeign && saveAsDefaultRate && !useManualCardSettlement && parsedRateNum > 0
        ? {
            currencyCode: currency.toUpperCase(),
            baseUnit: rateBaseUnit,
            rateInSettlement: parsedRateNum,
            updatedAt: new Date().toISOString(),
          }
        : undefined;

    onSave(tx, rateToSave);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="지출 입력"
    >
      <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl border border-[#CBE2F5] bg-[#F4FAFF] shadow-2xl md:max-w-2xl md:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#CBE2F5] bg-white px-5 py-4 rounded-t-3xl">
          <div>
            <h2 className="text-xl font-bold text-[#1B2A3D]">
              {initialExpense
                ? isDuplicate
                  ? '지출 복제하기'
                  : '지출 수정하기'
                : '새 지출 추가'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#4E6278] hover:bg-[#EAF5FF] hover:text-[#1B2A3D]"
            aria-label="닫기"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* 1. 결제 항목명, 카테고리, 일시 */}
          <section className="space-y-3 rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">1. 결제 항목명</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="예: 도톤보리 이자카야, 택시비, 편의점"
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3.5 text-base font-medium text-[#1B2A3D] placeholder:text-[#9CA3AF] focus:border-[#1D70A6] focus:bg-white focus:outline-none"
                required
              />
            </label>

            <div>
              <span className="text-sm font-semibold text-[#4E6278]">카테고리</span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[40px] rounded-xl px-3.5 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      category === cat
                        ? 'bg-[#1D70A6] text-white'
                        : 'bg-[#EAF5FF] text-[#4E6278] hover:text-[#1B2A3D]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">결제 일시</span>
              <input
                type="datetime-local"
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3.5 text-base text-[#1B2A3D] focus:border-[#1D70A6] focus:bg-white focus:outline-none"
              />
            </label>
          </section>

          {/* 2. 결제자 선택 */}
          <section className="space-y-3 rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <span className="block text-sm font-semibold text-[#4E6278]">
              2. 누가 결제했나요?
            </span>
            <div className="flex flex-wrap gap-2">
              {activeMembers.map((m) => {
                const selected = payerType === 'member' && payerId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectPayer('member', m.id)}
                    className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold transition-colors ${
                      selected
                        ? 'border-[#1D70A6] bg-[#EAF5FF] text-[#1B2A3D]'
                        : 'border-[#CBE2F5] bg-white text-[#4E6278] hover:bg-[#F4FAFF]'
                    }`}
                  >
                    <MemberAvatar member={m} size="xs" />
                    <span>{m.name}</span>
                  </button>
                );
              })}
              {trip.wallets.map((w) => {
                const selected = payerType === 'fund' && payerId === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => handleSelectPayer('fund', w.id)}
                    className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold transition-colors ${
                      selected
                        ? 'border-[#EED37A] bg-[#FFF8DF] text-[#1B2A3D]'
                        : 'border-[#CBE2F5] bg-white text-[#4E6278] hover:bg-[#F4FAFF]'
                    }`}
                  >
                    <span className="rounded-md bg-[#FFF5CC] px-2 py-0.5 text-xs font-bold text-[#855A00]">
                      공금
                    </span>
                    <span>{w.name}</span>
                  </button>
                );
              })}
            </div>

            {selectedWalletSummary && (
              <div className="rounded-xl border border-[#F3DF9B] bg-[#FFF8DF] px-3.5 py-2.5 text-sm text-[#6B5310]">
                현재 공금 잔액:{' '}
                <strong className="text-[#1B2A3D] tabular-nums">
                  {formatMoney(
                    selectedWalletSummary.remainingOriginalMinor,
                    selectedWalletSummary.wallet.currency,
                    trip.customCurrencies
                  )}
                </strong>
                {selectedWalletSummary.wallet.currency !== trip.baseCurrency && (
                  <span>
                    {' '}
                    (약{' '}
                    {formatMoney(
                      selectedWalletSummary.remainingSettlementMinor,
                      trip.baseCurrency,
                      trip.customCurrencies
                    )}
                    )
                  </span>
                )}
              </div>
            )}

            {fundInsufficient && (
              <div className="flex items-start gap-2.5 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 text-sm leading-relaxed text-[#A82A5D]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <strong>공금 잔액이 부족합니다.</strong> 부족한 금액을 개인이 추가로 결제했다면,
                  공금으로 실제 지불한 금액만 이 거래로 기록하고 개인이 낸 차액은 별도 일반 지출로
                  등록하는 것을 권장합니다.
                </div>
              </div>
            )}
          </section>

          {/* 3. 통화 및 금액 입력 */}
          <section className="space-y-3 rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <span className="block text-sm font-semibold text-[#4E6278]">
              3. 결제 통화 및 금액
            </span>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label className="block">
                <span className="text-sm font-medium text-[#4E6278]">통화</span>
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="mt-1 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base font-semibold text-[#1B2A3D] focus:border-[#1D70A6] focus:bg-white focus:outline-none"
                >
                  {allCurrencies.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.name} ({c.symbol})
                    </option>
                  ))}
                </select>
              </label>

              {splitMode !== 'individual' ? (
                <label className="block sm:col-span-2">
                  <span className="text-sm font-medium text-[#4E6278]">
                    {extras.length > 0 ? '기본 지출 금액 (부대비용/할인 전)' : '총 결제 금액'} ({txMeta.code})
                  </span>
                  <div className="mt-1 flex min-h-[46px] items-center gap-2 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3.5 focus-within:border-[#1D70A6] focus-within:bg-white">
                    <span className="shrink-0 text-base font-bold text-[#4E6278]">
                      {txMeta.symbol}
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={baseAmountInput}
                      onChange={(e) => setBaseAmountInput(e.target.value)}
                      placeholder={txMeta.decimals === 0 ? '12000' : '45.50'}
                      className="w-full min-w-0 bg-transparent text-right text-lg font-bold text-[#1B2A3D] tabular-nums focus:outline-none"
                    />
                  </div>
                </label>
              ) : (
                <div className="flex flex-col justify-end sm:col-span-2">
                  <div className="flex min-h-[46px] flex-wrap items-center justify-between gap-2 rounded-xl bg-[#EAF5FF] px-3.5 py-2">
                    <span className="text-sm font-medium text-[#4E6278]">
                      개인별·공유 품목 합계
                    </span>
                    <span className="text-lg font-bold text-[#1B2A3D] tabular-nums">
                      {formatMoney(splitResult.baseSubtotalMinor, currency, trip.customCurrencies)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {isForeign && (
              <div className="space-y-3 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#1B2A3D]">
                    환율 및 {trip.baseCurrency} 환산
                  </span>
                  <label className="flex items-center gap-2 text-sm font-medium text-[#4E6278]">
                    <input
                      type="checkbox"
                      checked={useManualCardSettlement}
                      onChange={(e) => setUseManualCardSettlement(e.target.checked)}
                      className="h-4 w-4 shrink-0 accent-[#1D70A6]"
                    />
                    <span>카드 명세서 실제 {trip.baseCurrency} 결제액 직접 입력</span>
                  </label>
                </div>

                {!hasRegisteredRate && !useManualCardSettlement && (
                  <p className="text-sm font-medium text-[#B83268]">
                    이 모임에 {currency} 기본 환율이 등록되어 있지 않습니다. 합의된 환율을 직접 입력해주세요.
                  </p>
                )}

                {!useManualCardSettlement ? (
                  <div className="space-y-2.5">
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
                        placeholder="예: 950"
                        className="w-32 min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                      />
                      <span className="text-sm font-semibold text-[#1B2A3D]">
                        {trip.baseCurrency}
                      </span>
                    </div>

                    {!hasRegisteredRate && (
                      <label className="flex items-center gap-2 text-sm text-[#4E6278]">
                        <input
                          type="checkbox"
                          checked={saveAsDefaultRate}
                          onChange={(e) => setSaveAsDefaultRate(e.target.checked)}
                          className="h-4 w-4 shrink-0 accent-[#1D70A6]"
                        />
                        <span>이 환율을 모임 기본 환율로도 저장하기</span>
                      </label>
                    )}
                  </div>
                ) : (
                  <label className="block">
                    <span className="text-sm font-medium text-[#4E6278]">
                      실제 청구된 {trip.baseCurrency} 금액
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={manualSettlementInput}
                      onChange={(e) => setManualSettlementInput(e.target.value)}
                      placeholder="예: 114250"
                      className="mt-1 w-full min-h-[44px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                    />
                  </label>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#CBE2F5] pt-2.5 text-sm">
                  <span className="text-[#4E6278]">정산 통화 환산 합계</span>
                  <span className="text-base font-bold text-[#145987] tabular-nums">
                    {formatMoney(
                      splitResult.totalSettlementMinor,
                      trip.baseCurrency,
                      trip.customCurrencies
                    )}
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* 4 & 5. 비용 부담 대상자 & 분배 방식 */}
          <section className="space-y-4 rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-sm font-semibold text-[#4E6278]">
                4. 분배 방식 및 부담 대상자
              </span>
              <span className="text-xs sm:text-sm text-[#4E6278]">
                결제자가 빠지는 지출도 가능
              </span>
            </div>

            {/* Split mode tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EAF5FF] p-1">
              {(
                [
                  ['equal', '균등 분배'],
                  ['individual', '개인별·품목별'],
                  ['manual', '직접 조정'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSplitMode(mode)}
                  className={`min-h-[44px] rounded-lg px-2 text-sm font-semibold transition-colors ${
                    splitMode === mode
                      ? 'bg-white text-[#1B2A3D] shadow-xs'
                      : 'text-[#4E6278] hover:text-[#1B2A3D]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {splitMode === 'equal' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#4E6278]">
                    선택됨: {beneficiaryIds.length}명
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setBeneficiaryIds(activeMembers.map((m) => m.id))}
                      className="min-h-[38px] rounded-lg bg-[#EAF5FF] px-3 text-xs sm:text-sm font-semibold text-[#145987] hover:bg-[#DCF0FF]"
                    >
                      전체 선택
                    </button>
                    <button
                      type="button"
                      onClick={() => setBeneficiaryIds([])}
                      className="min-h-[38px] rounded-lg bg-[#FFF0F6] px-3 text-xs sm:text-sm font-semibold text-[#A82A5D] hover:bg-[#FFE3EE]"
                    >
                      전체 해제
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeMembers.map((m) => {
                    const checked = beneficiaryIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleBeneficiary(m.id)}
                        className={`flex min-h-[46px] items-center gap-2 rounded-xl border px-3.5 py-2 text-base font-semibold transition-colors ${
                          checked
                            ? 'border-[#E36495] bg-[#FFF0F6] text-[#A82A5D]'
                            : 'border-[#CBE2F5] bg-white text-[#4E6278]'
                        }`}
                      >
                        <MemberAvatar member={m} size="xs" />
                        <span>{m.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {splitMode === 'individual' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <span className="text-sm font-medium text-[#4E6278]">
                    개인별 주문 금액 ({txMeta.code})
                  </span>
                  {activeMembers.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-2.5"
                    >
                      <div className="flex min-w-[92px] items-center gap-2">
                        <MemberAvatar member={m} size="xs" />
                        <span className="text-base font-semibold text-[#1B2A3D]">
                          {m.name}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={individualNotes[m.id] ?? ''}
                        onChange={(e) =>
                          setIndividualNotes((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        placeholder="품목명(선택)"
                        className="min-h-[40px] flex-1 min-w-[110px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm text-[#1B2A3D]"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={individualInputs[m.id] ?? ''}
                        onChange={(e) =>
                          setIndividualInputs((prev) => ({
                            ...prev,
                            [m.id]: e.target.value,
                          }))
                        }
                        placeholder="0"
                        className="min-h-[40px] w-28 sm:w-32 rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                      />
                    </div>
                  ))}
                </div>

                {/* Shared items */}
                <div className="space-y-2 border-t border-[#CBE2F5] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[#4E6278]">
                      여럿이 함께 나눈 공유 품목 (와인, 안주 등)
                    </span>
                    <button
                      type="button"
                      onClick={addSharedItem}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#EAF5FF] px-3 text-sm font-semibold text-[#145987] hover:bg-[#DCF0FF] whitespace-nowrap"
                    >
                      <Plus className="h-4 w-4" />
                      공유 품목 추가
                    </button>
                  </div>

                  {sharedItems.map((item) => (
                    <div
                      key={item.id}
                      className="space-y-2.5 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3"
                    >
                      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) =>
                            setSharedItems((prev) =>
                              prev.map((x) =>
                                x.id === item.id ? { ...x, name: e.target.value } : x
                              )
                            )
                          }
                          placeholder="품목명 (예: 와인 1병)"
                          className="min-h-[40px] flex-1 min-w-[140px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-medium text-[#1B2A3D]"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={
                            item.amountMinor > 0
                              ? formatMinorInput(item.amountMinor, txMeta.decimals)
                              : ''
                          }
                          onChange={(e) => {
                            const val = parseToMinorUnits(e.target.value, txMeta.decimals);
                            setSharedItems((prev) =>
                              prev.map((x) =>
                                x.id === item.id ? { ...x, amountMinor: val } : x
                              )
                            );
                          }}
                          placeholder="금액"
                          className="min-h-[40px] w-28 sm:w-32 rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setSharedItems((prev) => prev.filter((x) => x.id !== item.id))
                          }
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#4E6278] hover:bg-white hover:text-[#B83268]"
                          aria-label="공유 품목 삭제"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeMembers.map((m) => {
                          const on = item.beneficiaryIds.includes(m.id);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                setSharedItems((prev) =>
                                  prev.map((x) =>
                                    x.id === item.id
                                      ? {
                                          ...x,
                                          beneficiaryIds: on
                                            ? x.beneficiaryIds.filter((id) => id !== m.id)
                                            : [...x.beneficiaryIds, m.id],
                                        }
                                      : x
                                  )
                                )
                              }
                              className={`min-h-[36px] rounded-lg px-3 text-sm font-semibold ${
                                on
                                  ? 'bg-[#1D70A6] text-white'
                                  : 'border border-[#CBE2F5] bg-white text-[#4E6278]'
                              }`}
                            >
                              {m.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {splitMode === 'manual' && (
              <div className="space-y-2">
                <span className="text-sm font-medium text-[#4E6278]">
                  참여자별 금액 직접 입력 ({txMeta.code})
                </span>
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
                      value={manualInputs[m.id] ?? ''}
                      onChange={(e) =>
                        setManualInputs((prev) => ({
                          ...prev,
                          [m.id]: e.target.value,
                        }))
                      }
                      placeholder="0"
                      className="min-h-[42px] w-32 sm:w-36 rounded-lg border border-[#CBE2F5] bg-white px-3 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 6. 공동 부대비용 및 할인 (선택) */}
          <section className="rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <button
              type="button"
              onClick={() => setShowExtrasSection((v) => !v)}
              className="flex w-full min-h-[44px] items-center justify-between gap-2 text-left"
            >
              <div>
                <span className="text-sm font-semibold text-[#4E6278]">
                  5. 공동 부대비용 · 세금 · 팁 · 할인 (선택)
                </span>
                {extras.length > 0 && (
                  <span className="ml-2 text-sm font-bold text-[#145987]">
                    {extras.length}건 적용 중
                  </span>
                )}
              </div>
              {showExtrasSection ? (
                <ChevronUp className="h-5 w-5 shrink-0 text-[#4E6278]" />
              ) : (
                <ChevronDown className="h-5 w-5 shrink-0 text-[#4E6278]" />
              )}
            </button>

            {showExtrasSection && (
              <div className="mt-3 space-y-3 border-t border-[#CBE2F5] pt-3">
                <label className="flex items-center gap-2 text-sm text-[#4E6278]">
                  <input
                    type="checkbox"
                    checked={taxIncludedInBase}
                    onChange={(e) => setTaxIncludedInBase(e.target.checked)}
                    className="h-4 w-4 shrink-0 accent-[#1D70A6]"
                  />
                  <span>기본 입력 금액에 이미 세금이 포함되어 있음</span>
                </label>

                {splitResult.hasDuplicateTaxRisk && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 text-sm leading-relaxed text-[#A82A5D]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      세금이 이미 포함된 금액이거나 부가가치세가 2회 이상 추가되었습니다. 세금이
                      중복 계산되지 않는지 확인해주세요.
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      'vat',
                      'tip',
                      'service_charge',
                      'shipping',
                      'card_fee',
                      'discount',
                      'other',
                    ] as ExtraType[]
                  ).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => addExtra(t)}
                      className="min-h-[38px] rounded-lg border border-[#CBE2F5] bg-[#EAF5FF] px-3 text-sm font-semibold text-[#1B2A3D] hover:bg-[#DCF0FF]"
                    >
                      + {EXTRA_TYPE_LABELS[t]}
                    </button>
                  ))}
                </div>

                {extras.map((ex) => {
                  const computed = splitResult.extrasResults.find(
                    (r) => r.extraId === ex.id
                  );
                  return (
                    <div
                      key={ex.id}
                      className="space-y-3 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={ex.label}
                          onChange={(e) => updateExtra(ex.id, { label: e.target.value })}
                          className="min-h-[40px] flex-1 min-w-[120px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-sm font-bold text-[#1B2A3D]"
                        />
                        <span
                          className={`text-sm font-bold tabular-nums ${
                            ex.type === 'discount' ? 'text-[#145987]' : 'text-[#1B2A3D]'
                          }`}
                        >
                          {formatMoney(computed?.amountMinor ?? 0, currency, trip.customCurrencies)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExtras((prev) => prev.filter((item) => item.id !== ex.id))
                          }
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#4E6278] hover:bg-white hover:text-[#B83268]"
                          aria-label="부대비용 삭제"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        <select
                          value={ex.inputMode}
                          onChange={(e) =>
                            updateExtra(ex.id, {
                              inputMode: e.target.value as 'fixed' | 'percent',
                            })
                          }
                          className="min-h-[40px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-medium text-[#1B2A3D]"
                        >
                          <option value="fixed">고정 금액 ({txMeta.code})</option>
                          <option value="percent">비율 (%)</option>
                        </select>

                        {ex.inputMode === 'fixed' ? (
                          <input
                            type="text"
                            inputMode="decimal"
                            value={
                              ex.fixedAmountMinor
                                ? formatMinorInput(ex.fixedAmountMinor, txMeta.decimals)
                                : ''
                            }
                            onChange={(e) =>
                              updateExtra(ex.id, {
                                fixedAmountMinor: parseToMinorUnits(
                                  e.target.value,
                                  txMeta.decimals
                                ),
                              })
                            }
                            placeholder="금액"
                            className="min-h-[40px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-right text-sm font-bold text-[#1B2A3D] tabular-nums"
                          />
                        ) : (
                          <div className="relative">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={ex.percent ?? ''}
                              onChange={(e) =>
                                updateExtra(ex.id, {
                                  percent: parseFloat(e.target.value) || 0,
                                })
                              }
                              placeholder="10"
                              className="min-h-[40px] w-full rounded-lg border border-[#CBE2F5] bg-white pl-2.5 pr-7 text-right text-sm font-bold text-[#1B2A3D] tabular-nums"
                            />
                            <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-[#4E6278]">
                              %
                            </span>
                          </div>
                        )}

                        {ex.inputMode === 'percent' && ex.type !== 'discount' && (
                          <select
                            value={ex.basis}
                            onChange={(e) =>
                              updateExtra(ex.id, {
                                basis: e.target.value as ExtraBasis,
                              })
                            }
                            className="col-span-2 min-h-[40px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-medium text-[#1B2A3D] sm:col-span-1"
                          >
                            <option value="base_subtotal">
                              {EXTRA_BASIS_LABELS.base_subtotal}
                            </option>
                            <option value="after_discount">
                              {EXTRA_BASIS_LABELS.after_discount}
                            </option>
                            <option value="after_tax">
                              {EXTRA_BASIS_LABELS.after_tax}
                            </option>
                          </select>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-semibold text-[#4E6278]">
                            분배 방식
                          </span>
                          <select
                            value={ex.splitMethod}
                            onChange={(e) =>
                              updateExtra(ex.id, {
                                splitMethod: e.target.value as ExtraSplitMethod,
                                singleMemberId:
                                  e.target.value === 'single'
                                    ? ex.singleMemberId || activeMembers[0]?.id
                                    : undefined,
                              })
                            }
                            className="min-h-[38px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-semibold text-[#1B2A3D]"
                          >
                            {Object.entries(EXTRA_SPLIT_LABELS).map(([k, lbl]) => (
                              <option key={k} value={k}>
                                {lbl}
                              </option>
                            ))}
                          </select>
                        </div>

                        {ex.splitMethod === 'single' ? (
                          <div className="flex flex-wrap gap-1.5">
                            {activeMembers.map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => updateExtra(ex.id, { singleMemberId: m.id })}
                                className={`min-h-[36px] rounded-lg px-3 text-sm font-semibold ${
                                  ex.singleMemberId === m.id
                                    ? 'bg-[#1D70A6] text-white'
                                    : 'border border-[#CBE2F5] bg-white text-[#4E6278]'
                                }`}
                              >
                                {m.name} 전액 부담
                              </button>
                            ))}
                          </div>
                        ) : (
                          <>
                            <div className="flex flex-wrap gap-1.5">
                              {activeMembers.map((m) => {
                                const on = ex.beneficiaryIds.includes(m.id);
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() =>
                                      updateExtra(ex.id, {
                                        beneficiaryIds: on
                                          ? ex.beneficiaryIds.filter((x) => x !== m.id)
                                          : [...ex.beneficiaryIds, m.id],
                                      })
                                    }
                                    className={`min-h-[36px] rounded-lg px-3 text-sm font-semibold ${
                                      on
                                        ? 'bg-[#1D70A6] text-white'
                                        : 'border border-[#CBE2F5] bg-white text-[#4E6278]'
                                    }`}
                                  >
                                    {m.name}
                                  </button>
                                );
                              })}
                            </div>

                            {ex.splitMethod === 'exact' && (
                              <div className="space-y-1.5 pt-1">
                                {ex.beneficiaryIds.map((mId) => {
                                  const member = activeMembers.find((m) => m.id === mId);
                                  if (!member) return null;
                                  const currentVal = ex.exactSharesMinor?.[mId] ?? 0;
                                  return (
                                    <div
                                      key={mId}
                                      className="flex flex-wrap items-center justify-between gap-2"
                                    >
                                      <span className="text-sm font-medium text-[#1B2A3D]">
                                        {member.name}
                                      </span>
                                      <input
                                        type="text"
                                        inputMode="decimal"
                                        value={
                                          currentVal > 0
                                            ? formatMinorInput(currentVal, txMeta.decimals)
                                            : ''
                                        }
                                        onChange={(e) =>
                                          updateExtra(ex.id, {
                                            exactSharesMinor: {
                                              ...(ex.exactSharesMinor ?? {}),
                                              [mId]: parseToMinorUnits(
                                                e.target.value,
                                                txMeta.decimals
                                              ),
                                            },
                                          })
                                        }
                                        placeholder="0"
                                        className="min-h-[38px] w-28 rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-right text-sm font-bold text-[#1B2A3D] tabular-nums"
                                      />
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 7. 개인별 최종 부담액 미리보기 */}
          <section className="space-y-3 rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#4E6278]">
                6. 개인별 최종 부담액 미리보기
              </span>
              <div className="text-right">
                <div className="text-base font-bold text-[#1B2A3D] tabular-nums">
                  총 {formatMoney(splitResult.totalOriginalMinor, currency, trip.customCurrencies)}
                </div>
                {isForeign && (
                  <div className="text-sm font-semibold text-[#145987] tabular-nums">
                    {formatMoney(
                      splitResult.totalSettlementMinor,
                      trip.baseCurrency,
                      trip.customCurrencies
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="divide-y divide-[#E7F1FA]">
              {Object.entries(splitResult.finalSharesOriginalMinor).map(([mId, origShare]) => {
                const member = trip.members.find((m) => m.id === mId);
                if (!member) return null;
                const settleShare = splitResult.finalSharesSettlementMinor[mId] ?? 0;
                return (
                  <div key={mId} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <MemberAvatar member={member} size="xs" />
                      <span className="text-base font-semibold text-[#1B2A3D] break-words">
                        {member.name}
                      </span>
                    </div>
                    <div className="text-right tabular-nums">
                      <span
                        className={`text-base font-bold ${
                          origShare < 0 ? 'text-[#B83268]' : 'text-[#1B2A3D]'
                        }`}
                      >
                        {formatMoney(origShare, currency, trip.customCurrencies)}
                      </span>
                      {isForeign && (
                        <span className="ml-2 text-sm text-[#4E6278]">
                          ({formatMoney(settleShare, trip.baseCurrency, trip.customCurrencies)})
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
              {Object.keys(splitResult.finalSharesOriginalMinor).length === 0 && (
                <p className="py-3 text-center text-sm text-[#4E6278]">
                  금액과 부담 대상자를 선택하면 분배 금액이 즉시 표시됩니다.
                </p>
              )}
            </div>

            {splitResult.hasNegativeMemberShare && (
              <label className="flex items-start gap-2 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 text-sm leading-relaxed text-[#A82A5D]">
                <input
                  type="checkbox"
                  checked={negativeConfirmed}
                  onChange={(e) => setNegativeConfirmed(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0 accent-[#1D70A6]"
                />
                <span>
                  할인 금액이 커서 일부 참여자의 최종 부담액이 마이너스(-)입니다. 의도한 할인
                  적용이 맞다면 체크 후 저장하세요.
                </span>
              </label>
            )}
          </section>

          {/* 8. 메모 */}
          <section className="rounded-2xl border border-[#CBE2F5] bg-white p-4">
            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">메모 (선택)</span>
              <input
                type="text"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="영수증 참고사항이나 메모를 남겨보세요"
                className="mt-1.5 w-full min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3.5 text-base text-[#1B2A3D] focus:border-[#1D70A6] focus:bg-white focus:outline-none"
              />
            </label>
          </section>

          {allBlockingErrors.length > 0 && (
            <div className="rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 text-sm text-[#A82A5D]">
              <ul className="list-disc pl-4 space-y-1">
                {allBlockingErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}
        </form>

        {/* Footer Submit */}
        <div className="border-t border-[#CBE2F5] bg-white px-5 py-3.5 pb-safe flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[48px] flex-1 rounded-xl border border-[#CBE2F5] bg-white text-base font-semibold text-[#4E6278] hover:bg-[#F4FAFF]"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving || allBlockingErrors.length > 0}
            className="min-h-[48px] flex-[2] rounded-xl bg-[#1D70A6] text-base font-bold text-white transition-colors hover:bg-[#165A87] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {initialExpense && !isDuplicate ? '수정 내용 저장' : '지출 저장하기'}
          </button>
        </div>
      </div>
    </div>
  );
};
