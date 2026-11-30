import assert from 'node:assert/strict';
import test from 'node:test';
import {
  convertMinorToSettlement,
  parseToMinorUnits,
} from '../currency.ts';
import { computeTripSettlement } from '../settlement.ts';
import { allocateEqual, allocateProportional, computeExpenseSplit } from '../split.ts';
import {
  applyRateRecalculation,
  loadAppState,
  parseTripBackup,
  previewRateRecalculation,
  saveAppState,
  serializeTripBackup,
} from '../../storage/tripStorage.ts';
import type {
  ExchangeRateSnapshot,
  ExpenseTransaction,
  FundDepositTransaction,
  FundReturnTransaction,
  FundWallet,
  LoanTransaction,
  Member,
  RepaymentTransaction,
  Trip,
} from '../../types.ts';

function makeTrip(membersCount = 4): Trip {
  const members: Member[] = Array.from({ length: membersCount }, (_, i) => ({
    id: `m${i + 1}`,
    name: `참여자${i + 1}`,
    color: '#FFD8C8',
    active: true,
  }));
  return {
    id: 'trip_test',
    name: '테스트 여행',
    baseCurrency: 'KRW',
    members,
    customCurrencies: [],
    exchangeRates: {
      JPY: { currencyCode: 'JPY', baseUnit: 100, rateInSettlement: 950, updatedAt: '' },
      USD: { currencyCode: 'USD', baseUnit: 1, rateInSettlement: 1450, updatedAt: '' },
    },
    wallets: [],
    transactions: [],
    createdAt: '',
    updatedAt: '',
  };
}

function makeExpense(
  id: string,
  title: string,
  payerType: 'member' | 'fund',
  payerId: string,
  currency: string,
  split: ReturnType<typeof computeExpenseSplit>,
  rateSnapshot: ExchangeRateSnapshot = { baseUnit: 1, rateInSettlement: 1, isManualSettlementAmount: false }
): ExpenseTransaction {
  return {
    id,
    type: 'expense',
    title,
    dateTime: '2026-11-29T12:00',
    category: '식사',
    payerType,
    payerId,
    currency,
    baseSubtotalOriginalMinor: split.baseSubtotalMinor,
    originalAmountMinor: split.totalOriginalMinor,
    rateSnapshot,
    settlementAmountMinor: split.totalSettlementMinor,
    splitMode: 'equal',
    beneficiaryIds: Object.keys(split.finalSharesOriginalMinor),
    finalSharesOriginalMinor: split.finalSharesOriginalMinor,
    finalSharesSettlementMinor: split.finalSharesSettlementMinor,
    createdAt: '',
  };
}

const KRW_RATE = { baseUnit: 1 as const, rateInSettlement: 1, isManualSettlementAmount: false };
const JPY_RATE = { baseUnit: 100 as const, rateInSettlement: 950, isManualSettlementAmount: false };
const USD_RATE = { baseUnit: 1 as const, rateInSettlement: 1450, isManualSettlementAmount: false };

test('1. 전체 참여자 균등 분배 & 20. 순정산액 합계 0 검산', () => {
  const trip = makeTrip(4);
  const split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 100000,
    beneficiaryIds: ['m1', 'm2', 'm3', 'm4'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3', 'm4'],
  });
  trip.transactions.push(makeExpense('t1', '숙소', 'member', 'm1', 'KRW', split));

  const report = computeTripSettlement(trip);
  assert.equal(report.totalTripExpenseMinor, 100000);
  assert.equal(report.isBalanced, true);
  assert.equal(report.netSumCheckMinor, 0);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm1')?.netBalanceMinor, 75000);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm2')?.netBalanceMinor, -25000);
  assert.equal(report.recommendedTransfers.length, 3);
});

