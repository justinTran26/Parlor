import type { Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { GameId } from '../shared/actions'
import { gameById, GAMES } from '../shared/games/catalog'
import type { ClientMessage, ServerMessage } from '../shared/protocol'
import { chooseAction } from './bots'
import { applyMessage, disconnect, getRoom, joinRoom, openTable, present, resume, type Room } from './room'

const sockets = new Map<WebSocket, { token: string; code: string }>()
const botTimers = new Map<string, ReturnType<typeof setTimeout>>()

function clearBots(code: string) {
  const pending = botTimers.get(code)
  if (pending) clearTimeout(pending)
  botTimers.delete(code)
}

function botTurn(room: Room) {
  if (room.status !== 'playing') return null
  const game = gameById(room.gameId)
  for (const seat of room.seats) {
    if (!seat.bot) continue
    const action = chooseAction(game.view(room.state, seat.id))
    if (action) return { id: seat.id, action }
  }
  return null
}

function wakeBots(room: Room) {
  clearBots(room.code)
  if (!getRoom(room.code) || !botTurn(room)) return
  const delay = botTurn(room)?.action.type === 'continue' ? 1700 : 1100
  botTimers.set(
    room.code,
    setTimeout(() => {
      botTimers.delete(room.code)
      const live = getRoom(room.code)
      if (!live) return
      const next = botTurn(live)
      if (!next) return
      const error = applyMessage(live, next.id, { type: 'action', action: next.action })
      if (error) {
        console.error(`Bot held: ${error}`)
        return
      }
      broadcast(live)
      wakeBots(live)
    }, delay),
  )
}

function send(socket: WebSocket, message: ServerMessage) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
}

function broadcast(room: Room) {
  for (const [socket, meta] of sockets) {
    if (meta.code !== room.code) continue
    const seat = room.seats.find((item) => item.token === meta.token)
    if (!seat) {
      send(socket, { type: 'left' })
      continue
    }
    send(socket, { type: 'view', view: present(room, seat.id) })
  }
}

function bind(socket: WebSocket, room: Room, token: string, playerId: string) {
  sockets.set(socket, { token, code: room.code })
  send(socket, { type: 'hello', playerId, token })
  broadcast(room)
}

function route(socket: WebSocket, message: ClientMessage) {
  if (message.type === 'create' || message.type === 'join' || message.type === 'resume') {
    if (message.type === 'create') {
      if (!GAMES.some((game) => game.id === message.game)) {
        send(socket, { type: 'error', message: 'Pick a game.' })
        return
      }
      const created = openTable(message.game as GameId, message.name, message.seats, message.bots, message.category)
      if ('error' in created) {
        send(socket, { type: 'error', message: created.error })
        return
      }
      bind(socket, created.room, created.seat.token, created.seat.id)
      if (created.room.status === 'playing') wakeBots(created.room)
      return
    }
    if (message.type === 'join') {
      const joined = joinRoom(message.code, message.name)
      if ('error' in joined) {
        send(socket, { type: 'error', message: joined.error })
        return
      }
      bind(socket, joined.room, joined.seat.token, joined.seat.id)
      return
    }
    const back = resume(message.token)
    if ('error' in back) {
      send(socket, { type: 'error', message: back.error })
      return
    }
    bind(socket, back.room, back.seat.token, back.seat.id)
    return
  }

  const meta = sockets.get(socket)
  if (!meta) {
    send(socket, { type: 'error', message: 'Join a room first.' })
    return
  }
  const room = getRoom(meta.code)
  if (!room) {
    send(socket, { type: 'error', message: 'That room is gone.' })
    return
  }
  const seat = room.seats.find((item) => item.token === meta.token)
  if (!seat) {
    send(socket, { type: 'error', message: 'That seat is gone.' })
    return
  }
  const error = applyMessage(room, seat.id, message)
  if (error) send(socket, { type: 'error', message: error })
  if (message.type === 'leave' && !error) {
    sockets.delete(socket)
    send(socket, { type: 'left' })
    clearBots(meta.code)
    if (!getRoom(meta.code)) {
      for (const [other, info] of [...sockets]) {
        if (info.code !== meta.code) continue
        send(other, { type: 'error', message: 'Someone went home. This table is closed.' })
        send(other, { type: 'left' })
        sockets.delete(other)
      }
      return
    }
  }
  if (getRoom(meta.code) && room.seats.length > 0) {
    broadcast(room)
    if (!error) wakeBots(room)
  }
}

export function attachSockets(http: Server) {
  const wss = new WebSocketServer({ server: http })
  wss.on('connection', (socket) => {
    // Without a listener, one malformed frame would stop the whole server.
    socket.on('error', (error) => console.error(`Socket error: ${error.message}`))

    socket.on('message', (raw) => {
      let message: ClientMessage
      try {
        message = JSON.parse(String(raw)) as ClientMessage
      } catch {
        send(socket, { type: 'error', message: 'Bad message.' })
        return
      }
      try {
        route(socket, message)
      } catch (error) {
        console.error(error)
        send(socket, { type: 'error', message: 'Something went wrong at the table.' })
      }
    })

    socket.on('close', () => {
      const meta = sockets.get(socket)
      sockets.delete(socket)
      if (!meta) return
      const still = [...sockets.values()].some((item) => item.token === meta.token)
      if (still) return
      const room = disconnect(meta.token)
      if (room) broadcast(room)
    })
  })
}
