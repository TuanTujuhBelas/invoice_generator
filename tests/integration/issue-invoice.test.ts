// Runs the real issueInvoice / voidInvoice actions against a real in-memory D1.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLIENT, createTestDatabase, INVOICE, ORG, SENDER } from './d1'

const testDb = await createTestDatabase()
const { d1, db, run } = testDb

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
// Browser Rendering is not available locally; PDF storage has its own failure handling.
vi.mock('@/features/invoices/pdf', () => ({
  currentOrigin: async () => 'https://example.test',
  generateAndStoreInvoicePdf: vi.fn(async () => true),
}))

const { issueInvoice, voidInvoice } = await import('@/features/invoices/lifecycle-actions')

const KEY_A = '01a1cbca-9956-7636-a194-0000000000aa'
const KEY_B = '01a1cbca-9956-7636-a194-0000000000bb'
const SECOND_INVOICE = '01a1cbca-9956-7636-a194-000000000009'

const invoiceRow = (id = INVOICE) =>
  d1
    .prepare('SELECT status, number, version, client_snapshot, template_version_id, void_reason FROM invoices WHERE id = ?')
    .bind(id)
    .first<Record<string, string | number | null>>()

const sequenceValue = async () =>
  (await d1.prepare('SELECT last_value FROM number_sequences').first<{ last_value: number }>())?.last_value

const voidForm = (reason: string) => {
  const formData = new FormData()
  formData.set('reason', reason)
  return formData
}

beforeEach(() => testDb.reset())
afterAll(() => testDb.dispose())

describe('issueInvoice', () => {
  it('allocates TMP/INV/MMYY/0001, locks the contact snapshot, and creates the built-in template', async () => {
    const result = await issueInvoice(INVOICE, 1, KEY_A)
    expect(result).toEqual({ status: 'issued', number: 'TMP/INV/1226/0001', pdfReady: true })

    const row = await invoiceRow()
    expect(row).toMatchObject({ status: 'issued', number: 'TMP/INV/1226/0001', version: 2 })
    expect(JSON.parse(String(row?.client_snapshot))).toMatchObject({ id: CLIENT, name: 'Klien' })
    expect(row?.template_version_id).not.toBeNull()
    expect(await d1.prepare("SELECT code FROM templates").first()).toEqual({ code: 'TMP' })
  })

  it('keeps counting per template across invoices and months', async () => {
    await issueInvoice(INVOICE, 1, KEY_A)
    await testDb.insertDraft(SECOND_INVOICE, { issueDate: '2027-01-02' })
    expect(await issueInvoice(SECOND_INVOICE, 1, KEY_B)).toMatchObject({
      status: 'issued',
      number: 'TMP/INV/0127/0002',
    })
  })

  it('returns the same number for a repeated click with the same key', async () => {
    const first = await issueInvoice(INVOICE, 1, KEY_A)
    const replay = await issueInvoice(INVOICE, 1, KEY_A)
    expect(replay).toMatchObject({ status: 'issued', number: 'TMP/INV/1226/0001' })
    expect(first).toMatchObject({ number: 'TMP/INV/1226/0001' })
    expect(await sequenceValue()).toBe(1)
  })

  it('does not burn a number when another tab already issued it', async () => {
    await issueInvoice(INVOICE, 1, KEY_A)
    expect(await issueInvoice(INVOICE, 1, KEY_B)).toEqual({ status: 'conflict' })
    expect(await sequenceValue()).toBe(1)
  })

  it('refuses a stale version without touching the sequence', async () => {
    expect(await issueInvoice(INVOICE, 7, KEY_A)).toEqual({ status: 'conflict' })
    expect(await sequenceValue()).toBeUndefined()
    expect(await invoiceRow()).toMatchObject({ status: 'draft', number: null })
  })

  it('explains what is missing before a draft can be issued', async () => {
    await run(`UPDATE invoices SET client_id = NULL WHERE id = '${INVOICE}'`)
    await run(`UPDATE invoice_items SET description = '' WHERE invoice_id = '${INVOICE}'`)
    expect(await issueInvoice(INVOICE, 1, KEY_A)).toEqual({
      status: 'invalid',
      messages: ['Pilih klien.', 'Item 1 belum punya deskripsi.'],
    })
  })

  it('rejects a sender contact used as the client', async () => {
    await run(`UPDATE invoices SET client_id = '${SENDER}' WHERE id = '${INVOICE}'`)
    expect(await issueInvoice(INVOICE, 1, KEY_A)).toEqual({
      status: 'invalid',
      messages: ['Klien atau pengirim tidak valid.'],
    })
  })
})

describe('voidInvoice', () => {
  it('voids an issued invoice with a reason and keeps its number', async () => {
    await issueInvoice(INVOICE, 1, KEY_A)
    expect(await voidInvoice(INVOICE, {}, voidForm('Salah nominal'))).toEqual({ done: true })
    expect(await invoiceRow()).toMatchObject({
      status: 'void',
      number: 'TMP/INV/1226/0001',
      void_reason: 'Salah nominal',
    })
  })

  it('requires a reason and refuses to void a draft or a void invoice', async () => {
    expect(await voidInvoice(INVOICE, {}, voidForm('x'))).toEqual({ message: 'Alasan minimal 5 karakter.' })
    expect(await voidInvoice(INVOICE, {}, voidForm('Tidak jadi'))).toEqual({
      message: 'Status draft tidak bisa diubah ke void.',
    })
  })
})
