// Parsing and formatting for Indonesian number input.
// Money is integer rupiah, quantity is x1000, rates are basis points (x100).

const RUPIAH_FORMAT = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
})

const GROUPED_FORMAT = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

export function formatRupiah(amount: number): string {
  return RUPIAH_FORMAT.format(amount)
}

/** `1250000` -> `1.250.000` (no currency symbol), for money inputs. */
export function formatGrouped(amount: number): string {
  return GROUPED_FORMAT.format(amount)
}

/** Accepts `1.250.000`, `1250000`, `Rp 1.250.000`. Empty means 0. Returns null when invalid. */
export function parseRupiah(text: string): number | null {
  const cleaned = text.replace(/rp/i, '').replace(/[.\s]/g, '')
  if (cleaned === '') return 0
  if (!/^\d+$/.test(cleaned)) return null
  const value = Number(cleaned)
  return Number.isSafeInteger(value) ? value : null
}

/**
 * Parses a decimal typed the Indonesian way into an integer scaled by 10^digits.
 * Comma is the decimal separator. A dot is a thousands separator when every group after it
 * has exactly three digits (`1.000`), otherwise it is read as a decimal point (`1.5`).
 */
export function parseScaledDecimal(text: string, digits: number): number | null {
  let normalized = text.trim().replace(/\s/g, '')
  if (normalized === '') return null
  if (normalized.includes(',')) {
    normalized = normalized.replace(/\./g, '').replace(',', '.')
  } else if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '')
  }
  const match = /^(\d+)(?:\.(\d+))?$/.exec(normalized)
  if (!match) return null
  const [, whole, fraction = ''] = match
  if (fraction.length > digits) return null
  const value = Number(whole + fraction.padEnd(digits, '0'))
  return Number.isSafeInteger(value) ? value : null
}

/** Formats an integer scaled by 10^digits, trimming trailing zeros: `1500, 3` -> `1,5`. */
export function formatScaledDecimal(value: number, digits: number): string {
  const scale = 10 ** digits
  const whole = Math.floor(value / scale)
  const fraction = String(value % scale).padStart(digits, '0').replace(/0+$/, '')
  return fraction ? `${formatGrouped(whole)},${fraction}` : formatGrouped(whole)
}

export const QTY_DIGITS = 3
export const PERCENT_DIGITS = 2
