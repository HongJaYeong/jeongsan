import { convertMinorToSettlement } from '../engine/currency';
import { computeExpenseSplit } from '../engine/split';
import type {
  AppState,
  ExchangeRateConfig,
  ExpenseTransaction,
  Member,
  Transaction,
  Trip,
} from '../types';

export const STORAGE_KEY = 'jeongsan_butak_state_v1';
export const CURRENT_VERSION = 1;

export const PASTEL_COLORS = [
  '#FFD8C8', // Peach
  '#CFE8FF', // Sky Mist
  '#D2F0DF', // Sage Mint
  '#FFF0B8', // Butter Lemon
  '#E5DBFF', // Lavender Haze
  '#FFD6E4', // Rose Clay
  '#D6F2F0', // Seafoam
  '#F5DFC6', // Warm Sand
];

export const MEMBER_EMOJIS = ['🦊', '🐻', '🐰', '🐼', '🐨', '🐯', '🦁', '🐸', '🐙', '🐥'];

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createSampleOsakaTrip(): Trip {
  const now = new Date().toISOString();
  const m1: Member = { id: 'm_minsu', name: '샌디', color: PASTEL_COLORS[0], emoji: '🦊', active: true };
  const m2: Member = { id: 'm_jieun', name: '에밀리', color: PASTEL_COLORS[1], emoji: '🐰', active: true };
  const m3: Member = { id: 'm_hyunwoo', name: '앨리스', color: PASTEL_COLORS[2], emoji: '🐻', active: true };
  const m4: Member = { id: 'm_seoyeon', name: '라헬', color: PASTEL_COLORS[3], emoji: '🐥', active: true };
  const allIds = [m1.id, m2.id, m3.id, m4.id];

  const jpyRate = { baseUnit: 100 as const, rateInSettlement: 950, isManualSettlementAmount: false };
  const krwRate = { baseUnit: 1 as const, rateInSettlement: 1, isManualSettlementAmount: false };
  const walletId = 'w_osaka_jpy';

  // Exp 1: 난바 숙소 (KRW, equal all)
  const exp1Split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 480000,
    beneficiaryIds: allIds,
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: krwRate,
    allMemberIds: allIds,
  });

  // Exp 2: 도톤보리 이자카야 (JPY, individual + shared + 10% proportional tax)
  const exp2Split = computeExpenseSplit({
    splitMode: 'individual',
    baseAmountMinor: 0,
    beneficiaryIds: allIds,
    individualAmountsMinor: {
      [m1.id]: 2400,
      [m2.id]: 1800,
      [m3.id]: 3200,
      [m4.id]: 1600,
    },
    sharedItems: [
      {
        id: 'si_1',
        name: '사케 1병 (샌디·앨리스)',
        amountMinor: 3000,
        beneficiaryIds: [m1.id, m3.id],
      },
    ],
    extras: [
      {
        id: 'ex_vat',
        type: 'vat',
        label: '소비세 10%',
        inputMode: 'percent',
        percent: 10,
        basis: 'base_subtotal',
        splitMethod: 'proportional',
        beneficiaryIds: allIds,
      },
    ],
    txCurrency: 'JPY',
    settlementCurrency: 'KRW',
    rateSnapshot: jpyRate,
    allMemberIds: allIds,
  });

  // Exp 3: 라피트 & 편의점 (공금 지갑 결제, 균등 분배)
  const exp3Split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 8800,
    beneficiaryIds: allIds,
    txCurrency: 'JPY',
    settlementCurrency: 'KRW',
    rateSnapshot: jpyRate,
    allMemberIds: allIds,
  });

  const transactions: Transaction[] = [
    {
      id: 'tx_sample_dep_1',
      type: 'fund_deposit',
      walletId,
      memberId: m1.id,
      currency: 'JPY',
      amountMinor: 10000,
      rateSnapshot: jpyRate,
      settlementAmountMinor: convertMinorToSettlement(10000, 'JPY', 'KRW', jpyRate),
      dateTime: '2026-11-26T10:00',
      memo: '오사카 엔화 공금 각출',
      createdAt: now,
    },
    {
      id: 'tx_sample_dep_2',
      type: 'fund_deposit',
      walletId,
      memberId: m2.id,
      currency: 'JPY',
      amountMinor: 10000,
      rateSnapshot: jpyRate,
      settlementAmountMinor: convertMinorToSettlement(10000, 'JPY', 'KRW', jpyRate),
      dateTime: '2026-11-26T10:00',
      memo: '오사카 엔화 공금 각출',
      createdAt: now,
    },
    {
      id: 'tx_sample_dep_3',
      type: 'fund_deposit',
      walletId,
      memberId: m3.id,
      currency: 'JPY',
      amountMinor: 10000,
      rateSnapshot: jpyRate,
      settlementAmountMinor: convertMinorToSettlement(10000, 'JPY', 'KRW', jpyRate),
      dateTime: '2026-11-26T10:00',
      memo: '오사카 엔화 공금 각출',
      createdAt: now,
    },
    {
      id: 'tx_sample_dep_4',
      type: 'fund_deposit',
      walletId,
      memberId: m4.id,
      currency: 'JPY',
      amountMinor: 10000,
      rateSnapshot: jpyRate,
      settlementAmountMinor: convertMinorToSettlement(10000, 'JPY', 'KRW', jpyRate),
      dateTime: '2026-11-26T10:00',
      memo: '오사카 엔화 공금 각출',
      createdAt: now,
    },
    {
      id: 'tx_sample_exp_1',
      type: 'expense',
      title: '난바 부티크 호텔 3박',
      dateTime: '2026-11-26T15:30',
      category: '숙소',
      payerType: 'member',
      payerId: m1.id,
      currency: 'KRW',
      originalAmountMinor: exp1Split.totalOriginalMinor,
      rateSnapshot: krwRate,
      settlementAmountMinor: exp1Split.totalSettlementMinor,
      splitMode: 'equal',
      beneficiaryIds: allIds,
      finalSharesOriginalMinor: exp1Split.finalSharesOriginalMinor,
      finalSharesSettlementMinor: exp1Split.finalSharesSettlementMinor,
      memo: '국내 카드 사전 결제',
      createdAt: now,
    },
    {
      id: 'tx_sample_exp_2',
      type: 'expense',
      title: '도톤보리 저녁 이자카야',
      dateTime: '2026-11-27T20:15',
      category: '식사',
      payerType: 'member',
      payerId: m2.id,
      currency: 'JPY',
      originalAmountMinor: exp2Split.totalOriginalMinor,
      rateSnapshot: jpyRate,
      settlementAmountMinor: exp2Split.totalSettlementMinor,
      splitMode: 'individual',
      beneficiaryIds: allIds,
      individualAmountsMinor: {
        [m1.id]: 2400,
        [m2.id]: 1800,
        [m3.id]: 3200,
        [m4.id]: 1600,
      },
      individualItemNotes: {
        [m1.id]: '야키토리 세트',
        [m2.id]: '오차즈케·하이볼',
        [m3.id]: '사시미 모둠',
        [m4.id]: '우동·디저트',
      },
      sharedItems: [
        {
          id: 'si_1',
          name: '사케 1병 (샌디·앨리스)',
          amountMinor: 3000,
          beneficiaryIds: [m1.id, m3.id],
        },
      ],
      extras: [
        {
          id: 'ex_vat',
          type: 'vat',
          label: '소비세 10%',
          inputMode: 'percent',
          percent: 10,
          basis: 'base_subtotal',
          splitMethod: 'proportional',
          beneficiaryIds: allIds,
        },
      ],
      finalSharesOriginalMinor: exp2Split.finalSharesOriginalMinor,
      finalSharesSettlementMinor: exp2Split.finalSharesSettlementMinor,
      createdAt: now,
    },
    {
      id: 'tx_sample_exp_3',
      type: 'expense',
      title: '라피트 특급열차 왕복권',
      dateTime: '2026-11-26T11:20',
      category: '교통',
      payerType: 'fund',
      payerId: walletId,
      currency: 'JPY',
      originalAmountMinor: exp3Split.totalOriginalMinor,
      rateSnapshot: jpyRate,
      settlementAmountMinor: exp3Split.totalSettlementMinor,
      splitMode: 'equal',
      beneficiaryIds: allIds,
      finalSharesOriginalMinor: exp3Split.finalSharesOriginalMinor,
      finalSharesSettlementMinor: exp3Split.finalSharesSettlementMinor,
      memo: '엔화 공금 지갑 결제',
      createdAt: now,
    },
    {
      id: 'tx_sample_loan_1',
      type: 'loan',
      lenderId: m3.id,
      borrowerId: m4.id,
      currency: 'JPY',
      amountMinor: 2000,
      rateSnapshot: jpyRate,
      settlementAmountMinor: convertMinorToSettlement(2000, 'JPY', 'KRW', jpyRate),
      dateTime: '2026-11-27T14:00',
      memo: '자판기·가챠 현금 빌려줌',
      createdAt: now,
    },
  ];

  return {
    id: 'trip_sample_osaka',
    name: '오사카 3박 4일',
    startDate: '2026-11-26',
    endDate: '2026-11-29',
    baseCurrency: 'KRW',
    members: [m1, m2, m3, m4],
    customCurrencies: [],
    exchangeRates: {
      JPY: {
        currencyCode: 'JPY',
        baseUnit: 100,
        rateInSettlement: 950,
        updatedAt: now,
      },
    },
    wallets: [
      {
        id: walletId,
        name: '오사카 엔화 공금',
        custodianId: m1.id,
        currency: 'JPY',
        fixedRate: jpyRate,
        remainingHandling: 'custodian_keeps',
        createdAt: now,
      },
    ],
    transactions,
    isSample: true,
    lastUsedPayer: { payerType: 'member', payerId: m1.id },
    lastUsedCurrency: 'JPY',
    createdAt: now,
    updatedAt: now,
  };
}

