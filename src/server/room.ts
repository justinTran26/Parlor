import type { GameAction, GameId } from '../shared/actions'
import { PARKED, gameById } from '../shared/games/catalog'
import { startingStack } from '../shared/games/poker'
import { clueError, type SignalState } from '../shared/games/signal'
import { PACES, type ChatLine, type Pace, type RoomView, type TablePeek } from '../shared/protocol'
import type { ClientMessage } from '../shared/protocol'
import { clueReaches } from './bots'
import { claimRoom, readRoom, readSeat, removeRoom, withLock, writeRoom } from './store'

interface Seat {
  id: string
  token: string
  name: string
  connected: boolean
  team: 'a' | 'b'
  lead: boolean
  bot: boolean
  epoch: number
  /** When the player's last socket closed. Cleared when they come back. */
  leftAt?: number
  /** A person's seat that a bot is playing until they come back. */
  away?: boolean
}

export const NO_TABLE = 'No table with that code.'
/** How long a player may be gone mid-game before a bot plays their seat. */
export const TAKEOVER_MS = 60_000

const BOT_NAMES = ['Nell', 'Hugh', 'Ida', 'Otto', 'Tess', 'Remy', 'Cora', 'Wes', 'June', 'Paul', 'Mo', 'Bea', 'Sal', 'Dev', 'Kit', 'Lou', 'Ari', 'Pip', 'Ravi', 'Mina', 'Theo', 'Gus', 'Lena', 'Abe', 'Rosie', 'Frank', 'Yuki', 'Omar']

export interface Room {
  code: string
  gameId: GameId
  seats: Seat[]
  wanted: number
  status: 'lobby' | 'playing'
  state: unknown
  chat: ChatLine[]
  chatSeq: number
  category?: string
  version: number
  /** How many times this table has been dealt from the top, so a restart reads as a new game. */
  deals?: number
  /** How quickly the bots play here. */
  pace?: Pace
  /** Poker: the stack everyone starts with. */
  chips?: number
}

export interface WritePlan {
  closed: boolean
  dropped: string[]
}

const rooms = new Map<string, Room>()
const byToken = new Map<string, { code: string; playerId: string }>()
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function nextCode(): string {
  let next = ''
  for (let i = 0; i < 4; i++) next += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  return rooms.has(next) ? nextCode() : next
}

function cleanName(name: string): string | null {
  // Clip to 16 UTF-16 units, as the name field does, without cutting an emoji in half.
  const next = name.replace(/\s+/g, ' ').trim().slice(0, 16).replace(/[\uD800-\uDBFF]$/, '')
  if (!next) return null
  return next
}

function say(room: Room, name: string, text: string, system = false) {
  room.chat.push({ id: ++room.chatSeq, name, text, system })
  if (room.chat.length > 80) room.chat.shift()
}

interface ImposterSnap {
  phase: string
  banner: string
  players?: { id: string; name: string; clue: string | null }[]
  lastVotes?: Record<string, number> | null
}

function announceImposter(room: Room, before: ImposterSnap, after: ImposterSnap) {
  if (before.phase === 'clue' && after.phase === 'vote' && after.players) {
    say(room, 'Table', `Words: ${after.players.map((player) => `${player.name} "${player.clue ?? '…'}"`).join(', ')}.`, true)
  }
  // Read the votes from the state after the last vote, so every vote is counted.
  if (before.phase === 'vote' && after.phase !== 'vote' && after.players && after.lastVotes) {
    const votes = after.lastVotes
    say(room, 'Table', `Votes: ${after.players.map((player) => `${player.name} ${votes[player.id] ?? 0}`).join(', ')}.`, true)
    say(room, 'Table', after.banner, true)
  }
}

function tableSize(game: { min: number; max: number }, seats?: number) {
  const n = Number.isInteger(seats) ? seats! : game.min
  return Math.min(game.max, Math.max(game.min, n))
}

