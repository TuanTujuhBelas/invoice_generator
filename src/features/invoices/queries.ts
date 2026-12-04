import { and, asc, desc, eq, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { requirePrintAccess, requireUser } from '@/lib/auth/current-user'
import { ORG_ID } from '@/lib/config'
import { getDb } from '@/lib/db'
import {
  activityLogs,
  CONTACT_TYPES,
  contacts,
  invoiceItems,
  invoices,
  type Contact,
  type Invoice,
} from '@/lib/db/schema'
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

/** What the document shows: issued invoices use the snapshot taken at issue, drafts the live contacts. */
export type InvoicePrintData = {
  id: string
  number: string | null
  draft: InvoiceDraftInput
  parties: InvoiceContact[]
}

/** For the print page only: also callable by the Browser Rendering service token. */
export async function getInvoiceForPrint(id: string): Promise<InvoicePrintData | null> {
  await requirePrintAccess()
  const invoice = await loadInvoice(id)
  return invoice && toPrintData(invoice)
}

export type InvoiceHistoryEntry = { ts: string; event: string; status: string; actor: string }

export type InvoiceDetail = InvoicePrintData & {
  status: Invoice['status']
  pdfStatus: Invoice['pdfStatus']
  issuedAt: string | null
  voidedAt: string | null
  voidReason: string | null
  grandTotal: number
  history: InvoiceHistoryEntry[]
}

const MAX_HISTORY_ROWS = 30

export async function getInvoiceDetail(id: string): Promise<InvoiceDetail | null> {
  await requireUser()
  const db = await getDb()
  const [invoice, history] = await Promise.all([
    loadInvoice(id),
    db
      .select({
        ts: activityLogs.ts,
        event: activityLogs.event,
        status: activityLogs.status,
        actor: activityLogs.actor,
      })
      .from(activityLogs)
      .where(
        and(
          eq(activityLogs.orgId, ORG_ID),
          eq(activityLogs.entityType, 'invoice'),
          eq(activityLogs.entityId, id),
        ),
      )
      .orderBy(desc(activityLogs.ts))
      .limit(MAX_HISTORY_ROWS),
  ])
  if (!invoice) return null
  return {
    ...toPrintData(invoice),
    status: invoice.status,
    pdfStatus: invoice.row.pdfStatus,
    issuedAt: invoice.row.issuedAt,
    voidedAt: invoice.row.voidedAt,
    voidReason: invoice.row.voidReason,
    grandTotal: invoice.row.grandTotal,
    history,
  }
}

const ContactSnapshotSchema = z.object({
  id: z.string(),
  type: z.enum(CONTACT_TYPES),
  name: z.string(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  npwp: z.string().nullable(),
})

function parseSnapshot(json: string | null): InvoiceContact | null {
  if (!json) return null
  const parsed = ContactSnapshotSchema.safeParse(JSON.parse(json))
  return parsed.success ? parsed.data : null
}

type LoadedInvoice = InvoiceEditorData & { number: string | null; row: Invoice }

function toPrintData(invoice: LoadedInvoice): InvoicePrintData {
  const live = (id: string | null) => invoice.contacts.find((contact) => contact.id === id) ?? null
  const sender = parseSnapshot(invoice.row.senderSnapshot) ?? live(invoice.draft.senderId)
  const client = parseSnapshot(invoice.row.clientSnapshot) ?? live(invoice.draft.clientId)
  return {
    id: invoice.id,
    number: invoice.number,
    draft: invoice.draft,
    parties: [sender, client].filter((party): party is InvoiceContact => party !== null),
  }
}

/** No auth check: callers above authorize first. */
async function loadInvoice(id: string): Promise<LoadedInvoice | null> {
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
    row: invoice,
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