export function createInitialAppState(): AppState {
  const sample = createSampleOsakaTrip();
  return {
    version: CURRENT_VERSION,
    activeTripId: sample.id,
    trips: [sample],
  };
}

export function loadAppState(storage?: Pick<Storage, 'getItem'>): AppState {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return createInitialAppState();

  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return createInitialAppState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !Array.isArray(parsed.trips)) {
      return createInitialAppState();
    }
    return {
      version: parsed.version ?? CURRENT_VERSION,
      activeTripId:
        parsed.activeTripId && parsed.trips.some((t) => t.id === parsed.activeTripId)
          ? parsed.activeTripId
          : parsed.trips[0]?.id ?? null,
      trips: parsed.trips,
    };
  } catch {
    return createInitialAppState();
  }
}

export function saveAppState(
  state: AppState,
  storage?: Pick<Storage, 'setItem'>
): void {
  const store =
    storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export interface RateRecalcPreviewItem {
  txId: string;
  title: string;
  currency: string;
  originalAmountMinor: number;
  oldSettlementMinor: number;
  newSettlementMinor: number;
}

export function previewRateRecalculation(
  trip: Trip,
  targetCurrency: string,
  newRate: ExchangeRateConfig
): RateRecalcPreviewItem[] {
  const upper = targetCurrency.toUpperCase();
  if (upper === trip.baseCurrency.toUpperCase()) return [];

  const previews: RateRecalcPreviewItem[] = [];
  for (const tx of trip.transactions) {
    if (tx.currency.toUpperCase() !== upper) continue;
    // Skip transactions with manual card statement amounts
    if (tx.rateSnapshot.isManualSettlementAmount) continue;

    const orig = tx.type === 'expense' ? tx.originalAmountMinor : tx.amountMinor;
    const newSettle = convertMinorToSettlement(
      orig,
      tx.currency,
      trip.baseCurrency,
      {
        baseUnit: newRate.baseUnit,
        rateInSettlement: newRate.rateInSettlement,
        isManualSettlementAmount: false,
      },
      trip.customCurrencies
    );

    if (newSettle !== tx.settlementAmountMinor) {
      let title = '';
      if (tx.type === 'expense') title = tx.title;
      else if (tx.type === 'loan') title = '개인 간 대여';
      else if (tx.type === 'repayment') title = '중간 정산';
      else if (tx.type === 'fund_deposit') title = '공금 납입';
      else title = '공금 반환';

      previews.push({
        txId: tx.id,
        title,
        currency: tx.currency,
        originalAmountMinor: orig,
        oldSettlementMinor: tx.settlementAmountMinor,
        newSettlementMinor: newSettle,
      });
    }
  }
  return previews;
}

export function applyRateRecalculation(
  trip: Trip,
  targetCurrency: string,
  newRate: ExchangeRateConfig,
  txIdsToUpdate: Set<string>
): Trip {
  const upper = targetCurrency.toUpperCase();
  const nextSnapshot = {
    baseUnit: newRate.baseUnit,
    rateInSettlement: newRate.rateInSettlement,
    isManualSettlementAmount: false,
  };

  const nextTransactions = trip.transactions.map((tx) => {
    if (!txIdsToUpdate.has(tx.id) || tx.currency.toUpperCase() !== upper) return tx;
    if (tx.rateSnapshot.isManualSettlementAmount) return tx;

    if (tx.type === 'expense') {
      const exp = tx as ExpenseTransaction;
      const newSettle = convertMinorToSettlement(
        exp.originalAmountMinor,
        exp.currency,
        trip.baseCurrency,
        nextSnapshot,
        trip.customCurrencies
      );
      // Preserve exact original shares when simply recalculating FX rate!
      const fallbackSplit = computeExpenseSplit({
        splitMode: 'manual',
        baseAmountMinor: exp.originalAmountMinor,
        beneficiaryIds: Object.keys(exp.finalSharesOriginalMinor),
        manualSharesOriginalMinor: exp.finalSharesOriginalMinor,
        txCurrency: exp.currency,
        settlementCurrency: trip.baseCurrency,
        rateSnapshot: nextSnapshot,
        manualSettlementAmountMinor: newSettle,
        customCurrencies: trip.customCurrencies,
        allMemberIds: Array.from(
          new Set([...trip.members.map((m) => m.id), ...Object.keys(exp.finalSharesOriginalMinor)])
        ),
      });
      return {
        ...exp,
        rateSnapshot: nextSnapshot,
        settlementAmountMinor: newSettle,
        finalSharesSettlementMinor: fallbackSplit.finalSharesSettlementMinor,
      };
    }

    const newSettle = convertMinorToSettlement(
      tx.amountMinor,
      tx.currency,
      trip.baseCurrency,
      nextSnapshot,
      trip.customCurrencies
    );
    return {
      ...tx,
      rateSnapshot: nextSnapshot,
      settlementAmountMinor: newSettle,
    };
  });

  return {
    ...trip,
    transactions: nextTransactions,
    updatedAt: new Date().toISOString(),
  };
}

export function serializeTripBackup(trip: Trip): string {
  return JSON.stringify(
    {
      schema: 'jeongsan-butak-trip-v1',
      exportedAt: new Date().toISOString(),
      trip,
    },
    null,
    2
  );
}

export function parseTripBackup(jsonString: string): Trip {
  const parsed = JSON.parse(jsonString);
  const candidate: Trip | undefined = parsed?.trip ?? (parsed?.id && parsed?.members ? parsed : undefined);
  if (
    !candidate ||
    typeof candidate.name !== 'string' ||
    !Array.isArray(candidate.members) ||
    !Array.isArray(candidate.transactions) ||
    typeof candidate.baseCurrency !== 'string'
  ) {
    throw new Error('올바른 정산부탁 백업 JSON 형식이 아닙니다.');
  }

  return {
    ...candidate,
    id: candidate.id || createId('trip'),
    wallets: Array.isArray(candidate.wallets) ? candidate.wallets : [],
    customCurrencies: Array.isArray(candidate.customCurrencies) ? candidate.customCurrencies : [],
    exchangeRates: candidate.exchangeRates ?? {},
    isSample: false,
    updatedAt: new Date().toISOString(),
  };
}

export function duplicateTrip(source: Trip): Trip {
  const now = new Date().toISOString();
  return {
    ...JSON.parse(JSON.stringify(source)),
    id: createId('trip'),
    name: `${source.name} (복사본)`,
    isSample: false,
    createdAt: now,
    updatedAt: now,
  };
}
