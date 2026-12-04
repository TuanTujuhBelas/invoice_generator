import { Suspense } from 'react'
import { PageHeader } from '@/components/ui/page-header'
import { ContactListSkeleton } from '@/features/contacts/components/contact-list-skeleton'
import { CreateDraftButton, InvoiceList } from '@/features/invoices/components/invoice-list'
import { listInvoices } from '@/features/invoices/queries'

export const metadata = { title: 'Invoice' }

async function InvoiceResults() {
  const items = await listInvoices()
  return <InvoiceList items={items} />
}

export default function InvoicesPage() {
  return (
    <>
      <PageHeader
        title="Invoice"
        description="Draft dan invoice yang sudah terbit."
        actions={<CreateDraftButton />}
      />
      <Suspense fallback={<ContactListSkeleton />}>
        <InvoiceResults />
      </Suspense>
    </>
  )
}
