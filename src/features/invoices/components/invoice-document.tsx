// Built-in invoice template. Pure render (no hooks, no browser APIs) so the same component
// serves the live preview now and the Chromium PDF render later (blueprint 4.2 #1).
import type { DiscountType, InvoiceCalcResult } from '@/lib/calc/invoice'
import { formatBusinessDate } from '@/lib/format/date'
import { formatRupiah, formatScaledDecimal, PERCENT_DIGITS, QTY_DIGITS } from '@/lib/format/number'
import type { InvoiceContact } from '../queries'

export const A4_WIDTH_PX = 794
export const A4_HEIGHT_PX = 1123

export type InvoiceDocumentItem = {
  description: string
  unit: string | null
  qtyMilli: number
  unitPrice: number
}

export type InvoiceDocumentData = {
  number: string | null
  issueDate: string | null
  dueDate: string | null
  sender: InvoiceContact | null
  client: InvoiceContact | null
  items: InvoiceDocumentItem[]
  totals: InvoiceCalcResult
  discountType: DiscountType
  discountValue: number
  taxRateBp: number
  dppNum: number
  dppDen: number
  shippingAmount: number
  notes: string | null
}

function ContactBlock({ label, contact }: { label: string; contact: InvoiceContact | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">{label}</p>
      {contact ? (
        <>
          <p className="font-semibold">{contact.name}</p>
          {contact.address && <p className="whitespace-pre-line">{contact.address}</p>}
          {contact.email && <p>{contact.email}</p>}
          {contact.phone && <p>{contact.phone}</p>}
          {contact.npwp && <p>NPWP {contact.npwp}</p>}
        </>
      ) : (
        <p className="text-neutral-400">Belum dipilih</p>
      )}
    </div>
  )
}

function TotalRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-6 ${strong ? 'border-t border-neutral-900 pt-2 text-base font-semibold' : ''}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

export function InvoiceDocument({ data }: { data: InvoiceDocumentData }) {
  const { totals } = data
  const discountLabel =
    data.discountType === 'percent'
      ? `Diskon ${formatScaledDecimal(data.discountValue, PERCENT_DIGITS)}%`
      : 'Diskon'

  return (
    <article
      className="flex flex-col gap-8 bg-white p-14 text-[13px] leading-relaxed text-neutral-900"
      style={{ width: A4_WIDTH_PX, minHeight: A4_HEIGHT_PX }}
    >
      <header className="flex items-start justify-between gap-8">
        <ContactBlock label="Dari" contact={data.sender} />
        <div className="flex flex-col items-end gap-1 text-right">
          <h1 className="text-3xl font-bold tracking-tight">INVOICE</h1>
          <p className="font-medium">{data.number ?? 'DRAFT'}</p>
          {data.issueDate && <p>Tanggal: {formatBusinessDate(data.issueDate)}</p>}
          {data.dueDate && <p>Jatuh tempo: {formatBusinessDate(data.dueDate)}</p>}
        </div>
      </header>

      <ContactBlock label="Ditagihkan kepada" contact={data.client} />

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-neutral-900 text-left text-[11px] tracking-wide uppercase">
            <th className="w-8 py-2 font-semibold">No</th>
            <th className="py-2 font-semibold">Deskripsi</th>
            <th className="py-2 text-right font-semibold">Qty</th>
            <th className="py-2 pl-2 font-semibold">Satuan</th>
            <th className="py-2 text-right font-semibold">Harga</th>
            <th className="py-2 text-right font-semibold">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, index) => (
            <tr key={index} className="border-b border-neutral-200 align-top">
              <td className="py-2">{index + 1}</td>
              <td className="py-2 pr-4 whitespace-pre-line">{item.description || '-'}</td>
              <td className="py-2 text-right tabular-nums">
                {formatScaledDecimal(item.qtyMilli, QTY_DIGITS)}
              </td>
              <td className="py-2 pl-2">{item.unit ?? ''}</td>
              <td className="py-2 text-right tabular-nums">{formatRupiah(item.unitPrice)}</td>
              <td className="py-2 text-right tabular-nums">
                {formatRupiah(totals.lineTotals[index] ?? 0)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="ml-auto flex w-80 flex-col gap-1.5">
        <TotalRow label="Subtotal" value={formatRupiah(totals.subtotal)} />
        {totals.discountTotal > 0 && (
          <TotalRow label={discountLabel} value={`-${formatRupiah(totals.discountTotal)}`} />
        )}
        {data.shippingAmount > 0 && (
          <TotalRow label="Ongkos kirim" value={formatRupiah(data.shippingAmount)} />
        )}
        {data.taxRateBp > 0 && (
          <>
            <TotalRow
              label={`DPP ${data.dppNum}/${data.dppDen}`}
              value={formatRupiah(totals.dppAmount)}
            />
            <TotalRow
              label={`PPN ${formatScaledDecimal(data.taxRateBp, PERCENT_DIGITS)}%`}
              value={formatRupiah(totals.taxAmount)}
            />
          </>
        )}
        <TotalRow label="Total" value={formatRupiah(totals.grandTotal)} strong />
      </section>

      {data.notes && (
        <section className="flex flex-col gap-1">
          <p className="text-[11px] font-semibold tracking-wide text-neutral-500 uppercase">Catatan</p>
          <p className="whitespace-pre-line">{data.notes}</p>
        </section>
      )}
    </article>
  )
}
