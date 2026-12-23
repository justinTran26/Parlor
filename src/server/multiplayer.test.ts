/**
 * Multiplayer table stress test. Drives rooms through the same calls the socket router makes
 * (shareTable, joinShared, resume, commit, takeBotTurn, disconnect, takeOverSeats) with several
 * people and bots in every listed game, and checks the table invariants after every message.
 * A last block runs the real socket server for the router-only paths.
 *
 * Randomness is seeded (Math.random is replaced), so a failure names its seed and replays.
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import WebSocket from 'ws'
import type { GameAction, GameId } from '../shared/actions'
import { mulberry32, type Card } from '../shared/cards'
import { gameById, listedGames, PARKED } from '../shared/games/catalog'
import { triviaDue, type TriviaState } from '../shared/games/trivia'
import type { ClientMessage, RoomView, ServerMessage } from '../shared/protocol'
import { chooseAction } from './bots'
import { commit, disconnect, joinShared, present, resume, shareTable, takeBotTurn, takeOverSeats, TAKEOVER_MS, type Room } from './room'
import { attachSockets, botTurn } from './sockets'
import { readRoom, removeRoom } from './store'

// ---------------------------------------------------------------------------------------------
// Seeded randomness and a movable clock

let clock = Date.UTC(2026, 9, 5, 12)
let rng = mulberry32(1)

function seed(value: number) {
  // Mixed with the test name, so tests sharing a seed do not replay each other's room codes.
  const name = expect.getState().currentTestName ?? ''
  let hash = value
  for (const char of name) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0
  rng = mulberry32(hash)
  vi.spyOn(Math, 'random').mockImplementation(() => rng())
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]
}

function chance(p: number) {
  return rng() < p
}

afterEach(() => {
  vi.restoreAllMocks()
})

// ---------------------------------------------------------------------------------------------
// A person, as the socket router sees them

interface Person {
  name: string
  token: string | null
  id: string | null
  epoch: number
  code: string | null
  /** Has an open socket bound to a seat. */
  bound: boolean
  errors: string[]
}

function person(name: string): Person {
  return { name, token: null, id: null, epoch: 0, code: null, bound: false, errors: [] }
}

const stats = { tables: 0, games: 0, messages: 0, botMoves: 0, refused: 0, takeovers: 0, resumes: 0, chats: 0, leaves: 0 }

const FINISHED = ['complete', 'match-over', 'over', 'done']

function tableOf(room: Room, id: string) {
  return gameById(room.gameId).view(room.state, id) as Record<string, unknown> & { kind: string }
}

function finished(room: Room) {
  if (room.status !== 'playing') return false
  const view = tableOf(room, room.seats[0].id) as { phase?: string; between?: boolean }
  return Boolean(view.between) || FINISHED.includes(view.phase ?? '')
}

// ---------------------------------------------------------------------------------------------
// Secret checks: what one seat's view may show

function cardsIn(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) cardsIn(item, out)
  } else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.rank === 'number' && typeof record.suit === 'string') out.push(`${record.rank}${record.suit}`)
    else for (const item of Object.values(record)) cardsIn(item, out)
  }
  return out
}

const keyOf = (card: Card) => `${card.rank}${card.suit}`

function checkSecrets(room: Room, view: RoomView, viewer: string) {
  const tokens = room.seats.map((seat) => seat.token)
  const text = JSON.stringify(view)
  for (const token of tokens) expect(text, 'a view leaks a seat token').not.toContain(token)
  expect(new Set(view.players.map((item) => item.id)).size).toBe(view.players.length)
  if (room.status !== 'playing') {
    expect(view.table).toBeNull()
    return
  }
  const table = view.table as Record<string, unknown>
  if (!room.seats.some((seat) => seat.id === viewer && !seat.waiting)) {
    expect(table).toBeNull()
    return
  }
  const state = room.state as Record<string, unknown>
  if (room.gameId === 'president') {
    const players = state.players as { id: string; hand: Card[] }[]
    const own = new Set((players.find((item) => item.id === viewer)?.hand ?? []).map(keyOf))
    // Plays on the pile are public, and a series shows you the card you dropped.
    for (const play of (state.pile as { cards: Card[] }[] | undefined) ?? []) for (const card of play.cards) own.add(keyOf(card))
    for (const card of (state.cleared as { cards: Card[] } | null | undefined)?.cards ?? []) own.add(keyOf(card))
    for (const drop of ((state.series as { drops: { playerId: string; cards: Card[] }[] } | null | undefined)?.drops ?? [])) if (drop.playerId === viewer) for (const card of drop.cards) own.add(keyOf(card))
    // The swap shows you the cards of your own trades, given or received.
    for (const swap of (state.swaps as { ids: string[]; cards?: Card[] }[] | undefined) ?? []) if (swap.ids.includes(viewer)) for (const card of swap.cards ?? []) own.add(keyOf(card))
    const { trick: _trick, ...rest } = table
    for (const card of cardsIn(rest)) expect(own.has(card), `president view shows ${card} that ${viewer} does not hold`).toBe(true)
  }
  if (room.gameId === 'poker') {
    const players = state.players as { id: string; hole: Card[] }[]
    const own = new Set((players.find((item) => item.id === viewer)?.hole ?? []).map(keyOf))
    const revealed = (state.result as { revealed: Record<string, Card[]> } | null)?.revealed ?? {}
    expect(table).not.toHaveProperty('deck')
    const seats = table.seats as { id: string; hole: Card[] | null }[]
    for (const seat of seats) {
      if (seat.id === viewer) continue
      if (seat.hole !== null) expect(seat.hole, `poker shows ${seat.id}'s hole cards before showdown`).toEqual(revealed[seat.id])
    }
    const { board: _board, result: _result, seats: _seats, ...rest } = table
    const mine = seats.find((seat) => seat.id === viewer)
    for (const card of cardsIn([rest, mine])) expect(own.has(card), `poker view shows ${card}`).toBe(true)
  }
  if (room.gameId === 'blank') {
    const imposter = state.blankId as string
    const over = state.phase === 'over'
    expect(text).not.toContain('"blankId"')
    if (!over) {
      expect(table.imposterName).toBeNull()
      expect(table.youAreBlank).toBe(viewer === imposter)
      if (viewer === imposter) {
        expect(table.word, 'the Imposter sees the word').toBeNull()
        const { log: _log, players: _players, lastVote: _lastVote, ...rest } = table
        const word = String(state.word)
        expect(new RegExp(`\\b${word}\\b`, 'i').test(JSON.stringify(rest)), 'the Imposter view carries the word').toBe(false)
      }
    }
  }
  if (room.gameId === 'signal') {
    const leads = state.leads as { a: string; b: string }
    const lead = leads.a === viewer || leads.b === viewer
    expect(table.youAreLead).toBe(lead)
    // Once the board is done, everyone sees the map.
    if (!lead && state.phase !== 'over') {
      for (const tile of table.tiles as { owner: unknown; revealed: boolean; yours: boolean }[]) {
        if (tile.revealed) continue
        expect(tile.owner, 'a guesser sees who owns a hidden word').toBeNull()
        expect(tile.yours).toBe(false)
      }
    }
  }
  if (room.gameId === 'solitaire') {
    expect(typeof table.stock).toBe('number')
    for (const column of table.tableau as { up: boolean; card: unknown }[][]) {
      for (const item of column) if (!item.up) expect(item.card).toBeNull()
    }
  }
}