function hint(room: Room): { canStart: boolean; startHint: string } {
  const game = gameById(room.gameId)
  if (room.seats.length < room.wanted) {
    return { canStart: false, startHint: `Waiting for ${room.wanted - room.seats.length} more.` }
  }
  if (game.teams) {
    const a = room.seats.filter((seat) => seat.team === 'a').length
    const b = room.seats.filter((seat) => seat.team === 'b').length
    if (a < 2 || b < 2) return { canStart: false, startHint: 'Each team needs two players.' }
  }
  return { canStart: true, startHint: 'Everyone is here.' }
}

export function present(room: Room, playerId: string): RoomView {
  const game = gameById(room.gameId)
  const seat = room.seats.find((item) => item.id === playerId)
  const { canStart, startHint } = hint(room)
  const chat = room.status === 'lobby' ? { public: true } : game.chat(room.state, playerId)
  const chatOpen = chat.public
  return {
    code: room.code,
    game: room.gameId,
    gameName: game.name,
    playersLabel: game.players,
    blurb: game.blurb,
    rules: game.rules,
    teams: game.teams,
    status: room.status,
    youId: playerId,
    players: room.seats.map((item) => ({
      id: item.id,
      name: item.name,
      connected: item.connected,
      team: item.team,
      lead: item.lead,
      bot: item.bot && !item.away,
      away: Boolean(item.away),
    })),
    chat: room.chat,
    canStart: room.status === 'lobby' && canStart,
    startHint,
    chatOpen,
    chatNote: chatOpen ? '' : (chat.note ?? 'The table chat is closed for now.'),
    wanted: room.wanted,
    canRestart: room.status === 'playing' && host(room)?.id === playerId,
    deal: room.deals ?? 0,
    pace: room.pace ?? 'normal',
    table: room.status === 'playing' && seat ? (game.view(room.state, playerId) as RoomView['table']) : null,
  }
}

/** The first person at the table. A seat a bot is only minding still counts as theirs. */
function host(room: Room) {
  return room.seats.find((seat) => !seat.bot || seat.away)
}

function deal(room: Room) {
  const game = gameById(room.gameId)
  room.deals = (room.deals ?? 0) + 1
  const before = room.state as { used?: string[]; word?: string; leads?: Record<string, string> } | null | undefined
  // A restart keeps what the table has been through: Imposter's spent words, Codeword's clue-givers.
  const leads = room.gameId === 'signal' ? before?.leads : undefined
  const used = room.gameId === 'blank' && before ? before.used ?? (before.word ? [before.word] : undefined) : undefined
  const options = room.category || used || room.chips
    ? { ...(room.category ? { category: room.category } : {}), ...(used ? { used } : {}), ...(room.chips ? { chips: room.chips } : {}) }
    : undefined
  room.state = game.create(
    room.seats.map((item) => ({ id: item.id, name: item.name, team: item.team, lead: leads && item.team ? leads[item.team] === item.id : item.lead })),
    Math.random,
    options,
  )
}

/** Two people can't share a name at one table: the second Nell sits down as "Nell 2". */
function uniqueName(room: Room, name: string): string {
  const taken = new Set(room.seats.map((seat) => seat.name.toLowerCase()))
  if (!taken.has(name.toLowerCase())) return name
  for (let count = 2; ; count++) {
    const suffix = ` ${count}`
    const next = name.slice(0, 16 - suffix.length).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + suffix
    if (!taken.has(next.toLowerCase())) return next
  }
}

function addSeat(room: Room, rawName: string, bot = false): Seat {
  const game = gameById(room.gameId)
  const name = uniqueName(room, rawName)
  const seat: Seat = {
    id: crypto.randomUUID(),
    token: crypto.randomUUID(),
    name,
    connected: true,
    team: 'a',
    lead: false,
    bot,
    epoch: 1,
  }
  const others = room.seats
  if (game.teams) {
    const grove = others.filter((item) => item.team === 'a').length
    const harbor = others.filter((item) => item.team === 'b').length
    seat.team = grove <= harbor ? 'a' : 'b'
  }
  room.seats.push(seat)
  if (game.teams && !room.seats.some((item) => item !== seat && item.team === seat.team && item.lead)) seat.lead = true
  say(room, 'Table', `${name} sat down.`, true)
  return seat
}

