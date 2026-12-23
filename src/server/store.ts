import { AsyncLocalStorage } from 'node:async_hooks'
import { existsSync } from 'node:fs'
import { Redis } from '@upstash/redis'
import type { Room } from './room'

/** A table waits this long for its people after the last thing that happened at it. */
const TTL = 60 * 60 * 24 * 3

/**
 * Upstash bills every command, those inside a script too, and its free plan has a monthly limit.
 * So a move costs one of these scripts (three commands) and nothing else.
 *
 * Saves a table only if it is still at the version the change started from. If the same save
 * arrives twice (the client tries again after a lost answer), the second one is already done.
 */
const saveIfSame = `
local now = redis.call("GET", KEYS[1])
if now == ARGV[2] then return 1 end
if not now or cjson.decode(now).version ~= tonumber(ARGV[1]) then return 0 end
redis.call("SET", KEYS[1], ARGV[2], "EX", ARGV[3])
return 1
`
const removeIfSame = `
local now = redis.call("GET", KEYS[1])
if not now then return 1 end
if cjson.decode(now).version ~= tonumber(ARGV[1]) then return 0 end
redis.call("DEL", KEYS[1])
return 1
`

/** Tables as this process last read or saved them. A save checks the copy is still current. */
const copies = new Map<string, { version: number; text: string }>()
function keepCopy(code: string, version: number, text: string) {
  if (copies.size > 500) copies.clear()
  copies.set(code, { version, text })
}

/**
 * When this process last wrote each seat's key. The key never changes, so it only needs writing
 * again now and then to keep it from expiring, not on every move.
 */
const seatKeys = new Map<string, number>()
const SEAT_REFRESH_MS = 1000 * 60 * 60 * 12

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
  const key = code.toUpperCase()
  const current = changing.getStore()
  const change = current?.code === key ? current : null
  const copy = copies.get(key)
  if (change?.trust && copy) {
    change.fromCopy = true
    change.base = copy.version
    return JSON.parse(copy.text) as Room
  }
  const room = (await redis().get<Room>(roomKey(key))) ?? null
  if (change) change.base = room?.version ?? null
  // A plain read can arrive after a newer save from here.
  if (!room) copies.delete(key)
  else if (change || room.version >= (copies.get(key)?.version ?? 0)) keepCopy(key, room.version, JSON.stringify(room))
  return room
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
  const change = changing.getStore()
  const text = JSON.stringify(room)
  if (change?.code === room.code && change.base !== null) {
    if (!(await redis().eval(saveIfSame, [roomKey(room.code)], [String(change.base), text, String(TTL)]))) throw new Stale()
    change.wrote = true
  } else {
    await redis().set(roomKey(room.code), text, { ex: TTL })
  }
  keepCopy(room.code, room.version, text)
  await writeSeats(room, dropped)
}

/** Seat keys lead a player back to their table. */
async function writeSeats(room: Room, dropped: string[]) {
  const now = Date.now()
  const due = room.seats.filter((seat) => (!seat.bot || seat.away) && now - (seatKeys.get(seat.token) ?? 0) >= SEAT_REFRESH_MS)
  if (due.length === 0 && dropped.length === 0) return
  const pipe = redis().pipeline()
  for (const seat of due) pipe.set(seatKey(seat.token), { code: room.code, playerId: seat.id }, { ex: TTL })
  if (dropped.length > 0) pipe.del(...dropped.map(seatKey))
  await pipe.exec()
  // Noted only once they are stored. A long-lived process starts the list afresh now and then.
  if (seatKeys.size > 5000) seatKeys.clear()
  for (const seat of due) seatKeys.set(seat.token, now)
  for (const token of dropped) seatKeys.delete(token)
}

export async function removeRoom(code: string, tokens: string[]) {
  if (memory) {
    memory.delete(roomKey(code))
    for (const token of tokens) memory.delete(seatKey(token))
    return
  }
  const change = changing.getStore()
  if (change?.code === code && change.base !== null) {
    if (!(await redis().eval(removeIfSame, [roomKey(code)], [String(change.base)]))) throw new Stale()
    change.wrote = true
  } else {
    await redis().del(roomKey(code))
  }
  copies.delete(code)
  if (tokens.length > 0) await redis().del(...tokens.map(seatKey))
  for (const token of tokens) seatKeys.delete(token)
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
    keepCopy(room.code, room.version, JSON.stringify(room))
    await writeSeats(room, [])
    return true
  }
  return false
}

/** The table being changed right now, so a write can tell that nobody else changed it meanwhile. */
interface Change {
  code: string
  /** Start from the copy kept here, if there is one, rather than reading it again. */
  trust: boolean
  fromCopy: boolean
  wrote: boolean
  /** The version the change started from. */
  base: number | null
}

const changing = new AsyncLocalStorage<Change>()

/** Another copy of the server changed the table first. */
class Stale extends Error {}

/**
 * Runs a change to one table with nothing else changing it. Within this process changes queue up.
 * Against other copies of the server, the write only goes through if the table is still the one
 * the change started from; if not, `work` runs again on the new one, so it must do nothing but
 * read, change and write the table.
 */
export async function withLock<T>(code: string, work: () => Promise<T>): Promise<T> {
  const key = lockKey(code.toUpperCase())
  if (memory) return memoryLock(key, work)
  return memoryLock(key, async () => {
    for (let attempt = 0; attempt < 12; attempt++) {
      const change: Change = { code: code.toUpperCase(), trust: attempt === 0, fromCopy: false, wrote: false, base: null }
      try {
        const result = await changing.run(change, work)
        // A refusal ("Wait for your turn.") only counts if it was about the table as it is now.
        if (change.wrote || !change.fromCopy) return result
      } catch (error) {
        if (!(error instanceof Stale)) throw error
        await new Promise((resolve) => setTimeout(resolve, Math.random() * (10 + attempt * 15)))
      }
      copies.delete(change.code)
    }
    throw new Error('The table is busy.')
  })
}

const LETTERS = 'BCDFGHJKLMNPQRSTVWXYZ'
const DIGITS = '23456789'

/** A table code that can't spell a word: no vowels, and never three letters in a row. */
export function randomCode() {
  let next = ''
  for (let i = 0; i < 4; i++) {
    const from = /[A-Z]{2}$/.test(next) ? DIGITS : LETTERS + DIGITS
    next += from[Math.floor(Math.random() * from.length)]
  }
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
