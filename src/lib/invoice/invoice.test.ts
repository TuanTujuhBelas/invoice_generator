import { describe, expect, it } from 'vitest'
import { formatInvoiceNumber, invoiceNumberPrefix } from './number'
import { assertTransition, canTransition, VOIDABLE_STATUSES } from './state'

describe('invoice number', () => {
  it('uses the template code, MMYY of the issue date, and a 4-digit sequence', () => {
    const prefix = invoiceNumberPrefix('TMP', '2026-12-05')
    expect(prefix).toBe('TMP/INV/1226/')
    expect(formatInvoiceNumber(prefix, 1)).toBe('TMP/INV/1226/0001')
    expect(formatInvoiceNumber(invoiceNumberPrefix('BHK', '2027-01-31'), 42)).toBe('BHK/INV/0127/0042')
  })

  it('grows past four digits instead of wrapping', () => {
    expect(formatInvoiceNumber('TMP/INV/1226/', 12345)).toBe('TMP/INV/1226/12345')
  })
})

describe('invoice state machine', () => {
  it('allows only the transitions in blueprint 7.1', () => {
    expect(canTransition('draft', 'issued')).toBe(true)
    expect(canTransition('issued', 'void')).toBe(true)
    expect(canTransition('sent', 'paid')).toBe(true)
    expect(canTransition('draft', 'paid')).toBe(false)
    expect(canTransition('paid', 'void')).toBe(false)
    expect(canTransition('void', 'issued')).toBe(false)
  })

  it('throws a readable error for an invalid transition', () => {
    expect(() => assertTransition('void', 'issued')).toThrow('Status void tidak bisa diubah ke issued.')
  })

  it('lists the statuses a void may start from', () => {
    expect(VOIDABLE_STATUSES).toEqual(['issued', 'sent', 'partially_paid'])
  })
})