// ---------------------------------------------------------------------------------------------
// The simulated router

class Sim {
  people: Person[] = []
  versions = new Map<string, number>()
  trail: string[] = []

  add(name: string) {
    const next = person(name)
    this.people.push(next)
    return next
  }

  note(line: string) {
    this.trail.push(line)
    if (this.trail.length > 40) this.trail.shift()
  }

  bindTo(who: Person, room: Room, seat: { id: string; token: string; epoch: number }) {
    who.token = seat.token
    who.id = seat.id
    who.epoch = seat.epoch
    who.code = room.code
    who.bound = true
  }

  async create(who: Person, game: GameId, options: { seats?: number; bots?: boolean; category?: string; role?: 'lead' | 'guess' } = {}) {
    const made = await shareTable(game, who.name, options.seats, options.bots, options.category, options.role)
    stats.messages += 1
    if ('error' in made) {
      expect(made.error).not.toBe('Could not open a table.')
      return made.error
    }
    stats.tables += 1
    this.bindTo(who, made.room, made.seat)
    this.note(`${who.name} created ${game} ${made.room.code}`)
    await this.check(made.room.code)
    if (made.room.status === 'playing') await this.pump(made.room.code)
    return made.room.code
  }

  async join(who: Person, code: string) {
    const joined = await joinShared(code, who.name)
    stats.messages += 1
    if ('error' in joined) return joined.error
    this.bindTo(who, joined.room, joined.seat)
    this.note(`${who.name} joined ${joined.room.code}`)
    await this.check(joined.room.code)
    return null
  }

  async resume(who: Person, token = who.token ?? 'no-token') {
    const back = await resume(token)
    stats.messages += 1
    if ('error' in back) return back.error
    stats.resumes += 1
    this.bindTo(who, back.room, back.seat)
    this.note(`${who.name} resumed`)
    await this.check(back.room.code)
    if (back.room.status === 'playing') await this.pump(back.room.code)
    return null
  }

  /** The socket closes and no other socket holds the token. */
  async drop(who: Person) {
    if (!who.bound || !who.token) return
    who.bound = false
    await disconnect(who.token, who.epoch)
    this.note(`${who.name} dropped`)
    if (who.code) await this.check(who.code)
  }

  async send(who: Person, message: ClientMessage): Promise<string | null> {
    stats.messages += 1
    if (!who.bound || !who.code || !who.id) return 'Sit down at a table first.'
    const code = who.code
    const before = await readRoom(code)
    this.note(`${who.name} -> ${JSON.stringify(message)}`)
    const result = await commit(code, who.id, message)
    if (result.error) {
      stats.refused += 1
      who.errors.push(result.error)
      // A refused game move changes nothing at the table.
      if (message.type === 'action' && before) {
        const after = await readRoom(code)
        expect(after?.version).toBe(before.version)
        expect(JSON.stringify(after)).toBe(JSON.stringify(before))
      }
    }
    if (message.type === 'leave' && !result.error) {
      stats.leaves += 1
      who.bound = false
      if (result.closed) {
        for (const other of this.people) {
          if (other.code !== code || !other.bound) continue
          other.bound = false
          other.errors.push('Everyone else left, so the table packed up.')
        }
        expect(await readRoom(code)).toBeNull()
        return result.error
      }
    }
    if (result.closed || !result.room) return result.error
    await this.check(code)
    if (!result.error) await this.pump(code)
    return result.error
  }

  /** What wakeBots + playBot do, without the delays: bots move until it is a person's turn. */
  async pump(code: string) {
    for (let step = 0; step < 3000; step++) {
      const room = await readRoom(code)
      if (!room) return
      const next = botTurn(room)
      if (!next) return
      const seat = room.seats.find((item) => item.id === next.id)!
      expect(seat.bot, 'botTurn picked a person').toBe(true)
      if (seat.away) expect(seat.connected, 'a bot plays a connected person').toBe(false)
      // Only a poker table where every person has busted deals on without one of them.
      if (next.action.type === 'continue') {
        const people = room.seats.filter((item) => !item.bot || item.away)
        const players = (room.state as { players?: { id: string; chips: number }[] }).players ?? []
        expect(room.gameId === 'poker' && people.every((item) => players.find((player) => player.id === item.id)?.chips === 0), 'a bot dealt on for a person').toBe(true)
      }
      const result = await takeBotTurn(code, room.version, botTurn)
      expect(result.error, `bot ${seat.name} was refused in ${room.gameId}: ${result.error}`).toBeNull()
      expect(result.room!.version).toBe(room.version + 1)
      stats.botMoves += 1
      await this.check(code)
    }
    throw new Error(`bots never stopped at ${code}`)
  }

  async check(code: string) {
    const room = await readRoom(code)
    if (!room) return
    const last = this.versions.get(code) ?? 0
    expect(room.version, 'room version went backwards').toBeGreaterThanOrEqual(last)
    this.versions.set(code, room.version)
    expect(new Set(room.seats.map((seat) => seat.id)).size).toBe(room.seats.length)
    expect(new Set(room.seats.map((seat) => seat.token)).size).toBe(room.seats.length)
    const game = gameById(room.gameId)
    expect(room.seats.length).toBeLessThanOrEqual(game.max)
    for (const seat of room.seats) {
      if (seat.away) expect(seat.bot && !seat.connected).toBe(true)
    }
    if (game.teams && room.status === 'lobby') {
      for (const team of ['a', 'b'] as const) {
        const members = room.seats.filter((seat) => seat.team === team)
        if (members.length > 0) expect(members.filter((seat) => seat.lead).length, `team ${team} has one lead`).toBe(1)
      }
    }
    for (const seat of room.seats) checkSecrets(room, present(room, seat.id), seat.id)
    checkSecrets(room, present(room, 'stranger'), 'stranger')
    for (const line of room.chat) expect(typeof line.text).toBe('string')
  }
}

// ---------------------------------------------------------------------------------------------
// People's play

function solitaireTries(table: Record<string, unknown>): GameAction[] {
  const tries: GameAction[] = []
  const waste = table.waste as Card | null
  if (waste) tries.push({ type: 'shift', from: { pile: 'waste' }, to: { pile: 'foundation', suit: waste.suit } })
  const tableau = table.tableau as { up: boolean; card: Card | null }[][]
  tableau.forEach((column, index) => {
    const top = column[column.length - 1]
    if (top?.up && top.card) tries.push({ type: 'shift', from: { pile: 'tableau', column: index, index: column.length - 1 }, to: { pile: 'foundation', suit: top.card.suit } })
  })
  if (waste) tries.push({ type: 'shift', from: { pile: 'waste' }, to: { pile: 'tableau', column: Math.floor(rng() * 7) } })
  tries.push({ type: 'draw', from: 'stock' })
  return tries
}

/** A person's next move, or null when they have nothing to do right now. */
function personMove(room: Room, id: string): GameAction | null {
  const table = tableOf(room, id)
  if (room.gameId === 'solitaire') return solitaireTries(table)[0] ?? null
  const action = chooseAction(table)
  if (!action || action.type === 'continue') return null
  return action
}

