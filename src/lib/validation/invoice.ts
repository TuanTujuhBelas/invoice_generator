import { z } from 'zod'
import { MAX_INVOICE_ITEMS } from '@/lib/config'
import { DISCOUNT_TYPES } from '@/lib/db/schema'

const MoneySchema = z.number().int().nonnegative()

export const InvoiceItemSchema = z.object({
  description: z.string().trim().min(1).max(500),
  unit: z.string().trim().max(32).nullable().optional(),
  qtyMilli: z.number().int().positive(),
  unitPrice: MoneySchema,
})

export type InvoiceItemInput = z.infer<typeof InvoiceItemSchema>

const InvoiceTotalsShape = {
  discountType: z.enum(DISCOUNT_TYPES),
  discountValue: MoneySchema,
  taxRateBp: z.number().int().min(0).max(10000),
  dppNum: z.number().int().positive(),
  dppDen: z.number().int().positive(),
  shippingAmount: MoneySchema,
  shippingTaxable: z.boolean(),
}

const isPercentDiscountValid = (input: { discountType: string; discountValue: number }) =>
  input.discountType !== 'percent' || input.discountValue <= 10000

const PERCENT_DISCOUNT_ERROR = {
  message: 'Diskon persen maksimal 100%',
  path: ['discountValue'],
}

export const InvoiceTotalsInputSchema = z
  .object(InvoiceTotalsShape)
  .refine(isPercentDiscountValid, PERCENT_DISCOUNT_ERROR)

export type InvoiceTotalsInput = z.infer<typeof InvoiceTotalsInputSchema>

export const InvoiceIssueItemsSchema = z
  .array(InvoiceItemSchema)
  .min(1, 'Invoice must have at least one item before it can be issued')

export type InvoiceIssueItemsInput = z.infer<typeof InvoiceIssueItemsSchema>

const BusinessDateSchema = z.iso.date()

/** A draft may be incomplete: empty descriptions and missing dates are allowed until issue. */
export const InvoiceDraftItemSchema = z.object({
  description: z.string().trim().max(500),
  unit: z.string().trim().max(32).nullable(),
  qtyMilli: z.number().int().positive(),
  unitPrice: MoneySchema,
})

export const InvoiceDraftSchema = z
  .object({
    ...InvoiceTotalsShape,
    clientId: z.uuid().nullable(),
    senderId: z.uuid().nullable(),
    issueDate: BusinessDateSchema.nullable(),
    dueDate: BusinessDateSchema.nullable(),
    notes: z.string().trim().max(2000).nullable(),
    items: z.array(InvoiceDraftItemSchema).max(MAX_INVOICE_ITEMS),
  })
  .refine(isPercentDiscountValid, PERCENT_DISCOUNT_ERROR)

export type InvoiceDraftItemInput = z.infer<typeof InvoiceDraftItemSchema>
export type InvoiceDraftInput = z.infer<typeof InvoiceDraftSchema>
