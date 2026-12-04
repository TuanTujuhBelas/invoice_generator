import { Download, RefreshCw } from 'lucide-react'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { z } from 'zod'
import { Button, buttonClassName } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { InvoiceDocument } from '@/features/invoices/components/invoice-document'
import { InvoicePreview } from '@/features/invoices/components/invoice-preview'
import { StatusBadge } from '@/features/invoices/components/status-badge'
import { VoidInvoiceForm } from '@/features/invoices/components/void-invoice-form'
import { toDocumentData } from '@/features/invoices/document-data'
import { regenerateInvoicePdf } from '@/features/invoices/lifecycle-actions'
import { getInvoiceDetail, type InvoiceDetail } from '@/features/invoices/queries'
import { calculateInvoice } from '@/lib/calc/invoice'
import { formatDateTime } from '@/lib/format/date'
import { formatRupiah } from '@/lib/format/number'
import { canTransition } from '@/lib/invoice/state'

export const metadata = { title: 'Detail invoice' }

const EVENT_LABELS: Record<string, string> = {
  'invoice.draft_created': 'Draft dibuat',
  'invoice.draft_saved': 'Simpan draft',
  'invoice.issued': 'Diterbitkan',
  'invoice.voided': 'Dibatalkan',
  'pdf.generated': 'PDF dibuat',
}

function PdfActions({ detail }: { detail: InvoiceDetail }) {
  if (detail.pdfStatus === 'ready') {
    return (
      <a href={`/api/invoices/${detail.id}/pdf?download=1`} className={buttonClassName('primary')}>
        <Download className="size-4" aria-hidden />
        Unduh PDF
      </a>
    )
  }
  return (
    <form action={regenerateInvoicePdf.bind(null, detail.id)} className="flex flex-wrap items-center gap-3">
      <Button type="submit" variant="secondary">
        <RefreshCw className="size-4" aria-hidden />
        {detail.pdfStatus === 'failed' ? 'Coba buat PDF lagi' : 'Buat PDF'}
      </Button>
      {detail.pdfStatus === 'failed' && (
        <p className="text-sm text-red-700 dark:text-red-400">PDF gagal dibuat.</p>
      )}
    </form>
  )
}

async function InvoiceDetailContent({ params }: { params: PageProps<'/invoices/[id]'>['params'] }) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()

  const detail = await getInvoiceDetail(id)
  if (!detail) notFound()
  if (detail.status === 'draft') redirect(`/invoices/${id}/edit`)

  const documentData = toDocumentData(
    detail.draft,
    calculateInvoice(detail.draft),
    detail.parties,
    detail.number,
  )

  return (
    <>
      <PageHeader
        title={detail.number ?? 'Invoice'}
        description={`Total ${formatRupiah(detail.grandTotal)}${
          detail.issuedAt ? ` · terbit ${formatDateTime(detail.issuedAt)}` : ''
        }`}
        actions={<StatusBadge status={detail.status} />}
      />

      {detail.status === 'void' && (
        <p role="note" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-300">
          Dibatalkan{detail.voidedAt ? ` ${formatDateTime(detail.voidedAt)}` : ''}: {detail.voidReason}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <InvoicePreview>
          <InvoiceDocument data={documentData} />
        </InvoicePreview>

        <aside className="flex flex-col gap-4">
          <PdfActions detail={detail} />
          {canTransition(detail.status, 'void') && <VoidInvoiceForm invoiceId={detail.id} />}

          <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Riwayat</h2>
            <ol className="flex flex-col gap-2 text-sm">
              {detail.history.map((entry, index) => (
                <li key={`${entry.ts}-${index}`} className="flex flex-col">
                  <span className={entry.status === 'failed' ? 'text-red-700 dark:text-red-400' : 'text-zinc-800 dark:text-zinc-200'}>
                    {EVENT_LABELS[entry.event] ?? entry.event}
                    {entry.status === 'failed' ? ' (gagal)' : ''}
                  </span>
                  <span className="text-xs text-zinc-500">{formatDateTime(entry.ts)}</span>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  )
}

export default function InvoiceDetailPage({ params }: PageProps<'/invoices/[id]'>) {
  return (
    <Suspense
      fallback={<div className="h-[32rem] animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}
    >
      <InvoiceDetailContent params={params} />
    </Suspense>
  )
}
