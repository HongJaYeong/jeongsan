export type ExpenseCategory =
  | '식사'
  | '카페'
  | '숙소'
  | '교통'
  | '관광'
  | '쇼핑'
  | '주류'
  | '기타';

export type ExtraType =
  | 'vat'
  | 'tip'
  | 'service_charge'
  | 'shipping'
  | 'card_fee'
  | 'other'
  | 'discount';

export type ExtraBasis = 'base_subtotal' | 'after_discount' | 'after_tax';

export type ExtraSplitMethod = 'equal' | 'proportional' | 'exact' | 'single';

export interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
  decimals: 0 | 2;
  defaultBaseUnit: 1 | 100 | 1000;
}

export interface CustomCurrency extends CurrencyMeta {}

export interface ExchangeRateConfig {
  currencyCode: string;
  baseUnit: 1 | 100 | 1000;
  rateInSettlement: number;
  updatedAt: string;
}

export interface ExchangeRateSnapshot {
  baseUnit: 1 | 100 | 1000;
  rateInSettlement: number;
  isManualSettlementAmount: boolean;
}

export interface Member {
  id: string;
  name: string;
  color: string;
  emoji?: string;
  active: boolean;
}

export interface SharedLineItem {
  id: string;
  name: string;
  amountMinor: number;
  beneficiaryIds: string[];
}

export interface ExpenseExtra {
  id: string;
  type: ExtraType;
  label: string;
  inputMode: 'fixed' | 'percent';
  fixedAmountMinor?: number;
  percent?: number;
  basis: ExtraBasis;
  splitMethod: ExtraSplitMethod;
  beneficiaryIds: string[];
  singleMemberId?: string;
  exactSharesMinor?: Record<string, number>;
}

export interface ExpenseTransaction {
  id: string;
  type: 'expense';
  title: string;
  dateTime: string;
  category: ExpenseCategory;
  payerType: 'member' | 'fund';
  payerId: string;
  currency: string;
  baseSubtotalOriginalMinor?: number;
  originalAmountMinor: number;
  rateSnapshot: ExchangeRateSnapshot;
  settlementAmountMinor: number;
  splitMode: 'equal' | 'individual' | 'manual';
  beneficiaryIds: string[];
  individualAmountsMinor?: Record<string, number>;
  individualItemNotes?: Record<string, string>;
  sharedItems?: SharedLineItem[];
  extras?: ExpenseExtra[];
  taxIncludedNotice?: boolean;
  manualSharesOriginalMinor?: Record<string, number>;
  manualSharesSettlementMinor?: Record<string, number>;
  finalSharesOriginalMinor: Record<string, number>;
  finalSharesSettlementMinor: Record<string, number>;
  memo?: string;
  createdAt: string;
}

export interface LoanTransaction {
  id: string;
  type: 'loan';
  lenderId: string;
  borrowerId: string;
  currency: string;
  amountMinor: number;
  rateSnapshot: ExchangeRateSnapshot;
  settlementAmountMinor: number;
  dateTime: string;
  memo?: string;
  createdAt: string;
}

export interface RepaymentTransaction {
  id: string;
  type: 'repayment';
  fromMemberId: string;
  toMemberId: string;
  currency: string;
  amountMinor: number;
  rateSnapshot: ExchangeRateSnapshot;
  settlementAmountMinor: number;
  dateTime: string;
  memo?: string;
  isFromSettlementCheck?: boolean;
  createdAt: string;
}

export interface FundDepositTransaction {
  id: string;
  type: 'fund_deposit';
  walletId: string;
  memberId: string;
  currency: string;
  amountMinor: number;
  rateSnapshot: ExchangeRateSnapshot;
  settlementAmountMinor: number;
  dateTime: string;
  memo?: string;
  createdAt: string;
}

export interface FundReturnTransaction {
  id: string;
  type: 'fund_return';
  walletId: string;
  memberId: string;
  currency: string;
  amountMinor: number;
  rateSnapshot: ExchangeRateSnapshot;
  settlementAmountMinor: number;
  dateTime: string;
  memo?: string;
  createdAt: string;
}

export type Transaction =
  | ExpenseTransaction
  | LoanTransaction
  | RepaymentTransaction
  | FundDepositTransaction
  | FundReturnTransaction;

export interface FundWallet {
  id: string;
  name: string;
  custodianId: string;
  currency: string;
  fixedRate?: ExchangeRateSnapshot;
  remainingHandling: 'record_return' | 'custodian_keeps';
  createdAt: string;
}

export interface Trip {
  id: string;
  name: string;
  startDate?: string;
  endDate?: string;
  baseCurrency: string;
  members: Member[];
  customCurrencies: CustomCurrency[];
  exchangeRates: Record<string, ExchangeRateConfig>;
  wallets: FundWallet[];
  transactions: Transaction[];
  isSample?: boolean;
  lastUsedPayer?: { payerType: 'member' | 'fund'; payerId: string };
  lastUsedCurrency?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppState {
  version: number;
  activeTripId: string | null;
  trips: Trip[];
}