export function addBot(room: Room): string | null {
  if (room.status !== 'lobby') return 'That game’s already started.'
  const game = gameById(room.gameId)
  if (room.seats.length >= room.wanted || room.seats.length >= game.max) return 'That table’s full.'
  const used = new Set(room.seats.map((seat) => seat.name))
  const free = BOT_NAMES.filter((item) => !used.has(item))
  const name = free[Math.floor(Math.random() * free.length)] ?? `Guest ${room.seats.length + 1}`
  addSeat(room, name, true)
  return null
}

export function fillBots(room: Room, target?: number): string | null {
  if (room.status !== 'lobby') return 'That game’s already started.'
  const game = gameById(room.gameId)
  const goal = tableSize(game, target ?? room.wanted)
  room.wanted = Math.max(room.wanted, goal)
  let guard = 0
  while (room.seats.length < room.wanted && room.seats.length < game.max && guard < game.max) {
    const error = addBot(room)
    if (error) return error
    guard += 1
  }
  while (!hint(room).canStart && room.seats.length < game.max && guard < game.max) {
    room.wanted = Math.min(game.max, room.seats.length + 1)
    const error = addBot(room)
    if (error) return error
    guard += 1
  }
  return hint(room).canStart ? null : hint(room).startHint
}

export function getRoom(code: string) {
  return rooms.get(code.toUpperCase()) ?? null
}

export function createRoom(
  gameId: GameId,
  rawName: string,
  seats?: number,
  category?: string,
): { room: Room; seat: Seat } | { error: string } {
  const name = cleanName(rawName)
  if (!name) return { error: 'Enter a name.' }
  if (PARKED.has(gameId)) return { error: 'That game is not on the menu.' }
  const game = gameById(gameId)
  const room: Room = {
    code: nextCode(),
    gameId,
    seats: [],
    wanted: tableSize(game, seats),
    status: 'lobby',
    state: null,
    chat: [],
    chatSeq: 0,
    category,
    version: 1,
  }
  rooms.set(room.code, room)
  const seat = addSeat(room, name)
  byToken.set(seat.token, { code: room.code, playerId: seat.id })
  return { room, seat }
}

export function joinRoom(rawCode: string, rawName: string): { room: Room; seat: Seat } | { error: string } {
  const name = cleanName(rawName)
  if (!name) return { error: 'Enter a name.' }
  const room = getRoom(rawCode.trim())
  if (!room) return { error: NO_TABLE }
  if (room.status !== 'lobby') return { error: 'That game’s already started.' }
  const game = gameById(room.gameId)
  if (room.seats.length >= room.wanted || room.seats.length >= game.max) return { error: 'That table’s full.' }
  const seat = addSeat(room, name)
  byToken.set(seat.token, { code: room.code, playerId: seat.id })
  return { room, seat }
}

export function openTable(
  gameId: GameId,
  rawName: string,
  seats?: number,
  bots?: boolean,
  category?: string,
): { room: Room; seat: Seat } | { error: string } {
  const created = createRoom(gameId, rawName, seats, category)
  if ('error' in created) return created
  if (!bots) return created
  const filled = fillBots(created.room, created.room.wanted)
  if (filled) return { error: filled }
  const started = applyMessage(created.room, created.seat.id, { type: 'start' })
  if (started) return { error: started }
  return created
}

export async function shareTable(
  gameId: GameId,
  rawName: string,
  seats?: number,
  bots?: boolean,
  category?: string,
  role?: 'lead' | 'guess',
  pace?: Pace,
  chips?: number,
): Promise<{ room: Room; seat: Seat } | { error: string }> {
  const name = cleanName(rawName)
  if (!name) return { error: 'Enter a name.' }
  if (PARKED.has(gameId)) return { error: 'That game is not on the menu.' }
  const game = gameById(gameId)
  const room: Room = {
    code: '',
    gameId,
    seats: [],
    wanted: tableSize(game, seats),
    status: 'lobby',
    state: null,
    chat: [],
    chatSeq: 0,
    category,
    version: 1,
    pace: pace && PACES.includes(pace) ? pace : 'normal',
    ...(gameId === 'poker' ? { chips: startingStack(chips) } : {}),
  }
  const seat = addSeat(room, name)
  if (bots) {
    const filled = fillBots(room, room.wanted)
    if (filled) return { error: filled }
    if (game.teams && role === 'guess') {
      const mate = room.seats.find((item) => item.bot && item.team === seat.team)
      if (mate) {
        seat.lead = false
        mate.lead = true
      }
    }
    const started = applyMessage(room, seat.id, { type: 'start' }, { closed: false, dropped: [] })
    if (started) return { error: started }
  }
  if (!(await claimRoom(room))) return { error: 'Could not open a table.' }
  return { room, seat }
}

