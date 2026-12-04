import type { InvoiceCalcResult } from '@/lib/calc/invoice'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'
import type { InvoiceDocumentData } from './components/invoice-document'
import type { InvoiceContact } from './queries'

/** Single mapping used by the editor preview and the print page, so both render the same data. */
export function toDocumentData(
  input: InvoiceDraftInput,
  totals: InvoiceCalcResult,
  contacts: readonly InvoiceContact[],
  number: string | null,
): InvoiceDocumentData {
  return {
    number,
    issueDate: input.issueDate,
    dueDate: input.dueDate,
    sender: contacts.find((contact) => contact.id === input.senderId) ?? null,
    client: contacts.find((contact) => contact.id === input.clientId) ?? null,
    items: input.items,
    totals,
    discountType: input.discountType,
    discountValue: input.discountValue,
    taxRateBp: input.taxRateBp,
    dppNum: input.dppNum,
    dppDen: input.dppDen,
    shippingAmount: input.shippingAmount,
    notes: input.notes,
  }
}
