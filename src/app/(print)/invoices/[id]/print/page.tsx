import { notFound } from 'next/navigation'
import { z } from 'zod'
import { InvoiceDocument } from '@/features/invoices/components/invoice-document'
import { toDocumentData } from '@/features/invoices/document-data'
import { getInvoiceForPrint } from '@/features/invoices/queries'
import { calculateInvoice } from '@/lib/calc/invoice'

export const metadata = { title: 'Cetak invoice', robots: { index: false } }

const PRINT_CSS = '@page { size: A4; margin: 0 } html, body { margin: 0; background: #fff }'

/** Opened by Browser Rendering to produce the PDF; renders the same InvoiceDocument as the preview. */
export default async function PrintInvoicePage({ params }: PageProps<'/invoices/[id]/print'>) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()

  const invoice = await getInvoiceForPrint(id)
  if (!invoice) notFound()

  const data = toDocumentData(
    invoice.draft,
    calculateInvoice(invoice.draft),
    invoice.contacts,
    invoice.number,
  )

  return (
    <>
      <style>{PRINT_CSS}</style>
      <div data-invoice-ready="">
        <InvoiceDocument data={data} />
      </div>
    </>
  )
}
