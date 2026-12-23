/**
 * The Redis side of the store, against a stand-in for Upstash's REST API: two copies of the server
 * changing one table never lose a move, and a move costs few enough commands for the free plan.
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { readEvery } from './sockets'
import { randomCode } from './store'

const data = new Map<string, string>()
let commands: string[] = []
let server: Server

function call(op: string, ...args: string[]): string | number | null {
  commands.push(`${op} ${args[0]?.split(':')[1] ?? ''}`.trim())
  if (op === 'GET') return data.get(args[0]) ?? null
  if (op === 'DEL') return args.filter((key) => data.delete(key)).length
  if (args.slice(2).some((flag) => flag.toLowerCase() === 'nx') && data.has(args[0])) return null
  data.set(args[0], args[1])
  return 'OK'
}

/** The store's two scripts, step for step. Upstash bills the script and each command in it. */
function script([source, , key, base, text]: string[]) {
  commands.push('EVAL')
  const now = call('GET', key) as string | null
  const saving = source.includes('"SET"')
  if (saving && now === text) return 1
  if (now === null) return saving ? 0 : 1
  if ((JSON.parse(now) as { version: number }).version !== Number(base)) return 0
  if (saving) call('SET', key, text)
  else call('DEL', key)
  return 1
}

const run = ([op, ...args]: unknown[]) => {
  const name = String(op).toUpperCase()
  const result = name === 'EVAL' ? script(args.map(String)) : call(name, ...args.map(String))
  return { result: typeof result === 'string' && result !== 'OK' ? Buffer.from(result).toString('base64') : result }
}

/** One copy of the server: its own modules, so its own copies of the tables. */
async function copyOfServer() {
  vi.resetModules()
  return import('./room')
}

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let body = ''
    for await (const chunk of request) body += chunk
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 3))
    const parsed = JSON.parse(body) as unknown[]
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify(Array.isArray(parsed[0]) ? parsed.map((item) => run(item as unknown[])) : run(parsed)))
  })
  await new Promise<void>((resolve) => server.listen(0, resolve))
  vi.stubEnv('KV_REST_API_URL', `http://localhost:${(server.address() as AddressInfo).port}`)
  vi.stubEnv('KV_REST_API_TOKEN', 'test')
})
afterAll(() => {
  vi.unstubAllEnvs()
  server.close()
})
beforeEach(() => {
  data.clear()
  commands = []
})

const seated = <T extends object>(value: T | { error: string }): T => {
  if ('error' in value) throw new Error(String(value.error))
  return value as T
}

describe('tables in Redis', () => {
  it('keeps every line when two servers write to one table at once', async () => {
    const [one, two] = [await copyOfServer(), await copyOfServer()]
    const { room, seat: ava } = seated(await one.shareTable('president', 'Ava', 3))
    const { seat: ben } = seated(await two.joinShared(room.code, 'Ben'))
    const lines = Array.from({ length: 20 }, (_, index) => index)
    const results = await Promise.all([
      ...lines.map((index) => one.commit(room.code, ava.id, { type: 'chat', text: `a${index}` })),
      ...lines.map((index) => two.commit(room.code, ben.id, { type: 'chat', text: `b${index}` })),
    ])
    expect(results.every((result) => result.error === null)).toBe(true)
    const stored = JSON.parse(data.get(`parlor:room:${room.code}`)!) as { version: number; chat: { text: string }[] }
    const said = stored.chat.map((line) => line.text)
    for (const index of lines) for (const who of ['a', 'b']) expect(said.filter((text) => text === `${who}${index}`)).toHaveLength(1)
    expect(stored.version).toBe(42)
  })

  it('never refuses a move because its own copy is out of date', async () => {
    const [one, two] = [await copyOfServer(), await copyOfServer()]
    const { room, seat: ava } = seated(await one.shareTable('president', 'Ava', 3))
    const { seat: ben } = seated(await two.joinShared(room.code, 'Ben'))
    seated(await two.joinShared(room.code, 'Cat'))
    // The first server last saw Ava alone.
    expect((await one.commit(room.code, ava.id, { type: 'start' })).error).toBeNull()
    expect((await two.commit(room.code, ben.id, { type: 'start' })).error).toBe('That game’s already started.')
  })

  it('does not close a table that someone just joined on the other server', async () => {
    const [one, two] = [await copyOfServer(), await copyOfServer()]
    const { room, seat: ava } = seated(await one.shareTable('president', 'Ava', 3))
    const { seat: ben } = seated(await two.joinShared(room.code, 'Ben'))
    expect((await one.commit(room.code, ava.id, { type: 'leave' })).closed).toBe(false)
    expect(seated(await one.resume(ben.token)).room.seats.map((seat) => seat.name)).toEqual(['Ben'])
    expect((await two.commit(room.code, ben.id, { type: 'leave' })).closed).toBe(true)
    expect([...data.keys()]).toEqual([])
  })

  it('spends three commands on a move', async () => {
    const one = await copyOfServer()
    const { room, seat } = seated(await one.shareTable('president', 'Ava', 3))
    seated(await one.joinShared(room.code, 'Ben'))
    commands = []
    await one.commit(room.code, seat.id, { type: 'chat', text: 'hi' })
    expect(commands).toEqual(['EVAL', 'GET room', 'SET room'])
  })
})

describe('how often a table is read', () => {
  const now = 10_000_000
  const table = (seconds: number, lobby: boolean, elsewhere: boolean) => ({ changed: now - seconds * 1000, lobby, elsewhere })
  it('is quick only while a friend on another server is playing', () => {
    expect(readEvery(table(5, false, true), false, now)).toBe(700)
    expect(readEvery(table(120, false, true), false, now)).toBe(2000)
    expect(readEvery(table(5, false, false), false, now)).toBe(5000)
    expect(readEvery(table(5, true, false), false, now)).toBe(2000)
    expect(readEvery(table(5, true, false), true, now)).toBe(15_000)
    expect(readEvery(table(3600, true, true), false, now)).toBe(5000)
  })
})

describe('table codes', () => {
  it('cannot spell a word', () => {
    const codes = Array.from({ length: 20_000 }, randomCode)
    for (const code of codes) {
      expect(code).toMatch(/^[B-DF-HJ-NP-TV-Z2-9]{4}$/)
      expect(code).not.toMatch(/[A-Z]{3}/)
    }
    // Still plenty to go round: hardly any repeats.
    expect(new Set(codes).size).toBeGreaterThan(19_000)
  })
})
