import type {
  ExpenseCategory,
  ExpenseTransaction,
  FundWallet,
  Member,
  RepaymentTransaction,
  Trip,
} from '../types';
import { allocateProportional } from './split';

export interface WalletSummary {
  wallet: FundWallet;
  depositedOriginalMinor: number;
  usedOriginalMinor: number;
  returnedOriginalMinor: number;
  remainingOriginalMinor: number;
  depositedSettlementMinor: number;
  usedSettlementMinor: number;
  returnedSettlementMinor: number;
  remainingSettlementMinor: number;
  memberDepositsOriginalMinor: Record<string, number>;
  memberReturnsOriginalMinor: Record<string, number>;
  memberDepositsSettlementMinor: Record<string, number>;
  memberReturnsSettlementMinor: Record<string, number>;
  memberConsumedFromWalletSettlementMinor: Record<string, number>;
  recommendedReturnsOriginalMinor: Record<string, number>;
}

export interface MemberLedgerLine {
  txId: string;
  dateTime: string;
  label: string;
  categoryLabel: string;
  deltaSettlementMinor: number;
}

export interface PendingWalletReturnMember {
  memberId: string;
  originalAmountMinor: number;
  settlementAmountMinor: number;
}

export interface PendingWalletReturnItem {
  walletId: string;
  walletName: string;
  currency: string;
  custodianId: string;
  remainingOriginalMinor: number;
  remainingSettlementMinor: number;
  memberReturns: PendingWalletReturnMember[];
}

export interface MemberSettlementSummary {
  member: Member;
  directPaidMinor: number;
  consumedMinor: number;
  fundDepositedMinor: number;
  fundReturnedMinor: number;
  pendingFundReturnMinor: number;
  lentMinor: number;
  borrowedMinor: number;
  repaidOutMinor: number;
  repaidInMinor: number;
  custodianHeldMinor: number;
  netBalanceMinor: number;
  ledgerLines: MemberLedgerLine[];
}

export interface SettlementTransfer {
  key: string;
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
}

export interface CurrencyTotalSummary {
  currency: string;
  originalTotalMinor: number;
  settlementTotalMinor: number;
  count: number;
}

export interface TripSettlementReport {
  totalTripExpenseMinor: number;
  categoryTotalsMinor: Record<ExpenseCategory, number>;
  currencyTotals: CurrencyTotalSummary[];
  totalFundUsedMinor: number;
  totalFundRemainingMinor: number;
  walletSummaries: WalletSummary[];
  pendingWalletReturns: PendingWalletReturnItem[];
  memberSummaries: MemberSettlementSummary[];
  recommendedTransfers: SettlementTransfer[];
  completedSettlementTransfers: RepaymentTransaction[];
  netSumCheckMinor: number;
  isBalanced: boolean;
}

const ALL_CATEGORIES: ExpenseCategory[] = [
  '식사',
  '카페',
  '숙소',
  '교통',
  '관광',
  '쇼핑',
  '주류',
  '기타',
];