const JUNK: GameAction[] = [
  { type: 'pass' },
  { type: 'fold' },
  { type: 'place', board: 9, cell: -1 },
  { type: 'guess', word: 'nope' },
  { type: 'play', cards: ['99hearts'] },
  { type: 'pick', target: 'nobody' },
  { type: 'clue', word: '', count: 1 },
  { type: 'hint', word: '!!' },
  { type: 'raise', to: -5 },
  { type: 'shift', from: { pile: 'tableau', column: 99, index: 0 }, to: { pile: 'tableau', column: 0 } },
]

const SUMMARY: Record<string, { games: number; tables: number }> = {}

/**
 * Plays a seated table through `games` finished games, a person pressing continue in between.
 * Mixes in refused moves, duplicates, drops, takeovers and resumes.
 */
async function playTable(sim: Sim, code: string, games: number, chaos = true) {
  const room0 = (await readRoom(code))!
  const gameId = room0.gameId
  SUMMARY[gameId] ??= { games: 0, tables: 0 }
  SUMMARY[gameId].tables += 1
  let done = 0
  let lastSent: { who: Person; action: GameAction } | null = null
  const limit = gameId === 'poker' ? 4000 : gameId === 'solitaire' ? 200 : 1500
  for (let step = 0; step < limit; step++) {
    await sim.pump(code)
    const room = await readRoom(code)
    if (!room) throw new Error(`table ${code} vanished`)
    const seated = sim.people.filter((who) => who.code === code && who.id && room.seats.some((seat) => seat.id === who.id))
    const here = seated.filter((who) => who.bound)

    // Bring back anyone who dropped: some before a bot covers them, some after.
    for (const who of seated) {
      if (who.bound) continue
      const seat = room.seats.find((item) => item.id === who.id)!
      if (!seat.away && clock - (seat.leftAt ?? clock) < TAKEOVER_MS && chance(0.5)) continue
      if (seat.away && chance(0.3)) continue
      expect(await sim.resume(who)).toBeNull()
      const after = (await readRoom(code))!.seats.find((item) => item.id === who.id)!
      expect(after).toMatchObject({ bot: false, connected: true })
      expect(after.away).toBeUndefined()
    }

    if (finished(room) || (gameId === 'solitaire' && step > 0 && step % 40 === 0)) {
      expect(botTurn(room), 'a bot moved after the game ended').toBeNull()
      done += 1
      stats.games += 1
      SUMMARY[gameId].games += 1
      if (done >= games) return done
      const presser = here.length > 0 ? pick(here) : null
      if (!presser) {
        const away = seated[0]
        expect(await sim.resume(away)).toBeNull()
        continue
      }
      expect(await sim.send(presser, { type: 'action', action: { type: 'continue' } })).toBeNull()
      // A second continue is either refused or, in solitaire, a fresh deal; it never breaks the table.
      if (chaos && chance(0.3)) await sim.send(presser, { type: 'action', action: { type: 'continue' } })
      continue
    }

    // Chaos between moves.
    if (chaos && here.length > 0) {
      const roll = rng()
      if (roll < 0.05) {
        await sim.send(pick(here), { type: 'action', action: pick(JUNK) })
      } else if (roll < 0.08 && lastSent) {
        // The same message twice: a double tap or a resend after a reconnect.
        await sim.send(lastSent.who, { type: 'action', action: lastSent.action })
      } else if (roll < 0.1) {
        const who = pick(here)
        const error = await sim.send(who, { type: 'chat', text: `move ${step} from ${who.name}` })
        const rule = gameById(gameId).chat((await readRoom(code))!.state, who.id!)
        if (rule.public) {
          expect(error).toBeNull()
          stats.chats += 1
          const line = (await readRoom(code))!.chat.at(-1)!
          expect(line).toMatchObject({ name: room.seats.find((seat) => seat.id === who.id)!.name, text: `move ${step} from ${who.name}`, system: false })
        } else {
          expect(error).toBe(rule.note ?? 'The table chat is closed for now.')
        }
      } else if (roll < 0.135) {
        if (roll < 0.12) {
          await sim.drop(pick(here))
          // Some come back within the minute, and the loop above brings them back.
          if (chance(0.5)) continue
        }
        // Time passes: anyone gone for TAKEOVER_MS gets a bot in their seat.
        clock += TAKEOVER_MS
        const fresh = (await readRoom(code))!
        const waiting = fresh.seats.filter((seat) => !seat.bot && !seat.connected)
        const taken = await takeOverSeats(fresh)
        if (waiting.length > 0) {
          expect(taken).not.toBeNull()
          stats.takeovers += waiting.length
          for (const seat of waiting) expect(taken!.seats.find((item) => item.id === seat.id)).toMatchObject({ bot: true, away: true })
          expect(taken!.chat.at(-1)).toMatchObject({ system: true })
          await sim.check(code)
        } else {
          expect(taken).toBeNull()
        }
        continue
      }
    }

    const fresh = (await readRoom(code))!
    if (finished(fresh)) continue
    const movers = sim.people
      .filter((who) => who.bound && who.code === code)
      .map((who) => ({ who, action: personMove(fresh, who.id!) }))
      .filter((item) => item.action)
    const due = gameId === 'trivia' ? triviaDue(fresh.state as TriviaState)! : null
    if (due !== null && (movers.length === 0 || clock >= due)) {
      // Everyone here has answered, the answer is up, or time ran out: the server's clock moves it on.
      clock = Math.max(clock, due)
      const moved = await takeBotTurn(code, fresh.version, (room) => ({ id: room.seats[0].id, action: { type: 'time' } }))
      expect(moved?.error ?? null).toBeNull()
      await sim.check(code)
      continue
    }
    if (movers.length === 0) {
      // Nobody connected can move: a disconnected person holds the turn, or the table is stuck.
      const waiting = fresh.seats.filter((seat) => !seat.connected && (!seat.bot || seat.away))
      expect(waiting.length, `${gameId} ${code} is stuck: no person or bot can move`).toBeGreaterThan(0)
      clock += 1000
      continue
    }
    const { who, action } = pick(movers)
    if (gameId === 'solitaire') {
      const tries = solitaireTries(tableOf(fresh, who.id!))
      let moved = false
      for (const attempt of tries) {
        if ((await sim.send(who, { type: 'action', action: attempt })) === null) {
          moved = true
          break
        }
      }
      // A dead layout with an empty stock: deal again.
      if (!moved) expect(await sim.send(who, { type: 'action', action: { type: 'continue' } })).toBeNull()
      continue
    }
    // Someone who is not up tries the same move first: it is refused and changes nothing.
    if (chaos && chance(0.1)) {
      const other = sim.people.find((item) => item.bound && item.code === code && item !== who && !personMove(fresh, item.id!))
      if (other) await sim.send(other, { type: 'action', action: action! })
    }
    const error = await sim.send(who, { type: 'action', action: action! })
    expect(error, `${who.name} could not make the move the view offered in ${gameId}`).toBeNull()
    lastSent = { who, action: action! }
  }
  throw new Error(`${gameId} at ${code} did not finish ${games} games in time (finished ${done})`)
}

// ---------------------------------------------------------------------------------------------

