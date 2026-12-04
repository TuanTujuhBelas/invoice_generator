import { describe, expect, it, vi } from 'vitest'

vi.mock('@opennextjs/cloudflare', () => ({ getCloudflareContext: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn() }))

const { retryDelayMs } = await import('./pdf')

describe('retryDelayMs', () => {
  it('honors Retry-After seconds, capped at 10 seconds', () => {
    expect(retryDelayMs('3', 0)).toBe(3000)
    expect(retryDelayMs('60', 0)).toBe(10_000)
  })

  it('backs off 2s then 5s without Retry-After', () => {
    expect(retryDelayMs(null, 0)).toBe(2000)
    expect(retryDelayMs(null, 1)).toBe(5000)
    expect(retryDelayMs('soon', 0)).toBe(2000)
  })
})
