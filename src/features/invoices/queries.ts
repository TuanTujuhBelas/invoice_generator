import { and, asc, desc, eq, or, sql } from 'drizzle-orm'
import { requirePrintAccess, requireUser } from '@/lib/auth/current-user'
import { ORG_ID } from '@/lib/config'
import { getDb } from '@/lib/db'
import { contacts, invoiceItems, invoices, type Contact, type Invoice } from '@/lib/db/schema'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'

const MAX_LIST_ROWS = 200

export type InvoiceListItem = Pick<
  Invoice,
  'id' | 'number' | 'status' | 'issueDate' | 'dueDate' | 'grandTotal' | 'updatedAt'
> & { clientName: string | null }

export type InvoiceContact = Pick<
  Contact,
  'id' | 'type' | 'name' | 'email' | 'phone' | 'address' | 'npwp'
>

export type InvoiceEditorData = {
  id: string
  status: Invoice['status']
  version: number
  draft: InvoiceDraftInput
  contacts: InvoiceContact[]
}

export async function listInvoices(): Promise<InvoiceListItem[]> {
  await requireUser()
  const db = await getDb()
  return db
    .select({
      id: invoices.id,
      number: invoices.number,
      status: invoices.status,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      grandTotal: invoices.grandTotal,
      updatedAt: invoices.updatedAt,
      clientName: contacts.name,
    })
    .from(invoices)
    .leftJoin(contacts, eq(contacts.id, invoices.clientId))
    .where(eq(invoices.orgId, ORG_ID))
    .orderBy(desc(invoices.updatedAt))
    .limit(MAX_LIST_ROWS)
}

export async function getInvoiceEditor(id: string): Promise<InvoiceEditorData | null> {
  await requireUser()
  return loadInvoice(id)
}

export type InvoicePrintData = {
  id: string
  number: string | null
  draft: InvoiceDraftInput
  contacts: InvoiceContact[]
}

/** For the print page only: also callable by the Browser Rendering service token. */
export async function getInvoiceForPrint(id: string): Promise<InvoicePrintData | null> {
  await requirePrintAccess()
  const invoice = await loadInvoice(id)
  return invoice && { id: invoice.id, number: invoice.number, draft: invoice.draft, contacts: invoice.contacts }
}

/** No auth check: callers above authorize first. */
async function loadInvoice(id: string): Promise<(InvoiceEditorData & { number: string | null }) | null> {
  const db = await getDb()

  // Archived contacts stay selectable when the draft already references them.
  const referencedByDraft = sql`${contacts.id} IN (SELECT client_id FROM invoices WHERE id = ${id} UNION SELECT sender_id FROM invoices WHERE id = ${id})`

  const [[invoice], items, contactRows] = await Promise.all([
    db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.orgId, ORG_ID)))
      .limit(1),
    db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, id))
      .orderBy(asc(invoiceItems.sortOrder)),
    db
      .select({
        id: contacts.id,
        type: contacts.type,
        name: contacts.name,
        email: contacts.email,
        phone: contacts.phone,
        address: contacts.address,
        npwp: contacts.npwp,
      })
      .from(contacts)
      .where(
        and(eq(contacts.orgId, ORG_ID), or(eq(contacts.isArchived, false), referencedByDraft)),
      )
      .orderBy(asc(contacts.name)),
  ])
  if (!invoice) return null

  return {
    id: invoice.id,
    number: invoice.number,
    status: invoice.status,
    version: invoice.version,
    contacts: contactRows,
    draft: {
      clientId: invoice.clientId,
      senderId: invoice.senderId,
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      notes: invoice.notes,
      discountType: invoice.discountType,
      discountValue: invoice.discountValue,
      taxRateBp: invoice.taxRateBp,
      dppNum: invoice.dppNum,
      dppDen: invoice.dppDen,
      shippingAmount: invoice.shippingAmount,
      shippingTaxable: invoice.shippingTaxable,
      items: items.map((item) => ({
        description: item.description,
        unit: item.unit,
        qtyMilli: item.qtyMilli,
        unitPrice: item.unitPrice,
      })),
    },
  }
}
