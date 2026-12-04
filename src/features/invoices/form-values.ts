// Pure mapping between the editor's string form state and the integer draft input.
// Safe for client bundles: no Zod, no Drizzle, type-only imports from server modules.
import type { DiscountType } from '@/lib/calc/invoice'
import {
  formatGrouped,
  formatScaledDecimal,
  parseRupiah,
  parseScaledDecimal,
  PERCENT_DIGITS,
  QTY_DIGITS,
} from '@/lib/format/number'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'

export const DPP_PRESETS = {
  '11/12': { num: 11, den: 12, label: 'DPP nilai lain 11/12' },
  '12/12': { num: 12, den: 12, label: 'DPP penuh 12/12 (barang mewah)' },
} as const

export type DppPreset = keyof typeof DPP_PRESETS

export type InvoiceItemFormValues = {
  description: string
  unit: string
  qty: string
  unitPrice: string
}

export type InvoiceFormValues = {
  clientId: string
  senderId: string
  issueDate: string
  dueDate: string
  discountType: DiscountType
  discountValue: string
  taxRate: string
  dppPreset: DppPreset
  shippingAmount: string
  shippingTaxable: boolean
  notes: string
  items: InvoiceItemFormValues[]
}

export type InvoiceFormErrors = Partial<Record<string, string>>

/** `input` is always usable for the preview (invalid numbers read as 0); save only when `errors` is empty. */
export type DraftMappingResult = { input: InvoiceDraftInput; errors: InvoiceFormErrors }

export const EMPTY_ITEM: InvoiceItemFormValues = {
  description: '',
  unit: '',
  qty: '1',
  unitPrice: '',
}

const emptyToNull = (value: string): string | null => (value.trim() === '' ? null : value.trim())

function dppPresetOf(num: number, den: number): DppPreset {
  return num === 12 && den === 12 ? '12/12' : '11/12'
}

export function toDraftInput(values: InvoiceFormValues): DraftMappingResult {
  const errors: InvoiceFormErrors = {}

  const items = values.items.map((item, index) => {
    const qtyMilli = parseScaledDecimal(item.qty, QTY_DIGITS)
    if (qtyMilli === null || qtyMilli <= 0) errors[`items.${index}.qty`] = 'Qty harus lebih dari 0'
    const unitPrice = parseRupiah(item.unitPrice)
    if (unitPrice === null) errors[`items.${index}.unitPrice`] = 'Harga tidak valid'
    return {
      description: item.description.trim(),
      unit: emptyToNull(item.unit),
      qtyMilli: qtyMilli ?? 0,
      unitPrice: unitPrice ?? 0,
    }
  })

  let discountValue: number | null = 0
  if (values.discountType === 'percent') {
    discountValue = parseScaledDecimal(values.discountValue || '0', PERCENT_DIGITS)
    if (discountValue === null || discountValue > 10000) {
      errors.discountValue = 'Diskon persen 0 sampai 100'
    }
  } else if (values.discountType === 'fixed') {
    discountValue = parseRupiah(values.discountValue)
    if (discountValue === null) errors.discountValue = 'Nominal diskon tidak valid'
  }

  const taxRateBp = parseScaledDecimal(values.taxRate || '0', PERCENT_DIGITS)
  if (taxRateBp === null || taxRateBp > 10000) errors.taxRate = 'Tarif PPN 0 sampai 100'

  const shippingAmount = parseRupiah(values.shippingAmount)
  if (shippingAmount === null) errors.shippingAmount = 'Ongkir tidak valid'

  const dpp = DPP_PRESETS[values.dppPreset]
  return {
    errors,
    input: {
      clientId: emptyToNull(values.clientId),
      senderId: emptyToNull(values.senderId),
      issueDate: emptyToNull(values.issueDate),
      dueDate: emptyToNull(values.dueDate),
      notes: emptyToNull(values.notes),
      discountType: values.discountType,
      discountValue: discountValue ?? 0,
      taxRateBp: taxRateBp ?? 0,
      dppNum: dpp.num,
      dppDen: dpp.den,
      shippingAmount: shippingAmount ?? 0,
      shippingTaxable: values.shippingTaxable,
      items,
    },
  }
}

export function toFormValues(draft: InvoiceDraftInput): InvoiceFormValues {
  return {
    clientId: draft.clientId ?? '',
    senderId: draft.senderId ?? '',
    issueDate: draft.issueDate ?? '',
    dueDate: draft.dueDate ?? '',
    notes: draft.notes ?? '',
    discountType: draft.discountType,
    discountValue:
      draft.discountType === 'percent'
        ? formatScaledDecimal(draft.discountValue, PERCENT_DIGITS)
        : draft.discountType === 'fixed'
          ? formatGrouped(draft.discountValue)
          : '',
    taxRate: formatScaledDecimal(draft.taxRateBp, PERCENT_DIGITS),
    dppPreset: dppPresetOf(draft.dppNum, draft.dppDen),
    shippingAmount: draft.shippingAmount ? formatGrouped(draft.shippingAmount) : '',
    shippingTaxable: draft.shippingTaxable,
    items: draft.items.map((item) => ({
      description: item.description,
      unit: item.unit ?? '',
      qty: formatScaledDecimal(item.qtyMilli, QTY_DIGITS),
      unitPrice: item.unitPrice ? formatGrouped(item.unitPrice) : '',
    })),
  }
}