test('2. 일부 참여자만 비용 부담 (5명 중 3명 택시)', () => {
  const trip = makeTrip(5);
  const split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 30000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3', 'm4', 'm5'],
  });
  trip.transactions.push(makeExpense('t1', '택시', 'member', 'm1', 'KRW', split));
  const report = computeTripSettlement(trip);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm4')?.consumedMinor, 0);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm5')?.netBalanceMinor, 0);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm2')?.netBalanceMinor, -10000);
  assert.equal(report.isBalanced, true);
});

test('3. 결제자가 비용 부담 대상자가 아닌 경우', () => {
  const trip = makeTrip(3);
  const split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 40000,
    beneficiaryIds: ['m2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  trip.transactions.push(makeExpense('t1', '대신 결제', 'member', 'm1', 'KRW', split));
  const report = computeTripSettlement(trip);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm1')?.consumedMinor, 0);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm1')?.netBalanceMinor, 40000);
  assert.equal(report.memberSummaries.find((m) => m.member.id === 'm2')?.netBalanceMinor, -20000);
  assert.equal(report.isBalanced, true);
});

test('4. 개인별 주문 금액이 다른 경우 + 공유 품목 (와인 A, B만)', () => {
  // A: $15, B: $25, C: $10 + Wine $20 shared by A & B => A: $25, B: $35, C: $10, total $70
  const split = computeExpenseSplit({
    splitMode: 'individual',
    baseAmountMinor: 0,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    individualAmountsMinor: { m1: 1500, m2: 2500, m3: 1000 },
    sharedItems: [{ id: 'w1', name: '와인 1병', amountMinor: 2000, beneficiaryIds: ['m1', 'm2'] }],
    txCurrency: 'USD',
    settlementCurrency: 'USD',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  assert.equal(split.totalOriginalMinor, 7000);
  assert.equal(split.finalSharesOriginalMinor.m1, 2500);
  assert.equal(split.finalSharesOriginalMinor.m2, 3500);
  assert.equal(split.finalSharesOriginalMinor.m3, 1000);
});

test('5. 세금 비례 분배(최대잔여법) 및 팁 균등 분배', () => {
  const split = computeExpenseSplit({
    splitMode: 'individual',
    baseAmountMinor: 0,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    individualAmountsMinor: { m1: 1500, m2: 2500, m3: 1000 }, // total $50.00
    extras: [
      {
        id: 'vat',
        type: 'vat',
        label: '세금 10%',
        inputMode: 'percent',
        percent: 10, // $5.00 proportional => A: $1.50, B: $2.50, C: $1.00
        basis: 'base_subtotal',
        splitMethod: 'proportional',
        beneficiaryIds: ['m1', 'm2', 'm3'],
      },
      {
        id: 'tip',
        type: 'tip',
        label: '팁',
        inputMode: 'fixed',
        fixedAmountMinor: 900, // $9.00 equal => $3.00 each
        basis: 'base_subtotal',
        splitMethod: 'equal',
        beneficiaryIds: ['m1', 'm2', 'm3'],
      },
    ],
    txCurrency: 'USD',
    settlementCurrency: 'USD',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  assert.equal(split.totalOriginalMinor, 6400);
  assert.equal(split.finalSharesOriginalMinor.m1, 1500 + 150 + 300);
  assert.equal(split.finalSharesOriginalMinor.m2, 2500 + 250 + 300);
  assert.equal(split.finalSharesOriginalMinor.m3, 1000 + 100 + 300);

  // Test proportional remainder with Largest Remainder Method
  const prop = allocateProportional(100, { a: 1, b: 1, c: 1 }, ['a', 'b', 'c']);
  assert.equal(prop.shares.a + prop.shares.b + prop.shares.c, 100);
});

test('6. 특정 참여자만 공동 부대비용을 부담하는 경우', () => {
  const split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 30000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    extras: [
      {
        id: 'ex1',
        type: 'service_charge',
        label: '룸서비스',
        inputMode: 'fixed',
        fixedAmountMinor: 6000,
        basis: 'base_subtotal',
        splitMethod: 'single',
        beneficiaryIds: ['m2'],
        singleMemberId: 'm2',
      },
    ],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  assert.equal(split.totalOriginalMinor, 36000);
  assert.equal(split.finalSharesOriginalMinor.m1, 10000);
  assert.equal(split.finalSharesOriginalMinor.m2, 16000);
  assert.equal(split.finalSharesOriginalMinor.m3, 10000);
});

test('7. 할인 및 쿠폰 적용 + 비정상 음수 부담액 감지', () => {
  const split = computeExpenseSplit({
    splitMode: 'individual',
    baseAmountMinor: 0,
    beneficiaryIds: ['m1', 'm2'],
    individualAmountsMinor: { m1: 20000, m2: 5000 },
    extras: [
      {
        id: 'disc',
        type: 'discount',
        label: '쿠폰 할인',
        inputMode: 'fixed',
        fixedAmountMinor: 12000,
        basis: 'base_subtotal',
        splitMethod: 'equal', // -6000 each => m2 becomes -1000!
        beneficiaryIds: ['m1', 'm2'],
      },
    ],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  assert.equal(split.totalOriginalMinor, 13000);
  assert.equal(split.finalSharesOriginalMinor.m1, 14000);
  assert.equal(split.finalSharesOriginalMinor.m2, -1000);
  assert.equal(split.hasNegativeMemberShare, true);
  assert.deepEqual(split.negativeMemberIds, ['m2']);
});

test('8. 엔화 결제 후 원화 환산 (100 JPY = 950 KRW)', () => {
  const krw = convertMinorToSettlement(12000, 'JPY', 'KRW', JPY_RATE);
  assert.equal(krw, 114000);
});

test('9. 달러와 엔화 등 여러 통화를 동시에 사용한 모임', () => {
  const trip = makeTrip(2);
  const jpySplit = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 10000, // 10,000 JPY = 95,000 KRW
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'JPY',
    settlementCurrency: 'KRW',
    rateSnapshot: JPY_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  const usdSplit = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: parseToMinorUnits('20.00', 2), // $20 = 29,000 KRW
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'USD',
    settlementCurrency: 'KRW',
    rateSnapshot: USD_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions.push(
    makeExpense('e1', '일본 식사', 'member', 'm1', 'JPY', jpySplit, JPY_RATE),
    makeExpense('e2', '달러 면세점', 'member', 'm2', 'USD', usdSplit, USD_RATE)
  );
  const report = computeTripSettlement(trip);
  assert.equal(report.totalTripExpenseMinor, 95000 + 29000);
  assert.equal(report.currencyTotals.length, 2);
  // m1 paid 95000, m2 paid 29000, total 124000 => 62000 each => m2 sends 33000 to m1
  assert.equal(report.recommendedTransfers[0].fromMemberId, 'm2');
  assert.equal(report.recommendedTransfers[0].toMemberId, 'm1');
  assert.equal(report.recommendedTransfers[0].amountMinor, 33000);
  assert.equal(report.isBalanced, true);
});

test('10. 기본 환율 변경 후 기존 거래 금액 유지 및 일괄 재계산', () => {
  const trip = makeTrip(2);
  const jpySplit = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 10000,
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'JPY',
    settlementCurrency: 'KRW',
    rateSnapshot: JPY_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions.push(
    makeExpense('e1', '엔화 결제', 'member', 'm1', 'JPY', jpySplit, JPY_RATE)
  );

  // Update trip default rate to 1000 KRW without applying recalculation -> existing tx stays 95000
  const newRate = {
    currencyCode: 'JPY',
    baseUnit: 100 as const,
    rateInSettlement: 1000,
    updatedAt: '',
  };
  trip.exchangeRates.JPY = newRate;
  assert.equal(computeTripSettlement(trip).totalTripExpenseMinor, 95000);

  // Explicit preview & apply batch recalculation
  const preview = previewRateRecalculation(trip, 'JPY', newRate);
  assert.equal(preview.length, 1);
  assert.equal(preview[0].oldSettlementMinor, 95000);
  assert.equal(preview[0].newSettlementMinor, 100000);

  const recalculated = applyRateRecalculation(trip, 'JPY', newRate, new Set(['e1']));
  assert.equal(computeTripSettlement(recalculated).totalTripExpenseMinor, 100000);
});

test('11. 실제 원화 카드 결제액 직접 입력', () => {
  const split = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 10000, // 10,000 JPY
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'JPY',
    settlementCurrency: 'KRW',
    rateSnapshot: { baseUnit: 100, rateInSettlement: 954.3, isManualSettlementAmount: true },
    manualSettlementAmountMinor: 95431, // odd 1 won
    allMemberIds: ['m1', 'm2'],
  });
  assert.equal(split.totalSettlementMinor, 95431);
  assert.equal(
    split.finalSharesSettlementMinor.m1 + split.finalSharesSettlementMinor.m2,
    95431
  );
});

test('12. 개인 간 대여 및 반환 (총 여행 소비 금액 미포함)', () => {
  const trip = makeTrip(2);
  const loan: LoanTransaction = {
    id: 'l1',
    type: 'loan',
    lenderId: 'm1',
    borrowerId: 'm2',
    currency: 'KRW',
    amountMinor: 50000,
    rateSnapshot: KRW_RATE,
    settlementAmountMinor: 50000,
    dateTime: '2026-11-29T10:00',
    createdAt: '',
  };
  const repay: RepaymentTransaction = {
    id: 'r1',
    type: 'repayment',
    fromMemberId: 'm2',
    toMemberId: 'm1',
    currency: 'KRW',
    amountMinor: 20000,
    rateSnapshot: KRW_RATE,
    settlementAmountMinor: 20000,
    dateTime: '2026-11-29T15:00',
    createdAt: '',
  };
  trip.transactions.push(loan, repay);
  const report = computeTripSettlement(trip);
  assert.equal(report.totalTripExpenseMinor, 0);
  assert.equal(report.recommendedTransfers.length, 1);
  assert.equal(report.recommendedTransfers[0].fromMemberId, 'm2');
  assert.equal(report.recommendedTransfers[0].toMemberId, 'm1');
  assert.equal(report.recommendedTransfers[0].amountMinor, 30000);
  assert.equal(report.isBalanced, true);
});

test('13 & 14. 공금 납입액이 서로 다른 경우, 공금 사용 및 남은 금액 반환', () => {
  const trip = makeTrip(3);
  const wallet: FundWallet = {
    id: 'w1',
    name: '원화 공금',
    custodianId: 'm1',
    currency: 'KRW',
    remainingHandling: 'record_return',
    createdAt: '',
  };
  trip.wallets.push(wallet);

  const deposits: FundDepositTransaction[] = [
    {
      id: 'd1',
      type: 'fund_deposit',
      walletId: 'w1',
      memberId: 'm1',
      currency: 'KRW',
      amountMinor: 300000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 300000,
      dateTime: '2026-11-29T09:00',
      createdAt: '',
    },
    {
      id: 'd2',
      type: 'fund_deposit',
      walletId: 'w1',
      memberId: 'm2',
      currency: 'KRW',
      amountMinor: 300000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 300000,
      dateTime: '2026-11-29T09:00',
      createdAt: '',
    },
    {
      id: 'd3',
      type: 'fund_deposit',
      walletId: 'w1',
      memberId: 'm3',
      currency: 'KRW',
      amountMinor: 200000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 200000,
      dateTime: '2026-11-29T09:00',
      createdAt: '',
    },
  ];
  const expSplit = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 600000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  trip.transactions.push(
    ...deposits,
    makeExpense('e1', '공금 식사', 'fund', 'w1', 'KRW', expSplit)
  );

  // Check recommended return is 100k to m1, 100k to m2, and 0 to m3!
  const beforeReturn = computeTripSettlement(trip);
  const ws = beforeReturn.walletSummaries[0];
  assert.equal(ws.remainingOriginalMinor, 200000);
  assert.equal(ws.recommendedReturnsOriginalMinor.m1, 100000);
  assert.equal(ws.recommendedReturnsOriginalMinor.m2, 100000);
  assert.equal(ws.recommendedReturnsOriginalMinor.m3 ?? 0, 0);

  // Record physical returns
  const returns: FundReturnTransaction[] = [
    {
      id: 'ret1',
      type: 'fund_return',
      walletId: 'w1',
      memberId: 'm1',
      currency: 'KRW',
      amountMinor: 100000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 100000,
      dateTime: '2026-11-29T20:00',
      createdAt: '',
    },
    {
      id: 'ret2',
      type: 'fund_return',
      walletId: 'w1',
      memberId: 'm2',
      currency: 'KRW',
      amountMinor: 100000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 100000,
      dateTime: '2026-11-29T20:00',
      createdAt: '',
    },
  ];
  trip.transactions.push(...returns);

  const afterReturn = computeTripSettlement(trip);
  assert.equal(afterReturn.totalFundRemainingMinor, 0);
  assert.equal(afterReturn.recommendedTransfers.length, 0);
  assert.equal(afterReturn.isBalanced, true);
});

test('15 & 16. 공금과 개인 결제가 혼합된 경우 + 공금 잔액을 최종 송금에 포함하는 경우', () => {
  const trip = makeTrip(3);
  const wallet: FundWallet = {
    id: 'w1',
    name: '원화 공금',
    custodianId: 'm1',
    currency: 'KRW',
    remainingHandling: 'custodian_keeps',
    createdAt: '',
  };
  trip.wallets.push(wallet);

  const deposits: FundDepositTransaction[] = [
    {
      id: 'd1',
      type: 'fund_deposit',
      walletId: 'w1',
      memberId: 'm1',
      currency: 'KRW',
      amountMinor: 300000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 300000,
      dateTime: '2026-11-29T09:00',
      createdAt: '',
    },
    {
      id: 'd2',
      type: 'fund_deposit',
      walletId: 'w1',
      memberId: 'm2',
      currency: 'KRW',
      amountMinor: 300000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 300000,
      dateTime: '2026-11-29T09:00',
      createdAt: '',
    },
    {
      id: 'd3',
      type: 'fund_deposit',
      walletId: 'w1',
      memberId: 'm3',
      currency: 'KRW',
      amountMinor: 200000,
      rateSnapshot: KRW_RATE,
      settlementAmountMinor: 200000,
      dateTime: '2026-11-29T09:00',
      createdAt: '',
    },
  ];
  const fundExp = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 600000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  const personalExp = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 150000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  trip.transactions.push(
    ...deposits,
    makeExpense('e1', '공금 사용', 'fund', 'w1', 'KRW', fundExp),
    makeExpense('e2', '민수 개인결제', 'member', 'm1', 'KRW', personalExp)
  );

  const report = computeTripSettlement(trip);
  assert.equal(report.totalTripExpenseMinor, 750000);
  assert.equal(report.totalFundRemainingMinor, 200000);
  // m1 kept 200k cash, paid 150k personally, put 300k in fund, consumed 250k => net 0!
  // m2 put 300k, consumed 250k => +50k; m3 put 200k, consumed 250k => -50k
  assert.equal(report.recommendedTransfers.length, 1);
  assert.equal(report.recommendedTransfers[0].fromMemberId, 'm3');
  assert.equal(report.recommendedTransfers[0].toMemberId, 'm2');
  assert.equal(report.recommendedTransfers[0].amountMinor, 50000);
  assert.equal(report.isBalanced, true);
});

test('17. 중간 정산(송금 완료 체크) 후 새로운 지출 추가', () => {
  const trip = makeTrip(2);
  const exp1 = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 100000,
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions.push(makeExpense('e1', '1차 식사', 'member', 'm1', 'KRW', exp1));

  // m2 checks off 50,000 KRW transfer to m1
  const completed: RepaymentTransaction = {
    id: 'rep_check',
    type: 'repayment',
    fromMemberId: 'm2',
    toMemberId: 'm1',
    currency: 'KRW',
    amountMinor: 50000,
    rateSnapshot: KRW_RATE,
    settlementAmountMinor: 50000,
    dateTime: '2026-11-29T18:00',
    isFromSettlementCheck: true,
    createdAt: '',
  };
  trip.transactions.push(completed);

  const midReport = computeTripSettlement(trip);
  assert.equal(midReport.recommendedTransfers.length, 0);

  // Add new expense later: m1 pays 20,000 KRW
  const exp2 = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 20000,
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions.push(makeExpense('e2', '2차 카페', 'member', 'm1', 'KRW', exp2));

  const finalReport = computeTripSettlement(trip);
  assert.equal(finalReport.completedSettlementTransfers.length, 1);
  assert.equal(finalReport.recommendedTransfers.length, 1);
  assert.equal(finalReport.recommendedTransfers[0].amountMinor, 10000);
  assert.equal(finalReport.isBalanced, true);
});

test('18. 거래 수정 및 삭제 시 자동 재계산', () => {
  const trip = makeTrip(2);
  const exp1 = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 60000,
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions.push(makeExpense('e1', '식사', 'member', 'm1', 'KRW', exp1));
  assert.equal(computeTripSettlement(trip).recommendedTransfers[0].amountMinor, 30000);

  // Edit to 80,000
  const exp1Edited = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 80000,
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions[0] = makeExpense('e1', '식사', 'member', 'm1', 'KRW', exp1Edited);
  assert.equal(computeTripSettlement(trip).recommendedTransfers[0].amountMinor, 40000);

  // Delete
  trip.transactions = [];
  const afterDel = computeTripSettlement(trip);
  assert.equal(afterDel.totalTripExpenseMinor, 0);
  assert.equal(afterDel.recommendedTransfers.length, 0);
});

test('19. 균등 분배 시 나머지 금액 일관 배분 (10,000 / 3)', () => {
  const shares = allocateEqual(10000, ['m1', 'm2', 'm3']);
  assert.equal(shares.m1, 3334);
  assert.equal(shares.m2, 3333);
  assert.equal(shares.m3, 3333);
  assert.equal(shares.m1 + shares.m2 + shares.m3, 10000);
});

test('21 & 22. 새로고침(LocalStorage) 데이터 유지 및 오프라인 순수 클라이언트 계산', () => {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k: string) => store.get(k) ?? null,
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    removeItem: (k: string) => {
      store.delete(k);
    },
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };

  const trip = makeTrip(2);
  const exp = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 42000,
    beneficiaryIds: ['m1', 'm2'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2'],
  });
  trip.transactions.push(makeExpense('e1', '오프라인 결제', 'member', 'm1', 'KRW', exp));

  saveAppState({ version: 1, activeTripId: trip.id, trips: [trip] }, mockStorage);
  const reloaded = loadAppState(mockStorage);
  assert.equal(reloaded.trips.length, 1);
  assert.equal(reloaded.trips[0].transactions.length, 1);
  assert.equal(computeTripSettlement(reloaded.trips[0]).totalTripExpenseMinor, 42000);
});

test('23. 데이터 백업(JSON 내보내기) 및 복원 무결성', () => {
  const trip = makeTrip(3);
  const exp = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 90000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  trip.transactions.push(makeExpense('e1', '백업 테스트', 'member', 'm1', 'KRW', exp));

  const json = serializeTripBackup(trip);
  const restored = parseTripBackup(json);
  assert.equal(restored.name, trip.name);
  assert.equal(restored.members.length, 3);
  assert.equal(restored.transactions.length, 1);
  assert.equal(computeTripSettlement(restored).totalTripExpenseMinor, 90000);
});

test('24. record_return 모드에서 반환 기록 전에도 공금 잔액을 송금에서 제외하고 별도 반환 예정 금액으로 분리', () => {
  const trip = makeTrip(3);
  const wallet: FundWallet = {
    id: 'w_sep',
    name: '별도 반환 테스트 공금',
    custodianId: 'm1',
    currency: 'KRW',
    remainingHandling: 'record_return',
    createdAt: '',
  };
  trip.wallets.push(wallet);

  const deposits: FundDepositTransaction[] = ['m1', 'm2', 'm3'].map((mId, idx) => ({
    id: `dep_${idx}`,
    type: 'fund_deposit',
    walletId: 'w_sep',
    memberId: mId,
    currency: 'KRW',
    amountMinor: 100000,
    rateSnapshot: KRW_RATE,
    settlementAmountMinor: 100000,
    dateTime: '2026-11-29T09:00',
    createdAt: '',
  }));

  const fundExp = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 240000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });
  // Personal expense: m2 pays 60,000 for all 3 (20,000 each -> m1 sends 20k, m3 sends 20k to m2)
  const personalExp = computeExpenseSplit({
    splitMode: 'equal',
    baseAmountMinor: 60000,
    beneficiaryIds: ['m1', 'm2', 'm3'],
    txCurrency: 'KRW',
    settlementCurrency: 'KRW',
    rateSnapshot: KRW_RATE,
    allMemberIds: ['m1', 'm2', 'm3'],
  });

  trip.transactions.push(
    ...deposits,
    makeExpense('e_fund', '공금 식사', 'fund', 'w_sep', 'KRW', fundExp),
    makeExpense('e_pers', '지은 개인 결제', 'member', 'm2', 'KRW', personalExp)
  );

  // Before recording return: 60,000 remains in w_sep (20,000 each).
  // recommendedTransfers must ONLY reflect personalExp (m1->m2 20k, m3->m2 20k), NOT custodian m1 holding 60k!
  const before = computeTripSettlement(trip);
  assert.equal(before.isBalanced, true);
  assert.equal(before.pendingWalletReturns.length, 1);
  assert.equal(before.pendingWalletReturns[0].remainingOriginalMinor, 60000);
  assert.equal(before.pendingWalletReturns[0].memberReturns.length, 3);
  for (const mr of before.pendingWalletReturns[0].memberReturns) {
    assert.equal(mr.originalAmountMinor, 20000);
  }
  assert.equal(before.recommendedTransfers.length, 2);
  assert.deepEqual(
    before.recommendedTransfers.map((t) => `${t.fromMemberId}->${t.toMemberId}:${t.amountMinor}`).sort(),
    ['m1->m2:20000', 'm3->m2:20000']
  );

  // After recording physical return: pendingWalletReturns becomes empty, transfers remain identical
  const returns: FundReturnTransaction[] = ['m1', 'm2', 'm3'].map((mId, idx) => ({
    id: `ret_${idx}`,
    type: 'fund_return',
    walletId: 'w_sep',
    memberId: mId,
    currency: 'KRW',
    amountMinor: 20000,
    rateSnapshot: KRW_RATE,
    settlementAmountMinor: 20000,
    dateTime: '2026-11-29T21:00',
    createdAt: '',
  }));
  trip.transactions.push(...returns);

  const after = computeTripSettlement(trip);
  assert.equal(after.isBalanced, true);
  assert.equal(after.pendingWalletReturns.length, 0);
  assert.equal(after.totalFundRemainingMinor, 0);
  assert.deepEqual(
    after.recommendedTransfers.map((t) => `${t.fromMemberId}->${t.toMemberId}:${t.amountMinor}`).sort(),
    ['m1->m2:20000', 'm3->m2:20000']
  );
});