export function computeTripSettlement(trip: Trip): TripSettlementReport {
  const categoryTotalsMinor = ALL_CATEGORIES.reduce(
    (acc, cat) => {
      acc[cat] = 0;
      return acc;
    },
    {} as Record<ExpenseCategory, number>
  );

  const currencyMap = new Map<string, CurrencyTotalSummary>();

  // Initialize wallet trackers
  const walletMap = new Map<string, WalletSummary>();
  for (const wallet of trip.wallets) {
    walletMap.set(wallet.id, {
      wallet,
      depositedOriginalMinor: 0,
      usedOriginalMinor: 0,
      returnedOriginalMinor: 0,
      remainingOriginalMinor: 0,
      depositedSettlementMinor: 0,
      usedSettlementMinor: 0,
      returnedSettlementMinor: 0,
      remainingSettlementMinor: 0,
      memberDepositsOriginalMinor: {},
      memberReturnsOriginalMinor: {},
      memberDepositsSettlementMinor: {},
      memberReturnsSettlementMinor: {},
      memberConsumedFromWalletSettlementMinor: {},
      recommendedReturnsOriginalMinor: {},
    });
  }

  // Initialize member trackers (include any historical member referenced in txs defensively)
  const memberSummaryMap = new Map<string, MemberSettlementSummary>();
  for (const m of trip.members) {
    memberSummaryMap.set(m.id, {
      member: m,
      directPaidMinor: 0,
      consumedMinor: 0,
      fundDepositedMinor: 0,
      fundReturnedMinor: 0,
      pendingFundReturnMinor: 0,
      lentMinor: 0,
      borrowedMinor: 0,
      repaidOutMinor: 0,
      repaidInMinor: 0,
      custodianHeldMinor: 0,
      netBalanceMinor: 0,
      ledgerLines: [],
    });
  }

  const getMemberSummary = (id: string): MemberSettlementSummary => {
    let entry = memberSummaryMap.get(id);
    if (!entry) {
      entry = {
        member: { id, name: '알 수 없음', color: '#E2E8F0', active: false },
        directPaidMinor: 0,
        consumedMinor: 0,
        fundDepositedMinor: 0,
        fundReturnedMinor: 0,
        pendingFundReturnMinor: 0,
        lentMinor: 0,
        borrowedMinor: 0,
        repaidOutMinor: 0,
        repaidInMinor: 0,
        custodianHeldMinor: 0,
        netBalanceMinor: 0,
        ledgerLines: [],
      };
      memberSummaryMap.set(id, entry);
    }
    return entry;
  };

  let totalTripExpenseMinor = 0;
  let totalFundUsedMinor = 0;
  const completedSettlementTransfers: RepaymentTransaction[] = [];

  for (const tx of trip.transactions) {
    if (tx.type === 'expense') {
      const exp = tx as ExpenseTransaction;
      totalTripExpenseMinor += exp.settlementAmountMinor;
      categoryTotalsMinor[exp.category] =
        (categoryTotalsMinor[exp.category] ?? 0) + exp.settlementAmountMinor;

      const curEntry = currencyMap.get(exp.currency) ?? {
        currency: exp.currency,
        originalTotalMinor: 0,
        settlementTotalMinor: 0,
        count: 0,
      };
      curEntry.originalTotalMinor += exp.originalAmountMinor;
      curEntry.settlementTotalMinor += exp.settlementAmountMinor;
      curEntry.count += 1;
      currencyMap.set(exp.currency, curEntry);

      if (exp.payerType === 'member') {
        const payerSummary = getMemberSummary(exp.payerId);
        payerSummary.directPaidMinor += exp.settlementAmountMinor;
        payerSummary.ledgerLines.push({
          txId: exp.id,
          dateTime: exp.dateTime,
          label: exp.title,
          categoryLabel: '직접 결제',
          deltaSettlementMinor: exp.settlementAmountMinor,
        });
      } else {
        totalFundUsedMinor += exp.settlementAmountMinor;
        const w = walletMap.get(exp.payerId);
        if (w) {
          if (exp.currency === w.wallet.currency) {
            w.usedOriginalMinor += exp.originalAmountMinor;
          }
          w.usedSettlementMinor += exp.settlementAmountMinor;
          for (const [mId, share] of Object.entries(exp.finalSharesSettlementMinor)) {
            w.memberConsumedFromWalletSettlementMinor[mId] =
              (w.memberConsumedFromWalletSettlementMinor[mId] ?? 0) + share;
          }
        }
      }

      for (const [mId, share] of Object.entries(exp.finalSharesSettlementMinor)) {
        if (share === 0) continue;
        const ms = getMemberSummary(mId);
        ms.consumedMinor += share;
        ms.ledgerLines.push({
          txId: exp.id,
          dateTime: exp.dateTime,
          label: exp.title,
          categoryLabel: '소비 부담',
          deltaSettlementMinor: -share,
        });
      }
    } else if (tx.type === 'loan') {
      const lender = getMemberSummary(tx.lenderId);
      const borrower = getMemberSummary(tx.borrowerId);
      lender.lentMinor += tx.settlementAmountMinor;
      lender.ledgerLines.push({
        txId: tx.id,
        dateTime: tx.dateTime,
        label: `${borrower.member.name}에게 대여`,
        categoryLabel: '대여',
        deltaSettlementMinor: tx.settlementAmountMinor,
      });
      borrower.borrowedMinor += tx.settlementAmountMinor;
      borrower.ledgerLines.push({
        txId: tx.id,
        dateTime: tx.dateTime,
        label: `${lender.member.name}에게 차입`,
        categoryLabel: '차입',
        deltaSettlementMinor: -tx.settlementAmountMinor,
      });
    } else if (tx.type === 'repayment') {
      const from = getMemberSummary(tx.fromMemberId);
      const to = getMemberSummary(tx.toMemberId);
      from.repaidOutMinor += tx.settlementAmountMinor;
      from.ledgerLines.push({
        txId: tx.id,
        dateTime: tx.dateTime,
        label: `${to.member.name}에게 송금`,
        categoryLabel: tx.isFromSettlementCheck ? '정산 송금 완료' : '중간 정산 송금',
        deltaSettlementMinor: tx.settlementAmountMinor,
      });
      to.repaidInMinor += tx.settlementAmountMinor;
      to.ledgerLines.push({
        txId: tx.id,
        dateTime: tx.dateTime,
        label: `${from.member.name}에게 수령`,
        categoryLabel: tx.isFromSettlementCheck ? '정산 수령 완료' : '중간 정산 수령',
        deltaSettlementMinor: -tx.settlementAmountMinor,
      });
      if (tx.isFromSettlementCheck) {
        completedSettlementTransfers.push(tx);
      }
    } else if (tx.type === 'fund_deposit') {
      const m = getMemberSummary(tx.memberId);
      m.fundDepositedMinor += tx.settlementAmountMinor;
      const w = walletMap.get(tx.walletId);
      const walletName = w?.wallet.name ?? '공금';
      m.ledgerLines.push({
        txId: tx.id,
        dateTime: tx.dateTime,
        label: `${walletName} 납입`,
        categoryLabel: '공금 납입',
        deltaSettlementMinor: tx.settlementAmountMinor,
      });
      if (w) {
        w.depositedOriginalMinor += tx.amountMinor;
        w.depositedSettlementMinor += tx.settlementAmountMinor;
        w.memberDepositsOriginalMinor[tx.memberId] =
          (w.memberDepositsOriginalMinor[tx.memberId] ?? 0) + tx.amountMinor;
        w.memberDepositsSettlementMinor[tx.memberId] =
          (w.memberDepositsSettlementMinor[tx.memberId] ?? 0) + tx.settlementAmountMinor;
      }
    } else if (tx.type === 'fund_return') {
      const m = getMemberSummary(tx.memberId);
      m.fundReturnedMinor += tx.settlementAmountMinor;
      const w = walletMap.get(tx.walletId);
      const walletName = w?.wallet.name ?? '공금';
      m.ledgerLines.push({
        txId: tx.id,
        dateTime: tx.dateTime,
        label: `${walletName} 반환 수령`,
        categoryLabel: '공금 반환',
        deltaSettlementMinor: -tx.settlementAmountMinor,
      });
      if (w) {
        w.returnedOriginalMinor += tx.amountMinor;
        w.returnedSettlementMinor += tx.settlementAmountMinor;
        w.memberReturnsOriginalMinor[tx.memberId] =
          (w.memberReturnsOriginalMinor[tx.memberId] ?? 0) + tx.amountMinor;
        w.memberReturnsSettlementMinor[tx.memberId] =
          (w.memberReturnsSettlementMinor[tx.memberId] ?? 0) + tx.settlementAmountMinor;
      }
    }
  }

  // Finalize wallet remaining balances, recommended returns, and custodian held / separate return amounts
  let totalFundRemainingMinor = 0;
  const walletSummaries: WalletSummary[] = [];
  const pendingWalletReturns: PendingWalletReturnItem[] = [];

  for (const w of walletMap.values()) {
    w.remainingOriginalMinor =
      w.depositedOriginalMinor - w.usedOriginalMinor - w.returnedOriginalMinor;
    w.remainingSettlementMinor =
      w.depositedSettlementMinor - w.usedSettlementMinor - w.returnedSettlementMinor;
    totalFundRemainingMinor += w.remainingSettlementMinor;

    // Compute recommended physical returns in original wallet currency based on each member's equity
    if (w.remainingOriginalMinor > 0) {
      const equities: Record<string, number> = {};
      const allWalletMembers = Array.from(
        new Set([
          ...Object.keys(w.memberDepositsSettlementMinor),
          ...Object.keys(w.memberConsumedFromWalletSettlementMinor),
          ...Object.keys(w.memberReturnsSettlementMinor),
        ])
      );
      for (const mId of allWalletMembers) {
        const dep = w.memberDepositsSettlementMinor[mId] ?? 0;
        const used = w.memberConsumedFromWalletSettlementMinor[mId] ?? 0;
        const ret = w.memberReturnsSettlementMinor[mId] ?? 0;
        const equity = dep - used - ret;
        if (equity > 0) {
          equities[mId] = equity;
        }
      }
      const equityIds = Object.keys(equities);
      if (equityIds.length > 0) {
        w.recommendedReturnsOriginalMinor = allocateProportional(
          w.remainingOriginalMinor,
          equities,
          equityIds
        ).shares;
      } else {
        // Fallback: proportional to deposits
        const depIds = Object.keys(w.memberDepositsOriginalMinor).filter(
          (id) => (w.memberDepositsOriginalMinor[id] ?? 0) > 0
        );
        if (depIds.length > 0) {
          w.recommendedReturnsOriginalMinor = allocateProportional(
            w.remainingOriginalMinor,
            w.memberDepositsOriginalMinor,
            depIds
          ).shares;
        }
      }
    }

    if (w.remainingSettlementMinor !== 0) {
      const returnMemberIds = Object.keys(w.recommendedReturnsOriginalMinor).filter(
        (id) => (w.recommendedReturnsOriginalMinor[id] ?? 0) > 0
      );

      if (
        w.wallet.remainingHandling === 'record_return' &&
        w.remainingSettlementMinor > 0 &&
        w.remainingOriginalMinor > 0 &&
        returnMemberIds.length > 0
      ) {
        // Exclude remaining wallet cash from personal transfer settlement,
        // and surface it separately as pending wallet returns.
        const settleShares = allocateProportional(
          w.remainingSettlementMinor,
          w.recommendedReturnsOriginalMinor,
          returnMemberIds
        ).shares;

        const memberReturns: PendingWalletReturnMember[] = [];
        for (const mId of returnMemberIds) {
          const origAmt = w.recommendedReturnsOriginalMinor[mId] ?? 0;
          const settleAmt = settleShares[mId] ?? 0;
          if (origAmt <= 0 && settleAmt <= 0) continue;

          memberReturns.push({
            memberId: mId,
            originalAmountMinor: origAmt,
            settlementAmountMinor: settleAmt,
          });

          if (settleAmt !== 0) {
            const ms = getMemberSummary(mId);
            ms.pendingFundReturnMinor += settleAmt;
            ms.ledgerLines.push({
              txId: `wallet-pending-return-${w.wallet.id}`,
              dateTime: '',
              label: `${w.wallet.name}에서 따로 돌려받을 금액`,
              categoryLabel: '공금 별도 반환',
              deltaSettlementMinor: -settleAmt,
            });
          }
        }

        if (memberReturns.length > 0) {
          pendingWalletReturns.push({
            walletId: w.wallet.id,
            walletName: w.wallet.name,
            currency: w.wallet.currency,
            custodianId: w.wallet.custodianId,
            remainingOriginalMinor: w.remainingOriginalMinor,
            remainingSettlementMinor: w.remainingSettlementMinor,
            memberReturns,
          });
        }
      } else {
        // Custodian physically holds remaining cash (or covered shortfall if negative)
        const custodian = getMemberSummary(w.wallet.custodianId);
        custodian.custodianHeldMinor += w.remainingSettlementMinor;
        custodian.ledgerLines.push({
          txId: `wallet-close-${w.wallet.id}`,
          dateTime: '',
          label: `${w.wallet.name} 남은 공금 보유 반영`,
          categoryLabel:
            w.remainingSettlementMinor > 0 ? '미반환 공금 보유' : '공금 초과 지출 보전',
          deltaSettlementMinor: -w.remainingSettlementMinor,
        });
      }
    }

    walletSummaries.push(w);
  }

  // Finalize member net balances
  const memberSummaries: MemberSettlementSummary[] = [];
  let netSumCheckMinor = 0;

  for (const ms of memberSummaryMap.values()) {
    ms.netBalanceMinor =
      ms.directPaidMinor -
      ms.consumedMinor +
      ms.fundDepositedMinor -
      ms.fundReturnedMinor -
      ms.pendingFundReturnMinor +
      ms.lentMinor -
      ms.borrowedMinor +
      ms.repaidOutMinor -
      ms.repaidInMinor -
      ms.custodianHeldMinor;

    netSumCheckMinor += ms.netBalanceMinor;
    memberSummaries.push(ms);
  }

  const recommendedTransfers = computeMinimalTransfers(memberSummaries);

  return {
    totalTripExpenseMinor,
    categoryTotalsMinor,
    currencyTotals: Array.from(currencyMap.values()),
    totalFundUsedMinor,
    totalFundRemainingMinor,
    walletSummaries,
    pendingWalletReturns,
    memberSummaries,
    recommendedTransfers,
    completedSettlementTransfers,
    netSumCheckMinor,
    isBalanced: netSumCheckMinor === 0,
  };
}