const NAMES = ['Ava', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']

describe('lobby', () => {
  beforeEach(() => seed(11))

  it('joins by code in any case, refuses unknown and full tables, and lets a late friend wait', async () => {
    const sim = new Sim()
    const [ava, ben, cy, dee] = ['Ava', 'Ben', 'Cy', 'Dee'].map((name) => sim.add(name))
    const code = (await sim.create(ava, 'president', { seats: 3 }))!
    expect(code).toMatch(/^[A-Z2-9]{4}$/)
    expect(await sim.join(ben, `  ${code.toLowerCase()} `)).toBeNull()
    expect(await sim.join(sim.add('Nobody'), 'ZZZZ1')).toBe('No table with that code.')
    expect(await sim.join(sim.add('Blank'), '')).toBe('No table with that code.')
    expect(await sim.join(cy, code)).toBeNull()
    expect(await sim.send(dee, { type: 'chat', text: 'hi' })).toBe('Sit down at a table first.')
    expect(await sim.send(ben, { type: 'start' })).toBeNull()
    expect(await sim.join(dee, code)).toBeNull()
    expect((await readRoom(code))!.seats[3]).toMatchObject({ name: 'Dee', waiting: true })
    for (const name of ['Eli', 'Fay']) expect(await sim.join(sim.add(name), code)).toBeNull()
    expect(await sim.join(sim.add('Gus'), code)).toBe('That table’s full.')
  })

  it('cleans names: blanks are refused, long ones clipped, duplicates numbered, unicode kept', async () => {
    const sim = new Sim()
    expect(await sim.create(sim.add('   '), 'poker')).toBe('Enter a name.')
    expect(await sim.create(sim.add(''), 'poker')).toBe('Enter a name.')
    const host = sim.add('  Ava   Marie  ')
    const code = (await sim.create(host, 'poker', { seats: 8 }))!
    const twin = sim.add('Ava Marie')
    const long = sim.add('Abcdefghijklmnopqrstuvwxyz')
    const accents = sim.add('Zoë Ñúñez 東京')
    const emoji = sim.add('🂡🂱🃁🃑🂢🂲🃂🃒🂣')
    const split = sim.add('abcdefghijklmno🂡')
    for (const who of [twin, long, accents, emoji, split]) expect(await sim.join(who, code)).toBeNull()
    expect(await sim.join(sim.add('\t\n '), code)).toBe('Enter a name.')
    const room = (await readRoom(code))!
    const names = room.seats.map((seat) => seat.name)
    expect(names.slice(0, 4)).toEqual(['Ava Marie', 'Ava Marie 2', 'Abcdefghijklmnop', 'Zoë Ñúñez 東京'])
    // Names are clipped at 16 UTF-16 units, as the name field's maxLength counts, but an
    // emoji straddling the cut is dropped whole rather than cut in half.
    expect(names[4]).toBe('🂡🂱🃁🃑🂢🂲🃂🃒')
    expect(names[5]).toBe('abcdefghijklmno')
    // No lone surrogate halves.
    expect(names.every((name) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(name))).toBe(true)
    // Two people with one name are still two seats, and their chat lines stay apart by seat.
    expect(new Set(room.seats.map((seat) => seat.id)).size).toBe(6)
  })

  it('adds and removes bots only in the lobby, and only bots', async () => {
    const sim = new Sim()
    const [ava, ben] = [sim.add('Ava'), sim.add('Ben')]
    const code = (await sim.create(ava, 'blank', { seats: 5 }))!
    expect(await sim.join(ben, code)).toBeNull()
    expect(await sim.send(ben, { type: 'bot' })).toBeNull()
    expect(await sim.send(ava, { type: 'bot' })).toBeNull()
    let room = (await readRoom(code))!
    // Bots get two different names from the list, and join the way people do.
    const bots = room.seats.slice(2).map((seat) => seat.name)
    expect(room.seats.slice(0, 2).map((seat) => seat.name)).toEqual(['Ava', 'Ben'])
    expect(new Set(bots).size).toBe(2)
    expect(room.chat.filter((line) => line.system).map((line) => line.text)).toEqual(['Ava sat down.', 'Ben sat down.', ...bots.map((name) => `${name} sat down.`)])
    expect(await sim.send(ava, { type: 'unbot', target: ben.id! })).toBe('That seat is not a bot.')
    expect(await sim.send(ava, { type: 'unbot', target: 'nobody' })).toBe('That seat is not a bot.')
    expect(await sim.send(ava, { type: 'start' })).toBe('Waiting for 1 more.')
    expect(await sim.send(ava, { type: 'unbot', target: room.seats[2].id })).toBeNull()
    expect(await sim.send(ava, { type: 'fill' })).toBeNull()
    room = (await readRoom(code))!
    expect(room.seats).toHaveLength(5)
    expect(await sim.send(ava, { type: 'bot' })).toBe('That table’s full.')
    expect(await sim.send(ben, { type: 'start' })).toBeNull()
    room = (await readRoom(code))!
    expect(await sim.send(ava, { type: 'unbot', target: room.seats[4].id })).toBe('That game’s already started.')
    expect(await sim.send(ava, { type: 'bot' })).toBe('That game’s already started.')
    expect(await sim.send(ava, { type: 'fill' })).toBe('That game’s already started.')
    expect(await sim.send(ava, { type: 'start' })).toBe('That game’s already started.')
    expect(await sim.send(ava, { type: 'team', team: 'b' })).toBe('Teams are already set.')
    expect(await sim.send(ava, { type: 'lead' })).toBe('The lead is already set.')
  })

  it('refuses parked games and blocks a short table from starting', async () => {
    const sim = new Sim()
    for (const id of PARKED) expect(await sim.create(sim.add('Ava'), id)).toBe('That game is not on the menu.')
    expect(await sim.create(sim.add('Ava'), 'council', { bots: true })).toBe('That game is not on the menu.')
    for (const game of listedGames()) {
      const host = sim.add('Host')
      const code = (await sim.create(host, game.id, { seats: game.max }))!
      const room = (await readRoom(code))!
      expect(room.wanted).toBe(game.max)
      if (game.max === 1) {
        expect(await sim.send(host, { type: 'start' })).toBeNull()
      } else {
        expect(await sim.send(host, { type: 'start' })).toBe(`Waiting for ${game.max - 1} more.`)
        expect((await readRoom(code))!.status).toBe('lobby')
      }
    }
    // A seat count outside the game's range is clamped.
    const low = (await sim.create(sim.add('Low'), 'signal', { seats: 1 }))!
    expect((await readRoom(low))!.wanted).toBe(4)
    const high = (await sim.create(sim.add('High'), 'ultimate', { seats: 9 }))!
    expect((await readRoom(high))!.wanted).toBe(2)
  })

  it('Codeword: picks teams and leads, and holds the deal until both teams can play', async () => {
    const sim = new Sim()
    const people = NAMES.slice(0, 5).map((name) => sim.add(name))
    const code = (await sim.create(people[0], 'signal', { seats: 6 }))!
    for (const who of people.slice(1)) expect(await sim.join(who, code)).toBeNull()
    let room = (await readRoom(code))!
    // Seats alternate teams, and each team gets its first player as lead.
    expect(room.seats.map((seat) => seat.team)).toEqual(['a', 'b', 'a', 'b', 'a'])
    expect(room.seats.filter((seat) => seat.lead).map((seat) => seat.name)).toEqual(['Ava', 'Ben'])

    // Everyone onto one team: the other team is empty and the deal is held.
    for (const who of people) await sim.send(who, { type: 'team', team: 'a' })
    room = (await readRoom(code))!
    expect(room.seats.every((seat) => seat.team === 'a')).toBe(true)
    expect(room.seats.filter((seat) => seat.lead)).toHaveLength(1)
    expect(present(room, people[0].id!).canStart).toBe(false)
    expect(await sim.send(people[0], { type: 'start' })).toBe('Waiting for 1 more.')
    expect(await sim.send(people[0], { type: 'bot' })).toBeNull()
    expect(await sim.send(people[0], { type: 'start' })).toBe('Each team needs two players.')
    expect(present((await readRoom(code))!, people[0].id!).startHint).toBe('Each team needs two players.')

    // The bot sat down on the empty side and leads it; one player crosses and the teams can play.
    room = (await readRoom(code))!
    const nell = room.seats.find((seat) => seat.bot)!
    expect(nell).toMatchObject({ team: 'b', lead: true })
    expect(await sim.send(people[4], { type: 'team', team: 'b' })).toBeNull()
    room = (await readRoom(code))!
    expect(room.seats.find((seat) => seat.id === people[4].id)!.lead).toBe(false)
    expect(present(room, people[0].id!).canStart).toBe(true)

    // A second crosses and takes the lead from the bot; the lead cannot be doubled up.
    expect(await sim.send(people[3], { type: 'team', team: 'b' })).toBeNull()
    expect(await sim.send(people[3], { type: 'lead' })).toBeNull()
    expect(await sim.send(people[3], { type: 'lead' })).toBeNull()
    room = (await readRoom(code))!
    expect(room.seats.filter((seat) => seat.team === 'b' && seat.lead).map((seat) => seat.name)).toEqual(['Dee'])
    expect(room.seats.filter((seat) => seat.team === 'a' && seat.lead)).toHaveLength(1)
    // Three a side, all six seated.
    expect(present(room, people[0].id!).canStart).toBe(true)

    // The red lead goes home: red keeps a lead.
    const redLead = people.find((who) => room.seats.find((seat) => seat.id === who.id)!.lead && room.seats.find((seat) => seat.id === who.id)!.team === 'a')!
    expect(await sim.send(redLead, { type: 'leave' })).toBeNull()
    room = (await readRoom(code))!
    expect(room.seats.filter((seat) => seat.team === 'a' && seat.lead)).toHaveLength(1)
    expect(await sim.send(people[3], { type: 'start' })).toBe('Waiting for 1 more.')

    // Uneven teams, two against four, may start.
    expect(await sim.send(people[3], { type: 'fill' })).toBeNull()
    const before = room
    const crosser = sim.people.find((who) => who.bound && who.code === code && !before.seats.find((seat) => seat.id === who.id)?.lead && before.seats.find((seat) => seat.id === who.id)?.team === 'a')!
    expect(await sim.send(crosser, { type: 'team', team: 'b' })).toBeNull()
    room = (await readRoom(code))!
    expect([room.seats.filter((seat) => seat.team === 'a').length, room.seats.filter((seat) => seat.team === 'b').length]).toEqual([2, 4])
    expect(await sim.send(people[3], { type: 'start' })).toBeNull()
    room = (await readRoom(code))!
    const state = room.state as { leads: { a: string; b: string } }
    expect(state.leads.b).toBe(people[3].id)
    expect(state.leads.a).toBe(room.seats.find((seat) => seat.team === 'a' && seat.lead)!.id)
    // The lead's chat is closed during the board; a guesser's is open.
    expect(await sim.send(people[3], { type: 'chat', text: 'apple 2' })).toBe('Clue-givers can’t chat during the game.')
    const guesser = sim.people.find((who) => who.bound && who.code === code && who.id !== state.leads.a && who.id !== state.leads.b)!
    expect(await sim.send(guesser, { type: 'chat', text: 'I think fruit' })).toBeNull()
    expect(present((await readRoom(code))!, people[3].id!).chatOpen).toBe(false)
  })

  it('Codeword: removing a lead bot or switching away keeps one lead per team', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'signal', { seats: 8 }))!
    for (let i = 0; i < 5; i++) await sim.send(ava, { type: 'bot' })
    for (let i = 0; i < 30; i++) {
      const room = (await readRoom(code))!
      const bots = room.seats.filter((seat) => seat.bot)
      const roll = rng()
      if (roll < 0.3 && bots.length > 0) await sim.send(ava, { type: 'unbot', target: pick(bots).id })
      else if (roll < 0.6) await sim.send(ava, { type: 'bot' })
      else if (roll < 0.8) await sim.send(ava, { type: 'team', team: pick(['a', 'b'] as const) })
      else await sim.send(ava, { type: 'lead' })
    }
    expect(await sim.send(ava, { type: 'fill' })).toBeNull()
    expect(await sim.send(ava, { type: 'start' })).toBeNull()
  })

  it('opens Codeword with bots as a guesser: a bot leads your team', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'signal', { bots: true, role: 'guess' }))!
    const room = (await readRoom(code))!
    expect(room.status).toBe('playing')
    const seat = room.seats.find((item) => item.id === ava.id)!
    expect(seat.lead).toBe(false)
    expect(room.seats.filter((item) => item.team === seat.team && item.lead)[0].bot).toBe(true)
  })
})

