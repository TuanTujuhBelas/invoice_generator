import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { z } from 'zod'
import { PageHeader } from '@/components/ui/page-header'
import { InvoiceEditor } from '@/features/invoices/components/invoice-editor'
import { getInvoiceEditor } from '@/features/invoices/queries'

export const metadata = { title: 'Ubah invoice' }

async function EditInvoice({ params }: { params: PageProps<'/invoices/[id]/edit'>['params'] }) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()

  const editor = await getInvoiceEditor(id)
  if (!editor) notFound()
  // Issued invoices are immutable (blueprint 4.2 #3); the detail page arrives in week 3.
  if (editor.status !== 'draft') redirect('/invoices')

  return (
    <InvoiceEditor
      invoiceId={editor.id}
      version={editor.version}
      draft={editor.draft}
      contacts={editor.contacts}
    />
  )
}

export default function EditInvoicePage({ params }: PageProps<'/invoices/[id]/edit'>) {
  return (
    <>
      <PageHeader title="Draft invoice" />
      <Suspense
        fallback={<div className="h-[32rem] animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}
      >
        <EditInvoice params={params} />
      </Suspense>
    </>
  )
}
