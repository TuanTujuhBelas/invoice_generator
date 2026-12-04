import { BUSINESS_TIME_ZONE } from '@/lib/config'

const DATE_PARTS_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const LONG_DATE_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** Today's business date (WITA) as `YYYY-MM-DD`. */
export function businessToday(now: Date = new Date()): string {
  return DATE_PARTS_FORMAT.format(now)
}

/** `2026-12-05` -> `5 Desember 2026`. Business dates carry no time zone, so format them as UTC. */
export function formatBusinessDate(isoDate: string): string {
  return LONG_DATE_FORMAT.format(new Date(`${isoDate}T00:00:00Z`))
}

const DATE_TIME_FORMAT = new Intl.DateTimeFormat('id-ID', {
  timeZone: BUSINESS_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** System timestamp (ISO UTC) shown in business time: `5 Des 2026, 14.30`. */
export function formatDateTime(isoTimestamp: string): string {
  return DATE_TIME_FORMAT.format(new Date(isoTimestamp))
}
