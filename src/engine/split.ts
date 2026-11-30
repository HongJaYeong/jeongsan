import type {
  CustomCurrency,
  ExchangeRateSnapshot,
  ExpenseExtra,
  SharedLineItem,
} from '../types';
import { convertMinorToSettlement } from './currency';

/**
 * Splits `totalMinor` equally across `memberIds`, distributing any remainder
 * deterministically (1 minor unit to the first |rem| members).
 * Exact sum invariant: sum(result) === totalMinor.
 */
export function allocateEqual(
  totalMinor: number,
  memberIds: string[]
): Record<string, number> {
  const result: Record<string, number> = {};
  if (memberIds.length === 0) return result;

  const rounded = Math.round(totalMinor);
  const n = memberIds.length;
  const isNeg = rounded < 0;
  const absTotal = Math.abs(rounded);
  const base = Math.floor(absTotal / n);
  const rem = absTotal % n;

  memberIds.forEach((id, idx) => {
    const share = base + (idx < rem ? 1 : 0);
    result[id] = isNeg ? -share : share;
  });

  return result;
}

/**
 * Splits `totalMinor` proportionally according to `weights` using the
 * Largest Remainder Method (Hamilton method) with BigInt precision.
 * Falls back to equal split if total positive weight is 0.
 * Exact sum invariant: sum(result) === totalMinor.
 */
export function allocateProportional(
  totalMinor: number,
  weights: Record<string, number>,
  memberIds: string[]
): { shares: Record<string, number>; usedEqualFallback: boolean } {
  const result: Record<string, number> = {};
  if (memberIds.length === 0) return { shares: result, usedEqualFallback: false };

  const cleanWeights = memberIds.map((id) => Math.max(0, Math.round(weights[id] ?? 0)));
  const totalWeight = cleanWeights.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    return { shares: allocateEqual(totalMinor, memberIds), usedEqualFallback: true };
  }

  const rounded = Math.round(totalMinor);
  const isNeg = rounded < 0;
  const absTotal = BigInt(Math.abs(rounded));
  const bigWeightSum = BigInt(totalWeight);

  const floors: number[] = [];
  const remainders: { idx: number; rem: bigint }[] = [];
  let allocated = 0;

  memberIds.forEach((_, idx) => {
    const num = absTotal * BigInt(cleanWeights[idx]);
    const floorVal = Number(num / bigWeightSum);
    const remVal = num % bigWeightSum;
    floors.push(floorVal);
    remainders.push({ idx, rem: remVal });
    allocated += floorVal;
  });

  const leftover = Math.abs(rounded) - allocated;
  remainders.sort((a, b) => {
    if (b.rem > a.rem) return 1;
    if (b.rem < a.rem) return -1;
    return a.idx - b.idx;
  });

  for (let i = 0; i < leftover; i++) {
    floors[remainders[i].idx] += 1;
  }

  memberIds.forEach((id, idx) => {
    const val = floors[idx];
    result[id] = isNeg ? -val : val;
  });

  return { shares: result, usedEqualFallback: false };
}

function calcPercentMinor(basisMinor: number, percent: number): number {
  // Scale percent to 4 decimals safely using BigInt
  const pctStr = Math.max(0, percent).toFixed(4);
  const [pInt, pFrac = ''] = pctStr.split('.');
  const pctScaled = BigInt(pInt + (pFrac + '0000').slice(0, 4));
  const SCALE = 100n * 10_000n; // 100% * 10^4
  const isNeg = basisMinor < 0;
  const absBasis = BigInt(Math.abs(Math.round(basisMinor)));
  const num = absBasis * pctScaled;
  const val = Number((num + SCALE / 2n) / SCALE);
  return isNeg ? -val : val;
}

export interface ExpenseSplitInput {
  splitMode: 'equal' | 'individual' | 'manual';
  baseAmountMinor: number; // used in 'equal' or 'manual'
  beneficiaryIds: string[]; // used in 'equal'
  individualAmountsMinor?: Record<string, number>;
  sharedItems?: SharedLineItem[];
  extras?: ExpenseExtra[];
  manualSharesOriginalMinor?: Record<string, number>;
  manualSharesSettlementMinor?: Record<string, number>;
  txCurrency: string;
  settlementCurrency: string;
  rateSnapshot: ExchangeRateSnapshot;
  manualSettlementAmountMinor?: number;
  customCurrencies?: CustomCurrency[];
  allMemberIds: string[];
  taxIncludedInBase?: boolean;
}

