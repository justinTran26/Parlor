import { describe, expect, it } from 'vitest'
import { addressOf, MAX_MISSES, messageLimit, perMinute } from './guard'

describe('limits', () => {
  it('lets a burst of taps through, then a steady few a second', () => {
    const allowed = messageLimit(0)
    const burst = Array.from({ length: 100 }, () => allowed(0)).filter(Boolean).length
    expect(burst).toBe(40)
    expect(allowed(50)).toBe(false)
    expect(Array.from({ length: 100 }, () => allowed(1050)).filter(Boolean).length).toBe(10)
  })

  it('counts wrong codes per address and forgets them after a minute', () => {
    const misses = perMinute(MAX_MISSES)
    for (let index = 0; index < MAX_MISSES; index++) misses.add('a', 0)
    expect(misses.full('a', 1000)).toBe(true)
    expect(misses.full('b', 1000)).toBe(false)
    expect(misses.full('a', 60_001)).toBe(false)
    // Visitors who can't be told apart are never counted against each other.
    for (let index = 0; index < 100; index++) misses.add(null, 0)
    expect(misses.full(null, 0)).toBe(false)
  })

  it('believes a forwarded address only from the host that writes it', () => {
    const request = { headers: { 'x-forwarded-for': '9.9.9.9, 1.1.1.1' }, socket: { remoteAddress: '5.5.5.5' } } as never
    expect(addressOf(request, false)).toBe('5.5.5.5')
    expect(addressOf(request, true)).toBe('9.9.9.9')
    // Behind a proxy on the same machine everyone looks alike, so nobody is counted.
    expect(addressOf({ headers: {}, socket: { remoteAddress: '::ffff:127.0.0.1' } } as never, false)).toBeNull()
    expect(addressOf({ headers: {}, socket: { remoteAddress: '127.0.0.1' } } as never, true)).toBeNull()
  })
})