/** Why a table has no seat for a newcomer, or null when it has one. */
function noSeat(room: Room | null): string | null {
  if (!room) return NO_TABLE
  if (room.status !== 'lobby') return 'That game’s already started.'
  const game = gameById(room.gameId)
  if (room.seats.length >= room.wanted || room.seats.length >= game.max) return 'That table’s full.'
  return null
}

/**
 * Whether a code leads to a free seat, without taking it, so a player can check before leaving the
 * table they're at. With a seat free, also what the table is, so an invite can say so.
 */
export async function peekShared(rawCode: string): Promise<{ error: string | null; table?: TablePeek }> {
  if (typeof rawCode !== 'string') return { error: NO_TABLE }
  const room = await readRoom(rawCode.trim().toUpperCase())
  const error = noSeat(room)
  if (error || !room) return { error }
  return { error: null, table: { game: room.gameId, host: host(room)?.name ?? '', seated: room.seats.length, wanted: room.wanted } }
}

export async function joinShared(rawCode: string, rawName: string): Promise<{ room: Room; seat: Seat } | { error: string }> {
  const name = cleanName(rawName)
  if (!name) return { error: 'Enter a name.' }
  const code = rawCode.trim().toUpperCase()
  return withLock(code, async () => {
    const room = await readRoom(code)
    const problem = noSeat(room)
    if (problem || !room) return { error: problem ?? NO_TABLE }
    const seat = addSeat(room, name)
    room.version += 1
    await writeRoom(room, [])
    return { room, seat }
  }).catch(busy)
}

export async function resume(token: string): Promise<{ room: Room; seat: Seat } | { error: string }> {
  const found = await readSeat(token)
  if (!found) return { error: 'That seat is gone.' }
  return withLock(found.code, async () => {
    const room = await readRoom(found.code)
    if (!room) return { error: 'That table has packed up and gone.' }
    const seat = room.seats.find((item) => item.id === found.playerId && item.token === token)
    if (!seat) return { error: 'That seat is gone.' }
    seat.connected = true
    seat.epoch += 1
    delete seat.leftAt
    if (seat.away) {
      seat.bot = false
      delete seat.away
      say(room, 'Table', `${seat.name} is back.`, true)
    }
    room.version += 1
    await writeRoom(room, [])
    return { room, seat }
  }).catch(busy)
}

/** Marks a seat's player as gone. `at` is when they were last heard from, if that was a while ago. */
export async function disconnect(token: string, epoch: number, at = Date.now()): Promise<Room | null> {
  const found = await readSeat(token)
  if (!found) return null
  return withLock(found.code, async () => {
    const room = await readRoom(found.code)
    if (!room) return null
    const seat = room.seats.find((item) => item.id === found.playerId && item.token === token)
    if (!seat || seat.epoch !== epoch) return null
    seat.connected = false
    seat.leftAt = at
    room.version += 1
    await writeRoom(room, [])
    return room
  })
}

function overdue(room: Room, now: number) {
  return room.seats.filter((seat) => !seat.bot && !seat.connected && seat.leftAt !== undefined && now - seat.leftAt >= TAKEOVER_MS)
}