describe('chat', () => {
  beforeEach(() => seed(23))

  it('attributes lines, flags system lines, clips long text and drops empty text', async () => {
    const sim = new Sim()
    const [ava, ben] = [sim.add('Ava'), sim.add('Ben')]
    const code = (await sim.create(ava, 'president', { seats: 3 }))!
    await sim.join(ben, code)
    expect(await sim.send(ben, { type: 'chat', text: '  hello\n\nthere  ' })).toBeNull()
    expect(await sim.send(ava, { type: 'chat', text: '    ' })).toBeNull()
    expect(await sim.send(ava, { type: 'chat', text: 'x'.repeat(500) })).toBeNull()
    const room = (await readRoom(code))!
    const said = room.chat.filter((line) => !line.system)
    expect(said).toEqual([
      { id: expect.any(Number), name: 'Ben', text: 'hello there', system: false },
      { id: expect.any(Number), name: 'Ava', text: 'x'.repeat(200), system: false },
    ])
    expect(room.chat.filter((line) => line.system).every((line) => line.name === 'Table')).toBe(true)
    const ids = room.chat.map((line) => line.id)
    expect([...ids].sort((a, b) => a - b)).toEqual(ids)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps 80 lines and counts on', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'poker', { seats: 2 }))!
    for (let i = 0; i < 100; i++) await sim.send(ava, { type: 'chat', text: `line ${i}` })
    const room = (await readRoom(code))!
    expect(room.chat).toHaveLength(80)
    expect(room.chat.at(-1)).toMatchObject({ text: 'line 99', id: 101 })
  })

  it('follows each game: Imposter closes chat for the round, the rest stay open', async () => {
    for (const game of listedGames()) {
      const sim = new Sim()
      const ava = sim.add('Ava')
      const code = (await sim.create(ava, game.id, { bots: true }))!
      const room = (await readRoom(code))!
      const rule = game.chat(room.state, ava.id!)
      const error = await sim.send(ava, { type: 'chat', text: 'hi table' })
      if (game.id === 'blank') {
        expect(rule.public).toBe(false)
        expect(error).toBe('Chat opens after the round.')
        expect(present(room, ava.id!).chatNote).toBe(error)
      } else if (game.id === 'signal') {
        // Ava opened the table, so she leads her team.
        expect(error).toBe('Clue-givers can’t chat during the game.')
      } else {
        expect(error).toBeNull()
      }
    }
  })

  it('posts what each Imposter vote decided as system lines', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'blank', { bots: true, seats: 4 }))!
    await playTable(sim, code, 1, false)
    const room = (await readRoom(code))!
    const system = room.chat.filter((line) => line.system).map((line) => line.text)
    expect(system.some((text) => text.startsWith('Words: '))).toBe(true)
    expect(system.some((text) => text.startsWith('Votes: '))).toBe(true)
    expect(room.chat.filter((line) => /^(Words|Votes): /.test(line.text)).every((line) => line.system && line.name === 'Table')).toBe(true)
    // Once the round is over, the table may talk again.
    expect(await sim.send(ava, { type: 'chat', text: 'gg' })).toBeNull()
  })
})

