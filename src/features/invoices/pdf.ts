// Server-only: PDF rendering through Browser Rendering and storage in R2.
import { getCloudflareContext } from '@opennextjs/cloudflare'
import { and, eq } from 'drizzle-orm'
import { headers } from 'next/headers'
import { invoiceFiles, invoices } from '@/lib/db/schema'
import { AppError } from '@/lib/errors'
import { uuidv7 } from '@/lib/id'
import { logActivity } from '@/lib/logger/activity'
import type { RequestContext } from '@/lib/logger/context'

const RENDER_TIMEOUT_MS = 30_000

const MAX_RETRIES = 2
const MAX_RETRY_DELAY_MS = 10_000

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const isRetryable = (status: number) => status === 429 || status >= 500

/** Honors Retry-After (seconds) when present, otherwise backs off 2s then 5s; capped at 10s. */
export function retryDelayMs(retryAfter: string | null, attempt: number): number {
  const seconds = retryAfter === null ? Number.NaN : Number(retryAfter)
  const delay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : [2000, 5000][attempt] ?? 5000
  return Math.min(delay, MAX_RETRY_DELAY_MS)
}

export type PdfRenderResult =
  | { ok: true; bytes: ArrayBuffer; durationMs: number }
  | { ok: false; code: 'PDF_NOT_CONFIGURED' | 'PDF_RENDER_FAILED'; detail: string; durationMs: number }

/** Origin of the current request, for building the print page URL inside Server Actions. */
export async function currentOrigin(): Promise<string> {
  const requestHeaders = await headers()
  const host = requestHeaders.get('host')
  if (!host) throw new AppError('NO_HOST', 'Host tidak diketahui.')
  return `${requestHeaders.get('x-forwarded-proto') ?? 'https'}://${host}`
}

/**
 * Opens /invoices/[id]/print in Browser Rendering. The browser passes Cloudflare Access with the
 * service token; its requests are limited to this origin so the secret never leaves it.
 */
export async function renderInvoicePdf(invoiceId: string, origin: string): Promise<PdfRenderResult> {
  const { env } = await getCloudflareContext({ async: true })
  const clientId: string = env.ACCESS_SERVICE_CLIENT_ID
  const clientSecret = env.ACCESS_SERVICE_CLIENT_SECRET
  const startedAt = Date.now()
  if (!clientId || !clientSecret) {
    return { ok: false, code: 'PDF_NOT_CONFIGURED', detail: 'service token missing', durationMs: 0 }
  }

  const render = () =>
    env.BROWSER.quickAction('pdf', {
      url: `${origin}/invoices/${invoiceId}/print`,
      setExtraHTTPHeaders: {
        'CF-Access-Client-Id': clientId,
        'CF-Access-Client-Secret': clientSecret,
      },
      allowRequestPattern: [`^${escapeRegex(origin)}/`],
      gotoOptions: { waitUntil: 'networkidle0', timeout: RENDER_TIMEOUT_MS },
      waitForSelector: { selector: '[data-invoice-ready]', timeout: RENDER_TIMEOUT_MS },
      cacheTTL: 0,
      pdfOptions: { format: 'a4', printBackground: true, preferCSSPageSize: true },
    })

  // Blueprint 7.2: retry 2x. Rate limits (429) and browser errors (5xx) are usually transient.
  let rendered = await render()
  for (let attempt = 0; attempt < MAX_RETRIES && isRetryable(rendered.status); attempt++) {
    await rendered.body?.cancel()
    await sleep(retryDelayMs(rendered.headers.get('retry-after'), attempt))
    rendered = await render()
  }
  const durationMs = Date.now() - startedAt

  if (!rendered.ok || rendered.headers.get('content-type') !== 'application/pdf') {
    const detail = `${rendered.status} ${(await rendered.text()).slice(0, 300)}`
    return { ok: false, code: 'PDF_RENDER_FAILED', detail, durationMs }
  }
  return { ok: true, bytes: await rendered.arrayBuffer(), durationMs }
}

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Renders, stores in R2 under a content hash, and records the file. Never throws: failure sets pdf_status=failed. */
export async function generateAndStoreInvoicePdf(
  ctx: RequestContext,
  invoiceId: string,
  origin: string,
): Promise<boolean> {
  const entity = { entityType: 'invoice', entityId: invoiceId } as const
  const setPdfStatus = (pdfStatus: 'pending' | 'ready' | 'failed') =>
    ctx.db
      .update(invoices)
      .set({ pdfStatus })
      .where(and(eq(invoices.id, invoiceId), eq(invoices.orgId, ctx.orgId)))

  try {
    await setPdfStatus('pending')
    const result = await renderInvoicePdf(invoiceId, origin)
    if (!result.ok) {
      await setPdfStatus('failed')
      await logActivity(ctx, {
        event: 'pdf.generated',
        ...entity,
        status: 'failed',
        durationMs: result.durationMs,
        error: new AppError(result.code, result.detail),
      })
      return false
    }

    const { env } = await getCloudflareContext({ async: true })
    const sha256 = await sha256Hex(result.bytes)
    const r2Key = `invoices/${invoiceId}/${sha256}.pdf`
    await env.R2.put(r2Key, result.bytes, { httpMetadata: { contentType: 'application/pdf' } })
    await ctx.db.batch([
      ctx.db.insert(invoiceFiles).values({
        id: uuidv7(),
        invoiceId,
        kind: 'pdf',
        r2Key,
        sha256,
        sizeBytes: result.bytes.byteLength,
        renderMs: result.durationMs,
        createdAt: new Date().toISOString(),
      }),
      setPdfStatus('ready'),
    ])
    await logActivity(ctx, {
      event: 'pdf.generated',
      ...entity,
      status: 'success',
      durationMs: result.durationMs,
      metadata: { sizeBytes: result.bytes.byteLength },
    })
    return true
  } catch (error) {
    await setPdfStatus('failed').catch(() => undefined)
    await logActivity(ctx, { event: 'pdf.generated', ...entity, status: 'failed', error })
    return false
  }
}
