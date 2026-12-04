// Real in-memory D1 (miniflare) with the real migrations and the production Drizzle D1 driver.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getPlatformProxy } from 'wrangler'
import { createDb } from '@/lib/db/client'

export const ORG = '01a1cbca-9956-7636-a194-ce8248b23f7e'
export const INVOICE = '01a1cbca-9956-7636-a194-000000000001'
export const CLIENT = '01a1cbca-9956-7636-a194-000000000002'
export const SENDER = '01a1cbca-9956-7636-a194-000000000003'

const SEED_TIME = '2026-12-05T00:00:00.000Z'

const TABLES_CHILD_FIRST = [
  'idempotency_keys',
  'activity_logs',
  'invoice_files',
  'invoice_items',
  'invoices',
  'number_sequences',
  'template_versions',
  'templates',
  'contacts',
  'organizations',
]

export async function createTestDatabase() {
  const proxy = await getPlatformProxy<CloudflareEnv>({ persist: false, remoteBindings: false })
  const d1 = proxy.env.DB
  const run = (statement: string) => d1.prepare(statement).run()

  const dir = join(process.cwd(), 'migrations')
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.sql')).sort()) {
    for (const statement of readFileSync(join(dir, file), 'utf8').split('--> statement-breakpoint')) {
      if (statement.trim()) await run(statement)
    }
  }

  /** Empty database with one org, one client, one sender, and one draft invoice with one item. */
  async function reset() {
    for (const table of TABLES_CHILD_FIRST) await run(`DELETE FROM ${table}`)
    await run(`INSERT INTO organizations (id, name, created_at) VALUES ('${ORG}', 'Org', '${SEED_TIME}')`)
    await run(`INSERT INTO contacts (id, org_id, type, name, created_at, updated_at)
      VALUES ('${CLIENT}', '${ORG}', 'client', 'Klien', '${SEED_TIME}', '${SEED_TIME}'),
             ('${SENDER}', '${ORG}', 'sender', 'Pengirim', '${SEED_TIME}', '${SEED_TIME}')`)
    await insertDraft(INVOICE)
  }

  async function insertDraft(id: string, options: { client?: boolean; issueDate?: string } = {}) {
    const client = options.client === false ? 'NULL' : `'${CLIENT}'`
    await run(`INSERT INTO invoices (id, org_id, status, client_id, sender_id, issue_date, created_at, updated_at)
      VALUES ('${id}', '${ORG}', 'draft', ${client}, '${SENDER}', '${options.issueDate ?? '2026-12-05'}', '${SEED_TIME}', '${SEED_TIME}')`)
    await run(`INSERT INTO invoice_items (id, invoice_id, sort_order, description, qty_milli, unit_price, line_total)
      VALUES ('${id}-item', '${id}', 0, 'Awal', 1000, 100000, 100000)`)
  }

  return { d1, db: createDb(d1), run, reset, insertDraft, dispose: () => proxy.dispose() }
}
