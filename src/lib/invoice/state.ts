// Invoice state machine (blueprint 7.1). Every status change on the server goes through here.
import { AppError } from '@/lib/errors'

export type InvoiceStatus = 'draft' | 'issued' | 'sent' | 'partially_paid' | 'paid' | 'void'

const TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  draft: ['issued'],
  issued: ['sent', 'void'],
  sent: ['partially_paid', 'paid', 'void'],
  partially_paid: ['paid', 'void'],
  paid: [],
  void: [],
}

export function canTransition(from: InvoiceStatus, to: InvoiceStatus): boolean {
  return TRANSITIONS[from].includes(to)
}

export function assertTransition(from: InvoiceStatus, to: InvoiceStatus): void {
  if (!canTransition(from, to)) {
    throw new AppError('INVALID_TRANSITION', `Status ${from} tidak bisa diubah ke ${to}.`)
  }
}

/** Statuses a void may start from, for use in SQL guards. */
export const VOIDABLE_STATUSES = (Object.keys(TRANSITIONS) as InvoiceStatus[]).filter((status) =>
  canTransition(status, 'void'),
)