/**
 * Matches creditors (netBalanceMinor > 0) and debtors (netBalanceMinor < 0)
 * prioritizing exact matches first, then greedy largest-to-largest matching
 * to minimize transfer count while preserving 100% accuracy.
 */
export function computeMinimalTransfers(
  memberSummaries: MemberSettlementSummary[]
): SettlementTransfer[] {
  const creditors = memberSummaries
    .filter((m) => m.netBalanceMinor > 0)
    .map((m) => ({ id: m.member.id, amount: m.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount);

  const debtors = memberSummaries
    .filter((m) => m.netBalanceMinor < 0)
    .map((m) => ({ id: m.member.id, amount: Math.abs(m.netBalanceMinor) }))
    .sort((a, b) => b.amount - a.amount);

  const transfers: SettlementTransfer[] = [];

  // Pass 1: exact pair matching
  for (let i = 0; i < debtors.length; i++) {
    if (debtors[i].amount === 0) continue;
    const matchIdx = creditors.findIndex((c) => c.amount === debtors[i].amount && c.amount > 0);
    if (matchIdx !== -1) {
      const amt = debtors[i].amount;
      transfers.push({
        key: `${debtors[i].id}->${creditors[matchIdx].id}:${amt}`,
        fromMemberId: debtors[i].id,
        toMemberId: creditors[matchIdx].id,
        amountMinor: amt,
      });
      debtors[i].amount = 0;
      creditors[matchIdx].amount = 0;
    }
  }

  // Pass 2: greedy largest-debtor to largest-creditor matching
  const remDebtors = debtors.filter((d) => d.amount > 0).sort((a, b) => b.amount - a.amount);
  const remCreditors = creditors.filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);

  let di = 0;
  let ci = 0;
  while (di < remDebtors.length && ci < remCreditors.length) {
    const d = remDebtors[di];
    const c = remCreditors[ci];
    const transfer = Math.min(d.amount, c.amount);

    if (transfer > 0) {
      transfers.push({
        key: `${d.id}->${c.id}:${transfer}`,
        fromMemberId: d.id,
        toMemberId: c.id,
        amountMinor: transfer,
      });
    }

    d.amount -= transfer;
    c.amount -= transfer;

    if (d.amount === 0) di += 1;
    if (c.amount === 0) ci += 1;
  }

  return transfers;
}
