'use client'

import { Plus, Trash2 } from 'lucide-react'
import type { FieldArrayWithId, UseFormRegister } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { INPUT_CLASS_NAME } from '@/components/ui/form-field'
import { MAX_INVOICE_ITEMS } from '@/lib/config'
import { formatRupiah } from '@/lib/format/number'
import type { InvoiceFormErrors, InvoiceFormValues } from '../form-values'

type LineItemsEditorProps = {
  fields: FieldArrayWithId<InvoiceFormValues, 'items', 'key'>[]
  register: UseFormRegister<InvoiceFormValues>
  errors: InvoiceFormErrors
  lineTotals: number[]
  onAdd: () => void
  onRemove: (index: number) => void
  onMoneyBlur: (name: `items.${number}.unitPrice`) => void
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="text-xs text-red-700 dark:text-red-400">
      {message}
    </p>
  )
}

export function LineItemsEditor({
  fields,
  register,
  errors,
  lineTotals,
  onAdd,
  onRemove,
  onMoneyBlur,
}: LineItemsEditorProps) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium text-zinc-800 dark:text-zinc-200">Item</legend>
      <ol className="flex flex-col gap-3">
        {fields.map((field, index) => {
          const qtyError = errors[`items.${index}.qty`]
          const priceError = errors[`items.${index}.unitPrice`]
          return (
            <li
              key={field.key}
              className="grid grid-cols-6 gap-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800"
            >
              <label className="sr-only" htmlFor={`items-${index}-description`}>
                Deskripsi item {index + 1}
              </label>
              <textarea
                id={`items-${index}-description`}
                rows={2}
                placeholder="Deskripsi"
                className={`${INPUT_CLASS_NAME} col-span-6 py-2`}
                {...register(`items.${index}.description`)}
              />
              <div className="col-span-2 flex flex-col gap-1">
                <label className="text-xs text-zinc-500" htmlFor={`items-${index}-qty`}>
                  Qty
                </label>
                <input
                  id={`items-${index}-qty`}
                  inputMode="decimal"
                  aria-invalid={qtyError ? true : undefined}
                  aria-describedby={qtyError ? `items-${index}-qty-error` : undefined}
                  className={INPUT_CLASS_NAME}
                  {...register(`items.${index}.qty`)}
                />
                <FieldError id={`items-${index}-qty-error`} message={qtyError} />
              </div>
              <div className="col-span-1 flex flex-col gap-1">
                <label className="text-xs text-zinc-500" htmlFor={`items-${index}-unit`}>
                  Satuan
                </label>
                <input
                  id={`items-${index}-unit`}
                  placeholder="pcs"
                  className={INPUT_CLASS_NAME}
                  {...register(`items.${index}.unit`)}
                />
              </div>
              <div className="col-span-3 flex flex-col gap-1">
                <label className="text-xs text-zinc-500" htmlFor={`items-${index}-price`}>
                  Harga satuan (Rp)
                </label>
                <input
                  id={`items-${index}-price`}
                  inputMode="numeric"
                  placeholder="0"
                  aria-invalid={priceError ? true : undefined}
                  aria-describedby={priceError ? `items-${index}-price-error` : undefined}
                  className={INPUT_CLASS_NAME}
                  {...register(`items.${index}.unitPrice`, {
                    onBlur: () => onMoneyBlur(`items.${index}.unitPrice`),
                  })}
                />
                <FieldError id={`items-${index}-price-error`} message={priceError} />
              </div>
              <div className="col-span-6 flex items-center justify-between">
                <p className="text-sm text-zinc-600 tabular-nums dark:text-zinc-400">
                  Jumlah: {formatRupiah(lineTotals[index] ?? 0)}
                </p>
                <Button
                  variant="danger"
                  onClick={() => onRemove(index)}
                  disabled={fields.length === 1}
                  aria-label={`Hapus item ${index + 1}`}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
            </li>
          )
        })}
      </ol>
      <Button
        variant="secondary"
        className="self-start"
        onClick={onAdd}
        disabled={fields.length >= MAX_INVOICE_ITEMS}
      >
        <Plus className="size-4" aria-hidden />
        Tambah item
      </Button>
    </fieldset>
  )
}
