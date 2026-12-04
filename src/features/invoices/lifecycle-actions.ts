'use server'

import { and, eq, inArray, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { calculateInvoice } from '@/lib/calc/invoice'
import {
  DEFAULT_TEMPLATE_CODE,
  DEFAULT_TEMPLATE_ID,
  DEFAULT_TEMPLATE_NAME,
  DEFAULT_TEMPLATE_VERSION_ID,
} from '@/lib/config'
import {
  contacts,
  idempotencyKeys,
  invoiceItems,
  invoices,
  numberSequences,
  templates,
  templateVersions,
} from '@/lib/db/schema'
import { AppError } from '@/lib/errors'
import { invoiceNumberPrefix, sequenceScope } from '@/lib/invoice/number'
import { assertTransition, VOIDABLE_STATUSES, type InvoiceStatus } from '@/lib/invoice/state'
import { logActivity, traced } from '@/lib/logger/activity'
import { createServerContext, type RequestContext } from '@/lib/logger/context'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'
import { issueProblems } from './issue-rules'
import { currentOrigin, generateAndStoreInvoicePdf } from './pdf'

export type IssueResult =
  | { status: 'issued'; number: string; pdfReady: boolean }
  | { status: 'invalid'; messages: string[] }
  | { status: 'conflict' }
  | { status: 'error' }

const UuidSchema = z.uuid()

const IssuedResponseSchema = z.object({ status: z.literal('issued'), number: z.string() })

type IssueSource = {
  status: InvoiceStatus
  version: number
  templateVersionId: string | null
  draft: InvoiceDraftInput
}

async function loadIssueSource(ctx: RequestContext, invoiceId: string): Promise<IssueSource | null> {
  const [[invoice], items] = await Promise.all([
    ctx.db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, ctx.orgId)))
      .limit(1),
    ctx.db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId))
      .orderBy(invoiceItems.sortOrder),
  ])
  if (!invoice) return null
  return {
    status: invoice.status,
    version: invoice.version,
    templateVersionId: invoice.templateVersionId,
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

async function resolveTemplate(ctx: RequestContext, templateVersionId: string | null) {
  if (templateVersionId && templateVersionId !== DEFAULT_TEMPLATE_VERSION_ID) {
    const [row] = await ctx.db
      .select({ templateId: templates.id, code: templates.code })
      .from(templateVersions)
      .innerJoin(templates, eq(templates.id, templateVersions.templateId))
      .where(and(eq(templateVersions.id, templateVersionId), eq(templates.orgId, ctx.orgId)))
      .limit(1)
    if (!row?.code) throw new AppError('TEMPLATE_NO_CODE', 'Template belum punya kode nomor invoice.')
    return { templateId: row.templateId, templateVersionId, code: row.code, isDefault: false }
  }
  return {
    templateId: DEFAULT_TEMPLATE_ID,
    templateVersionId: DEFAULT_TEMPLATE_VERSION_ID,
    code: DEFAULT_TEMPLATE_CODE,
    isDefault: true,
  }
}

/**
 * Draft -> issued (blueprint 7.2). One D1 batch allocates the number, locks the client/sender
 * snapshot, and stores the idempotency response. Every write is guarded by the expected draft
 * version, so a double click or a second tab cannot burn a number or issue twice.
 */
export async function issueInvoice(
  id: string,
  expectedVersion: number,
  clientKey: string,
): Promise<IssueResult> {
  const ctx = await createServerContext()
  const invoiceId = UuidSchema.safeParse(id)
  const key = UuidSchema.safeParse(clientKey)
  const version = z.number().int().positive().safeParse(expectedVersion)
  if (!invoiceId.success || !key.success || !version.success) {
    return { status: 'invalid', messages: ['Permintaan tidak valid.'] }
  }
  const idempotencyKey = `invoice.issue:${invoiceId.data}:${key.data}`
  const entity = { entityType: 'invoice', entityId: invoiceId.data } as const

  try {
    const [replay] = await ctx.db
      .select({ responseJson: idempotencyKeys.responseJson })
      .from(idempotencyKeys)
      .where(eq(idempotencyKeys.key, idempotencyKey))
      .limit(1)
    if (replay) {
      const response = IssuedResponseSchema.parse(JSON.parse(replay.responseJson))
      return { status: 'issued', number: response.number, pdfReady: false }
    }

    const source = await loadIssueSource(ctx, invoiceId.data)
    if (!source) return { status: 'invalid', messages: ['Invoice tidak ditemukan.'] }
    if (source.status !== 'draft' || source.version !== version.data) return { status: 'conflict' }
    assertTransition(source.status, 'issued')

    const problems = issueProblems(source.draft)
    if (problems.length > 0) return { status: 'invalid', messages: problems }

    const partyIds = [source.draft.clientId, source.draft.senderId].filter(
      (partyId): partyId is string => partyId !== null,
    )
    const parties = await ctx.db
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
      .where(and(eq(contacts.orgId, ctx.orgId), inArray(contacts.id, partyIds)))
    const client = parties.find((party) => party.id === source.draft.clientId && party.type === 'client')
    const sender = parties.find((party) => party.id === source.draft.senderId && party.type === 'sender')
    if (!client || !sender) return { status: 'invalid', messages: ['Klien atau pengirim tidak valid.'] }

    const template = await resolveTemplate(ctx, source.templateVersionId)
    // issueProblems guarantees issueDate.
    const prefix = invoiceNumberPrefix(template.code, source.draft.issueDate as string)
    const scope = sequenceScope(template.templateId)
    const totals = calculateInvoice(source.draft)
    const now = new Date().toISOString()
    const isExpectedDraft = sql`EXISTS (SELECT 1 FROM invoices WHERE id = ${invoiceId.data} AND org_id = ${ctx.orgId} AND version = ${version.data} AND status = 'draft')`
    const nextNumber = sql`${prefix} || printf('%04d', (SELECT last_value FROM number_sequences WHERE org_id = ${ctx.orgId} AND scope = ${scope}))`

    const statements: BatchItem<'sqlite'>[] = []
    if (template.isDefault) {
      statements.push(
        ctx.db
          .insert(templates)
          .values({
            id: DEFAULT_TEMPLATE_ID,
            orgId: ctx.orgId,
            name: DEFAULT_TEMPLATE_NAME,
            code: DEFAULT_TEMPLATE_CODE,
            createdAt: now,
          })
          .onConflictDoNothing(),
        ctx.db
          .insert(templateVersions)
          .values({
            id: DEFAULT_TEMPLATE_VERSION_ID,
            templateId: DEFAULT_TEMPLATE_ID,
            version: 1,
            schemaJson: '{}',
            createdAt: now,
          })
          .onConflictDoNothing(),
      )
    }
    statements.push(
      ctx.db
        .insert(numberSequences)
        .values({ orgId: ctx.orgId, scope, lastValue: 0 })
        .onConflictDoNothing(),
      ctx.db
        .update(numberSequences)
        .set({ lastValue: sql`${numberSequences.lastValue} + 1` })
        .where(
          and(eq(numberSequences.orgId, ctx.orgId), eq(numberSequences.scope, scope), isExpectedDraft),
        ),
    )
    const updateIndex = statements.length
    statements.push(
      ctx.db
        .update(invoices)
        .set({
          status: 'issued',
          number: nextNumber,
          templateVersionId: template.templateVersionId,
          clientSnapshot: JSON.stringify(client),
          senderSnapshot: JSON.stringify(sender),
          subtotal: totals.subtotal,
          discountTotal: totals.discountTotal,
          dppAmount: totals.dppAmount,
          taxAmount: totals.taxAmount,
          grandTotal: totals.grandTotal,
          pdfStatus: 'pending',
          issuedAt: now,
          updatedAt: now,
          version: sql`${invoices.version} + 1`,
        })
        .where(
          and(
            eq(invoices.id, invoiceId.data),
            eq(invoices.orgId, ctx.orgId),
            eq(invoices.version, version.data),
            eq(invoices.status, 'draft'),
          ),
        )
        .returning({ number: invoices.number }),
      ctx.db
        .insert(idempotencyKeys)
        .select(
          sql`SELECT ${idempotencyKey}, json_object('status', 'issued', 'number', number), ${now} FROM invoices WHERE id = ${invoiceId.data} AND status = 'issued' AND version = ${version.data + 1}`,
        ),
    )

    const results = await ctx.db.batch(
      statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]],
    )
    const [issued] = results[updateIndex] as { number: string | null }[]
    if (!issued?.number) return { status: 'conflict' }

    await logActivity(ctx, {
      event: 'invoice.issued',
      ...entity,
      status: 'success',
      metadata: { number: issued.number },
    })
    const pdfReady = await generateAndStoreInvoicePdf(ctx, invoiceId.data, await currentOrigin())
    revalidatePath('/invoices')
    return { status: 'issued', number: issued.number, pdfReady }
  } catch (error) {
    await logActivity(ctx, { event: 'invoice.issued', ...entity, status: 'failed', error })
    return { status: 'error' }
  }
}

