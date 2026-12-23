import type { GameId } from '../shared/actions'
import { PARKED, gameById } from '../shared/games/catalog'
import type { ChatLine, RoomView } from '../shared/protocol'
import type { ClientMessage } from '../shared/protocol'

interface Seat {
  id: string
  token: string
  name: string
  connected: boolean
  team: 'a' | 'b'
  lead: boolean
  bot: boolean
}

const BOT_NAMES = ['Nell', 'Hugh', 'Ida', 'Otto', 'Tess', 'Remy', 'Cora', 'Wes', 'June', 'Paul']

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
}

const rooms = new Map<string, Room>()
const byToken = new Map<string, { code: string; playerId: string }>()

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function code(): string {
  let next = ''
  for (let i = 0; i < 4; i++) next += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  return rooms.has(next) ? code() : next
}

function cleanName(name: string): string | null {
  const next = name.replace(/\s+/g, ' ').trim().slice(0, 16)
  if (!next) return null
  return next
}

function say(room: Room, name: string, text: string, system = false) {
  room.chat.push({ id: ++room.chatSeq, name, text, system })
  if (room.chat.length > 80) room.chat.shift()
}

interface ImposterSnap {
  phase: string
  word?: string
  winner?: string | null
  players?: { id: string; name: string; clue: string | null; vote: string | null }[]
}

function announceImposter(room: Room, before: ImposterSnap, after: ImposterSnap) {
  if (before.phase === 'clue' && after.phase === 'vote' && after.players) {
    say(room, 'Table', 'Words', true)
    for (const player of after.players) say(room, 'Table', `${player.name}: ${player.clue ?? '…'}`, true)
  }
  if (before.phase === 'vote' && after.phase === 'clue' && before.players) {
    const counts = new Map<string, number>()
    for (const player of before.players) {
      if (!player.vote) continue
      counts.set(player.vote, (counts.get(player.vote) ?? 0) + 1)
    }
    say(room, 'Table', 'Votes', true)
    for (const player of before.players) say(room, 'Table', `${player.name}: ${counts.get(player.id) ?? 0}`, true)
    say(room, 'Table', 'The Imposter stays. Same word. Another round.', true)
  }
}

export function findToken(token: string) {
  return byToken.get(token) ?? null
}

export function getRoom(code: string) {
  return rooms.get(code.toUpperCase()) ?? null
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
  const chatOpen = room.status === 'lobby' ? true : game.chat(room.state, playerId).public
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
      bot: item.bot,
    })),
    chat: room.chat.filter(() => chatOpen || true),
    canStart: room.status === 'lobby' && canStart,
    startHint,
    chatOpen,
    wanted: room.wanted,
    table: room.status === 'playing' && seat ? (game.view(room.state, playerId) as RoomView['table']) : null,
  }
}

function addSeat(room: Room, name: string, bot = false): Seat {
  const game = gameById(room.gameId)
  const seat: Seat = {
    id: crypto.randomUUID(),
    token: crypto.randomUUID(),
    name,
    connected: true,
    team: 'a',
    lead: false,
    bot,
  }
  const others = room.seats
  if (game.teams) {
    const grove = others.filter((item) => item.team === 'a').length
    const harbor = others.filter((item) => item.team === 'b').length
    seat.team = grove <= harbor ? 'a' : 'b'
  }
  room.seats.push(seat)
  if (game.teams && !room.seats.some((item) => item !== seat && item.team === seat.team && item.lead)) seat.lead = true
  byToken.set(seat.token, { code: room.code, playerId: seat.id })
  say(room, 'Table', bot ? `${name} takes a seat.` : `${name} joined.`, true)
  return seat
}

export function addBot(room: Room): string | null {
  if (room.status !== 'lobby') return 'The game has started.'
  const game = gameById(room.gameId)
  if (room.seats.length >= room.wanted || room.seats.length >= game.max) return 'That table is already seated.'
  const used = new Set(room.seats.map((seat) => seat.name))
  const name = BOT_NAMES.find((item) => !used.has(item)) ?? `Guest ${room.seats.length + 1}`
  addSeat(room, name, true)
  return null
}

