import { describe, expect, it } from 'vitest'
import { InvoiceDraftSchema, type InvoiceDraftInput } from '@/lib/validation/invoice'
import { EMPTY_ITEM, toDraftInput, toFormValues, type InvoiceFormValues } from './form-values'

const baseValues: InvoiceFormValues = {
  clientId: '',
  senderId: '',
  issueDate: '2026-12-05',
  dueDate: '',
  discountType: 'none',
  discountValue: '',
  taxRate: '12',
  dppPreset: '11/12',
  shippingAmount: '',
  shippingTaxable: false,
  notes: '',
  items: [{ ...EMPTY_ITEM, description: 'Jasa desain', qty: '1,5', unitPrice: '1.250.000' }],
}

describe('toDraftInput', () => {
  it('converts typed strings to integer draft input that passes the server schema', () => {
    const result = toDraftInput(baseValues)
    expect(result.errors).toEqual({})
    expect(result.input.items[0]).toEqual({
      description: 'Jasa desain',
      unit: null,
      qtyMilli: 1500,
      unitPrice: 1_250_000,
    })
    expect(result.input.taxRateBp).toBe(1200)
    expect(result.input.dppNum).toBe(11)
    expect(result.input.clientId).toBeNull()
    expect(InvoiceDraftSchema.safeParse(result.input).success).toBe(true)
  })

  it('reports field errors instead of saving invalid numbers', () => {
    const result = toDraftInput({
      ...baseValues,
      discountType: 'percent',
      discountValue: '150',
      items: [{ ...EMPTY_ITEM, qty: '0', unitPrice: 'abc' }],
    })
    expect(result.errors).toEqual({
      'items.0.qty': 'Qty harus lebih dari 0',
      'items.0.unitPrice': 'Harga tidak valid',
      discountValue: 'Diskon persen 0 sampai 100',
    })
    expect(result.input.items[0]).toMatchObject({ qtyMilli: 0, unitPrice: 0 })
  })
})

describe('toFormValues', () => {
  it('round-trips a saved draft back to the same input', () => {
    const draft: InvoiceDraftInput = {
      clientId: '01a1cbca-9956-7636-a194-ce8248b23f7e',
      senderId: null,
      issueDate: '2026-12-05',
      dueDate: '2026-12-19',
      notes: 'Terima kasih',
      discountType: 'fixed',
      discountValue: 50_000,
      taxRateBp: 1200,
      dppNum: 12,
      dppDen: 12,
      shippingAmount: 25_000,
      shippingTaxable: true,
      items: [{ description: 'Kaos', unit: 'pcs', qtyMilli: 2500, unitPrice: 75_000 }],
    }
    const result = toDraftInput(toFormValues(draft))
    expect(result).toEqual({ errors: {}, input: draft })
  })
})
