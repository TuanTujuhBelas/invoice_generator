import { getCloudflareContext } from '@opennextjs/cloudflare'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'

const RENDER_TIMEOUT_MS = 30_000

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status })
}

/**
 * Renders /invoices/[id]/print to PDF with Browser Rendering. The browser passes Cloudflare Access
 * with the service token; its requests are limited to this origin so the secret never leaves it.
 */
export async function GET(request: Request, { params }: RouteContext<'/api/invoices/[id]/pdf'>) {
  const user = await getCurrentUser()
  if (!user) return errorResponse(401, 'UNAUTHORIZED', 'Sesi tidak valid.')

  const { id } = await params
  if (!z.uuid().safeParse(id).success) return errorResponse(404, 'NOT_FOUND', 'Invoice tidak ditemukan.')

  const { env } = await getCloudflareContext({ async: true })
  const clientId: string = env.ACCESS_SERVICE_CLIENT_ID
  const clientSecret = env.ACCESS_SERVICE_CLIENT_SECRET
  if (!clientId || !clientSecret) {
    console.error(JSON.stringify({ event: 'pdf.config_missing' }))
    return errorResponse(503, 'PDF_NOT_CONFIGURED', 'Pembuatan PDF belum dikonfigurasi.')
  }

  const origin = new URL(request.url).origin
  const startedAt = Date.now()
  const rendered = await env.BROWSER.quickAction('pdf', {
    url: `${origin}/invoices/${id}/print`,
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
  const durationMs = Date.now() - startedAt

  if (!rendered.ok || rendered.headers.get('content-type') !== 'application/pdf') {
    const detail = (await rendered.text()).slice(0, 500)
    console.error(JSON.stringify({ event: 'pdf.render_failed', invoiceId: id, status: rendered.status, durationMs, detail }))
    return errorResponse(502, 'PDF_RENDER_FAILED', 'Gagal membuat PDF. Silakan coba lagi.')
  }

  console.log(JSON.stringify({ event: 'pdf.rendered', invoiceId: id, durationMs }))
  return new Response(rendered.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="invoice-${id}.pdf"`,
      'cache-control': 'private, no-store',
    },
  })
}
