// Invoice number: {TEMPLATE_CODE}/INV/{MMYY of issue date}/{sequence, at least 4 digits}.
// The sequence is per template and never resets, so numbers stay unique across months and years.

export const SEQUENCE_DIGITS = 4

/** `TMP`, `2026-12-05` -> `TMP/INV/1226/` */
export function invoiceNumberPrefix(templateCode: string, issueDate: string): string {
  const [year, month] = issueDate.split('-')
  return `${templateCode}/INV/${month}${year.slice(2)}/`
}

/** `TMP/INV/1226/`, 1 -> `TMP/INV/1226/0001` (mirrors the SQL `printf('%04d', ...)`). */
export function formatInvoiceNumber(prefix: string, sequence: number): string {
  return `${prefix}${String(sequence).padStart(SEQUENCE_DIGITS, '0')}`
}

/** Sequences are keyed by template id, so renaming a template code does not restart numbering. */
export function sequenceScope(templateId: string): string {
  return `template:${templateId}`
}
