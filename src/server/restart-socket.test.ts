/**
 * QA for "restart the game" over the real socket router: the deal pause after a restart, the
 * pending bot timer, malformed restarts, and the view each socket gets.
 * Fake timers for the bot delays; the store's lock can be held open to force a race.
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import { mulberry32 } from '../shared/cards'
import type { ClientMessage, ServerMessage } from '../shared/protocol'
import { botTurn } from './sockets'

/** When `gate` is set, the next lock taken waits for it (only that one). */
const control: { gate: Promise<void> | null; held: number } = { gate: null, held: 0 }
vi.mock('./store', async (importOriginal) => {
  const real = await importOriginal<typeof import('./store')>()
  return {
    ...real,
    withLock: async <T,>(code: string, work: () => Promise<T>): Promise<T> => {
      const gate = control.gate
      if (gate) {
        control.gate = null
        control.held += 1
        await gate
      }
      return real.withLock(code, work)
    },
  }
})

const { attachSockets } = await import('./sockets')
const { readRoom } = await import('./store')

let rng = mulberry32(1)
let server: Server
let url = ''
const open: WebSocket[] = []

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  vi.setSystemTime(Date.UTC(2026, 9, 5, 12))
  server = createServer()
  attachSockets(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
})
beforeEach(() => {
  vi.spyOn(Math, 'random').mockImplementation(() => rng())
})
afterEach(async () => {
  for (const socket of open) socket.terminate()
  open.length = 0
  control.gate = null
  await settle()
  vi.restoreAllMocks()
})
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  vi.useRealTimers()
})

async function settle(rounds = 30) {
  for (let i = 0; i < rounds; i++) await new Promise((resolve) => setImmediate(resolve))
}

async function client() {
  const socket = new WebSocket(url)
  const inbox: ServerMessage[] = []
  socket.on('message', (raw) => inbox.push(JSON.parse(String(raw)) as ServerMessage))
  open.push(socket)
  await new Promise<void>((resolve, reject) => {
    socket.once('open', () => resolve())
    socket.once('error', reject)
  })
  const say = (message: ClientMessage | string) => socket.send(typeof message === 'string' ? message : JSON.stringify(message))
  const until = async (test: (message: ServerMessage) => boolean) => {
    for (let i = 0; i < 400; i++) {
      const found = inbox.find(test)
      if (found) return found
      await new Promise((resolve) => setImmediate(resolve))
    }
    throw new Error(`no message arrived; got ${JSON.stringify(inbox.slice(-3))}`)
  }
  const view = () => [...inbox].reverse().find((message) => message.type === 'view') as Extract<ServerMessage, { type: 'view' }> | undefined
  return { socket, inbox, say, until, view }
}

/** Opens a poker table full of bots and plays until a bot is next to move with its timer pending. */
async function botTable(game: 'poker' | 'president' | 'signal' | 'blank' = 'poker', seats = 4) {
  const a = await client()
  a.say({ type: 'create', name: 'Ava', game, seats, bots: true })
  await a.until((m) => m.type === 'view' && m.view.status === 'playing')
  const code = a.view()!.view.code
  return { a, code }
}

describe('restart over sockets', () => {
  it('restart holds the bots for the deal pause, and they play afterwards', async () => {
    for (const value of [3, 5, 8]) {
      rng = mulberry32(value)
      const { a, code } = await botTable('poker', 4)
      // Let the first deal pause pass and the bots get going.
      await vi.advanceTimersByTimeAsync(5000)
      await settle()
      expect(a.view()!.view.canRestart).toBe(true)
      a.inbox.length = 0
      a.say({ type: 'restart' })
      await a.until((m) => m.type === 'view' && m.view.chat.at(-1)?.text === 'Ava restarted the game.')
      const dealt = (await readRoom(code))!
      await vi.advanceTimersByTimeAsync(1900)
      await settle()
      expect((await readRoom(code))!.version, `seed ${value}: a bot moved inside the deal pause`).toBe(dealt.version)
      await vi.advanceTimersByTimeAsync(6000)
      await settle()
      if (botTurn(dealt)) expect((await readRoom(code))!.version, `seed ${value}: bots stalled after restart`).toBeGreaterThan(dealt.version)
      a.socket.terminate()
      await settle()
    }
  })

  it('refused restarts send an error and no new view; garbage restart variants change nothing', async () => {
    rng = mulberry32(11)
    const a = await client()
    a.say({ type: 'create', name: 'Ava', game: 'poker', seats: 3 })
    await a.until((m) => m.type === 'view')
    const code = a.view()!.view.code
    const b = await client()
    b.say({ type: 'join', code, name: 'Ben' })
    await b.until((m) => m.type === 'view')
    a.inbox.length = 0
    a.say({ type: 'restart' })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'Deal the game first.' })
    b.say({ type: 'fill' })
    await settle()
    b.say({ type: 'start' })
    await a.until((m) => m.type === 'view' && m.view.status === 'playing')
    await settle()
    expect(a.view()!.view.canRestart).toBe(true)
    expect(b.view()!.view.canRestart).toBe(false)
    const before = (await readRoom(code))!.version
    b.inbox.length = 0
    b.say({ type: 'restart' })
    expect(await b.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'Only the person who opened the table can restart it.' })
    await settle()
    expect(b.inbox.filter((m) => m.type === 'view')).toHaveLength(0)
    for (const junk of ['{"type":"restart"', '"restart"', '{"type":null}', '[]']) {
      a.say(junk)
      await settle()
    }
    expect((await readRoom(code))!.version).toBe(before)
  })

  it('a bot move in flight when the host restarts does not cut the deal pause short', async () => {
    // A bot timer fires and its takeBotTurn is waiting on the table lock (a Redis round trip in
    // production) when the restart lands. The stale playBot then sees a newer version, publishes
    // it, and calls wakeBots(room) with no deal pause, replacing the router's dealPause timer.
    const misses: string[] = []
    for (const value of [3, 5, 8, 13, 21]) {
      rng = mulberry32(value)
      const { a, code } = await botTable('poker', 4)
      await vi.advanceTimersByTimeAsync(5000)
      await settle()
      // Walk forward until a bot is due to move, then hold the next lock (the bot's) open.
      let room = (await readRoom(code))!
      let guard = 0
      while (!botTurn(room) && guard++ < 50) {
        a.say({ type: 'action', action: { type: 'fold' } })
        await settle()
        a.say({ type: 'action', action: { type: 'continue' } })
        await settle()
        room = (await readRoom(code))!
      }
      if (!botTurn(room)) continue
      let release!: () => void
      control.gate = new Promise<void>((resolve) => (release = resolve))
      control.held = 0
      // Fire the bot's timer: its takeBotTurn is now parked on the gate.
      for (let i = 0; i < 80 && control.held === 0; i++) await vi.advanceTimersByTimeAsync(50)
      if (control.held === 0) continue
      a.say({ type: 'restart' })
      await a.until((m) => m.type === 'view' && m.view.chat.at(-1)?.text === 'Ava restarted the game.')
      await settle()
      const dealt = (await readRoom(code))!
      release()
      await settle()
      await vi.advanceTimersByTimeAsync(1900)
      await settle()
      const after = (await readRoom(code))!
      if (after.version !== dealt.version) misses.push(`seed ${value}: v${dealt.version} -> v${after.version} within 1.9s of a restart`)
      a.socket.terminate()
      await settle()
    }
    expect(misses, 'bots moved inside the restart deal pause').toEqual([])
  })
})
