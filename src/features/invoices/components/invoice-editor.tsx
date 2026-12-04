'use client'

import { Eye, PencilLine, Trash2, UserPlus } from 'lucide-react'
import Link from 'next/link'
import { useDeferredValue, useMemo, useState } from 'react'
import { useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { FormField, INPUT_CLASS_NAME, TextInput } from '@/components/ui/form-field'
import { calculateInvoice, type InvoiceCalcResult } from '@/lib/calc/invoice'
import { formatGrouped, formatRupiah, parseRupiah } from '@/lib/format/number'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'
import { deleteDraft } from '../actions'
import {
  DPP_PRESETS,
  EMPTY_ITEM,
  toDraftInput,
  toFormValues,
  type InvoiceFormValues,
} from '../form-values'
import { useAutosave } from '../hooks/use-autosave'
import type { InvoiceContact } from '../queries'
import { AutosaveStatus } from './autosave-status'
import { InvoiceDocument, type InvoiceDocumentData } from './invoice-document'
import { InvoicePreview } from './invoice-preview'
import { LineItemsEditor } from './line-items-editor'

type MoneyField = 'shippingAmount' | 'discountValue' | `items.${number}.unitPrice`

type InvoiceEditorProps = {
  invoiceId: string
  version: number
  draft: InvoiceDraftInput
  contacts: InvoiceContact[]
}

const EMPTY_TOTALS: InvoiceCalcResult = {
  lineTotals: [],
  subtotal: 0,
  discountTotal: 0,
  net: 0,
  taxableBase: 0,
  dppAmount: 0,
  taxAmount: 0,
  grandTotal: 0,
}

function safeTotals(input: InvoiceDraftInput): InvoiceCalcResult {
  try {
    return calculateInvoice(input)
  } catch {
    // Only reachable with absurdly large numbers; the server rejects those on save.
    return EMPTY_TOTALS
  }
}

const errorList = (message?: string) => (message ? [message] : undefined)

export function InvoiceEditor({ invoiceId, version, draft, contacts }: InvoiceEditorProps) {
  const [defaultValues] = useState(() => toFormValues(draft))
  const [view, setView] = useState<'form' | 'preview'>('form')
  const { control, register, getValues, setValue } = useForm<InvoiceFormValues>({ defaultValues })
  const { fields, append, remove } = useFieldArray({ control, name: 'items', keyName: 'key' })

  // Every field has a default, so the watched value is always complete.
  const values = useWatch({ control }) as InvoiceFormValues
  const deferredValues = useDeferredValue(values)
  const { input, errors } = useMemo(() => toDraftInput(deferredValues), [deferredValues])
  const isValid = Object.keys(errors).length === 0
  const status = useAutosave(invoiceId, version, isValid ? input : null)

  const totals = useMemo(() => safeTotals(input), [input])
  const documentData = useMemo<InvoiceDocumentData>(
    () => ({
      number: null,
      issueDate: input.issueDate,
      dueDate: input.dueDate,
      sender: contacts.find((contact) => contact.id === input.senderId) ?? null,
      client: contacts.find((contact) => contact.id === input.clientId) ?? null,
      items: input.items,
      totals,
      discountType: input.discountType,
      discountValue: input.discountValue,
      taxRateBp: input.taxRateBp,
      dppNum: input.dppNum,
      dppDen: input.dppDen,
      shippingAmount: input.shippingAmount,
      notes: input.notes,
    }),
    [input, totals, contacts],
  )

  const clients = contacts.filter((contact) => contact.type === 'client')
  const senders = contacts.filter((contact) => contact.type === 'sender')

  function reformatMoney(name: MoneyField) {
    const raw = getValues(name)
    if (typeof raw !== 'string' || raw.trim() === '') return
    const parsed = parseRupiah(raw)
    if (parsed !== null) setValue(name, formatGrouped(parsed))
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AutosaveStatus status={status} />
        <form
          action={deleteDraft.bind(null, invoiceId)}
          onSubmit={(event) => {
            if (!window.confirm('Hapus draft ini?')) event.preventDefault()
          }}
        >
          <Button type="submit" variant="danger">
            <Trash2 className="size-4" aria-hidden />
            Hapus draft
          </Button>
        </form>
      </div>

      <div role="tablist" aria-label="Tampilan" className="grid grid-cols-2 gap-1 lg:hidden">
        {[
          { id: 'form', label: 'Isi', icon: PencilLine },
          { id: 'preview', label: 'Pratinjau', icon: Eye },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={view === tab.id}
            onClick={() => setView(tab.id as 'form' | 'preview')}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-lg text-sm font-medium ${
              view === tab.id
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'bg-white text-zinc-700 dark:bg-zinc-900 dark:text-zinc-300'
            }`}
          >
            <tab.icon className="size-4" aria-hidden />
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          noValidate
          onSubmit={(event) => event.preventDefault()}
          className={`flex flex-col gap-6 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900 ${
            view === 'form' ? '' : 'hidden lg:flex'
          }`}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="senderId" label="Pengirim">
              {(describedBy) => (
                <select id="senderId" aria-describedby={describedBy} className={INPUT_CLASS_NAME} {...register('senderId')}>
                  <option value="">Pilih pengirim</option>
                  {senders.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            <FormField id="clientId" label="Klien">
              {(describedBy) => (
                <select id="clientId" aria-describedby={describedBy} className={INPUT_CLASS_NAME} {...register('clientId')}>
                  <option value="">Pilih klien</option>
                  {clients.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
            <Link
              href="/contacts/new"
              className="flex items-center gap-1.5 text-sm text-zinc-600 hover:underline sm:col-span-2 dark:text-zinc-400"
            >
              <UserPlus className="size-4" aria-hidden />
              Tambah kontak baru
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="issueDate" label="Tanggal invoice">
              {(describedBy) => (
                <TextInput id="issueDate" type="date" aria-describedby={describedBy} {...register('issueDate')} />
              )}
            </FormField>
            <FormField id="dueDate" label="Jatuh tempo">
              {(describedBy) => (
                <TextInput id="dueDate" type="date" aria-describedby={describedBy} {...register('dueDate')} />
              )}
            </FormField>
          </div>

          <LineItemsEditor
            fields={fields}
            register={register}
            errors={errors}
            lineTotals={totals.lineTotals}
            onAdd={() => append({ ...EMPTY_ITEM })}
            onRemove={remove}
            onMoneyBlur={reformatMoney}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="discountType" label="Diskon">
              {(describedBy) => (
                <select id="discountType" aria-describedby={describedBy} className={INPUT_CLASS_NAME} {...register('discountType')}>
                  <option value="none">Tanpa diskon</option>
                  <option value="percent">Persen (%)</option>
                  <option value="fixed">Nominal (Rp)</option>
                </select>
              )}
            </FormField>
            {values.discountType !== 'none' && (
              <FormField
                id="discountValue"
                label={values.discountType === 'percent' ? 'Nilai diskon (%)' : 'Nilai diskon (Rp)'}
                errors={errorList(errors.discountValue)}
              >
                {(describedBy, invalid) => (
                  <TextInput
                    id="discountValue"
                    inputMode={values.discountType === 'percent' ? 'decimal' : 'numeric'}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    {...register('discountValue', {
                      onBlur: () => {
                        if (getValues('discountType') === 'fixed') reformatMoney('discountValue')
                      },
                    })}
                  />
                )}
              </FormField>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="shippingAmount" label="Ongkos kirim (Rp)" errors={errorList(errors.shippingAmount)}>
              {(describedBy, invalid) => (
                <TextInput
                  id="shippingAmount"
                  inputMode="numeric"
                  placeholder="0"
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  {...register('shippingAmount', { onBlur: () => reformatMoney('shippingAmount') })}
                />
              )}
            </FormField>
            <label className="flex min-h-11 items-center gap-2 self-end text-sm text-zinc-800 dark:text-zinc-200">
              <input type="checkbox" className="size-4" {...register('shippingTaxable')} />
              Ongkir dikenakan PPN
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="taxRate" label="Tarif PPN (%)" errors={errorList(errors.taxRate)}>
              {(describedBy, invalid) => (
                <TextInput
                  id="taxRate"
                  inputMode="decimal"
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  {...register('taxRate')}
                />
              )}
            </FormField>
            <FormField id="dppPreset" label="Dasar pengenaan pajak">
              {(describedBy) => (
                <select id="dppPreset" aria-describedby={describedBy} className={INPUT_CLASS_NAME} {...register('dppPreset')}>
                  {Object.entries(DPP_PRESETS).map(([key, preset]) => (
                    <option key={key} value={key}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          </div>

          <FormField id="notes" label="Catatan">
            {(describedBy) => (
              <textarea
                id="notes"
                rows={3}
                aria-describedby={describedBy}
                className={`${INPUT_CLASS_NAME} py-2`}
                {...register('notes')}
              />
            )}
          </FormField>

          <p className="flex justify-between border-t border-zinc-200 pt-4 font-semibold dark:border-zinc-800">
            <span>Total</span>
            <span className="tabular-nums">{formatRupiah(totals.grandTotal)}</span>
          </p>
        </form>

        <div className={`lg:sticky lg:top-6 lg:self-start ${view === 'preview' ? '' : 'hidden lg:block'}`}>
          <InvoicePreview>
            <InvoiceDocument data={documentData} />
          </InvoicePreview>
        </div>
      </div>
    </div>
  )
}