describe('connections', () => {
  beforeEach(() => seed(37))

  it('holds a dropped seat, lets a bot cover it after TAKEOVER_MS, and hands it back', async () => {
    const sim = new Sim()
    const [ava, ben] = [sim.add('Ava'), sim.add('Ben')]
    const code = (await sim.create(ava, 'president', { seats: 4 }))!
    await sim.join(ben, code)
    await sim.send(ava, { type: 'fill' })
    await sim.send(ava, { type: 'start' })
    await sim.drop(ben)
    let room = (await readRoom(code))!
    expect(room.seats[1]).toMatchObject({ connected: false, bot: false, leftAt: clock })
    // Before the minute is up nothing changes, and bots do not touch Ben's seat.
    clock += TAKEOVER_MS - 1
    expect(await takeOverSeats(room)).toBeNull()
    const next = botTurn(room)
    if (next) expect(next.id).not.toBe(ben.id)
    clock += 1
    room = (await takeOverSeats(room))!
    expect(room.seats[1]).toMatchObject({ bot: true, away: true, connected: false })
    expect(room.chat.at(-1)).toMatchObject({ system: true, text: 'Ben lost the connection. A bot plays their seat until they are back.' })
    expect(present(room, ava.id!).players[1]).toMatchObject({ bot: false, away: true, connected: false })
    // A second pass does nothing more.
    expect(await takeOverSeats(room)).toBeNull()
    await sim.pump(code)
    // Ben comes back with his token and the seat is his again.
    expect(await sim.resume(ben)).toBeNull()
    room = (await readRoom(code))!
    expect(room.seats[1]).toMatchObject({ bot: false, connected: true })
    expect(room.chat.at(-1)).toMatchObject({ system: true, text: 'Ben is back.' })
    await playTable(sim, code, 2)
  })

  it('a stale socket closing after a resume does not mark the seat gone', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'ultimate', { bots: true }))!
    const oldEpoch = ava.epoch
    expect(await sim.resume(ava)).toBeNull()
    expect(ava.epoch).toBe(oldEpoch + 1)
    expect(await disconnect(ava.token!, oldEpoch)).toBeNull()
    expect((await readRoom(code))!.seats[0].connected).toBe(true)
  })

  it('refuses bad and old tokens with the expected words', async () => {
    const sim = new Sim()
    expect(await sim.resume(sim.add('X'), 'not-a-token')).toBe('That seat is gone.')
    expect(await sim.resume(sim.add('Y'), '')).toBe('That seat is gone.')
    const [ava, ben] = [sim.add('Ava'), sim.add('Ben')]
    const code = (await sim.create(ava, 'poker', { seats: 3 }))!
    await sim.join(ben, code)
    const benToken = ben.token!
    expect(await sim.send(ben, { type: 'leave' })).toBeNull()
    expect((await readRoom(code))!.seats).toHaveLength(1)
    expect(await sim.resume(ben, benToken)).toBe('That seat is gone.')
    // Actions after leaving: the router has no seat for that socket, and the room no seat for that id.
    expect(await sim.send(ben, { type: 'action', action: { type: 'check' } })).toBe('Sit down at a table first.')
    expect((await commit(code, ben.id!, { type: 'chat', text: 'still here?' })).error).toBe('You’re not at this table.')

    // The table expires underneath a bound player.
    const avaToken = ava.token!
    await removeRoom(code, [])
    expect(await sim.resume(ava, avaToken)).toBe('That table has packed up and gone.')
    expect(await commit(code, ava.id!, { type: 'start' })).toEqual({ error: 'That table has packed up and gone.', room: null, closed: true })
  })

  it('a person leaving mid-game hands their seat to a bot, and the others play on', async () => {
    const sim = new Sim()
    const [ava, ben, cy] = [sim.add('Ava'), sim.add('Ben'), sim.add('Cy')]
    const code = (await sim.create(ava, 'poker', { seats: 4 }))!
    await sim.join(ben, code)
    await sim.join(cy, code)
    await sim.send(cy, { type: 'fill' })
    await sim.send(ben, { type: 'start' })
    await sim.drop(cy)
    const benId = ben.id
    expect(await sim.send(ben, { type: 'leave' })).toBeNull()
    const room = (await readRoom(code))!
    expect(room.seats.find((seat) => seat.id === benId)).toMatchObject({ bot: true, name: 'Ben' })
    expect(room.chat.at(-1)?.text).toBe('Ben left. A bot plays their seat.')
    expect(ava.bound).toBe(true)
    expect(await sim.resume(ben)).toBe('That seat is gone.')
    // Cy only lost the connection: still a person at the table, so Ava leaving doesn't close it.
    expect(await sim.send(ava, { type: 'leave' })).toBeNull()
    expect(await readRoom(code)).not.toBeNull()
    expect(await sim.resume(cy)).toBeNull()
    expect(await sim.send(cy, { type: 'leave' })).toBeNull()
    expect(await readRoom(code)).toBeNull()
    for (const who of [ava, ben, cy]) expect(await sim.resume(who)).toBe('That seat is gone.')
  })

  it('the last person leaving a bot table closes it; a person in a lobby with others does not', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'blank', { bots: true }))!
    expect(await sim.send(ava, { type: 'leave' })).toBeNull()
    expect(await readRoom(code)).toBeNull()

    const [ben, cy] = [sim.add('Ben'), sim.add('Cy')]
    const lobby = (await sim.create(ben, 'president', { seats: 4 }))!
    await sim.join(cy, lobby)
    await sim.send(cy, { type: 'bot' })
    expect(await sim.send(ben, { type: 'leave' })).toBeNull()
    const room = (await readRoom(lobby))!
    expect(room.seats).toHaveLength(2)
    expect(room.seats[0].name).toBe('Cy')
    expect(room.seats[1].bot).toBe(true)
    expect(room.chat.at(-1)).toMatchObject({ text: 'Ben left.', system: true })
    // Cy can still deal once the table is full again.
    expect(await sim.send(cy, { type: 'fill' })).toBeNull()
    expect(await sim.send(cy, { type: 'start' })).toBeNull()
    expect(await sim.send(cy, { type: 'leave' })).toBeNull()
    expect(await readRoom(lobby)).toBeNull()
  })

  it('a covered player can come back and leave, which closes the table', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'ultimate', { bots: true }))!
    await sim.drop(ava)
    clock += TAKEOVER_MS
    const taken = await takeOverSeats((await readRoom(code))!)
    expect(taken!.seats[0]).toMatchObject({ bot: true, away: true })
    // Two bots play the whole grid; neither presses Play again.
    await sim.pump(code)
    const room = (await readRoom(code))!
    expect(finished(room)).toBe(true)
    expect(botTurn(room)).toBeNull()
    expect(await sim.resume(ava)).toBeNull()
    expect(await sim.send(ava, { type: 'action', action: { type: 'continue' } })).toBeNull()
    expect(await sim.send(ava, { type: 'leave' })).toBeNull()
    expect(await readRoom(code)).toBeNull()
  })

  it('takes nothing over in the lobby', async () => {
    const sim = new Sim()
    const [ava, ben] = [sim.add('Ava'), sim.add('Ben')]
    const code = (await sim.create(ava, 'poker', { seats: 3 }))!
    await sim.join(ben, code)
    await sim.drop(ben)
    clock += TAKEOVER_MS * 3
    expect(await takeOverSeats((await readRoom(code))!)).toBeNull()
    expect(await sim.resume(ben)).toBeNull()
  })
})

