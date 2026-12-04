// Runs the real saveDraft action against a real (in-memory, miniflare) D1 database with the
// real migrations and the same Drizzle D1 driver used in production.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPlatformProxy } from 'wrangler'
import { createDb } from '@/lib/db/client'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'

const ORG = '01a1cbca-9956-7636-a194-ce8248b23f7e'
const INVOICE = '01a1cbca-9956-7636-a194-000000000001'
const CLIENT = '01a1cbca-9956-7636-a194-000000000002'
const SENDER = '01a1cbca-9956-7636-a194-000000000003'

const proxy = await getPlatformProxy<CloudflareEnv>({ persist: false, remoteBindings: false })
const d1 = proxy.env.DB
const db = createDb(d1)

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))
vi.mock('@/lib/logger/context', () => ({
  createServerContext: async () => ({
    db,
    orgId: ORG,
    correlationId: 'test',
    actor: 'test@example.com',
    source: 'server',
  }),
}))

const { saveDraft } = await import('@/features/invoices/actions')

const draft = (overrides: Partial<InvoiceDraftInput> = {}): InvoiceDraftInput => ({
  clientId: CLIENT,
  senderId: SENDER,
  issueDate: '2026-12-05',
  dueDate: null,
  notes: null,
  discountType: 'none',
  discountValue: 0,
  taxRateBp: 1200,
  dppNum: 11,
  dppDen: 12,
  shippingAmount: 0,
  shippingTaxable: false,
  items: [
    { description: 'Jasa desain', unit: null, qtyMilli: 1000, unitPrice: 10_000_000 },
    { description: 'Cetak', unit: 'lembar', qtyMilli: 2000, unitPrice: 5_000 },
  ],
  ...overrides,
})

const itemDescriptions = async () => {
  const { results } = await d1
    .prepare('SELECT description FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order')
    .bind(INVOICE)
    .all<{ description: string }>()
  return results.map((row) => row.description)
}

const invoiceRow = () =>
  d1.prepare('SELECT version, grand_total, client_id FROM invoices WHERE id = ?').bind(INVOICE).first()

const run = (statement: string) => d1.prepare(statement).run()

beforeAll(async () => {
  const dir = join(process.cwd(), 'migrations')
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await run(statement)
    }
  }
})

afterAll(() => proxy.dispose())

beforeEach(async () => {
  const now = '2026-12-05T00:00:00.000Z'
  for (const table of ['activity_logs', 'invoice_items', 'invoices', 'contacts', 'organizations']) {
    await run(`DELETE FROM ${table}`)
  }
  await run(`INSERT INTO organizations (id, name, created_at) VALUES ('${ORG}', 'Org', '${now}')`)
  await run(`INSERT INTO contacts (id, org_id, type, name, created_at, updated_at)
    VALUES ('${CLIENT}', '${ORG}', 'client', 'Klien', '${now}', '${now}'),
           ('${SENDER}', '${ORG}', 'sender', 'Pengirim', '${now}', '${now}')`)
  await run(`INSERT INTO invoices (id, org_id, status, created_at, updated_at)
    VALUES ('${INVOICE}', '${ORG}', 'draft', '${now}', '${now}')`)
  await run(`INSERT INTO invoice_items (id, invoice_id, sort_order, description, qty_milli, unit_price, line_total)
    VALUES ('item-0', '${INVOICE}', 0, 'Awal', 1000, 0, 0)`)
})

describe('saveDraft', () => {
  it('replaces items, stores server-computed totals, and bumps the version', async () => {
    const result = await saveDraft(INVOICE, 1, draft())
    expect(result).toEqual({ status: 'saved', version: 2 })
    expect(await itemDescriptions()).toEqual(['Jasa desain', 'Cetak'])
    // 10.010.000 net + PPN 12% x 11/12 (1.101.100) = 11.111.100
    expect(await invoiceRow()).toMatchObject({ version: 2, grand_total: 11_111_100, client_id: CLIENT })
  })

  it('changes nothing and reports conflict when another tab saved first', async () => {
    await saveDraft(INVOICE, 1, draft())
    const stale = await saveDraft(INVOICE, 1, draft({ items: [] }))
    expect(stale).toEqual({ status: 'conflict' })
    expect(await itemDescriptions()).toEqual(['Jasa desain', 'Cetak'])
    expect(await invoiceRow()).toMatchObject({ version: 2 })
  })

  it('refuses to edit an invoice that is no longer a draft', async () => {
    await run(`UPDATE invoices SET status = 'issued' WHERE id = '${INVOICE}'`)
    expect(await saveDraft(INVOICE, 1, draft())).toEqual({ status: 'conflict' })
    expect(await itemDescriptions()).toEqual(['Awal'])
  })

  it('rejects a client id that points to a sender contact', async () => {
    expect(await saveDraft(INVOICE, 1, draft({ clientId: SENDER }))).toEqual({ status: 'invalid' })
    expect(await invoiceRow()).toMatchObject({ version: 1 })
  })

  it('rejects malformed input without touching the database', async () => {
    expect(await saveDraft(INVOICE, 1, { items: 'nope' })).toEqual({ status: 'invalid' })
    expect(await itemDescriptions()).toEqual(['Awal'])
  })
})
