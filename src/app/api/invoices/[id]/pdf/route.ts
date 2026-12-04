import { getCloudflareContext } from '@opennextjs/cloudflare'
import { and, desc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { renderInvoicePdf } from '@/features/invoices/pdf'
import { getCurrentUser } from '@/lib/auth/current-user'
import { ORG_ID } from '@/lib/config'
import { getDb } from '@/lib/db'
import { invoiceFiles, invoices } from '@/lib/db/schema'

function errorResponse(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, { status })
}

function pdfHeaders(fileName: string, download: boolean) {
  return {
    'content-type': 'application/pdf',
    'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${fileName}"`,
    'cache-control': 'private, no-store',
  }
}

/**
 * Issued invoices: streams the stored PDF from R2 (it never changes after issue).
 * Drafts: renders a fresh preview PDF on demand.
 */
export async function GET(request: Request, { params }: RouteContext<'/api/invoices/[id]/pdf'>) {
  const user = await getCurrentUser()
  if (!user) return errorResponse(401, 'UNAUTHORIZED', 'Sesi tidak valid.')

  const { id } = await params
  if (!z.uuid().safeParse(id).success) return errorResponse(404, 'NOT_FOUND', 'Invoice tidak ditemukan.')

  const db = await getDb()
  const [invoice] = await db
    .select({ status: invoices.status, number: invoices.number })
    .from(invoices)
    .where(and(eq(invoices.id, id), eq(invoices.orgId, ORG_ID)))
    .limit(1)
  if (!invoice) return errorResponse(404, 'NOT_FOUND', 'Invoice tidak ditemukan.')

  const url = new URL(request.url)
  const download = url.searchParams.get('download') === '1'
  const fileName = `${(invoice.number ?? `draft-${id}`).replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`

  if (invoice.status !== 'draft') {
    const [file] = await db
      .select({ r2Key: invoiceFiles.r2Key })
      .from(invoiceFiles)
      .where(and(eq(invoiceFiles.invoiceId, id), eq(invoiceFiles.kind, 'pdf')))
      .orderBy(desc(invoiceFiles.createdAt))
      .limit(1)
    if (!file) return errorResponse(404, 'PDF_NOT_READY', 'PDF belum tersedia.')

    const { env } = await getCloudflareContext({ async: true })
    const object = await env.R2.get(file.r2Key)
    if (!object) return errorResponse(404, 'PDF_NOT_READY', 'PDF belum tersedia.')
    return new Response(object.body, { headers: pdfHeaders(fileName, download) })
  }

  const rendered = await renderInvoicePdf(id, url.origin)
  if (!rendered.ok) {
    console.error(JSON.stringify({ event: 'pdf.render_failed', invoiceId: id, code: rendered.code, detail: rendered.detail }))
    return rendered.code === 'PDF_NOT_CONFIGURED'
      ? errorResponse(503, rendered.code, 'Pembuatan PDF belum dikonfigurasi.')
      : errorResponse(502, rendered.code, 'Gagal membuat PDF. Silakan coba lagi.')
  }
  return new Response(rendered.bytes, { headers: pdfHeaders(fileName, download) })
}
