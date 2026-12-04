import type { InvoiceStatus } from '@/lib/invoice/state'

const STATUS_LABELS: Record<InvoiceStatus, string> = {
  draft: 'Draft',
  issued: 'Terbit',
  sent: 'Terkirim',
  partially_paid: 'Dibayar sebagian',
  paid: 'Lunas',
  void: 'Batal',
}

const STATUS_CLASS: Record<InvoiceStatus, string> = {
  draft: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  issued: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  sent: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  partially_paid: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  paid: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  void: 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300',
}

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_CLASS[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}
