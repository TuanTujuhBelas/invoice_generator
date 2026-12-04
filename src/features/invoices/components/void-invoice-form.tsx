'use client'

import { Ban, LoaderCircle } from 'lucide-react'
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { FormField, INPUT_CLASS_NAME } from '@/components/ui/form-field'
import { voidInvoice, type VoidFormState } from '../lifecycle-actions'

export function VoidInvoiceForm({ invoiceId }: { invoiceId: string }) {
  const [state, formAction, pending] = useActionState<VoidFormState, FormData>(
    voidInvoice.bind(null, invoiceId),
    {},
  )

  return (
    <details className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-red-700 dark:text-red-400">
        <Ban className="size-4" aria-hidden />
        Batalkan invoice
      </summary>
      <form action={formAction} className="mt-3 flex flex-col gap-3">
        <p className="text-sm text-zinc-500">
          Nomor invoice tidak akan dipakai ulang. Untuk koreksi, buat invoice baru.
        </p>
        <FormField id="reason" label="Alasan pembatalan" errors={state.message ? [state.message] : undefined}>
          {(describedBy, invalid) => (
            <textarea
              id="reason"
              name="reason"
              rows={2}
              required
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className={`${INPUT_CLASS_NAME} py-2`}
            />
          )}
        </FormField>
        <Button type="submit" variant="danger" disabled={pending} className="self-start">
          {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Ban className="size-4" aria-hidden />}
          Batalkan
        </Button>
      </form>
    </details>
  )
}