export function fillBots(room: Room, target?: number): string | null {
  if (room.status !== 'lobby') return 'The game has started.'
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

export function createRoom(
  gameId: GameId,
  rawName: string,
  seats?: number,
  category?: string,
): { room: Room; seat: Seat } | { error: string } {
  const name = cleanName(rawName)
  if (!name) return { error: 'The table needs a name.' }
  if (PARKED.has(gameId)) return { error: 'That game is not on the menu.' }
  const game = gameById(gameId)
  const room: Room = {
    code: code(),
    gameId,
    seats: [],
    wanted: tableSize(game, seats),
    status: 'lobby',
    state: null,
    chat: [],
    chatSeq: 0,
    category,
  }
  rooms.set(room.code, room)
  const seat = addSeat(room, name)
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

export function joinRoom(rawCode: string, rawName: string): { room: Room; seat: Seat } | { error: string } {
  const name = cleanName(rawName)
  if (!name) return { error: 'The table needs a name.' }
  const room = getRoom(rawCode.trim())
  if (!room) return { error: 'No room with that code.' }
  if (room.status !== 'lobby') return { error: 'That game has already started.' }
  const game = gameById(room.gameId)
  if (room.seats.length >= room.wanted || room.seats.length >= game.max) return { error: 'That table is already seated.' }
  return { room, seat: addSeat(room, name) }
}

export function resume(token: string): { room: Room; seat: Seat } | { error: string } {
  const found = byToken.get(token)
  if (!found) return { error: 'That seat is gone.' }
  const room = rooms.get(found.code)
  if (!room) return { error: 'That room is gone.' }
  const seat = room.seats.find((item) => item.id === found.playerId)
  if (!seat) return { error: 'That seat is gone.' }
  seat.connected = true
  return { room, seat }
}

export function disconnect(token: string) {
  const found = byToken.get(token)
  if (!found) return null
  const room = rooms.get(found.code)
  const seat = room?.seats.find((item) => item.id === found.playerId)
  if (room && seat) seat.connected = false
  return room ?? null
}

export function applyMessage(room: Room, playerId: string, message: ClientMessage): string | null {
  const game = gameById(room.gameId)
  const seat = room.seats.find((item) => item.id === playerId)
  if (!seat) return 'You are not at this table.'

  if (message.type === 'leave') {
    const started = room.status === 'playing'
    room.seats = room.seats.filter((item) => item.id !== playerId)
    byToken.delete(seat.token)
    say(room, 'Table', `${seat.name} went home.`, true)
    if (started || room.seats.length === 0) {
      for (const other of room.seats) byToken.delete(other.token)
      rooms.delete(room.code)
    }
    return null
  }

  if (message.type === 'team') {
    if (!game.teams || room.status !== 'lobby') return 'Teams are already set.'
    seat.team = message.team
    const mates = room.seats.filter((item) => item.team === seat.team)
    if (!mates.some((item) => item.lead)) seat.lead = true
    if (seat.lead) {
      for (const other of room.seats) {
        if (other.team === seat.team && other.id !== seat.id) other.lead = false
      }
    }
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
  if (message.type === 'fill') return fillBots(room)

  if (message.type === 'start') {
    if (room.status !== 'lobby') return 'The game has started.'
    const ready = hint(room)
    if (!ready.canStart) return ready.startHint
    room.state = game.create(
      room.seats.map((item) => ({ id: item.id, name: item.name, team: item.team, lead: item.lead })),
      Math.random,
      room.category ? { category: room.category } : undefined,
    )
    room.status = 'playing'
    say(room, 'Table', `${game.name} is dealt.`, true)
    return null
  }

  if (message.type === 'chat') {
    const text = message.text.replace(/\s+/g, ' ').trim().slice(0, 200)
    if (!text) return null
    if (room.status === 'playing' && !game.chat(room.state, playerId).public) {
      return 'The lead stays quiet after the cards are dealt.'
    }
    say(room, seat.name, text)
    return null
  }

  if (message.type === 'action') {
    if (room.status !== 'playing') return 'Deal the game first.'
    const before = room.gameId === 'blank' ? (room.state as ImposterSnap) : null
    const result = game.apply(room.state, playerId, message.action, Math.random)
    if (!result.ok) return result.error
    room.state = result.state
    if (before) announceImposter(room, before, room.state as ImposterSnap)
    return null
  }

  return null
}
