'use client'

import { LoaderCircle, Stamp } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { Button } from '@/components/ui/button'
import { issueInvoice } from '../lifecycle-actions'

type IssueInvoiceButtonProps = {
  invoiceId: string
  version: number
  /** False while autosave still has unsaved changes. */
  canIssue: boolean
}

export function IssueInvoiceButton({ invoiceId, version, canIssue }: IssueInvoiceButtonProps) {
  // One key per editor session: a double click or a retry replays the same issue result.
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const [messages, setMessages] = useState<string[]>([])
  const [isPending, startTransition] = useTransition()
  const router = useRouter()

  function issue() {
    if (!window.confirm('Terbitkan invoice ini? Setelah terbit, isinya tidak bisa diubah.')) return
    setMessages([])
    startTransition(async () => {
      const result = await issueInvoice(invoiceId, version, idempotencyKey)
      if (result.status === 'issued') {
        router.push(`/invoices/${invoiceId}`)
      } else if (result.status === 'invalid') {
        setMessages(result.messages)
      } else if (result.status === 'conflict') {
        setMessages(['Invoice baru saja berubah. Muat ulang halaman lalu coba lagi.'])
      } else {
        setMessages(['Gagal menerbitkan invoice. Silakan coba lagi.'])
      }
    })
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <Button onClick={issue} disabled={!canIssue || isPending}>
        {isPending ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
        ) : (
          <Stamp className="size-4" aria-hidden />
        )}
        {isPending ? 'Menerbitkan...' : 'Terbitkan'}
      </Button>
      {messages.length > 0 && (
        <ul role="alert" className="flex flex-col gap-0.5 text-right text-sm text-red-700 dark:text-red-400">
          {messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
