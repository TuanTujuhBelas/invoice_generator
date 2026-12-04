import { CircleAlert, CircleCheck, CloudOff, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { AutosaveStatus as Status } from '../hooks/use-autosave'

const STATUS_VIEW: Record<Status, { icon: LucideIcon; label: string; className: string; spin?: boolean }> = {
  saved: { icon: CircleCheck, label: 'Tersimpan', className: 'text-emerald-700 dark:text-emerald-400' },
  pending: { icon: LoaderCircle, label: 'Menyimpan...', className: 'text-zinc-500', spin: true },
  saving: { icon: LoaderCircle, label: 'Menyimpan...', className: 'text-zinc-500', spin: true },
  error: {
    icon: CloudOff,
    label: 'Belum tersimpan, akan dicoba lagi',
    className: 'text-amber-700 dark:text-amber-400',
  },
  invalid: {
    icon: CircleAlert,
    label: 'Belum tersimpan, periksa isian yang ditandai',
    className: 'text-amber-700 dark:text-amber-400',
  },
  conflict: {
    icon: TriangleAlert,
    label: 'Invoice diubah di tab lain. Muat ulang halaman.',
    className: 'text-red-700 dark:text-red-400',
  },
}

export function AutosaveStatus({ status }: { status: Status }) {
  const { icon: Icon, label, className, spin } = STATUS_VIEW[status]
  return (
    <p role="status" aria-live="polite" className={`flex items-center gap-1.5 text-sm ${className}`}>
      <Icon className={`size-4 shrink-0 ${spin ? 'animate-spin' : ''}`} aria-hidden />
      {label}
    </p>
  )
}
