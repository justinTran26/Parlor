import type { GameAction, GameId } from '../shared/actions'
import { GAMES, PARKED, gameById } from '../shared/games/catalog'
import { startingStack } from '../shared/games/poker'
import { allIn, applyTrivia, hurryTrivia, loadQuestions, resumeTrivia, type TriviaState } from '../shared/games/trivia'
import { clueError, type SignalState } from '../shared/games/signal'
import { PACES, REACTIONS, type ChatLine, type Pace, type Reaction, type RoomView, type TablePeek } from '../shared/protocol'
import type { ClientMessage } from '../shared/protocol'
import { clueReaches, triviaBot } from './bots'
import { winnersOf } from './tally'
import { TRIVIA_QUESTIONS } from './trivia-questions'
import { claimRoom, randomCode, readRoom, readSeat, removeRoom, withLock, writeRoom } from './store'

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
  /** When they went to look at the lobby, if they are still there. */
  out?: number
  /** Someone left this seat for good mid-game. If they come back by the link, it's theirs again. */
  left?: boolean
  /** Sat down mid-game with nobody to take over from, so they are in from the next deal. */
  waiting?: boolean
}

loadQuestions(TRIVIA_QUESTIONS)

export const NO_TABLE = 'No table with that code.'
/** How long a player may be gone mid-game before a bot plays their seat. */
export const TAKEOVER_MS = 60_000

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
  /** Games won here by each seat, across every game the table has played. */
  wins?: Record<string, number>
  /** How many games have been finished here. */
  played?: number
  /** The last few reactions. They live on the table so a friend on another server sees them too. */
  reacts?: { id: number; seat: string; mark: Reaction; at: number }[]
}

/** A reaction is on screen for about this long; after that nobody is sent it. */
const REACT_MS = 5000
/** The least time between two reactions from one seat. */
const REACT_GAP_MS = 600

export interface WritePlan {
  closed: boolean
  dropped: string[]
}

const rooms = new Map<string, Room>()
const byToken = new Map<string, { code: string; playerId: string }>()

function nextCode(): string {
  const next = randomCode()
  return rooms.has(next) ? nextCode() : next
}

function cleanName(name: string): string | null {
  // Clip to 16 UTF-16 units, as the name field does, without cutting an emoji in half.
  // Marks that flip the text around them are dropped: they would scramble the lines a name is in.
  const next = name.replace(/[\u202A-\u202E\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).replace(/[\uD800-\uDBFF]$/, '')
  // A name nobody can see is no name.
  if (!/[^\s\p{C}\p{M}\u3164\uFFA0\u115F\u1160\u2800]/u.test(next)) return null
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
    say(room, 'Table', `Words: ${after.players.map((player) => `${player.name} "${player.clue ?? 'nothing'}"`).join(', ')}.`, true)
  }
  // Read the votes from the state after the last vote, so every vote is counted.
  if (before.phase === 'vote' && after.phase !== 'vote' && after.players && after.lastVotes) {
    const votes = after.lastVotes
    say(room, 'Table', `Votes: ${after.players.filter((player) => votes[player.id]).map((player) => `${votes[player.id]} for ${player.name}`).join(', ')}.`, true)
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

/** Reactions stop where the chat does, except in Imposter: a raised eyebrow is half the game. */
function mayReact(room: Room, seat: Seat | undefined) {
  if (!seat) return false
  return room.status === 'lobby' || Boolean(seat.waiting) || room.gameId === 'blank' || gameById(room.gameId).chat(room.state, seat.id).public
}

export function present(room: Room, playerId: string): RoomView {
  const game = gameById(room.gameId)
  const seat = room.seats.find((item) => item.id === playerId)
  const { canStart, startHint } = hint(room)
  const chat = room.status === 'lobby' || !seat || seat.waiting ? { public: true } : game.chat(room.state, playerId)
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
      out: Boolean(item.out),
      waiting: Boolean(item.waiting),
      wins: room.wins?.[item.id] ?? 0,
    })),
    chat: room.chat,
    canStart: room.status === 'lobby' && canStart,
    startHint,
    chatOpen,
    chatNote: chatOpen ? '' : (chat.note ?? 'The table chat is closed for now.'),
    canReact: mayReact(room, seat),
    reacts: (room.reacts ?? []).filter((item) => Date.now() - item.at < REACT_MS).map(({ id, seat: from, mark }) => ({ id, seat: from, mark })),
    played: room.played ?? 0,
    wanted: room.wanted,
    isHost: host(room)?.id === playerId,
    hostName: host(room)?.name ?? '',
    canRestart: room.status === 'playing' && host(room)?.id === playerId,
    deal: room.deals ?? 0,
    pace: room.pace ?? 'normal',
    table: room.status === 'playing' && seat && !seat.waiting ? (game.view(room.state, playerId) as RoomView['table']) : null,
  }
}