/** Hands a seat to a bot once its player has been gone for TAKEOVER_MS mid-game. They take it back by resuming. */
export async function takeOverSeats(seen: Room): Promise<Room | null> {
  if (seen.status !== 'playing' || overdue(seen, Date.now()).length === 0) return null
  return withLock(seen.code, async () => {
    const room = await readRoom(seen.code)
    if (!room || room.status !== 'playing') return null
    const late = overdue(room, Date.now())
    if (late.length === 0) return null
    for (const seat of late) {
      seat.bot = true
      seat.away = true
      say(room, 'Table', `${seat.name} lost the connection. A bot plays their seat until they are back.`, true)
    }
    room.version += 1
    await writeRoom(room, [])
    return room
  }).catch(() => null)
}

export async function commit(
  code: string,
  playerId: string,
  message: ClientMessage,
): Promise<{ error: string | null; room: Room | null; closed: boolean }> {
  return withLock(code, async () => {
    const room = await readRoom(code)
    if (!room) return { error: 'That table has packed up and gone.', room: null, closed: true }
    const plan: WritePlan = { closed: false, dropped: [] }
    const before = JSON.stringify(room)
    const error = applyMessage(room, playerId, message, plan)
    if (plan.closed) {
      await removeRoom(room.code, plan.dropped)
      return { error, room: null, closed: true }
    }
    if (JSON.stringify(room) !== before) {
      room.version += 1
      await writeRoom(room, plan.dropped)
    }
    return { error, room, closed: false }
  })
}

export async function takeBotTurn(
  code: string,
  expected: number,
  choose: (room: Room) => { id: string; action: GameAction } | null,
): Promise<{ error: string | null; room: Room | null; moved: boolean }> {
  return withLock(code, async () => {
    const room = await readRoom(code)
    if (!room) return { error: null, room: null, moved: false }
    // Someone else changed the table first (a move, a restart): this turn was chosen for a table
    // that is gone, so the bot does nothing.
    if (room.version !== expected) return { error: null, room, moved: false }
    const next = choose(room)
    if (!next) return { error: null, room, moved: false }
    const error = applyMessage(room, next.id, { type: 'action', action: next.action }, { closed: false, dropped: [] })
    if (error) return { error, room, moved: false }
    room.version += 1
    await writeRoom(room, [])
    return { error: null, room, moved: true }
  })
}

function busy(error: unknown): { error: string } {
  if (error instanceof Error && error.message === 'The table is busy.') return { error: error.message }
  throw error
}

/**
 * A clue for a team where only bots guess has to be one they can follow, or they would just tap
 * something. Better to ask for another word than to lose the turn, or the game, to a blind guess.
 */
function lostOnBots(room: Room, playerId: string, word: unknown): string | null {
  if (room.gameId !== 'signal' || typeof word !== 'string') return null
  const state = room.state as SignalState
  const giver = room.seats.find((seat) => seat.id === playerId)
  if (state.phase !== 'clue' || state.leads[state.turn] !== playerId || giver?.bot) return null
  const guessers = room.seats.filter((seat) => seat.id !== playerId && state.teams[state.turn].includes(seat.id))
  if (guessers.length === 0 || guessers.some((seat) => !seat.bot) || clueError(state.tiles, word)) return null
  if (clueReaches(state.tiles, word)) return null
  return `Your bot ${guessers.length > 1 ? 'teammates don’t' : 'teammate doesn’t'} link “${word.trim().toLowerCase()}” to any word here. Try another.`
}

