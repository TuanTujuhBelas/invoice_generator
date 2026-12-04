import { FilePlus2, FileText } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { formatBusinessDate } from '@/lib/format/date'
import { formatRupiah } from '@/lib/format/number'
import { createDraft } from '../actions'
import type { InvoiceListItem } from '../queries'
import { StatusBadge } from './status-badge'

export function CreateDraftButton({ variant }: { variant?: 'primary' | 'secondary' }) {
  return (
    <form action={createDraft}>
      <Button type="submit" variant={variant}>
        <FilePlus2 className="size-4" aria-hidden />
        Buat invoice
      </Button>
    </form>
  )
}

export function InvoiceList({ items }: { items: InvoiceListItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="Belum ada invoice"
        description="Buat invoice pertama Anda."
        action={<CreateDraftButton />}
      />
    )
  }

  return (
    <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
      {items.map((invoice) => {
        const title = invoice.number ?? 'Draft tanpa nomor'
        return (
          <li key={invoice.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex items-center gap-2">
                <Link
                  href={
                    invoice.status === 'draft' ? `/invoices/${invoice.id}/edit` : `/invoices/${invoice.id}`
                  }
                  className="truncate font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                >
                  {title}
                </Link>
                <StatusBadge status={invoice.status} />
              </div>
              <p className="truncate text-sm text-zinc-500">
                {invoice.clientName ?? 'Klien belum dipilih'}
                {invoice.issueDate && ` · ${formatBusinessDate(invoice.issueDate)}`}
              </p>
            </div>
            <p className="font-medium text-zinc-900 tabular-nums dark:text-zinc-100">
              {formatRupiah(invoice.grandTotal)}
            </p>
          </li>
        )
      })}
    </ul>
  )
}
