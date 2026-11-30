import type { CurrencyMeta, CustomCurrency, ExchangeRateSnapshot } from '../types';

export const BUILTIN_CURRENCIES: CurrencyMeta[] = [
  { code: 'KRW', name: '대한민국 원', symbol: '₩', decimals: 0, defaultBaseUnit: 1 },
  { code: 'USD', name: '미국 달러', symbol: '$', decimals: 2, defaultBaseUnit: 1 },
  { code: 'JPY', name: '일본 엔', symbol: '¥', decimals: 0, defaultBaseUnit: 100 },
  { code: 'EUR', name: '유로', symbol: '€', decimals: 2, defaultBaseUnit: 1 },
  { code: 'CNY', name: '중국 위안', symbol: 'CN¥', decimals: 2, defaultBaseUnit: 1 },
  { code: 'TWD', name: '대만 달러', symbol: 'NT$', decimals: 2, defaultBaseUnit: 1 },
  { code: 'THB', name: '태국 바트', symbol: '฿', decimals: 2, defaultBaseUnit: 1 },
  { code: 'VND', name: '베트남 동', symbol: '₫', decimals: 0, defaultBaseUnit: 1000 },
  { code: 'GBP', name: '영국 파운드', symbol: '£', decimals: 2, defaultBaseUnit: 1 },
  { code: 'SGD', name: '싱가포르 달러', symbol: 'S$', decimals: 2, defaultBaseUnit: 1 },
  { code: 'HKD', name: '홍콩 달러', symbol: 'HK$', decimals: 2, defaultBaseUnit: 1 },
  { code: 'AUD', name: '호주 달러', symbol: 'A$', decimals: 2, defaultBaseUnit: 1 },
];

export function getAllCurrencies(customCurrencies: CustomCurrency[] = []): CurrencyMeta[] {
  const map = new Map<string, CurrencyMeta>();
  for (const c of BUILTIN_CURRENCIES) {
    map.set(c.code, c);
  }
  for (const c of customCurrencies) {
    map.set(c.code.toUpperCase(), { ...c, code: c.code.toUpperCase() });
  }
  return Array.from(map.values());
}

export function getCurrencyMeta(
  code: string,
  customCurrencies: CustomCurrency[] = []
): CurrencyMeta {
  const upper = code.toUpperCase();
  const custom = customCurrencies.find((c) => c.code.toUpperCase() === upper);
  if (custom) return custom;
  const builtin = BUILTIN_CURRENCIES.find((c) => c.code === upper);
  if (builtin) return builtin;
  return { code: upper, name: upper, symbol: `${upper} `, decimals: 2, defaultBaseUnit: 1 };
}

/**
 * Parses a decimal string or number into exact integer minor units without floating-point drift.
 */
export function parseToMinorUnits(input: string | number, decimals: 0 | 2): number {
  const raw = typeof input === 'number' ? String(input) : input.replace(/,/g, '').trim();
  if (!raw || raw === '-' || raw === '.') return 0;
  const isNeg = raw.startsWith('-');
  const unsigned = isNeg ? raw.slice(1) : raw;
  const parts = unsigned.split('.');
  const intPart = parts[0].replace(/\D/g, '') || '0';
  const fracRaw = (parts[1] || '').replace(/\D/g, '');

  if (decimals === 0) {
    let val = parseInt(intPart, 10);
    if (fracRaw.length > 0 && parseInt(fracRaw[0], 10) >= 5) {
      val += 1;
    }
    return isNeg ? -val : val;
  }

  const padded = (fracRaw + '000').slice(0, 3);
  let cents = parseInt(intPart, 10) * 100 + parseInt(padded.slice(0, 2), 10);
  if (parseInt(padded[2], 10) >= 5) {
    cents += 1;
  }
  return isNeg ? -cents : cents;
}

export function formatMinorInput(minor: number, decimals: 0 | 2): string {
  if (decimals === 0) return String(Math.round(minor));
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.round(minor));
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function formatMoney(
  minor: number,
  currencyCode: string,
  customCurrencies: CustomCurrency[] = [],
  options?: { showSign?: boolean; compactCode?: boolean }
): string {
  const meta = getCurrencyMeta(currencyCode, customCurrencies);
  const rounded = Math.round(minor);
  const isNeg = rounded < 0;
  const abs = Math.abs(rounded);

  let formattedNum: string;
  if (meta.decimals === 0) {
    formattedNum = abs.toLocaleString('ko-KR');
  } else {
    const whole = Math.floor(abs / 100);
    const frac = String(abs % 100).padStart(2, '0');
    formattedNum = `${whole.toLocaleString('ko-KR')}.${frac}`;
  }

  const sign = isNeg ? '-' : options?.showSign && rounded > 0 ? '+' : '';
  if (options?.compactCode) {
    return `${sign}${formattedNum} ${meta.code}`;
  }
  return `${sign}${meta.symbol}${formattedNum}`;
}

/**
 * Exact BigInt conversion from foreign minor units to settlement minor units.
 * Formula: settlementMajor = foreignMajor * rateInSettlement / baseUnit
 * Rounds half-up to nearest minor unit of the settlement currency.
 */
export function convertMinorToSettlement(
  foreignMinor: number,
  foreignCurrency: string,
  settlementCurrency: string,
  rateSnapshot: ExchangeRateSnapshot,
  customCurrencies: CustomCurrency[] = []
): number {
  if (foreignCurrency.toUpperCase() === settlementCurrency.toUpperCase()) {
    return Math.round(foreignMinor);
  }
  const foreignMeta = getCurrencyMeta(foreignCurrency, customCurrencies);
  const settleMeta = getCurrencyMeta(settlementCurrency, customCurrencies);

  // Scale decimal rate up to 6 decimal places safely via string parsing
  const rateStr = rateSnapshot.rateInSettlement.toFixed(6);
  const [rInt, rFrac = ''] = rateStr.split('.');
  const rateScaled = BigInt(rInt + (rFrac + '000000').slice(0, 6));
  const RATE_SCALE = 1_000_000n;

  const isNeg = foreignMinor < 0;
  const absForeign = BigInt(Math.abs(Math.round(foreignMinor)));
  const settlePow = 10n ** BigInt(settleMeta.decimals);
  const foreignPow = 10n ** BigInt(foreignMeta.decimals);
  const baseUnit = BigInt(rateSnapshot.baseUnit);

  const numerator = absForeign * rateScaled * settlePow;
  const denominator = baseUnit * RATE_SCALE * foreignPow;

  if (denominator === 0n) return 0;

  // Half-up division
  const quotient = (numerator + denominator / 2n) / denominator;
  const result = Number(quotient);
  return isNeg ? -result : result;
}

export function formatRateDescription(
  foreignCurrency: string,
  settlementCurrency: string,
  rateSnapshot: ExchangeRateSnapshot,
  customCurrencies: CustomCurrency[] = []
): string {
  const settleMeta = getCurrencyMeta(settlementCurrency, customCurrencies);
  const rateFormatted = rateSnapshot.rateInSettlement.toLocaleString('ko-KR', {
    maximumFractionDigits: 4,
  });
  const baseText = `${rateSnapshot.baseUnit.toLocaleString('ko-KR')} ${foreignCurrency.toUpperCase()} = ${rateFormatted} ${settleMeta.code}`;
  return rateSnapshot.isManualSettlementAmount ? `${baseText} (직접 입력 금액)` : baseText;
}
