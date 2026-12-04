import type { InvoiceDraftInput } from '@/lib/validation/invoice'

/** Why a draft cannot be issued yet, in user-facing Indonesian. Empty means it can be issued. */
export function issueProblems(draft: InvoiceDraftInput): string[] {
  const problems: string[] = []
  if (!draft.senderId) problems.push('Pilih pengirim.')
  if (!draft.clientId) problems.push('Pilih klien.')
  if (!draft.issueDate) problems.push('Isi tanggal invoice.')
  if (draft.issueDate && draft.dueDate && draft.dueDate < draft.issueDate) {
    problems.push('Jatuh tempo tidak boleh sebelum tanggal invoice.')
  }
  if (draft.items.length === 0) problems.push('Tambahkan minimal satu item.')
  draft.items.forEach((item, index) => {
    if (!item.description) problems.push(`Item ${index + 1} belum punya deskripsi.`)
  })
  return problems
}