describe('races', () => {
  beforeEach(() => seed(53))

  it('seats exactly as many as fit when everyone joins at once', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'president', { seats: 4 }))!
    const crowd = NAMES.slice(1).map((name) => sim.add(name))
    const results = await Promise.all(crowd.map((who) => joinShared(code, who.name)))
    const seated = results.filter((item) => !('error' in item))
    expect(seated).toHaveLength(5)
    expect(results.filter((item) => 'error' in item).every((item) => 'error' in item && item.error === 'That table’s full.')).toBe(true)
    const room = (await readRoom(code))!
    expect(room.seats).toHaveLength(6)
    expect(room.version).toBe(6)
  })

  it('a bot turn chosen on an old version is dropped, not played twice', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'ultimate', { bots: true }))!
    // Ava is X and moves first; a bot timer armed on the deal fires after her move.
    const dealt = (await readRoom(code))!
    expect(botTurn(dealt)).toBeNull()
    const move = personMove(dealt, ava.id!)!
    const [mine, stale] = await Promise.all([commit(code, ava.id!, { type: 'action', action: move }), takeBotTurn(code, dealt.version, botTurn)])
    expect(mine.error).toBeNull()
    expect(stale).toMatchObject({ error: null })
    expect((await readRoom(code))!.version).toBe(dealt.version + 1)
    const fresh = (await readRoom(code))!
    const played = await takeBotTurn(code, fresh.version, botTurn)
    expect(played.error).toBeNull()
    expect(played.room!.version).toBe(fresh.version + 1)
    // The same expected version a second time does nothing.
    const again = await takeBotTurn(code, fresh.version, botTurn)
    expect(again.room!.version).toBe(fresh.version + 1)
  })

  it('a double-tapped move lands once', async () => {
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'president', { bots: true, seats: 3 }))!
    await sim.pump(code)
    const room = (await readRoom(code))!
    const move = personMove(room, ava.id!)!
    const results = await Promise.all([commit(code, ava.id!, { type: 'action', action: move }), commit(code, ava.id!, { type: 'action', action: move })])
    expect(results.filter((item) => item.error === null)).toHaveLength(1)
    expect((await readRoom(code))!.version).toBe(room.version + 1)
  })
})

describe('many tables', () => {
  /** Seats a table the way friends do: some join by code, some bots, maybe a fill, then a deal. */
  async function seatTable(sim: Sim, gameId: GameId) {
    const game = gameById(gameId)
    const size = game.min + Math.floor(rng() * (game.max - game.min + 1))
    const people = NAMES.slice(0, 1 + Math.floor(rng() * Math.min(4, size))).map((name) => sim.add(name))
    const code = (await sim.create(people[0], gameId, { seats: size }))!
    for (const who of people.slice(1)) {
      expect(await sim.join(who, chance(0.5) ? code.toLowerCase() : code)).toBeNull()
      if (chance(0.3)) await sim.send(who, { type: 'chat', text: `hi from ${who.name}` })
    }
    if (game.teams) {
      for (const who of people) {
        if (chance(0.4)) await sim.send(who, { type: 'team', team: pick(['a', 'b'] as const) })
        if (chance(0.3)) await sim.send(who, { type: 'lead' })
      }
    }
    while ((await readRoom(code))!.seats.length < size && chance(0.6)) await sim.send(pick(people), { type: 'bot' })
    const bots = (await readRoom(code))!.seats.filter((seat) => seat.bot)
    if (bots.length > 0 && chance(0.3)) await sim.send(pick(people), { type: 'unbot', target: pick(bots).id })
    const started = await sim.send(pick(people), { type: 'start' })
    if (started) {
      expect(await sim.send(pick(people), { type: 'fill' })).toBeNull()
      expect(await sim.send(pick(people), { type: 'start' })).toBeNull()
    }
    return code
  }

  const games = listedGames().map((game) => game.id)
  // SIM_SEEDS=50 npx vitest run src/server/multiplayer.test.ts runs a longer soak.
  const SEEDS = Array.from({ length: Number(process.env.SIM_SEEDS ?? 4) }, (_, index) => 101 * (index + 1))

  for (const gameId of games) {
    it(`${gameId}: people and bots play two games per table across ${SEEDS.length} seeds`, async () => {
      for (const value of SEEDS) {
        seed(value * 31 + gameId.length)
        const sim = new Sim()
        let code = ''
        try {
          code = await seatTable(sim, gameId)
          await playTable(sim, code, 2)
          // Everyone goes home, one at a time: each seat goes to a bot and the rest play on,
          // until the last person out packs the table up and every token is spent.
          const leavers = sim.people.filter((who) => who.code === code)
          for (const [index, leaver] of leavers.entries()) {
            if (!leaver.bound) expect(await sim.resume(leaver)).toBeNull()
            const id = leaver.id
            expect(await sim.send(leaver, { type: 'leave' })).toBeNull()
            const after = await readRoom(code)
            if (index < leavers.length - 1) expect(after?.seats.find((seat) => seat.id === id)?.bot).toBe(true)
            else expect(after).toBeNull()
          }
          for (const who of sim.people) {
            expect(await sim.send(who, { type: 'action', action: { type: 'continue' } })).toBe('Sit down at a table first.')
            if (who.token) expect(await sim.resume(who)).toBe('That seat is gone.')
          }
        } catch (error) {
          console.error(`seed ${value} ${gameId} ${code}\n${sim.trail.join('\n')}`)
          throw error
        }
      }
    })
  }

  it('poker: heads-up plays to the end of the match and deals a new one', async () => {
    seed(777)
    const sim = new Sim()
    const ava = sim.add('Ava')
    const code = (await sim.create(ava, 'poker', { seats: 2, bots: true }))!
    let hands = 0
    for (; hands < 400; hands++) {
      await playTable(sim, code, 1, false)
      const room = (await readRoom(code))!
      if ((tableOf(room, ava.id!) as unknown as { phase: string }).phase === 'match-over') break
      expect(await sim.send(ava, { type: 'action', action: { type: 'continue' } })).toBeNull()
    }
    expect(hands).toBeLessThan(400)
    expect(await sim.send(ava, { type: 'action', action: { type: 'continue' } })).toBeNull()
    const room = (await readRoom(code))!
    const view = tableOf(room, ava.id!) as unknown as { phase: string; seats: { chips: number }[] }
    expect(view.phase).toBe('preflop')
    expect(view.seats.reduce((sum, seat) => sum + seat.chips + 0, 0)).toBeLessThanOrEqual(2000)
  })

  afterAll(() => {
    console.info('multiplayer sim', JSON.stringify({ ...stats, perGame: SUMMARY }))
  })
})

