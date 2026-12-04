import { FilePlus2, FileText } from 'lucide-react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import type { Invoice } from '@/lib/db/schema'
import { formatBusinessDate } from '@/lib/format/date'
import { formatRupiah } from '@/lib/format/number'
import { createDraft } from '../actions'
import type { InvoiceListItem } from '../queries'

const STATUS_LABELS: Record<Invoice['status'], string> = {
  draft: 'Draft',
  issued: 'Terbit',
  sent: 'Terkirim',
  partially_paid: 'Dibayar sebagian',
  paid: 'Lunas',
  void: 'Batal',
}

const STATUS_CLASS: Record<Invoice['status'], string> = {
  draft: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  issued: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  sent: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  partially_paid: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  paid: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  void: 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300',
}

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
                {invoice.status === 'draft' ? (
                  <Link
                    href={`/invoices/${invoice.id}/edit`}
                    className="truncate font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                  >
                    {title}
                  </Link>
                ) : (
                  <span className="truncate font-medium text-zinc-900 dark:text-zinc-100">{title}</span>
                )}
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_CLASS[invoice.status]}`}>
                  {STATUS_LABELS[invoice.status]}
                </span>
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