export function applyMessage(room: Room, playerId: string, message: ClientMessage, plan: WritePlan = { closed: false, dropped: [] }): string | null {
  const game = gameById(room.gameId)
  const seat = room.seats.find((item) => item.id === playerId)
  if (!seat) return 'You’re not at this table.'

  if (message.type === 'leave') {
    const started = room.status === 'playing'
    plan.dropped.push(seat.token)
    byToken.delete(seat.token)
    // Mid-game, a bot takes the seat for good and the others play on. The table only packs up
    // once nobody real is left at it.
    const people = room.seats.filter((item) => item.id !== playerId && (!item.bot || item.away))
    if (started && people.length > 0) {
      seat.bot = true
      seat.connected = true
      delete seat.away
      delete seat.leftAt
      seat.token = `left-${seat.token}`
      say(room, 'Table', `${seat.name} left. A bot plays their seat.`, true)
      return null
    }
    room.seats = room.seats.filter((item) => item.id !== playerId)
    // A team that just lost its lead in the lobby gets a new one, as when a bot is removed.
    if (game.teams && seat.lead) {
      const mate = room.seats.find((item) => item.team === seat.team)
      if (mate) mate.lead = true
    }
    say(room, 'Table', `${seat.name} left.`, true)
    if (started || room.seats.every((item) => item.bot)) {
      for (const other of room.seats) {
        plan.dropped.push(other.token)
        byToken.delete(other.token)
      }
      plan.closed = true
      rooms.delete(room.code)
    }
    return null
  }

  if (message.type === 'team') {
    if (!game.teams || room.status !== 'lobby') return 'Teams are already set.'
    if (message.team !== 'a' && message.team !== 'b') return 'Bad message.'
    if (seat.team === message.team) return null
    const old = seat.team
    seat.team = message.team
    seat.lead = false
    // The team left behind keeps a lead, and the new team keeps the one it had.
    const left = room.seats.filter((item) => item.team === old)
    if (left.length > 0 && !left.some((item) => item.lead)) left[0].lead = true
    if (!room.seats.some((item) => item.team === seat.team && item.lead)) seat.lead = true
    return null
  }

  if (message.type === 'lead') {
    if (!game.teams || room.status !== 'lobby') return 'The lead is already set.'
    for (const other of room.seats) {
      if (other.team === seat.team) other.lead = other.id === seat.id
    }
    return null
  }

  if (message.type === 'bot') return addBot(room)
  if (message.type === 'unbot') {
    if (room.status !== 'lobby') return 'That game’s already started.'
    const bot = room.seats.find((item) => item.id === message.target && item.bot)
    if (!bot) return 'That seat is not a bot.'
    room.seats = room.seats.filter((item) => item.id !== bot.id)
    // A team that just lost its lead gets a new one.
    if (game.teams && bot.lead) {
      const mate = room.seats.find((item) => item.team === bot.team)
      if (mate) mate.lead = true
    }
    say(room, 'Table', `${bot.name} leaves the table.`, true)
    return null
  }
  if (message.type === 'fill') return fillBots(room)

  if (message.type === 'start') {
    if (room.status !== 'lobby') return 'That game’s already started.'
    const ready = hint(room)
    if (!ready.canStart) return ready.startHint
    deal(room)
    room.status = 'playing'
    say(room, 'Table', `${game.name} is dealt.`, true)
    return null
  }

  if (message.type === 'pace') {
    if (host(room)?.id !== playerId) return 'Only the person who opened the table sets the bot speed.'
    if (!PACES.includes(message.pace)) return 'Bad message.'
    room.pace = message.pace
    return null
  }

  if (message.type === 'restart') {
    if (room.status !== 'playing') return 'Deal the game first.'
    if (host(room)?.id !== playerId) return 'Only the person who opened the table can restart it.'
    deal(room)
    say(room, 'Table', `${seat.name} restarted the game.`, true)
    return null
  }

  if (message.type === 'chat') {
    if (typeof message.text !== 'string') return 'Bad message.'
    const text = message.text.replace(/\s+/g, ' ').trim().slice(0, 200)
    if (!text) return null
    const rule = room.status === 'playing' ? game.chat(room.state, playerId) : null
    if (rule && !rule.public) return rule.note ?? 'The table chat is closed for now.'
    say(room, seat.name, text)
    return null
  }

  if (message.type === 'action') {
    if (room.status !== 'playing') return 'Deal the game first.'
    if (!message.action || typeof message.action !== 'object' || typeof message.action.type !== 'string') return 'Bad message.'
    const lost = message.action.type === 'clue' ? lostOnBots(room, playerId, message.action.word) : null
    if (lost) return lost
    const before = room.gameId === 'blank' ? (room.state as ImposterSnap) : null
    const result = game.apply(room.state, playerId, message.action, Math.random)
    if (!result.ok) return result.error
    room.state = result.state
    if (before) announceImposter(room, before, room.state as ImposterSnap)
    return null
  }

  return null
}
