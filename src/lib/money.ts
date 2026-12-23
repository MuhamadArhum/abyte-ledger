/**
 * Centralized money utilities.
 *
 * All monetary values are stored and calculated as integer minor units (paisa)
 * using BigInt. No floating-point arithmetic is ever used for financial values.
 * Values are only converted to major-unit numbers for display, charts, PDF and
 * Excel output.
 */

/** 9,999,999,999,999.99 (≈ 10 trillion) — fits comfortably within JS safe integers in minor units and Excel numbers. */
export const MAX_AMOUNT_MINOR = 999_999_999_999_999n;
export const MAX_AMOUNT_DISPLAY = '9,999,999,999,999.99';

export type ParseResult = { ok: true; value: bigint } | { ok: false; error: string };

export type ParseAmountOptions = {
  /** Allow a zero amount (used for opening balances). Defaults to false. */
  allowZero?: boolean;
};

/**
 * Parse a user-entered decimal currency string into integer minor units.
 * Accepts optional thousands separators (commas) and up to two decimal places.
 * Rejects negative numbers, scientific notation, more than two decimals and
 * values beyond the supported limit. Never rounds silently.
 */
export function parseAmountToMinor(input: unknown, options: ParseAmountOptions = {}): ParseResult {
  const { allowZero = false } = options;
  if (input === null || input === undefined) {
    return { ok: false, error: 'Amount is required.' };
  }
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return { ok: false, error: 'Enter a valid amount.' };
    input = String(input);
  }
  if (typeof input !== 'string') return { ok: false, error: 'Enter a valid amount.' };

  let raw = input.trim().replace(/,/g, '').replace(/\s+/g, '');
  if (raw === '') return { ok: false, error: 'Amount is required.' };
  if (raw.startsWith('-')) return { ok: false, error: 'Amount cannot be negative.' };
  if (raw.startsWith('+')) raw = raw.slice(1);
  if (raw === '') return { ok: false, error: 'Enter a valid amount.' };

  // Digits, optional decimal part with at most 2 digits.
  const match = /^(\d+)(?:\.(\d*))?$/.exec(raw);
  if (!match) return { ok: false, error: 'Enter a valid amount (numbers only).' };
  const wholePart = match[1];
  const fraction = match[2];
  if (fraction !== undefined && fraction.length > 2) {
    return { ok: false, error: 'Amount cannot have more than 2 decimal places.' };
  }
  if (wholePart.length > 13) {
    return { ok: false, error: `Amount is too large. Maximum is ${MAX_AMOUNT_DISPLAY}.` };
  }
  const minor = BigInt(wholePart) * 100n + BigInt((fraction ?? '').padEnd(2, '0'));
  if (minor > MAX_AMOUNT_MINOR) {
    return { ok: false, error: `Amount is too large. Maximum is ${MAX_AMOUNT_DISPLAY}.` };
  }
  if (!allowZero && minor <= 0n) {
    return { ok: false, error: 'Amount must be greater than zero.' };
  }
  return { ok: true, value: minor };
}

/** Parse a stored minor-unit value (integer string or bigint) safely. */
export function parseMinorString(value: string | bigint): bigint {
  if (typeof value === 'bigint') return value;
  if (!/^-?\d+$/.test(value)) throw new Error('Invalid minor-unit amount');
  return BigInt(value);
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Plain decimal string without grouping, e.g. -150050n → "-1500.50". */
export function minorToDecimalString(minor: bigint): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${fraction}`;
}

/** Grouped amount without currency symbol, e.g. 150050n → "1,500.50". */
export function formatMinor(minor: bigint, options: { showDecimals?: boolean } = {}): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const whole = groupThousands((abs / 100n).toString());
  const fraction = abs % 100n;
  const sign = negative ? '-' : '';
  if (options.showDecimals === false && fraction === 0n) return `${sign}${whole}`;
  return `${sign}${whole}.${fraction.toString().padStart(2, '0')}`;
}

/** Signed grouped amount with absolute value only, e.g. "1,500.50". */
export function formatMinorAbsolute(minor: bigint): string {
  const abs = minor < 0n ? -minor : minor;
  return formatMinor(abs);
}

/** Format minor units with currency symbol: "Rs. 1,500.50" / "-Rs. 1,500.50". */
export function formatMoney(minor: bigint, symbol = 'Rs.'): string {
  const negative = minor < 0n;
  const body = `${symbol ? `${symbol} ` : ''}${formatMinorAbsolute(minor)}`;
  return negative ? `-${body}` : body;
}

/**
 * Convert minor units to a major-unit JS number for charts and numeric Excel
 * cells. Only use for values within the safe integer limit.
 */
export function minorToNumber(minor: bigint): number {
  const abs = minor < 0n ? -minor : minor;
  if (abs > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Amount exceeds safe numeric representation');
  }
  return Number(minor) / 100;
}

export function isSafeExcelNumber(minor: bigint): boolean {
  const abs = minor < 0n ? -minor : minor;
  // Excel preserves only 15 significant decimal digits.
  return abs <= MAX_AMOUNT_MINOR;
}

/** Input display helper: convert stored minor units to an editable decimal string. */
export function minorToInput(minor: bigint): string {
  if (minor === 0n) return '';
  return minorToDecimalString(minor);
}
