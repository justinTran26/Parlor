import type { Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { GameAction, GameId } from '../shared/actions'
import { gameById, GAMES } from '../shared/games/catalog'
import type { SignalState } from '../shared/games/signal'
import type { ClientMessage, Pace, ServerMessage } from '../shared/protocol'
import { triviaDue, type TriviaState } from '../shared/games/trivia'
import { chooseAction, triviaBot } from './bots'
import { addressOf, MAX_MESSAGE, MAX_MISSES, MAX_SOCKETS, MAX_TABLES, messageLimit, perMinute } from './guard'
import { anyoneHere, commit, disconnect, joinShared, NO_TABLE, peekShared, present, resume, shareTable, takeBotTurn, takeOverSeats, type Room } from './room'
import { readRoom } from './store'
import { facets, settle, think, type Facets } from './tempo'

const sockets = new Map<WebSocket, { token: string; code: string; epoch: number; playerId: string }>()
/**
 * When each player's page last said it was there. A connection can die without either side being
 * told (a lost signal, a phone that went to sleep), so a page that goes quiet is let go, and the
 * usual minute until a bot takes the seat counts from the last time it was heard.
 */
const heard = new Map<WebSocket, { at: number; hidden: boolean }>()
/** The page checks in every 10 seconds. Browsers slow hidden pages to about once a minute. */
export const QUIET_MS = 25_000
export const HIDDEN_QUIET_MS = 75_000
const addresses = new Map<WebSocket, string | null>()
const misses = perMinute(MAX_MISSES)
const opened = perMinute(MAX_TABLES)
const TOO_MANY = 'Too many tries. Wait a minute, then try again.'
const botTimers = new Map<string, ReturnType<typeof setTimeout>>()
const seen = new Map<string, number>()
const botFailures = new Map<string, { version: number; count: number }>()
/**
 * Bots hold their first move after a deal until the deal has finished on screen and the
 * "who starts" placard has had its moment. President shuffles first, so it waits longer.
 */
const DEAL_PAUSE = 2000
const dealPause = (room: { gameId: string }) => (room.gameId === 'president' ? 3200 : DEAL_PAUSE) + Math.round(Math.random() * 300)
let watching = false

/** Tables whose game moves on by the clock: Trivia's questions run out of time. */
const clocks = new Map<string, NodeJS.Timeout>()

function stopClock(code: string) {
  const pending = clocks.get(code)
  if (pending) clearTimeout(pending)
  clocks.delete(code)
}

/** Sets the table's clock for when its game next moves on by itself. */
function setClock(room: Room) {
  stopClock(room.code)
  // With everyone in the lobby or off the line, the game holds until someone is back.
  if (room.gameId !== 'trivia' || room.status !== 'playing' || !anyoneHere(room)) return
  const due = triviaDue(room.state as TriviaState)
  if (due === null) return
  // A little late rather than early, and never in a tight loop if two servers' clocks disagree.
  const wait = Math.max(250, due - Date.now() + 40)
  clocks.set(room.code, setTimeout(() => {
    clocks.delete(room.code)
    void timeUp(room.code, room.version)
  }, wait))
}

async function timeUp(code: string, expected: number) {
  // With nobody here to see it the game holds, and goes on when someone is back.
  if (![...sockets.values()].some((meta) => meta.code === code)) return
  const result = await takeBotTurn(code, expected, (room) => {
    const seat = room.seats.find((item) => !item.waiting)
    return room.gameId === 'trivia' && seat && anyoneHere(room) ? { id: seat.id, action: { type: 'time' } } : null
  }).catch((error) => {
    console.error(`Clock held at ${code}:`, error)
    return null
  })
  // Redis didn't answer: the regular check of the table sets the clock again.
  if (!result?.room) return
  publish(result.room)
  wakeBots(result.room)
}

function clearBots(code: string) {
  const pending = botTimers.get(code)
  if (pending) clearTimeout(pending)
  botTimers.delete(code)
}

/** When each table's next bot move is due, and what the table looked like when that was set. */
const due = new Map<string, { table: string; at: number }>()

/**
 * Bots never start the next hand or game: a person reads the result and presses the button. The
 * one exception is a poker table where every person has busted: they are only watching now, so
 * the bots deal on by themselves instead of waiting on a button between hands.
 */
export function botTurn(room: Room) {
  if (room.status !== 'playing') return null
  const game = gameById(room.gameId)
  if (room.gameId === 'trivia') return triviaBot(room.state as TriviaState, room.seats.filter((seat) => seat.bot).map((seat) => seat.id))
  const dealOn = onlyWatching(room)
  for (const seat of room.seats) {
    if (!seat.bot || personGuesses(room)) continue
    const action = chooseAction(game.view(room.state, seat.id))
    if (action && (action.type !== 'continue' || dealOn)) return { id: seat.id, action }
  }
  return null
}

/** True while a Codeword team with a person guessing is guessing: the bots on it leave the board to them. */
function personGuesses(room: Room) {
  if (room.gameId !== 'signal') return false
  const state = room.state as Pick<SignalState, 'phase' | 'turn' | 'teams' | 'leads'>
  if (state.phase !== 'guess') return false
  return room.seats.some((seat) => !seat.bot && state.teams[state.turn].includes(seat.id) && state.leads[state.turn] !== seat.id)
}

/** True between poker hands when every person at the table is out of chips. Never at the end of a match. */
function onlyWatching(room: Room) {
  if (room.gameId !== 'poker') return false
  const state = room.state as { phase?: string; players?: { id: string; chips: number }[] }
  if (state.phase !== 'complete') return false
  const people = room.seats.filter((seat) => (!seat.bot || seat.away) && !seat.waiting)
  return people.length > 0 && people.every((seat) => state.players?.find((player) => player.id === seat.id)?.chips === 0)
}

/** How long a bot waits before a move: see tempo.ts. Kept under this name for callers and tests. */
export function botPace(action: GameAction, game?: string, pace: Pace = 'normal', alone = false) {
  return think(action, game ?? '', pace, alone)
}

/** True once every person has folded, or gone out of the round: only bots are still playing it. */
export function onlyBotsIn(room: Room) {
  const people = room.seats.filter((seat) => (!seat.bot || seat.away) && !seat.waiting).map((seat) => seat.id)
  if (room.gameId === 'president') {
    const state = room.state as { phase: string; finished: string[] }
    return state.phase === 'play' && people.every((id) => state.finished.includes(id))
  }
  if (room.gameId === 'poker') {
    const state = room.state as { phase: string; players: { id: string; folded: boolean; allIn: boolean }[] }
    return state.phase !== 'complete' && state.phase !== 'match-over' && people.every((id) => state.players.find((player) => player.id === id)?.folded !== false)
  }
  return false
}

/** What each table last showed, so the next bot waits for the change on screen to finish. */
const shown = new Map<string, Facets>()
/** When each table's screen is done with its last big change: a new question read, a pile turned over. */
const busyUntil = new Map<string, number>()

function wakeBots(room: Room, delay?: number) {
  clearBots(room.code)
  setClock(room)
  // Note what the table shows now, whoever moves next, so a bot never waits again for a change
  // that finished on screen while a person was thinking.
  const before = shown.get(room.code)
  const now = facets(room.gameId, room.state)
  shown.set(room.code, now)
  busyUntil.set(room.code, Math.max(busyUntil.get(room.code) ?? 0, Date.now() + settle(room.gameId, before, now)))
  const next = botTurn(room)
  if (!next) return
  // Chat, a reaction or someone sitting down changes the table but not the game: a bot already
  // thinking carries on from where it was, or a chatty table would hold it up for good.
  const table = JSON.stringify([room.seats.filter((seat) => seat.bot).map((seat) => seat.id), room.pace, room.deals, room.state])
  const set = due.get(room.code)
  if (delay === undefined && set?.table === table) delay = Math.max(0, set.at - Date.now())
  delay ??= Math.max(0, busyUntil.get(room.code)! - Date.now()) + botPace(next.action, room.gameId, room.pace, onlyBotsIn(room))
  due.set(room.code, { table, at: Date.now() + delay })
  const failed = botFailures.get(room.code)
  if (failed && failed.version === room.version && failed.count >= 3) return
  botTimers.set(
    room.code,
    setTimeout(() => {
      botTimers.delete(room.code)
      void playBot(room.code, room.version)
    }, delay),
  )
}

function botFailed(code: string, version: number, reason: unknown) {
  const failed = botFailures.get(code)
  const count = failed && failed.version === version ? failed.count + 1 : 1
  botFailures.set(code, { version, count })
  console.error(`Bot held at ${code} v${version} (${count}/3):`, reason)
}

async function playBot(code: string, expected: number) {
  let result: Awaited<ReturnType<typeof takeBotTurn>>
  try {
    result = await takeBotTurn(code, expected, botTurn)
  } catch (error) {
    botFailed(code, expected, error)
    const room = await readRoom(code).catch(() => null)
    if (room) wakeBots(room, 1500)
    return
  }
  if (result.error) {
    botFailed(code, expected, result.error)
    if (result.room) wakeBots(result.room, 1500)
    return
  }
  if (!result.room || result.room.version === expected) return
  if (!result.moved) {
    // A stale turn: whoever changed the table already set the bots' next wake-up (a restart's
    // deal pause, say), so only wake them if nothing is waiting.
    publish(result.room)
    if (!botTimers.has(code)) wakeBots(result.room)
    return
  }
  botFailures.delete(code)
  publish(result.room)
  wakeBots(result.room)
}

/**
 * Reading a table from Redis only finds news from another copy of the server; whatever happens
 * here is published straight away. So a table is read as often as that news is likely.
 */
const watch = new Map<string, { read: number; changed: number; lobby: boolean; elsewhere: boolean }>()
const TICK_MS = 700

/** Notes what a table looks like now, for how often to read it. */
function noteTable(room: Room, now = Date.now()) {
  const here = new Set([...sockets.values()].map((meta) => meta.token))
  watch.set(room.code, {
    // It was read or saved just now, and a save checks that it was still current.
    read: now,
    changed: now,
    lobby: room.status === 'lobby',
    elsewhere: room.seats.some((seat) => seat.connected && (!seat.bot || seat.away) && !here.has(seat.token)),
  })
}

/** How long to leave a table between reads. */
export function readEvery(table: { changed: number; lobby: boolean; elsewhere: boolean }, hidden: boolean, now: number) {
  const quiet = now - table.changed
  // A friend plays through another copy of the server, so their moves only show up by reading.
  if (table.elsewhere) return hidden || quiet > 600_000 ? 5000 : quiet > 60_000 ? 2000 : TICK_MS
  // Everyone is here. The only news is someone sitting down or coming back elsewhere.
  if (hidden) return 15_000
  return table.lobby && quiet < 600_000 ? 2000 : 5000
}

function send(socket: WebSocket, message: ServerMessage) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
}

