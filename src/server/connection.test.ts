/** What a broken, abusive or silent connection does to the table: nothing, for everyone else. */
import { createServer, type Server } from 'node:http'
import { connect, type AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import type { ClientMessage, ServerMessage } from '../shared/protocol'
import { MAX_MESSAGE, MAX_MISSES } from './guard'
import { attachSockets, dropQuiet, HIDDEN_QUIET_MS, QUIET_MS } from './sockets'
import { readRoom } from './store'

let http: Server
let port = 0

beforeAll(async () => {
  http = createServer()
  attachSockets(http, { onVercel: true })
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done))
  port = (http.address() as AddressInfo).port
})
afterAll(() => {
  http.closeAllConnections()
  http.close()
})

async function open(address = '10.0.0.1') {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers: { 'x-real-ip': address } })
  const inbox: ServerMessage[] = []
  const closed = new Promise<number>((done) => ws.on('close', done))
  ws.on('message', (raw) => inbox.push(JSON.parse(String(raw)) as ServerMessage))
  ws.on('error', () => undefined)
  await new Promise((done) => ws.once('open', done))
  const next = async <T extends ServerMessage['type']>(type: T) => {
    await expect.poll(() => inbox.some((item) => item.type === type), { timeout: 3000 }).toBe(true)
    return inbox.splice(inbox.findIndex((item) => item.type === type), 1)[0] as Extract<ServerMessage, { type: T }>
  }
  return { ws, inbox, closed, next, send: (message: ClientMessage) => ws.send(JSON.stringify(message)) }
}

/** Sends bytes no browser would, on a connection that has already been accepted. */
function broken(bytes: number[]) {
  return new Promise<void>((done) => {
    const socket = connect(port, '127.0.0.1', () => {
      socket.write('GET / HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n')
    })
    socket.once('data', () => socket.write(Buffer.from(bytes)))
    socket.on('error', () => undefined)
    socket.on('close', () => done())
  })
}

describe('connections', () => {
  it('survives broken frames and oversized messages, and other tables carry on', async () => {
    const ann = await open()
    ann.send({ type: 'create', name: 'Ann', game: 'ultimate', seats: 2, bots: false } as ClientMessage)
    await ann.next('hello')
    await broken([0x81, 0x01, 0x41])
    await broken([0xff, 0xff, 0xff])
    const loud = await open()
    loud.ws.send('x'.repeat(MAX_MESSAGE + 1))
    expect(await loud.closed).toBe(1009)
    const odd = await open()
    odd.ws.send('null')
    expect((await odd.next('error')).message).toBe('Bad message.')
    ann.send({ type: 'ping' })
    await ann.next('pong')
    ann.ws.close()
    odd.ws.close()
  })

  it('marks a page that goes silent as gone from when it was last heard, and spares slow hidden ones', async () => {
    const ann = await open()
    ann.send({ type: 'create', name: 'Ann', game: 'ultimate', seats: 2, bots: false } as ClientMessage)
    const { view } = await ann.next('view')
    const seat = async () => (await readRoom(view.code))!.seats[0]
    ann.send({ type: 'ping', hidden: true })
    await ann.next('pong')
    dropQuiet(Date.now() + QUIET_MS + 1000)
    expect(ann.ws.readyState).toBe(WebSocket.OPEN)
    expect((await seat()).connected).toBe(true)
    dropQuiet(Date.now() + HIDDEN_QUIET_MS + 1000)
    await ann.closed
    await expect.poll(async () => (await seat()).connected).toBe(false)
  })

  it('leaves alone a page from before pings, which never sent one', async () => {
    const old = await open()
    dropQuiet(Date.now() + 10 * HIDDEN_QUIET_MS)
    old.send({ type: 'peek', code: 'ZZZZ' })
    await old.next('peeked')
    old.ws.close()
  })

  it('stops a flood without closing on someone who taps fast', async () => {
    const fast = await open()
    for (let index = 0; index < 60; index++) fast.send({ type: 'ping' })
    expect((await fast.next('error')).message).toContain('Slow down')
    expect(fast.ws.readyState).toBe(WebSocket.OPEN)
    for (let index = 0; index < 400; index++) fast.send({ type: 'ping' })
    expect(await fast.closed).toBe(1008)
  })

  it('stops guessing at table codes', async () => {
    const errors: string[] = []
    for (let round = 0; round < 2; round++) {
      const guesser = await open()
      for (let index = 0; index < 20; index++) {
        guesser.send({ type: 'peek', code: `Z${round}${String(index).padStart(2, '0')}` })
        errors.push((await guesser.next('peeked')).error ?? '')
      }
      guesser.ws.close()
    }
    expect(errors.at(-1)).toContain('Too many tries')
    expect(errors.filter((error) => !error.includes('Too many')).length).toBeLessThanOrEqual(MAX_MISSES)
    // Someone else, somewhere else, is not held to it.
    const other = await open('10.0.0.2')
    other.send({ type: 'peek', code: 'ZZZY' })
    expect((await other.next('peeked')).error).toBe('No table with that code.')
    other.ws.close()
  })
})