function isPerson(seat: Seat) {
  return !seat.bot || Boolean(seat.away)
}

function longGone(seat: Seat, now = Date.now()) {
  return !seat.connected && seat.leftAt !== undefined && now - seat.leftAt >= TAKEOVER_MS
}

/**
 * Who runs the table: the first person at it. If they have been gone a while, the next person
 * stands in, so the others are never stuck, and it's theirs again when they are back.
 */
function host(room: Room) {
  const people = room.seats.filter(isPerson)
  const here = people.filter((seat) => !longGone(seat))
  return here.find((seat) => !seat.waiting) ?? here[0] ?? people[0]
}

function deal(room: Room) {
  const game = gameById(room.gameId)
  room.deals = (room.deals ?? 0) + 1
  for (const seat of room.seats) delete seat.waiting
  const before = room.state as { used?: string[]; word?: string; leads?: Record<string, string> } | null | undefined
  // A restart keeps what the table has been through: Imposter's spent words, Codeword's clue-givers.
  const leads = room.gameId === 'signal' ? before?.leads : undefined
  const used = room.gameId === 'trivia' ? (before as TriviaState | null | undefined)?.used
    : room.gameId === 'blank' && before ? before.used ?? (before.word ? [before.word] : undefined) : undefined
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
  const used = new Set(room.seats.map((seat) => seat.name.toLowerCase()))
  let number = 1
  while (used.has(`bot ${number}`)) number += 1
  addSeat(room, `Bot ${number}`, true)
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
  const problem = noSeat(room, name)
  if (problem) return { error: problem }
  const seat = takeSeat(room, name)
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

/**
 * A seat this name had here and isn't in: they left, or came back in another browser. A seat
 * that only just dropped is kept for its own player, so a second Sam can't take the first's.
 */
function oldSeat(room: Room, name: string) {
  const same = room.seats.filter((seat) => seat.name.toLowerCase() === name.toLowerCase())
  return same.find((seat) => (seat.left && seat.bot) || (isPerson(seat) && longGone(seat)))
}

/** The bot a newcomer takes over from mid-game. In Codeword, a guesser before a clue-giver. */
function spareBot(room: Room) {
  const bots = room.seats.filter((seat) => !isPerson(seat))
  const state = room.state as { leads?: Record<string, string>; players?: { id: string; chips?: number }[] } | null
  const leads = Object.values(state?.leads ?? {})
  const broke = (seat: Seat) => state?.players?.some((player) => player.id === seat.id && player.chips === 0) ?? false
  // One nobody has left behind first, then the best of the rest.
  const cost = (seat: Seat) => (leads.includes(seat.id) ? 4 : 0) + (broke(seat) ? 2 : 0) + (seat.left ? 1 : 0)
  return bots.sort((a, b) => cost(a) - cost(b))[0]
}

/** Why a table has no seat for a newcomer, or null when it has one. */
function noSeat(room: Room | null, name?: string | null): string | null {
  if (!room) return NO_TABLE
  if (name && oldSeat(room, name)) return null
  if (room.seats.some((seat) => !isPerson(seat))) return null
  return room.seats.length >= gameById(room.gameId).max ? 'That table’s full.' : null
}

/** Writes a new name over an old one everywhere the game keeps it for this seat. */
function renameIn(value: unknown, id: string, from: string, to: string) {
  if (!value || typeof value !== 'object') return
  const item = value as Record<string, unknown>
  if ((item.id === id || item.playerId === id) && item.name === from) item.name = to
  if (item[id] === from) item[id] = to
  for (const child of Object.values(item)) renameIn(child, id, from, to)
}

/**
 * Sits someone down wherever there is room: the seat they had, an open one, a bot's, or one more
 * chair. Mid-game, that chair is in from the next deal. Ask noSeat first.
 */
function takeSeat(room: Room, name: string, dropped: string[] = []): Seat {
  const old = oldSeat(room, name)
  const seat = old ?? (room.status === 'playing' ? spareBot(room) : undefined)
  if (seat) {
    // Not by the name alone: someone called "Bot 1" can sit down in Bot 1's place.
    const returning = seat === old
    if (isPerson(seat)) dropped.push(seat.token)
    byToken.delete(seat.token)
    if (!returning) {
      const before = seat.name
      seat.name = ''
      seat.name = uniqueName(room, name)
      renameIn(room.state, seat.id, before, seat.name)
      const state = room.state as { banner?: unknown } | null
      if (state && typeof state.banner === 'string') state.banner = state.banner.split(before).join(seat.name)
      // The seat's wins were the bot's.
      if (room.wins) delete room.wins[seat.id]
      say(room, 'Table', `${seat.name} sat down in ${before}’s place.`, true)
    } else {
      say(room, 'Table', `${seat.name} is back.`, true)
    }
    seat.token = crypto.randomUUID()
    seat.epoch += 1
    seat.connected = true
    seat.bot = false
    delete seat.away
    delete seat.left
    delete seat.leftAt
    delete seat.out
    return seat
  }
  if (room.status === 'playing') {
    const late = addSeat(room, name)
    late.waiting = true
    say(room, 'Table', `${late.name} is in from the next deal.`, true)
    return late
  }
  if (room.seats.length >= room.wanted) {
    // A friend is worth more than a bot, and more than the number picked when the table opened.
    const bot = room.seats.filter((item) => !isPerson(item)).at(-1)
    if (bot) removeSeat(room, bot)
    else room.wanted += 1
  }
  return addSeat(room, name)
}

/** Takes a seat away before the deal. A team that loses its lead gets a new one. */
function removeSeat(room: Room, seat: Seat) {
  room.seats = room.seats.filter((item) => item.id !== seat.id)
  if (!gameById(room.gameId).teams || !seat.lead) return
  const mate = room.seats.find((item) => item.team === seat.team)
  if (mate) mate.lead = true
}

/** Puts another game on the table. The people stay, with the same code; bots make way. */
function setUp(room: Room, by: Seat, message: Extract<ClientMessage, { type: 'setup' }>): string | null {
  const listed = GAMES.some((item) => item.id === message.game) && !PARKED.has(message.game)
  const game = listed ? gameById(message.game) : null
  if (!game || game.max < 2) return 'Pick a game for the table.'
  const people = room.seats.filter(isPerson)
  if (people.length > game.max) return `${game.name} seats ${game.max}, and there are ${people.length} of you.`
  const same = room.gameId === game.id
  room.seats = people
  room.gameId = game.id
  room.status = 'lobby'
  // The same game again remembers what it has used, such as Imposter's words.
  if (!same) room.state = null
  room.wanted = Math.max(people.length, tableSize(game, message.seats ?? people.length))
  room.category = typeof message.category === 'string' ? message.category : undefined
  if (game.id === 'poker') room.chips = startingStack(message.chips)
  else delete room.chips
  people.forEach((seat, index) => {
    seat.bot = false
    delete seat.away
    delete seat.waiting
    if (same) return
    seat.team = game.teams && index % 2 ? 'b' : 'a'
    seat.lead = game.teams && index < 2
  })
  say(room, 'Table', same ? `${by.name} set the table for another game of ${game.name}.` : `${by.name} switched the table to ${game.name}.`, true)
  return null
}

/**
 * Whether a code leads to a free seat, without taking it, so a player can check before leaving the
 * table they're at. With a seat free, also what the table is, so an invite can say so.
 */
export async function peekShared(rawCode: string, rawName?: unknown): Promise<{ error: string | null; table?: TablePeek }> {
  if (typeof rawCode !== 'string') return { error: NO_TABLE }
  const room = await readRoom(rawCode.trim().toUpperCase())
  const name = typeof rawName === 'string' ? cleanName(rawName) : ''
  const error = noSeat(room, name)
  if (error || !room) return { error }
  const playing = room.status === 'playing'
  const place = name && oldSeat(room, name) ? 'yours' : !playing ? 'open' : spareBot(room) ? 'bot' : 'next'
  const seated = playing ? room.seats.filter(isPerson).length : room.seats.length
  return { error: null, table: { game: room.gameId, host: host(room)?.name ?? '', seated, wanted: Math.max(room.wanted, room.seats.length), place } }
}

export async function joinShared(rawCode: string, rawName: string): Promise<{ room: Room; seat: Seat } | { error: string }> {
  const name = cleanName(rawName)
  if (!name) return { error: 'Enter a name.' }
  const code = rawCode.trim().toUpperCase()
  return withLock(code, async () => {
    const room = await readRoom(code)
    const problem = noSeat(room, name)
    if (problem || !room) return { error: problem ?? NO_TABLE }
    const dropped: string[] = []
    const seat = takeSeat(room, name, dropped)
    room.version += 1
    await writeRoom(room, dropped)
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
    const held = !anyoneHere(room)
    seat.connected = true
    seat.epoch += 1
    delete seat.leftAt
    // Someone who only stepped into the lobby is still there: a new connection isn't coming back.
    if (seat.away && !seat.out) {
      seat.bot = false
      delete seat.away
      say(room, 'Table', `${seat.name} is back.`, true)
    }
    if (held) pickUpQuiz(room)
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
    hurryQuiz(room)
    room.version += 1
    await writeRoom(room, [])
    return room
  })
}

function overdue(room: Room, now: number) {
  // Someone looking at the lobby is only covered if it keeps somebody at the table waiting.
  const watched = room.seats.some((seat) => !seat.bot && seat.connected && !seat.out)
  const steppedOut = (seat: Seat) => watched && seat.out !== undefined && now - seat.out >= TAKEOVER_MS
  return room.seats.filter((seat) => !seat.bot && !seat.waiting && (longGone(seat, now) || steppedOut(seat)))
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
      say(room, 'Table', `${seat.name} ${seat.connected ? 'stepped out' : 'lost the connection'}. A bot plays their seat until they are back.`, true)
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
    // Playing a move means you're at the table, whatever another tab last said.
    if (message.type === 'action') applyMessage(room, playerId, { type: 'out', out: false })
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

/**
 * Trivia never waits on a bot, or on someone who isn't there. Once every person at the table has
 * answered, the bots answer too and the result comes up; once they have all read it, the next
 * question follows. All in the same save, so there is no gap.
 */
function hurryQuiz(room: Room) {
  if (room.gameId !== 'trivia' || room.status !== 'playing') return
  const people = room.seats.filter((seat) => !seat.waiting && atTable(seat)).map((seat) => seat.id)
  if (!allIn(room.state as TriviaState, people)) return
  const bots = room.seats.filter((seat) => seat.bot).map((seat) => seat.id)
  const phase = (room.state as TriviaState).phase
  for (let guard = 0; phase === 'ask' && guard < room.seats.length; guard++) {
    const next = triviaBot(room.state as TriviaState, bots, true)
    const step = next && applyTrivia(room.state as TriviaState, next.id, next.action, Math.random)
    if (!step?.ok) break
    room.state = step.state
  }
  if ((room.state as TriviaState).phase !== phase) return
  room.state = hurryTrivia(room.state as TriviaState)
  tally(room, null)
}

/** A person who is looking at the table right now: not in the lobby, and not off the line. */
const atTable = (seat: Seat) => !seat.bot && seat.connected && seat.out === undefined

/** False when a game would play on with nobody to see it. */
export const anyoneHere = (room: Room) => room.seats.some(atTable)

/** The first person back at a quiz that held for them gets the question's time again. */
function pickUpQuiz(room: Room) {
  if (room.gameId === 'trivia' && room.status === 'playing') room.state = resumeTrivia(room.state as TriviaState)
}

/** Counts a win the moment a game is decided. `before`: who had already won it, if anyone. */
function tally(room: Room, before: string[] | null) {
  const winners = before ? null : winnersOf(room.gameId, room.state)
  if (!winners) return
  room.played = (room.played ?? 0) + 1
  room.wins ??= {}
  for (const id of winners) room.wins[id] = (room.wins[id] ?? 0) + 1
}

/** With many bots still to answer, a few do at once: each answer is a save. */
function answerTogether(room: Room) {
  const bots = room.seats.filter((seat) => seat.bot).map((seat) => seat.id)
  const open = (room.state as TriviaState).players.filter((player) => bots.includes(player.id) && player.choice === null).length
  for (let more = Math.floor(open / 2); more > 0; more--) {
    const next = triviaBot(room.state as TriviaState, bots)
    const step = next && applyTrivia(room.state as TriviaState, next.id, next.action, Math.random)
    if (!step?.ok) return
    room.state = step.state
  }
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
    if (started && people.length > 0 && !seat.waiting) {
      seat.bot = true
      seat.connected = true
      seat.left = true
      delete seat.away
      delete seat.leftAt
      delete seat.out
      seat.token = `left-${seat.token}`
      say(room, 'Table', `${seat.name} left. A bot plays their seat.`, true)
      hurryQuiz(room)
      return null
    }
    removeSeat(room, seat)
    say(room, 'Table', `${seat.name} left.`, true)
    if (people.length === 0) {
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
    const target = room.seats.find((item) => item.id === message.target)
    // The host can also free the seat of someone who has lost the connection.
    const gone = target && !target.bot && !target.connected && host(room)?.id === playerId && target.id !== playerId
    if (!target || (!target.bot && !gone)) return 'That seat is not a bot.'
    if (gone) {
      plan.dropped.push(target.token)
      byToken.delete(target.token)
    }
    removeSeat(room, target)
    say(room, 'Table', `${target.name} leaves the table.`, true)
    return null
  }
  if (message.type === 'setup') {
    if (host(room)?.id !== playerId) return `Only ${host(room)?.name ?? 'the host'} can change the game here.`
    return setUp(room, seat, message)
  }
  if (message.type === 'out') {
    if (message.out === true) {
      if (seat.out !== undefined) return null
      seat.out = Date.now()
      hurryQuiz(room)
      return null
    }
    const held = !anyoneHere(room)
    delete seat.out
    if (seat.away) {
      seat.bot = false
      delete seat.away
      say(room, 'Table', `${seat.name} is back.`, true)
    }
    if (held) pickUpQuiz(room)
    return null
  }
  if (message.type === 'fill') return fillBots(room)

  if (message.type === 'start') {
    if (room.status !== 'lobby') return 'That game’s already started.'
    if (message.short === true) room.wanted = Math.max(game.min, room.seats.length)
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
    const rule = room.status === 'playing' && !seat.waiting ? game.chat(room.state, playerId) : null
    if (rule && !rule.public) return rule.note ?? 'The table chat is closed for now.'
    say(room, seat.name, text)
    return null
  }

  if (message.type === 'react') {
    if (!REACTIONS.includes(message.mark)) return 'Bad message.'
    const now = Date.now()
    const last = room.reacts?.filter((item) => item.seat === playerId).at(-1)
    // Too soon, or at a moment it could give something away: nothing to complain about.
    if (!mayReact(room, seat) || (last && now - last.at < REACT_GAP_MS)) return null
    room.reacts = [...(room.reacts ?? []).filter((item) => now - item.at < REACT_MS), { id: (room.reacts?.at(-1)?.id ?? 0) + 1, seat: playerId, mark: message.mark, at: now }].slice(-12)
    return null
  }

  if (message.type === 'action') {
    if (room.status !== 'playing') return 'Deal the game first.'
    if (seat.waiting) return 'You’re in from the next deal.'
    if (!message.action || typeof message.action !== 'object' || typeof message.action.type !== 'string') return 'Bad message.'
    const lost = message.action.type === 'clue' ? lostOnBots(room, playerId, message.action.word) : null
    if (lost) return lost
    const before = room.gameId === 'blank' ? (room.state as ImposterSnap) : null
    const over = (room.state as { phase?: string } | null)?.phase
    const decided = winnersOf(room.gameId, room.state)
    // Someone is waiting for a seat, so the next quiz is dealt here and now. Letting the game deal
    // one first would spend a set of questions nobody sees.
    if (room.gameId === 'trivia' && message.action.type === 'continue' && over === 'over' && room.seats.some((item) => item.waiting)) {
      deal(room)
      return null
    }
    const result = game.apply(room.state, playerId, message.action, Math.random)
    if (!result.ok) return result.error
    room.state = result.state
    // Someone who came late is dealt in with the next game. Poker's next hand is still the same
    // match, so there they wait for the match to end.
    if (message.action.type === 'continue' && room.seats.some((item) => item.waiting) && (room.gameId !== 'poker' || over === 'match-over')) {
      deal(room)
      return null
    }
    if (before) announceImposter(room, before, room.state as ImposterSnap)
    tally(room, decided)
    if (seat.bot && message.action.type === 'answer') answerTogether(room)
    hurryQuiz(room)
    return null
  }

  return null
}
