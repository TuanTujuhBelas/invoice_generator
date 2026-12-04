'use client'

import { useEffect, useRef, useState } from 'react'
import type { InvoiceDraftInput } from '@/lib/validation/invoice'
import { saveDraft } from '../actions'

export type AutosaveStatus = 'saved' | 'pending' | 'saving' | 'error' | 'conflict' | 'invalid'

const DEBOUNCE_MS = 800
const RETRY_MS = 5000

type Phase =
  | { kind: 'idle' }
  | { kind: 'saving' }
  | { kind: 'error' }
  | { kind: 'conflict' }
  | { kind: 'rejected'; key: string }

/**
 * Debounced autosave with optimistic locking (blueprint 7.2 / 7.3).
 * `input` is null while the form has field errors; nothing is sent until it is valid again.
 * Saves are serialized: a change made while a save is in flight is sent right after it.
 */
export function useAutosave(
  invoiceId: string,
  initialVersion: number,
  input: InvoiceDraftInput | null,
): { status: AutosaveStatus; version: number } {
  const key = input ? JSON.stringify(input) : null
  const [savedKey, setSavedKey] = useState(key)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [version, setVersion] = useState(initialVersion)
  const versionRef = useRef(initialVersion)

  const isBlocked = phase.kind === 'saving' || phase.kind === 'conflict'
  const isRejected = phase.kind === 'rejected' && phase.key === key
  const needsSave = key !== null && key !== savedKey && !isBlocked && !isRejected

  useEffect(() => {
    if (!needsSave || key === null) return
    const timer = setTimeout(
      async () => {
        setPhase({ kind: 'saving' })
        const draft = JSON.parse(key) as InvoiceDraftInput
        const result = await saveDraft(invoiceId, versionRef.current, draft).catch(
          () => ({ status: 'error' }) as const,
        )
        if (result.status === 'saved') {
          versionRef.current = result.version
          setVersion(result.version)
          setSavedKey(key)
          setPhase({ kind: 'idle' })
        } else if (result.status === 'conflict') {
          setPhase({ kind: 'conflict' })
        } else if (result.status === 'invalid') {
          setPhase({ kind: 'rejected', key })
        } else {
          setPhase({ kind: 'error' })
        }
      },
      phase.kind === 'error' ? RETRY_MS : DEBOUNCE_MS,
    )
    return () => clearTimeout(timer)
  }, [needsSave, key, invoiceId, phase.kind])

  const status: AutosaveStatus =
    phase.kind === 'conflict'
      ? 'conflict'
      : key === null || isRejected
        ? 'invalid'
        : phase.kind === 'saving'
          ? 'saving'
          : phase.kind === 'error'
            ? 'error'
            : key !== savedKey
              ? 'pending'
              : 'saved'

  const hasUnsavedChanges = status !== 'saved'
  useEffect(() => {
    if (!hasUnsavedChanges) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsavedChanges])

  return { status, version }
}
