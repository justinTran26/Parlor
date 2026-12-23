import type { IncomingMessage } from 'node:http'

/** Limits that keep one visitor from spoiling the tables for everyone else. */

/** The largest message a table takes. The longest real one, a chat line, is well under 1 KB. */
export const MAX_MESSAGE = 16 * 1024
/** Sockets open at once from one address: roomy enough for a full house on one Wi-Fi. */
export const MAX_SOCKETS = 100
/** Codes that lead nowhere, per address, per minute. Enough for typos, far too few to go fishing. */
export const MAX_MISSES = 30
/** Tables opened per address, per minute. */
export const MAX_TABLES = 30

const BURST = 40
const PER_SECOND = 10

/** Lets quick taps through, and stops a script: a burst of messages, then a steady few a second. */
export function messageLimit(now = Date.now()) {
  let left = BURST
  let last = now
  return (at = Date.now()) => {
    left = Math.min(BURST, left + (Math.max(0, at - last) / 1000) * PER_SECOND)
    last = at
    if (left < 1) return false
    left -= 1
    return true
  }
}

/** Counts something per address over a minute, forgetting addresses as their minute ends. */
export function perMinute(max: number) {
  const counts = new Map<string, { count: number; until: number }>()
  const read = (address: string, now: number) => {
    const entry = counts.get(address)
    return entry && entry.until > now ? entry : null
  }
  return {
    full(address: string | null, now = Date.now()) {
      return address !== null && (read(address, now)?.count ?? 0) >= max
    },
    add(address: string | null, now = Date.now()) {
      if (address === null) return
      const entry = read(address, now)
      if (entry) {
        entry.count += 1
        return
      }
      if (counts.size > 5000) for (const [key, old] of counts) if (old.until <= now) counts.delete(key)
      counts.set(address, { count: 1, until: now + 60_000 })
    },
  }
}

/**
 * Who a socket belongs to. On Vercel every visitor arrives through its proxy, which writes the
 * real address in a header; anywhere else that header could be made up, so it is ignored.
 * Null when it can't be told, and then nobody is counted against anybody else. That includes
 * connections from the same machine: a proxy in front of the server would make everyone look alike.
 */
export function addressOf(request: Pick<IncomingMessage, 'headers' | 'socket'>, onVercel: boolean): string | null {
  if (!onVercel) {
    const address = request.socket.remoteAddress ?? ''
    return address === '' || address === '::1' || /^(::ffff:)?127\./.test(address) ? null : address
  }
  const header = request.headers['x-real-ip'] ?? request.headers['x-forwarded-for']
  const value = (Array.isArray(header) ? header[0] : header)?.split(',')[0].trim()
  return value || null
}
