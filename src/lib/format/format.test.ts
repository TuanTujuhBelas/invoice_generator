import { describe, expect, it } from 'vitest'
import { businessToday, formatBusinessDate } from './date'
import {
  formatRupiah,
  formatScaledDecimal,
  parseRupiah,
  parseScaledDecimal,
  PERCENT_DIGITS,
  QTY_DIGITS,
} from './number'

describe('parseRupiah', () => {
  it('reads Indonesian thousands separators and the Rp prefix', () => {
    expect(parseRupiah('1.250.000')).toBe(1_250_000)
    expect(parseRupiah('Rp 1.250.000')).toBe(1_250_000)
    expect(parseRupiah('1250000')).toBe(1_250_000)
  })

  it('treats empty input as zero and rejects decimals or letters', () => {
    expect(parseRupiah('')).toBe(0)
    expect(parseRupiah('12,5')).toBeNull()
    expect(parseRupiah('abc')).toBeNull()
  })
})

describe('parseScaledDecimal', () => {
  it('reads comma decimals as quantity x1000', () => {
    expect(parseScaledDecimal('1,5', QTY_DIGITS)).toBe(1500)
    expect(parseScaledDecimal('2', QTY_DIGITS)).toBe(2000)
    expect(parseScaledDecimal('1.000,25', QTY_DIGITS)).toBe(1_000_250)
  })

  it('reads a dot as thousands only when followed by groups of three digits', () => {
    expect(parseScaledDecimal('1.000', QTY_DIGITS)).toBe(1_000_000)
    expect(parseScaledDecimal('1.5', QTY_DIGITS)).toBe(1500)
  })

  it('reads percentages as basis points', () => {
    expect(parseScaledDecimal('12', PERCENT_DIGITS)).toBe(1200)
    expect(parseScaledDecimal('2,5', PERCENT_DIGITS)).toBe(250)
  })

  it('rejects empty input, too many decimals, and garbage', () => {
    expect(parseScaledDecimal('', QTY_DIGITS)).toBeNull()
    expect(parseScaledDecimal('1,2345', QTY_DIGITS)).toBeNull()
    expect(parseScaledDecimal('1,2,3', QTY_DIGITS)).toBeNull()
    expect(parseScaledDecimal('-1', QTY_DIGITS)).toBeNull()
  })
})

describe('formatting', () => {
  it('formats scaled decimals without trailing zeros', () => {
    expect(formatScaledDecimal(1500, QTY_DIGITS)).toBe('1,5')
    expect(formatScaledDecimal(2000, QTY_DIGITS)).toBe('2')
    expect(formatScaledDecimal(1_000_250, QTY_DIGITS)).toBe('1.000,25')
  })

  it('formats rupiah with grouping and no fraction', () => {
    expect(formatRupiah(1_250_000).replace(/\s/g, ' ')).toBe('Rp 1.250.000')
  })

  it('uses the WITA calendar date and formats it in Indonesian', () => {
    expect(businessToday(new Date('2026-12-04T17:00:00Z'))).toBe('2026-12-05')
    expect(formatBusinessDate('2026-12-05')).toBe('5 Desember 2026')
  })
})
