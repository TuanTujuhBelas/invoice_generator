'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { A4_WIDTH_PX } from './invoice-document'

/** Scales the fixed-width A4 document down to the available width (blueprint 10.3). */
export function InvoicePreview({ children }: { children: ReactNode }) {
  const frameRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [pageHeight, setPageHeight] = useState(0)

  useEffect(() => {
    const frame = frameRef.current
    const page = pageRef.current
    if (!frame || !page) return
    const observer = new ResizeObserver(() => {
      setScale(Math.min(1, frame.clientWidth / A4_WIDTH_PX))
      setPageHeight(page.offsetHeight)
    })
    observer.observe(frame)
    observer.observe(page)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={frameRef} className="w-full" aria-label="Pratinjau invoice">
      <div
        className="overflow-hidden rounded-lg border border-zinc-200 shadow-sm dark:border-zinc-800"
        style={{ width: A4_WIDTH_PX * scale, height: pageHeight ? pageHeight * scale : undefined }}
      >
        <div ref={pageRef} style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          {children}
        </div>
      </div>
    </div>
  )
}