function publish(room: Room, force = false) {
  const current = seen.get(room.code) ?? -1
  if (current > room.version) return
  if (!force && current === room.version) return
  seen.set(room.code, room.version)
  noteTable(room)
  broadcast(room)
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

function bind(socket: WebSocket, room: Room, token: string, playerId: string, epoch: number) {
  // Other sockets for this seat (another tab) move to the new epoch, so whichever socket
  // closes last can still mark the seat gone.
  for (const meta of sockets.values()) if (meta.token === token) meta.epoch = epoch
  sockets.set(socket, { token, code: room.code, epoch, playerId })
  send(socket, { type: 'hello', playerId, token })
  publish(room, true)
  // They left while the table was still finding their seat: the close came too early to count.
  if (socket.readyState !== socket.OPEN) gone(socket)
}

/** A socket has closed. If it was the player's last one, their seat is marked as left. */
function gone(socket: WebSocket) {
  const meta = sockets.get(socket)
  const last = heard.get(socket)
  sockets.delete(socket)
  heard.delete(socket)
  addresses.delete(socket)
  if (!meta) return
  const still = [...sockets.values()].some((item) => item.token === meta.token)
  if (still) return
  const quiet = last && Date.now() - last.at >= QUIET_MS ? last.at : undefined
  void disconnect(meta.token, meta.epoch, quiet)
    .then((room) => {
      if (!room) return
      publish(room)
      // A quiz may have been waiting on them alone.
      if (room.gameId === 'trivia') wakeBots(room)
    })
    .catch((error) => console.error(error))
}

/** Lets go of pages that have stopped checking in. Closing one marks its seat as left. */
export function dropQuiet(now = Date.now()) {
  for (const [socket, last] of heard) {
    if (now - last.at >= (last.hidden ? HIDDEN_QUIET_MS : QUIET_MS)) socket.terminate()
  }
}

function closeTable(code: string, message: string) {
  clearBots(code)
  shown.delete(code)
  due.delete(code)
  seen.delete(code)
  watch.delete(code)
  stopClock(code)
  botFailures.delete(code)
  for (const [other, info] of [...sockets]) {
    if (info.code !== code) continue
    send(other, { type: 'error', message })
    send(other, { type: 'left' })
    sockets.delete(other)
  }
}

async function route(socket: WebSocket, message: ClientMessage) {
  const address = addresses.get(socket) ?? null
  if (message.type === 'peek') {
    const code = typeof message.code === 'string' ? message.code : ''
    if (misses.full(address)) {
      send(socket, { type: 'peeked', code, error: TOO_MANY })
      return
    }
    const found = await peekShared(code, message.name)
    if (found.error === NO_TABLE) misses.add(address)
    send(socket, { type: 'peeked', code, ...found })
    return
  }
  if (message.type === 'create' || message.type === 'join' || message.type === 'resume') {
    if (message.type === 'create') {
      if (!GAMES.some((game) => game.id === message.game)) {
        send(socket, { type: 'error', message: 'Pick a game.' })
        return
      }
      if (opened.full(address)) {
        send(socket, { type: 'error', message: TOO_MANY })
        return
      }
      opened.add(address)
      const created = await shareTable(message.game as GameId, message.name, message.seats, message.bots, message.category, message.role, message.pace, message.chips)
      if ('error' in created) {
        send(socket, { type: 'error', message: created.error })
        return
      }
      bind(socket, created.room, created.seat.token, created.seat.id, created.seat.epoch)
      if (created.room.status === 'playing') wakeBots(created.room, dealPause(created.room))
      return
    }
    if (message.type === 'join') {
      if (misses.full(address)) {
        send(socket, { type: 'error', message: TOO_MANY })
        return
      }
      const joined = await joinShared(message.code, message.name)
      if ('error' in joined) {
        if (joined.error === NO_TABLE) misses.add(address)
        send(socket, { type: 'error', message: joined.error })
        return
      }
      bind(socket, joined.room, joined.seat.token, joined.seat.id, joined.seat.epoch)
      return
    }
    const back = await resume(message.token)
    if ('error' in back) {
      send(socket, { type: 'error', message: back.error })
      return
    }
    bind(socket, back.room, back.seat.token, back.seat.id, back.seat.epoch)
    if (back.room.status === 'playing') wakeBots(back.room)
    return
  }

  const meta = sockets.get(socket)
  if (!meta) {
    send(socket, { type: 'error', message: 'Sit down at a table first.' })
    return
  }
  const result = await commit(meta.code, meta.playerId, message)
  if (result.error) send(socket, { type: 'error', message: result.error })
  if (message.type === 'leave' && !result.error) {
    sockets.delete(socket)
    send(socket, { type: 'left' })
    if (result.closed) {
      closeTable(meta.code, 'Everyone else left, so the table packed up.')
      return
    }
  }
  if (result.closed || !result.room) return
  // A refused move changes nothing, so there is no new view to send. Sending one anyway
  // would clear the error on the client before anyone could read it.
  publish(result.room)
  const dealt = message.type === 'start' || message.type === 'restart' || (message.type === 'action' && message.action?.type === 'continue')
  if (!result.error) wakeBots(result.room, dealt ? dealPause(result.room) : undefined)
}

async function sync() {
  const now = Date.now()
  /** Every table with someone here, and whether all its pages are in the background. */
  const codes = new Map<string, boolean>()
  for (const [socket, meta] of sockets) codes.set(meta.code, (codes.get(meta.code) ?? true) && heard.get(socket)?.hidden === true)
  for (const code of watch.keys()) {
    if (codes.has(code)) continue
    watch.delete(code)
    due.delete(code)
    busyUntil.delete(code)
  }
  for (const [code, hidden] of codes) {
    const table = watch.get(code)
    if (table && now - table.read < readEvery(table, hidden, now)) continue
    if (table) table.read = now
    const room = await readRoom(code)
    if (!room) {
      closeTable(code, 'That table has packed up and gone.')
      continue
    }
    const taken = await takeOverSeats(room)
    const latest = taken ?? room
    const current = seen.get(code) ?? -1
    if (current >= latest.version) {
      if (!botTimers.has(code)) wakeBots(latest)
      continue
    }
    publish(latest)
    wakeBots(latest)
  }
}

export function attachSockets(http: Server, { onVercel = false } = {}) {
  if (!watching) {
    watching = true
    setInterval(() => {
      void sync().catch((error) => console.error(error))
    }, TICK_MS)
    setInterval(() => dropQuiet(), 5000)
  }
  const wss = new WebSocketServer({ server: http, maxPayload: MAX_MESSAGE })
  wss.on('connection', (socket, request) => {
    // Without a listener, one broken message would stop the server for every table.
    socket.on('error', (error) => console.error(`Socket closed: ${error.message}`))
    const address = addressOf(request, onVercel)
    if (address !== null && [...addresses.values()].filter((item) => item === address).length >= MAX_SOCKETS) {
      socket.close(1013, 'Too many connections')
      return
    }
    addresses.set(socket, address)
    const allowed = messageLimit()
    let refused = 0

    socket.on('message', (raw) => {
      if (!allowed()) {
        refused += 1
        if (refused === 1) send(socket, { type: 'error', message: 'Slow down a moment.' })
        // Nobody taps this fast.
        if (refused > 200) socket.close(1008, 'Too many messages')
        return
      }
      refused = 0
      let message: ClientMessage
      try {
        message = JSON.parse(String(raw)) as ClientMessage
      } catch {
        send(socket, { type: 'error', message: 'Bad message.' })
        return
      }
      if (!message || typeof message !== 'object') {
        send(socket, { type: 'error', message: 'Bad message.' })
        return
      }
      if (message.type === 'ping') {
        heard.set(socket, { at: Date.now(), hidden: message.hidden === true })
        send(socket, { type: 'pong' })
        return
      }
      const last = heard.get(socket)
      if (last) last.at = Date.now()
      void route(socket, message).catch((error) => {
        console.error(error)
        const text = error instanceof Error && error.message === 'The table is busy.' ? error.message : 'Something went wrong at the table.'
        send(socket, { type: 'error', message: text })
      })
    })

    socket.on('close', () => gone(socket))
  })
}