// ---------------------------------------------------------------------------------------------
// The real router over real sockets, with fake timers for the bot delays and the takeover clock.

describe('socket router', () => {
  let server: Server
  let url = ''
  const open: WebSocket[] = []

  // One server and one fake clock for the whole block: the router's sync loop is a single
  // setInterval made on the first attach, so it has to live on the clock the tests advance.
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] })
    vi.setSystemTime(Date.UTC(2026, 9, 5, 12))
    server = createServer()
    attachSockets(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  beforeEach(() => {
    rng = mulberry32(4242)
    vi.spyOn(Math, 'random').mockImplementation(() => rng())
  })

  afterEach(async () => {
    for (const socket of open) socket.terminate()
    open.length = 0
    await settle()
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

  async function closeSocket(socket: WebSocket) {
    socket.close()
    for (let i = 0; i < 200 && socket.readyState !== WebSocket.CLOSED; i++) await new Promise((resolve) => setImmediate(resolve))
    await settle()
  }

  it('answers strangers, bad JSON, unknown and parked games with the right words', async () => {
    const a = await client()
    a.say({ type: 'start' })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'Sit down at a table first.' })
    a.inbox.length = 0
    a.say('{not json')
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'Bad message.' })
    a.inbox.length = 0
    a.say({ type: 'create', name: 'Ava', game: 'chess' as GameId })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'Pick a game.' })
    a.inbox.length = 0
    a.say({ type: 'create', name: 'Ava', game: 'rummy' })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'That game is not on the menu.' })
    a.inbox.length = 0
    a.say({ type: 'join', code: 'QQQQ', name: 'Ava' })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'No table with that code.' })
    a.inbox.length = 0
    a.say({ type: 'resume', token: 'nope' })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'That seat is gone.' })
  })

  it('holds bots through the deal, covers a dropped seat after a minute, and hands it back', async () => {
    const a = await client()
    a.say({ type: 'create', name: 'Ava', game: 'president', seats: 4 })
    const hello = (await a.until((m) => m.type === 'hello')) as Extract<ServerMessage, { type: 'hello' }>
    await a.until((m) => m.type === 'view')
    const code = a.view()!.view.code
    const b = await client()
    b.say({ type: 'join', code, name: 'Ben' })
    await b.until((m) => m.type === 'view')
    b.say({ type: 'fill' })
    await settle()
    b.say({ type: 'start' })
    await b.until((m) => m.type === 'view' && m.view.status === 'playing')
    const dealt = (await readRoom(code))!
    // Nobody moves while the deal is on screen: President waits 3.2 to 3.5 seconds.
    await vi.advanceTimersByTimeAsync(3100)
    await settle()
    expect((await readRoom(code))!.version).toBe(dealt.version)
    const firstBot = botTurn(dealt)
    await vi.advanceTimersByTimeAsync(700)
    await settle()
    if (firstBot) expect((await readRoom(code))!.version).toBeGreaterThan(dealt.version)

    // Ava drops. Bots never play her seat while she is merely late.
    await closeSocket(a.socket)
    let room = (await readRoom(code))!
    expect(room.seats[0]).toMatchObject({ connected: false, bot: false })

    // Ben keeps playing his own turns; a minute on, the sync loop hands Ava's seat to a bot.
    const ben = room.seats[1].id
    const playBen = async () => {
      const now = (await readRoom(code))!
      const move = chooseAction(gameById(now.gameId).view(now.state, ben))
      if (move && move.type !== 'continue') b.say({ type: 'action', action: move })
      await settle(5)
    }
    for (let i = 0; i < 55; i++) {
      await playBen()
      await vi.advanceTimersByTimeAsync(1200)
      await settle(5)
      room = (await readRoom(code))!
      if (!room.seats[0].bot) expect(botTurn(room)?.id).not.toBe(room.seats[0].id)
    }
    room = (await readRoom(code))!
    expect(room.seats[0]).toMatchObject({ bot: true, away: true })
    expect(b.inbox.some((m) => m.type === 'view' && m.view.players[0].away)).toBe(true)
    for (let i = 0; i < 400 && !finished((await readRoom(code))!); i++) {
      await playBen()
      await vi.advanceTimersByTimeAsync(1200)
      await settle(5)
    }
    room = (await readRoom(code))!
    expect(finished(room)).toBe(true)
    const stillVersion = room.version
    await vi.advanceTimersByTimeAsync(10_000)
    await settle()
    expect((await readRoom(code))!.version, 'a bot pressed Play again').toBe(stillVersion)

    // Ava comes back on a new socket and presses Play again.
    const back = await client()
    back.say({ type: 'resume', token: hello.token })
    await back.until((m) => m.type === 'view')
    expect(back.view()!.view.players[0]).toMatchObject({ bot: false, away: false, connected: true })
    back.say({ type: 'action', action: { type: 'continue' } })
    await settle()
    expect(finished((await readRoom(code))!)).toBe(false)
  })

  it('a seat open in two tabs is marked gone once the last tab closes, whichever closes first', async () => {
    const a = await client()
    a.say({ type: 'create', name: 'Ava', game: 'poker', seats: 3 })
    const hello = (await a.until((m) => m.type === 'hello')) as Extract<ServerMessage, { type: 'hello' }>
    await a.until((m) => m.type === 'view')
    const code = a.view()!.view.code
    const b = await client()
    b.say({ type: 'resume', token: hello.token })
    await b.until((m) => m.type === 'view')
    // The newer tab closes first, then the older one.
    await closeSocket(b.socket)
    expect((await readRoom(code))!.seats[0].connected).toBe(true)
    await closeSocket(a.socket)
    expect((await readRoom(code))!.seats[0].connected, 'the seat stays connected with no socket open').toBe(false)
  })

  it('keeps the others playing when someone leaves a game', async () => {
    const a = await client()
    a.say({ type: 'create', name: 'Ava', game: 'ultimate' })
    await a.until((m) => m.type === 'view')
    const code = a.view()!.view.code
    const b = await client()
    b.say({ type: 'join', code: code.toLowerCase(), name: 'Ben' })
    await b.until((m) => m.type === 'view')
    b.say({ type: 'start' })
    await a.until((m) => m.type === 'view' && m.view.status === 'playing')
    a.inbox.length = 0
    b.say({ type: 'leave' })
    // Ava stays at the table, now playing a bot that took Ben's seat.
    const seen = await a.until((m) => m.type === 'view' && m.view.players.some((p) => p.name === 'Ben' && p.bot))
    expect(seen.type).toBe('view')
    await b.until((m) => m.type === 'left')
    expect(a.inbox.some((m) => m.type === 'left' || m.type === 'error')).toBe(false)
    // Ava going too packs the table up.
    a.say({ type: 'leave' })
    await a.until((m) => m.type === 'left')
    a.inbox.length = 0
    a.say({ type: 'chat', text: 'hello?' })
    expect(await a.until((m) => m.type === 'error')).toEqual({ type: 'error', message: 'Sit down at a table first.' })
  })
})
