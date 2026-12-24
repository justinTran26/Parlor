/** A bot that is thinking plays on time, however much the table chats and reacts meanwhile. */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import type { RoomView, ServerMessage } from '../shared/protocol'
import { attachSockets } from './sockets'

let server: Server
let url = ''

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
  server = createServer()
  attachSockets(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()))
  vi.useRealTimers()
})

const settle = async () => {
  for (let round = 0; round < 40; round++) await new Promise((resolve) => setImmediate(resolve))
}

it('chat and reactions do not hold up the bots', async () => {
  const socket = new WebSocket(url)
  let view: RoomView | null = null
  socket.on('message', (raw) => {
    const message = JSON.parse(String(raw)) as ServerMessage
    if (message.type === 'view') view = message.view
  })
  await new Promise<void>((resolve) => socket.once('open', () => resolve()))
  const say = async (message: unknown) => {
    socket.send(JSON.stringify(message))
    await settle()
  }
  const board = () => view!.table as unknown as { boards: { cells: (string | null)[] }[]; seats: { id: string; turn: boolean }[] }
  const marks = () => board().boards.flatMap((item) => item.cells).filter(Boolean).length
  await say({ type: 'create', name: 'Ava', game: 'ultimate', bots: true })
  // Your move, then the bot's.
  await say({ type: 'action', action: { type: 'place', board: 0, cell: 1 } })
  expect(marks()).toBe(1)
  let waited = 0
  while (marks() === 1 && waited < 12_000) {
    await say(waited % 600 ? { type: 'chat', text: `line ${waited}` } : { type: 'react', mark: 'hurry' })
    await vi.advanceTimersByTimeAsync(300)
    await settle()
    waited += 300
  }
  expect(marks()).toBe(2)
  expect(waited).toBeLessThan(4000)
  expect(view!.chat.length).toBeGreaterThan(2)
  socket.terminate()
  await settle()
})