export type VoidFormState = { message?: string; done?: boolean }

const VoidReasonSchema = z
  .string()
  .trim()
  .min(5, 'Alasan minimal 5 karakter.')
  .max(500, 'Alasan maksimal 500 karakter.')

/** Issued/sent/partially paid -> void. The number is never reused. */
export async function voidInvoice(
  id: string,
  _previousState: VoidFormState,
  formData: FormData,
): Promise<VoidFormState> {
  const ctx = await createServerContext()
  const invoiceId = UuidSchema.parse(id)
  const reason = VoidReasonSchema.safeParse(formData.get('reason') ?? '')
  if (!reason.success) return { message: reason.error.issues[0]?.message }

  try {
    await traced(ctx, 'invoice.voided', { entityType: 'invoice', entityId: invoiceId }, async () => {
      const [current] = await ctx.db
        .select({ status: invoices.status })
        .from(invoices)
        .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, ctx.orgId)))
        .limit(1)
      if (!current) throw new AppError('NOT_FOUND', 'Invoice tidak ditemukan.')
      assertTransition(current.status, 'void')

      const now = new Date().toISOString()
      const updated = await ctx.db
        .update(invoices)
        .set({ status: 'void', voidedAt: now, voidReason: reason.data, updatedAt: now })
        .where(
          and(
            eq(invoices.id, invoiceId),
            eq(invoices.orgId, ctx.orgId),
            inArray(invoices.status, VOIDABLE_STATUSES),
          ),
        )
        .returning({ id: invoices.id })
      if (updated.length === 0) throw new AppError('CONFLICT', 'Status invoice baru saja berubah.')
    })
  } catch (error) {
    return {
      message: error instanceof AppError ? error.message : 'Gagal membatalkan invoice. Coba lagi.',
    }
  }

  revalidatePath(`/invoices/${invoiceId}`)
  revalidatePath('/invoices')
  return { done: true }
}

export async function regenerateInvoicePdf(id: string): Promise<void> {
  const ctx = await createServerContext()
  const invoiceId = UuidSchema.parse(id)
  const [current] = await ctx.db
    .select({ status: invoices.status })
    .from(invoices)
    .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, ctx.orgId)))
    .limit(1)
  if (!current || current.status === 'draft') {
    throw new AppError('NOT_ISSUED', 'PDF hanya untuk invoice yang sudah terbit.')
  }
  await generateAndStoreInvoicePdf(ctx, invoiceId, await currentOrigin())
  revalidatePath(`/invoices/${invoiceId}`)
}
