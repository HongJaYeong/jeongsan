import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Plus,
  RefreshCw,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { formatMoney, getAllCurrencies, getCurrencyMeta } from '../engine/currency';
import {
  applyRateRecalculation,
  createId,
  MEMBER_EMOJIS,
  PASTEL_COLORS,
  previewRateRecalculation,
  type RateRecalcPreviewItem,
} from '../storage/tripStorage';
import type {
  CustomCurrency,
  ExchangeRateConfig,
  Member,
  Trip,
} from '../types';
import { MemberAvatar } from './MemberAvatar';

interface TripSettingsModalProps {
  mode: 'create' | 'edit';
  initialTrip?: Trip | null;
  canDeleteTrip?: boolean;
  onSaveTrip: (trip: Trip) => void;
  onDuplicateTrip?: (trip: Trip) => void;
  onDeleteTrip?: (tripId: string) => void;
  onClose: () => void;
}

export const TripSettingsModal: React.FC<TripSettingsModalProps> = ({
  mode,
  initialTrip,
  canDeleteTrip = true,
  onSaveTrip,
  onDuplicateTrip,
  onDeleteTrip,
  onClose,
}) => {
  const [name, setName] = useState(
    mode === 'edit' && initialTrip ? initialTrip.name : ''
  );
  const [startDate, setStartDate] = useState(
    mode === 'edit' && initialTrip ? initialTrip.startDate ?? '' : ''
  );
  const [endDate, setEndDate] = useState(
    mode === 'edit' && initialTrip ? initialTrip.endDate ?? '' : ''
  );
  const [baseCurrency, setBaseCurrency] = useState(
    mode === 'edit' && initialTrip ? initialTrip.baseCurrency : 'KRW'
  );
  const [customCurrencies, setCustomCurrencies] = useState<CustomCurrency[]>(
    mode === 'edit' && initialTrip ? initialTrip.customCurrencies : []
  );
  const [members, setMembers] = useState<Member[]>(() => {
    if (mode === 'edit' && initialTrip) {
      return initialTrip.members.map((m) => ({ ...m }));
    }
    return [
      { id: createId('m'), name: '나', color: PASTEL_COLORS[0], emoji: '🦊', active: true },
      { id: createId('m'), name: '친구 1', color: PASTEL_COLORS[1], emoji: '🐰', active: true },
    ];
  });

  const [exchangeRates, setExchangeRates] = useState<Record<string, ExchangeRateConfig>>(
    mode === 'edit' && initialTrip ? { ...initialTrip.exchangeRates } : {}
  );

  // Add member input
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberEmoji, setNewMemberEmoji] = useState(MEMBER_EMOJIS[2]);
  const [newMemberColor, setNewMemberColor] = useState(PASTEL_COLORS[2]);

  // Add/edit FX rate form
  const allCurrencies = useMemo(
    () => getAllCurrencies(customCurrencies),
    [customCurrencies]
  );
  const foreignCurrencies = allCurrencies.filter(
    (c) => c.code.toUpperCase() !== baseCurrency.toUpperCase()
  );
  const [fxCurrency, setFxCurrency] = useState<string>(
    foreignCurrencies[0]?.code ?? 'JPY'
  );
  const [fxBaseUnit, setFxBaseUnit] = useState<1 | 100 | 1000>(100);
  const [fxRateInput, setFxRateInput] = useState('');

  // Custom currency builder
  const [showCustomCurrency, setShowCustomCurrency] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [customName, setCustomName] = useState('');
  const [customSymbol, setCustomSymbol] = useState('');
  const [customDecimals, setCustomDecimals] = useState<0 | 2>(2);

  // Recalculation preview modal state
  const [recalcTarget, setRecalcTarget] = useState<{
    currency: string;
    rate: ExchangeRateConfig;
    items: RateRecalcPreviewItem[];
  } | null>(null);
  const [pendingTxSnapshot, setPendingTxSnapshot] = useState(
    mode === 'edit' && initialTrip ? initialTrip.transactions : []
  );

  // Delete confirmation
  const [confirmDeleteTrip, setConfirmDeleteTrip] = useState(false);

  const memberHasTransactions = (memberId: string): boolean => {
    return pendingTxSnapshot.some((tx) => {
      if (tx.type === 'expense') {
        return (
          (tx.payerType === 'member' && tx.payerId === memberId) ||
          tx.beneficiaryIds.includes(memberId) ||
          Object.prototype.hasOwnProperty.call(tx.finalSharesSettlementMinor, memberId)
        );
      }
      if (tx.type === 'loan') {
        return tx.lenderId === memberId || tx.borrowerId === memberId;
      }
      if (tx.type === 'repayment') {
        return tx.fromMemberId === memberId || tx.toMemberId === memberId;
      }
      return tx.memberId === memberId;
    });
  };

  const handleAddMember = () => {
    const trimmed = newMemberName.trim();
    if (!trimmed) return;
    const idx = members.length % PASTEL_COLORS.length;
    setMembers((prev) => [
      ...prev,
      {
        id: createId('m'),
        name: trimmed,
        color: newMemberColor || PASTEL_COLORS[idx],
        emoji: newMemberEmoji,
        active: true,
      },
    ]);
    setNewMemberName('');
    setNewMemberColor(PASTEL_COLORS[(idx + 1) % PASTEL_COLORS.length]);
    setNewMemberEmoji(MEMBER_EMOJIS[(members.length + 3) % MEMBER_EMOJIS.length]);
  };

  const handleRemoveOrToggleMember = (id: string) => {
    if (memberHasTransactions(id)) {
      setMembers((prev) =>
        prev.map((m) => (m.id === id ? { ...m, active: !m.active } : m))
      );
    } else {
      if (members.length <= 1) return;
      setMembers((prev) => prev.filter((m) => m.id !== id));
    }
  };

  const handleSelectFxCurrency = (code: string) => {
    setFxCurrency(code);
    const existing = exchangeRates[code.toUpperCase()];
    if (existing) {
      setFxBaseUnit(existing.baseUnit);
      setFxRateInput(String(existing.rateInSettlement));
    } else {
      setFxBaseUnit(getCurrencyMeta(code, customCurrencies).defaultBaseUnit);
      setFxRateInput('');
    }
  };

  const handleSaveFxRate = () => {
    const num = parseFloat(fxRateInput);
    if (Number.isNaN(num) || num <= 0) return;
    const upper = fxCurrency.toUpperCase();
    const nextConfig: ExchangeRateConfig = {
      currencyCode: upper,
      baseUnit: fxBaseUnit,
      rateInSettlement: num,
      updatedAt: new Date().toISOString(),
    };
    setExchangeRates((prev) => ({ ...prev, [upper]: nextConfig }));
    setFxRateInput('');
  };

  const handlePreviewRecalc = (currencyCode: string) => {
    const rate = exchangeRates[currencyCode];
    if (!rate || !initialTrip) return;
    const workingTrip: Trip = {
      ...initialTrip,
      baseCurrency,
      customCurrencies,
      members,
      transactions: pendingTxSnapshot,
    };
    const items = previewRateRecalculation(workingTrip, currencyCode, rate);
    setRecalcTarget({ currency: currencyCode, rate, items });
  };

  const handleConfirmRecalc = () => {
    if (!recalcTarget || !initialTrip) return;
    const workingTrip: Trip = {
      ...initialTrip,
      baseCurrency,
      customCurrencies,
      members,
      transactions: pendingTxSnapshot,
    };
    const updated = applyRateRecalculation(
      workingTrip,
      recalcTarget.currency,
      recalcTarget.rate,
      new Set(recalcTarget.items.map((i) => i.txId))
    );
    setPendingTxSnapshot(updated.transactions);
    setRecalcTarget(null);
  };

  const handleAddCustomCurrency = () => {
    const code = customCode.trim().toUpperCase();
    if (!code || code.length < 2) return;
    const next: CustomCurrency = {
      code,
      name: customName.trim() || code,
      symbol: customSymbol.trim() || `${code} `,
      decimals: customDecimals,
      defaultBaseUnit: 1,
    };
    setCustomCurrencies((prev) => [
      ...prev.filter((c) => c.code.toUpperCase() !== code),
      next,
    ]);
    setCustomCode('');
    setCustomName('');
    setCustomSymbol('');
    setShowCustomCurrency(false);
    setFxCurrency(code);
  };

  const isValid = name.trim().length > 0 && members.some((m) => m.active && m.name.trim());

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    const now = new Date().toISOString();
    const trip: Trip = {
      id: mode === 'edit' && initialTrip ? initialTrip.id : createId('trip'),
      name: name.trim(),
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      baseCurrency,
      members: members.map((m) => ({ ...m, name: m.name.trim() || '참여자' })),
      customCurrencies,
      exchangeRates,
      wallets: mode === 'edit' && initialTrip ? initialTrip.wallets : [],
      transactions: mode === 'edit' && initialTrip ? pendingTxSnapshot : [],
      isSample: mode === 'edit' && initialTrip ? initialTrip.isSample : false,
      lastUsedPayer: mode === 'edit' && initialTrip ? initialTrip.lastUsedPayer : undefined,
      lastUsedCurrency:
        mode === 'edit' && initialTrip ? initialTrip.lastUsedCurrency : baseCurrency,
      createdAt: mode === 'edit' && initialTrip ? initialTrip.createdAt : now,
      updatedAt: now,
    };
    onSaveTrip(trip);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs md:items-center md:p-4">
      <div className="flex max-h-[92vh] w-full flex-col rounded-t-3xl border border-[#CBE2F5] bg-[#F4FAFF] shadow-2xl md:max-w-2xl md:rounded-3xl">
        <div className="flex items-center justify-between border-b border-[#CBE2F5] bg-white px-5 py-4 rounded-t-3xl">
          <h2 className="text-xl font-bold text-[#1B2A3D]">
            {mode === 'create' ? '새 여행 · 모임 만들기' : '모임 및 환율 설정'}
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

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Basic Info */}
          <section className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">여행 또는 모임 이름</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 제주도 여행, 친구 생일파티, 오사카 3박 4일"
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3.5 text-base font-semibold text-[#1B2A3D]"
                required
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="text-sm font-semibold text-[#4E6278]">시작일 (선택)</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base text-[#1B2A3D]"
                />
              </label>
              <label className="block">
                <span className="text-sm font-semibold text-[#4E6278]">종료일 (선택)</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base text-[#1B2A3D]"
                />
              </label>
            </div>

            <label className="block">
              <span className="text-sm font-semibold text-[#4E6278]">기본 정산 통화</span>
              <select
                value={baseCurrency}
                onChange={(e) => setBaseCurrency(e.target.value)}
                disabled={mode === 'edit' && pendingTxSnapshot.length > 0}
                className="mt-1 w-full min-h-[46px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base font-semibold text-[#1B2A3D] disabled:opacity-60"
              >
                {allCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name} ({c.symbol})
                  </option>
                ))}
              </select>
              {mode === 'edit' && pendingTxSnapshot.length > 0 && (
                <p className="mt-1.5 text-xs sm:text-sm text-[#4E6278]">
                  이미 거래가 기록된 모임은 기본 정산 통화를 변경할 수 없습니다.
                </p>
              )}
            </label>
          </section>

          {/* Members */}
          <section className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-sm font-semibold text-[#4E6278]">
                참여자 프로필 ({members.filter((m) => m.active).length}명 활성)
              </span>
              <span className="text-xs sm:text-sm text-[#4E6278]">
                이름 변경 시 기존 기록 유지
              </span>
            </div>

            <div className="space-y-2">
              {members.map((m) => {
                const hasTx = memberHasTransactions(m.id);
                return (
                  <div
                    key={m.id}
                    className={`flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl border border-[#CBE2F5] p-2.5 ${
                      m.active ? 'bg-[#F4FAFF]' : 'bg-[#EAF5FF] opacity-65'
                    }`}
                  >
                    <MemberAvatar member={m} size="sm" />
                    <input
                      type="text"
                      value={m.name}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((x) =>
                            x.id === m.id ? { ...x, name: e.target.value } : x
                          )
                        )
                      }
                      className="min-h-[40px] flex-1 min-w-[120px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-base font-semibold text-[#1B2A3D]"
                    />
                    <select
                      value={m.emoji ?? ''}
                      onChange={(e) =>
                        setMembers((prev) =>
                          prev.map((x) =>
                            x.id === m.id ? { ...x, emoji: e.target.value } : x
                          )
                        )
                      }
                      className="min-h-[40px] rounded-lg border border-[#CBE2F5] bg-white px-2 text-base"
                      aria-label="이모지 선택"
                    >
                      <option value="">글자</option>
                      {MEMBER_EMOJIS.map((em) => (
                        <option key={em} value={em}>
                          {em}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleRemoveOrToggleMember(m.id)}
                      className="flex min-h-[40px] items-center gap-1 rounded-lg border border-[#CBE2F5] bg-white px-3 text-xs sm:text-sm font-semibold text-[#4E6278] hover:text-[#B83268] whitespace-nowrap"
                      title={
                        hasTx
                          ? '거래 기록이 있어 삭제 대신 비활성화합니다'
                          : '참여자 삭제'
                      }
                    >
                      {hasTx ? (
                        <>
                          <UserMinus className="h-4 w-4 shrink-0" />
                          <span>{m.active ? '비활성화' : '다시 활성'}</span>
                        </>
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[#CBE2F5] pt-3">
              <select
                value={newMemberEmoji}
                onChange={(e) => setNewMemberEmoji(e.target.value)}
                className="min-h-[44px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-2.5 text-base"
              >
                {MEMBER_EMOJIS.map((em) => (
                  <option key={em} value={em}>
                    {em}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newMemberName}
                onChange={(e) => setNewMemberName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddMember();
                  }
                }}
                placeholder="새 참여자 이름"
                className="min-h-[44px] flex-1 min-w-[140px] rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] px-3 text-base text-[#1B2A3D]"
              />
              <button
                type="button"
                onClick={handleAddMember}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#1B2A3D] px-4 text-sm font-semibold text-white hover:bg-[#273B54] whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4" />
                추가
              </button>
            </div>
          </section>

          {/* Exchange Rates */}
          <section className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#4E6278]">
                외화 기본 환율 설정 (협의 환율)
              </span>
              <button
                type="button"
                onClick={() => setShowCustomCurrency((v) => !v)}
                className="text-sm font-semibold text-[#1D70A6] hover:underline"
              >
                + 사용자 지정 통화
              </button>
            </div>

            {showCustomCurrency && (
              <div className="grid grid-cols-1 gap-2 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value)}
                  placeholder="통화 코드 (예: PHP)"
                  className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-sm text-[#1B2A3D]"
                />
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="통화명 (예: 필리핀 페소)"
                  className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-sm text-[#1B2A3D]"
                />
                <input
                  type="text"
                  value={customSymbol}
                  onChange={(e) => setCustomSymbol(e.target.value)}
                  placeholder="기호 (예: ₱)"
                  className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-sm text-[#1B2A3D]"
                />
                <select
                  value={customDecimals}
                  onChange={(e) => setCustomDecimals(Number(e.target.value) as 0 | 2)}
                  className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm text-[#1B2A3D]"
                >
                  <option value={0}>소수점 없음 (0자리)</option>
                  <option value={2}>소수점 있음 (2자리)</option>
                </select>
                <button
                  type="button"
                  onClick={handleAddCustomCurrency}
                  className="sm:col-span-2 min-h-[42px] rounded-lg bg-[#1B2A3D] text-sm font-semibold text-white hover:bg-[#273B54]"
                >
                  통화 추가하기
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#CBE2F5] bg-[#F4FAFF] p-3">
              <select
                value={fxCurrency}
                onChange={(e) => handleSelectFxCurrency(e.target.value)}
                className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-semibold text-[#1B2A3D]"
              >
                {foreignCurrencies.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name}
                  </option>
                ))}
              </select>
              <select
                value={fxBaseUnit}
                onChange={(e) => setFxBaseUnit(Number(e.target.value) as 1 | 100 | 1000)}
                className="min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-2.5 text-sm font-semibold text-[#1B2A3D]"
              >
                <option value={1}>1 단위</option>
                <option value={100}>100 단위</option>
                <option value={1000}>1,000 단위</option>
              </select>
              <input
                type="text"
                inputMode="decimal"
                value={fxRateInput}
                onChange={(e) => setFxRateInput(e.target.value)}
                placeholder={`환율 (${baseCurrency})`}
                className="w-32 min-h-[42px] rounded-lg border border-[#CBE2F5] bg-white px-3 text-right text-base font-bold text-[#1B2A3D] tabular-nums"
              />
              <button
                type="button"
                onClick={handleSaveFxRate}
                className="inline-flex min-h-[42px] items-center gap-1 rounded-lg bg-[#1D70A6] px-3.5 text-sm font-semibold text-white hover:bg-[#165A87]"
              >
                <Plus className="h-4 w-4" />
                환율 등록
              </button>
            </div>

            {Object.values(exchangeRates).length > 0 && (
              <div className="divide-y divide-[#E7F1FA]">
                {Object.values(exchangeRates).map((rate) => {
                  const hasAffectedTx =
                    mode === 'edit' &&
                    initialTrip &&
                    pendingTxSnapshot.some(
                      (t) =>
                        t.currency.toUpperCase() === rate.currencyCode &&
                        !t.rateSnapshot.isManualSettlementAmount
                    );
                  return (
                    <div
                      key={rate.currencyCode}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                    >
                      <div className="text-base font-semibold text-[#1B2A3D] tabular-nums">
                        {rate.baseUnit.toLocaleString('ko-KR')} {rate.currencyCode} ={' '}
                        {rate.rateInSettlement.toLocaleString('ko-KR')} {baseCurrency}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {hasAffectedTx && (
                          <button
                            type="button"
                            onClick={() => handlePreviewRecalc(rate.currencyCode)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#CBE2F5] bg-[#EAF5FF] px-3 text-xs sm:text-sm font-semibold text-[#145987] hover:bg-[#DCF0FF]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            기존 거래 일괄 재계산
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setExchangeRates((prev) => {
                              const next = { ...prev };
                              delete next[rate.currencyCode];
                              return next;
                            })
                          }
                          className="min-h-[38px] px-2.5 text-sm font-semibold text-[#B83268] hover:underline"
                        >
                          삭제
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-xs sm:text-sm leading-relaxed text-[#4E6278]">
              기본 환율을 변경해도 기존 거래 내역은 자동으로 바뀌지 않습니다. 원할 때만 일괄 재계산을
              실행하세요.
            </p>

            {/* Recalculation preview */}
            {recalcTarget && (
              <div className="space-y-3 rounded-xl border border-[#F3DF9B] bg-[#FFF8DF] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#855A00]">
                    {recalcTarget.currency} 거래 일괄 재계산 미리보기
                  </strong>
                  <button
                    type="button"
                    onClick={() => setRecalcTarget(null)}
                    className="text-sm font-semibold text-[#4E6278]"
                  >
                    닫기
                  </button>
                </div>
                {recalcTarget.items.length === 0 ? (
                  <p className="text-sm text-[#5C4916]">
                    변경되는 거래 금액이 없습니다. (카드 실제 결제액 직접 입력 건은 제외됩니다)
                  </p>
                ) : (
                  <>
                    <div className="max-h-48 overflow-y-auto space-y-1.5">
                      {recalcTarget.items.map((item) => (
                        <div
                          key={item.txId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm"
                        >
                          <span className="min-w-0 flex-1 font-medium text-[#1B2A3D] break-words">
                            {item.title}
                          </span>
                          <span className="shrink-0 tabular-nums text-[#4E6278]">
                            {formatMoney(item.oldSettlementMinor, baseCurrency, customCurrencies)}{' '}
                            →{' '}
                            <strong className="text-[#145987]">
                              {formatMoney(item.newSettlementMinor, baseCurrency, customCurrencies)}
                            </strong>
                          </span>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleConfirmRecalc}
                      className="w-full min-h-[44px] rounded-lg bg-[#1D70A6] text-sm font-bold text-white hover:bg-[#165A87]"
                    >
                      위 {recalcTarget.items.length}건 금액 일괄 재계산 적용
                    </button>
                  </>
                )}
              </div>
            )}
          </section>

          {/* Trip Actions (Duplicate / Delete) */}
          {mode === 'edit' && initialTrip && (
            <section className="rounded-2xl border border-[#CBE2F5] bg-white p-4 space-y-3">
              <span className="block text-sm font-semibold text-[#4E6278]">모임 관리</span>
              <div className="flex flex-wrap gap-2">
                {onDuplicateTrip && (
                  <button
                    type="button"
                    onClick={() => onDuplicateTrip(initialTrip)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#CBE2F5] bg-[#EAF5FF] px-4 text-sm font-semibold text-[#145987] hover:bg-[#DCF0FF]"
                  >
                    <Copy className="h-4 w-4" />
                    이 모임 복제하기
                  </button>
                )}
                {canDeleteTrip && onDeleteTrip && !confirmDeleteTrip && (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteTrip(true)}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] px-4 text-sm font-semibold text-[#A82A5D]"
                  >
                    <Trash2 className="h-4 w-4" />
                    모임 삭제
                  </button>
                )}
              </div>

              {confirmDeleteTrip && onDeleteTrip && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F6C8DB] bg-[#FFF0F6] p-3.5 text-sm text-[#A82A5D]">
                  <span className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    삭제하면 이 모임의 모든 기록이 사라집니다.
                  </span>
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTrip(false)}
                      className="min-h-[38px] rounded-lg bg-white px-3 py-1.5 font-semibold text-[#4E6278]"
                    >
                      취소
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrip(initialTrip.id)}
                      className="min-h-[38px] rounded-lg bg-[#B83268] px-3 py-1.5 font-bold text-white"
                    >
                      확인 삭제
                    </button>
                  </div>
                </div>
              )}
            </section>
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
            disabled={!isValid}
            className="min-h-[48px] flex-[2] rounded-xl bg-[#1D70A6] text-base font-bold text-white hover:bg-[#165A87] disabled:opacity-45"
          >
            {mode === 'create' ? '모임 만들기' : '설정 저장하기'}
          </button>
        </div>
      </div>
    </div>
  );
};
