import { existsSync } from 'node:fs'
import { Redis } from '@upstash/redis'
import type { Room } from './room'

/** A table waits this long for its people after the last thing that happened at it. */
const TTL = 60 * 60 * 24 * 3

const releaseLock = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`

let client: Redis | null = null

function redis(): Redis {
  if (client) return client
  client = Redis.fromEnv()
  return client
}

/**
 * With no Redis settings, `npm run dev` keeps tables in this process instead. That is enough to
 * play locally; the live site always has Redis.
 */
const memory = (() => {
  if (!process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL && existsSync('.env.local')) {
    process.loadEnvFile('.env.local')
  }
  if (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) return null
  console.warn('No Redis settings found. Keeping tables in memory.')
  return new Map<string, string>()
})()

function memoryGet<T>(key: string): T | null {
  const raw = memory!.get(key)
  return raw === undefined ? null : (JSON.parse(raw) as T)
}

function roomKey(code: string) {
  return `parlor:room:${code}`
}

function seatKey(token: string) {
  return `parlor:seat:${token}`
}

function lockKey(code: string) {
  return `parlor:lock:${code}`
}

export async function readRoom(code: string): Promise<Room | null> {
  if (memory) return memoryGet<Room>(roomKey(code.toUpperCase()))
  return (await redis().get<Room>(roomKey(code.toUpperCase()))) ?? null
}

export async function readSeat(token: string): Promise<{ code: string; playerId: string } | null> {
  if (memory) return memoryGet(seatKey(token))
  return (await redis().get<{ code: string; playerId: string }>(seatKey(token))) ?? null
}

export async function writeRoom(room: Room, dropped: string[]) {
  if (memory) {
    memory.set(roomKey(room.code), JSON.stringify(room))
    for (const seat of room.seats) {
      if (seat.bot && !seat.away) continue
      memory.set(seatKey(seat.token), JSON.stringify({ code: room.code, playerId: seat.id }))
    }
    for (const token of dropped) memory.delete(seatKey(token))
    return
  }
  const pipe = redis().pipeline()
  pipe.set(roomKey(room.code), room, { ex: TTL })
  for (const seat of room.seats) {
    if (seat.bot && !seat.away) continue
    pipe.set(seatKey(seat.token), { code: room.code, playerId: seat.id }, { ex: TTL })
  }
  for (const token of dropped) pipe.del(seatKey(token))
  await pipe.exec()
}

export async function removeRoom(code: string, tokens: string[]) {
  if (memory) {
    memory.delete(roomKey(code))
    for (const token of tokens) memory.delete(seatKey(token))
    return
  }
  const pipe = redis().pipeline()
  pipe.del(roomKey(code))
  for (const token of tokens) pipe.del(seatKey(token))
  await pipe.exec()
}

export async function claimRoom(room: Room): Promise<boolean> {
  for (let attempt = 0; attempt < 8; attempt++) {
    room.code = randomCode()
    if (memory) {
      if (memory.has(roomKey(room.code))) continue
      await writeRoom(room, [])
      return true
    }
    const claimed = await redis().set(roomKey(room.code), room, { nx: true, ex: TTL })
    if (claimed !== 'OK') continue
    await writeRoom(room, [])
    return true
  }
  return false
}

export async function withLock<T>(code: string, work: () => Promise<T>): Promise<T> {
  const key = lockKey(code.toUpperCase())
  const token = crypto.randomUUID()
  if (memory) return memoryLock(key, work)
  for (let attempt = 0; attempt < 12; attempt++) {
    const claimed = await redis().set(key, token, { nx: true, ex: 5 })
    if (claimed === 'OK') {
      try {
        return await work()
      } finally {
        await redis().eval(releaseLock, [key], [token])
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 25 + attempt * 15))
  }
  throw new Error('The table is busy.')
}

function randomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let next = ''
  for (let i = 0; i < 4; i++) next += alphabet[Math.floor(Math.random() * alphabet.length)]
  return next
}

const held = new Map<string, Promise<unknown>>()

async function memoryLock<T>(key: string, work: () => Promise<T>): Promise<T> {
  const before = held.get(key) ?? Promise.resolve()
  const run = before.catch(() => undefined).then(work)
  held.set(key, run)
  try {
    return await run
  } finally {
    if (held.get(key) === run) held.delete(key)
  }
}
