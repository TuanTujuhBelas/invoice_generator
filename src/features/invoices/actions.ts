'use server'

import { and, eq, inArray, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { calculateInvoice } from '@/lib/calc/invoice'
import { DEFAULT_DPP_DEN, DEFAULT_DPP_NUM, DEFAULT_TAX_RATE_BP } from '@/lib/config'
import { contacts, invoiceItems, invoices } from '@/lib/db/schema'
import { AppError } from '@/lib/errors'
import { businessToday } from '@/lib/format/date'
import { uuidv7 } from '@/lib/id'
import { logActivity, traced } from '@/lib/logger/activity'
import { createServerContext, type RequestContext } from '@/lib/logger/context'
import { InvoiceDraftSchema, type InvoiceDraftInput } from '@/lib/validation/invoice'

export type SaveDraftResult =
  | { status: 'saved'; version: number }
  | { status: 'conflict' }
  | { status: 'invalid' }
  | { status: 'error' }

const InvoiceIdSchema = z.uuid()
const VersionSchema = z.number().int().positive()

export async function createDraft(): Promise<void> {
  const ctx = await createServerContext()
  const id = uuidv7()

  await traced(ctx, 'invoice.draft_created', { entityType: 'invoice', entityId: id }, async () => {
    // Preselect the sender when the address book has exactly one.
    const senders = await ctx.db
      .select({ id: contacts.id })
      .from(contacts)
      .where(
        and(
          eq(contacts.orgId, ctx.orgId),
          eq(contacts.type, 'sender'),
          eq(contacts.isArchived, false),
        ),
      )
      .limit(2)
    const now = new Date().toISOString()

    await ctx.db.batch([
      ctx.db.insert(invoices).values({
        id,
        orgId: ctx.orgId,
        status: 'draft',
        issueDate: businessToday(),
        senderId: senders.length === 1 ? senders[0].id : null,
        taxRateBp: DEFAULT_TAX_RATE_BP,
        dppNum: DEFAULT_DPP_NUM,
        dppDen: DEFAULT_DPP_DEN,
        createdAt: now,
        updatedAt: now,
      }),
      ctx.db.insert(invoiceItems).values({
        id: uuidv7(),
        invoiceId: id,
        sortOrder: 0,
        description: '',
        qtyMilli: 1000,
        unitPrice: 0,
        lineTotal: 0,
      }),
    ])
  })

  revalidatePath('/invoices')
  redirect(`/invoices/${id}/edit`)
}

async function assertContactsBelongToOrg(ctx: RequestContext, input: InvoiceDraftInput) {
  const expected = [
    { id: input.clientId, type: 'client' },
    { id: input.senderId, type: 'sender' },
  ].filter((entry): entry is { id: string; type: 'client' | 'sender' } => entry.id !== null)
  if (expected.length === 0) return

  const found = await ctx.db
    .select({ id: contacts.id, type: contacts.type })
    .from(contacts)
    .where(
      and(
        eq(contacts.orgId, ctx.orgId),
        inArray(
          contacts.id,
          expected.map((entry) => entry.id),
        ),
      ),
    )
  const isValid = expected.every((entry) =>
    found.some((row) => row.id === entry.id && row.type === entry.type),
  )
  if (!isValid) throw new AppError('INVALID_CONTACT', 'Kontak tidak valid.')
}

/**
 * Optimistic-locked autosave. Every write sits in one D1 batch (one transaction). Item writes
 * are guarded by `version = expected` and run before the version bump, so a stale tab changes
 * nothing and gets `conflict`.
 */
export async function saveDraft(
  id: string,
  expectedVersion: number,
  rawInput: unknown,
): Promise<SaveDraftResult> {
  let ctx: RequestContext
  try {
    ctx = await createServerContext()
  } catch {
    return { status: 'error' }
  }

  const invoiceId = InvoiceIdSchema.safeParse(id)
  const version = VersionSchema.safeParse(expectedVersion)
  const parsed = InvoiceDraftSchema.safeParse(rawInput)
  if (!invoiceId.success || !version.success || !parsed.success) return { status: 'invalid' }

  const input = parsed.data
  const entity = { entityType: 'invoice', entityId: invoiceId.data } as const
  const startedAt = Date.now()

  try {
    await assertContactsBelongToOrg(ctx, input)
    const totals = calculateInvoice(input)
    const isExpectedDraft = sql`EXISTS (SELECT 1 FROM invoices WHERE id = ${invoiceId.data} AND org_id = ${ctx.orgId} AND version = ${version.data} AND status = 'draft')`

    const deleteItems = ctx.db
      .delete(invoiceItems)
      .where(and(eq(invoiceItems.invoiceId, invoiceId.data), isExpectedDraft))
    // INSERT ... SELECT ... WHERE guard. Columns follow the invoice_items table order.
    // (db.run(sql) is not batchable on the D1 driver: it fails with "reading 'bind'".)
    const insertItems = input.items.map((item, index) =>
      ctx.db
        .insert(invoiceItems)
        .select(
          sql`SELECT ${uuidv7()}, ${invoiceId.data}, ${index}, ${item.description}, ${item.unit}, ${item.qtyMilli}, ${item.unitPrice}, ${totals.lineTotals[index]} WHERE ${isExpectedDraft}`,
        ),
    )
    const updateInvoice = ctx.db
      .update(invoices)
      .set({
        clientId: input.clientId,
        senderId: input.senderId,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        notes: input.notes,
        discountType: input.discountType,
        discountValue: input.discountValue,
        taxRateBp: input.taxRateBp,
        dppNum: input.dppNum,
        dppDen: input.dppDen,
        shippingAmount: input.shippingAmount,
        shippingTaxable: input.shippingTaxable,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        dppAmount: totals.dppAmount,
        taxAmount: totals.taxAmount,
        grandTotal: totals.grandTotal,
        version: sql`${invoices.version} + 1`,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(invoices.id, invoiceId.data),
          eq(invoices.orgId, ctx.orgId),
          eq(invoices.version, version.data),
          eq(invoices.status, 'draft'),
        ),
      )
      .returning({ version: invoices.version })

    const statements: [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]] = [
      deleteItems,
      ...insertItems,
      updateInvoice,
    ]
    const results = await ctx.db.batch(statements)
    // The update is always last; its RETURNING rows tell whether the version matched.
    const updated = results[results.length - 1] as { version: number }[]

    if (updated.length === 0) {
      await logActivity(ctx, {
        event: 'invoice.draft_saved',
        ...entity,
        status: 'failed',
        level: 'warn',
        durationMs: Date.now() - startedAt,
        error: new AppError('VERSION_CONFLICT', 'Draft was changed elsewhere or is not a draft.'),
      })
      return { status: 'conflict' }
    }

    await logActivity(ctx, {
      event: 'invoice.draft_saved',
      ...entity,
      status: 'success',
      durationMs: Date.now() - startedAt,
      persist: false,
    })
    revalidatePath('/invoices')
    return { status: 'saved', version: updated[0].version }
  } catch (error) {
    await logActivity(ctx, {
      event: 'invoice.draft_saved',
      ...entity,
      status: 'failed',
      durationMs: Date.now() - startedAt,
      error,
    })
    return error instanceof AppError ? { status: 'invalid' } : { status: 'error' }
  }
}

export async function deleteDraft(id: string): Promise<void> {
  const ctx = await createServerContext()
  const invoiceId = InvoiceIdSchema.parse(id)
  const isDraft = sql`EXISTS (SELECT 1 FROM invoices WHERE id = ${invoiceId} AND org_id = ${ctx.orgId} AND status = 'draft')`

  await traced(ctx, 'invoice.draft_deleted', { entityType: 'invoice', entityId: invoiceId }, async () => {
    const [, deleted] = await ctx.db.batch([
      ctx.db.delete(invoiceItems).where(and(eq(invoiceItems.invoiceId, invoiceId), isDraft)),
      ctx.db
        .delete(invoices)
        .where(
          and(
            eq(invoices.id, invoiceId),
            eq(invoices.orgId, ctx.orgId),
            eq(invoices.status, 'draft'),
          ),
        )
        .returning({ id: invoices.id }),
    ])
    if (deleted.length === 0) {
      throw new AppError('INVOICE_NOT_DRAFT', 'Hanya draft yang bisa dihapus.')
    }
  })

  revalidatePath('/invoices')
  redirect('/invoices')
}