export interface ExtraComputedResult {
  extraId: string;
  label: string;
  type: ExpenseExtra['type'];
  amountMinor: number;
  basisAmountMinor: number;
  sharesMinor: Record<string, number>;
  exactMismatch: boolean;
}

export interface ExpenseSplitOutput {
  baseSubtotalMinor: number;
  baseSharesMinor: Record<string, number>;
  extrasResults: ExtraComputedResult[];
  extrasTotalMinor: number;
  totalOriginalMinor: number;
  totalSettlementMinor: number;
  finalSharesOriginalMinor: Record<string, number>;
  finalSharesSettlementMinor: Record<string, number>;
  hasNegativeMemberShare: boolean;
  negativeMemberIds: string[];
  hasDuplicateTaxRisk: boolean;
  validationErrors: string[];
}

export function computeExpenseSplit(input: ExpenseSplitInput): ExpenseSplitOutput {
  const {
    splitMode,
    baseAmountMinor,
    beneficiaryIds,
    individualAmountsMinor = {},
    sharedItems = [],
    extras = [],
    manualSharesOriginalMinor = {},
    manualSharesSettlementMinor,
    txCurrency,
    settlementCurrency,
    rateSnapshot,
    manualSettlementAmountMinor,
    customCurrencies = [],
    allMemberIds,
    taxIncludedInBase = false,
  } = input;

  const validationErrors: string[] = [];
  const baseSharesMinor: Record<string, number> = {};
  let baseSubtotalMinor = 0;

  if (splitMode === 'equal') {
    baseSubtotalMinor = Math.round(baseAmountMinor);
    if (beneficiaryIds.length === 0) {
      validationErrors.push('비용을 부담할 참여자를 1명 이상 선택해주세요.');
    } else {
      Object.assign(baseSharesMinor, allocateEqual(baseSubtotalMinor, beneficiaryIds));
    }
  } else if (splitMode === 'individual') {
    for (const id of allMemberIds) {
      const amt = Math.round(individualAmountsMinor[id] ?? 0);
      if (amt !== 0) {
        baseSharesMinor[id] = (baseSharesMinor[id] ?? 0) + amt;
        baseSubtotalMinor += amt;
      }
    }
    for (const item of sharedItems) {
      const itemAmt = Math.round(item.amountMinor);
      if (itemAmt !== 0) {
        if (item.beneficiaryIds.length === 0) {
          validationErrors.push(`공유 품목 "${item.name || '항목'}"의 부담 대상자를 선택해주세요.`);
        } else {
          const itemSplit = allocateEqual(itemAmt, item.beneficiaryIds);
          for (const [mId, share] of Object.entries(itemSplit)) {
            baseSharesMinor[mId] = (baseSharesMinor[mId] ?? 0) + share;
          }
          baseSubtotalMinor += itemAmt;
        }
      }
    }
    if (baseSubtotalMinor <= 0 && extras.length === 0) {
      validationErrors.push('개인별 금액 또는 공유 품목 금액을 입력해주세요.');
    }
  } else {
    // manual
    baseSubtotalMinor = Math.round(baseAmountMinor);
    let manualSum = 0;
    for (const id of allMemberIds) {
      const val = Math.round(manualSharesOriginalMinor[id] ?? 0);
      if (val !== 0 || beneficiaryIds.includes(id)) {
        baseSharesMinor[id] = val;
        manualSum += val;
      }
    }
    if (manualSum !== baseSubtotalMinor) {
      validationErrors.push(
        `직접 입력한 부담액 합계(${manualSum})가 기본 금액(${baseSubtotalMinor})과 일치하지 않습니다.`
      );
    }
  }

  // Deterministic 3-tier evaluation for extras to avoid circular references:
  // Tier 1: Discounts (basis: base_subtotal)
  // Tier 2: Non-after_tax fees/taxes/tips (basis: base_subtotal or after_discount)
  // Tier 3: after_tax extras (basis: after_tax)
  const discountExtras = extras.filter((e) => e.type === 'discount');
  const preOrBaseExtras = extras.filter(
    (e) => e.type !== 'discount' && e.basis !== 'after_tax'
  );
  const afterTaxExtras = extras.filter(
    (e) => e.type !== 'discount' && e.basis === 'after_tax'
  );

  const orderedExtras = [...discountExtras, ...preOrBaseExtras, ...afterTaxExtras];
  const extrasMap = new Map<string, ExtraComputedResult>();
  let discountTotalMinor = 0;
  let preTaxFeesTotalMinor = 0;

  const evaluateExtra = (extra: ExpenseExtra, basisAmount: number): ExtraComputedResult => {
    let rawAmount = 0;
    if (extra.inputMode === 'fixed') {
      rawAmount = Math.round(extra.fixedAmountMinor ?? 0);
    } else {
      rawAmount = calcPercentMinor(Math.max(0, basisAmount), extra.percent ?? 0);
    }
    const signedAmount = extra.type === 'discount' ? -Math.abs(rawAmount) : rawAmount;

    let sharesMinor: Record<string, number> = {};
    let exactMismatch = false;

    if (extra.splitMethod === 'single') {
      const targetId = extra.singleMemberId || extra.beneficiaryIds[0];
      if (!targetId) {
        validationErrors.push(`부대비용 "${extra.label}"의 전액 부담 참여자를 선택해주세요.`);
      } else {
        sharesMinor = { [targetId]: signedAmount };
      }
    } else if (extra.splitMethod === 'exact') {
      const targets = extra.beneficiaryIds.length > 0 ? extra.beneficiaryIds : allMemberIds;
      let sum = 0;
      for (const mId of targets) {
        const val = Math.round(extra.exactSharesMinor?.[mId] ?? 0);
        const normalized = extra.type === 'discount' ? -Math.abs(val) : val;
        sharesMinor[mId] = normalized;
        sum += normalized;
      }
      if (sum !== signedAmount) {
        exactMismatch = true;
        validationErrors.push(
          `부대비용 "${extra.label}" 직접 지정 금액 합계가 항목 금액과 일치하지 않습니다.`
        );
      }
    } else if (extra.splitMethod === 'proportional') {
      if (extra.beneficiaryIds.length === 0) {
        validationErrors.push(`부대비용 "${extra.label}"의 부담 대상자를 선택해주세요.`);
      } else {
        const weights: Record<string, number> = {};
        for (const mId of extra.beneficiaryIds) {
          weights[mId] = Math.max(0, baseSharesMinor[mId] ?? 0);
        }
        sharesMinor = allocateProportional(signedAmount, weights, extra.beneficiaryIds).shares;
      }
    } else {
      // equal
      if (extra.beneficiaryIds.length === 0) {
        validationErrors.push(`부대비용 "${extra.label}"의 부담 대상자를 선택해주세요.`);
      } else {
        sharesMinor = allocateEqual(signedAmount, extra.beneficiaryIds);
      }
    }

    return {
      extraId: extra.id,
      label: extra.label,
      type: extra.type,
      amountMinor: signedAmount,
      basisAmountMinor: basisAmount,
      sharesMinor,
      exactMismatch,
    };
  };

  for (const extra of discountExtras) {
    const res = evaluateExtra(extra, baseSubtotalMinor);
    discountTotalMinor += res.amountMinor;
    extrasMap.set(extra.id, res);
  }

  const afterDiscountMinor = baseSubtotalMinor + discountTotalMinor;

  for (const extra of preOrBaseExtras) {
    const basis =
      extra.basis === 'after_discount' ? afterDiscountMinor : baseSubtotalMinor;
    const res = evaluateExtra(extra, basis);
    preTaxFeesTotalMinor += res.amountMinor;
    extrasMap.set(extra.id, res);
  }

  const afterTaxMinor = afterDiscountMinor + preTaxFeesTotalMinor;

  for (const extra of afterTaxExtras) {
    const res = evaluateExtra(extra, afterTaxMinor);
    extrasMap.set(extra.id, res);
  }

  const extrasResults = extras.map((e) => extrasMap.get(e.id)!).filter(Boolean);
  const extrasTotalMinor = orderedExtras.reduce(
    (sum, e) => sum + (extrasMap.get(e.id)?.amountMinor ?? 0),
    0
  );

  const totalOriginalMinor = baseSubtotalMinor + extrasTotalMinor;

  // Combine baseShares + extraShares
  const finalSharesOriginalMinor: Record<string, number> = {};
  for (const id of allMemberIds) {
    let total = baseSharesMinor[id] ?? 0;
    for (const res of extrasResults) {
      total += res.sharesMinor[id] ?? 0;
    }
    if (total !== 0 || beneficiaryIds.includes(id)) {
      finalSharesOriginalMinor[id] = total;
    }
  }

  // Check negative shares
  const negativeMemberIds = Object.entries(finalSharesOriginalMinor)
    .filter(([, amount]) => amount < 0)
    .map(([id]) => id);
  const hasNegativeMemberShare = negativeMemberIds.length > 0;

  // Check duplicate tax risk
  const vatCount = extras.filter((e) => e.type === 'vat').length;
  const hasDuplicateTaxRisk = (taxIncludedInBase && vatCount > 0) || vatCount > 1;

  // Compute total in settlement currency
  const totalSettlementMinor =
    manualSettlementAmountMinor !== undefined
      ? Math.round(manualSettlementAmountMinor)
      : convertMinorToSettlement(
          totalOriginalMinor,
          txCurrency,
          settlementCurrency,
          rateSnapshot,
          customCurrencies
        );

  if (totalOriginalMinor <= 0) {
    validationErrors.push('최종 결제 금액은 0보다 커야 합니다.');
  }
  if (totalSettlementMinor <= 0 && totalOriginalMinor > 0) {
    validationErrors.push('정산 통화 환산 금액이 0보다 커야 합니다.');
  }

  // Convert per-member shares to settlement currency preserving exact sum === totalSettlementMinor
  let finalSharesSettlementMinor: Record<string, number> = {};
  const shareEntries = Object.entries(finalSharesOriginalMinor);

  if (manualSharesSettlementMinor && Object.keys(manualSharesSettlementMinor).length > 0) {
    let manualSettleSum = 0;
    for (const [id] of shareEntries) {
      const val = Math.round(manualSharesSettlementMinor[id] ?? 0);
      finalSharesSettlementMinor[id] = val;
      manualSettleSum += val;
    }
    if (manualSettleSum !== totalSettlementMinor) {
      validationErrors.push(
        `정산 통화 기준 직접 조정 합계(${manualSettleSum})가 총 정산 금액(${totalSettlementMinor})과 일치하지 않습니다.`
      );
    }
  } else if (txCurrency.toUpperCase() === settlementCurrency.toUpperCase() && !rateSnapshot.isManualSettlementAmount) {
    finalSharesSettlementMinor = { ...finalSharesOriginalMinor };
  } else if (shareEntries.length > 0) {
    const allNonNegative = shareEntries.every(([, v]) => v >= 0);
    if (allNonNegative) {
      const memberIdsForSplit = shareEntries.map(([id]) => id);
      const weights: Record<string, number> = {};
      for (const [id, v] of shareEntries) weights[id] = v;
      finalSharesSettlementMinor = allocateProportional(
        totalSettlementMinor,
        weights,
        memberIdsForSplit
      ).shares;
    } else {
      // Mixed positive & negative shares: convert individually then adjust residual to largest magnitude share
      let runningSum = 0;
      let maxAbsId = shareEntries[0][0];
      let maxAbsVal = -1;
      for (const [id, orig] of shareEntries) {
        const conv = convertMinorToSettlement(
          orig,
          txCurrency,
          settlementCurrency,
          rateSnapshot,
          customCurrencies
        );
        finalSharesSettlementMinor[id] = conv;
        runningSum += conv;
        if (Math.abs(orig) > maxAbsVal) {
          maxAbsVal = Math.abs(orig);
          maxAbsId = id;
        }
      }
      const residual = totalSettlementMinor - runningSum;
      if (residual !== 0 && maxAbsId) {
        finalSharesSettlementMinor[maxAbsId] =
          (finalSharesSettlementMinor[maxAbsId] ?? 0) + residual;
      }
    }
  }

  return {
    baseSubtotalMinor,
    baseSharesMinor,
    extrasResults,
    extrasTotalMinor,
    totalOriginalMinor,
    totalSettlementMinor,
    finalSharesOriginalMinor,
    finalSharesSettlementMinor,
    hasNegativeMemberShare,
    negativeMemberIds,
    hasDuplicateTaxRisk,
    validationErrors,
  };
}
