/** One table for the whole evening: stepping out, coming back, late friends, and changing the game. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listedGames } from '../shared/games/catalog'
import type { PresidentState } from '../shared/games/president'
import type { ClientMessage } from '../shared/protocol'
import { commit, disconnect, joinShared, peekShared, present, resume, shareTable, TAKEOVER_MS, takeOverSeats } from './room'
import { botTurn } from './sockets'
import { readRoom } from './store'

let now = 1_800_000_000_000
beforeEach(() => void vi.spyOn(Date, 'now').mockImplementation(() => now))
afterEach(() => vi.restoreAllMocks())

const ok = <T extends object>(value: T | { error: string }): T => {
  if ('error' in value) throw new Error(String(value.error))
  return value as T
}
async function open(game: Parameters<typeof shareTable>[0], names: string[], seats = names.length) {
  const made = ok(await shareTable(game, names[0], seats))
  const people = [made.seat]
  for (const name of names.slice(1)) people.push(ok(await joinShared(made.room.code, name)).seat)
  const code = made.room.code
  return { code, people, room: async () => (await readRoom(code))!, say: async (who: number, message: ClientMessage) => (await commit(code, people[who].id, message)).error }
}

describe('stepping out to the lobby', () => {
  it('keeps the seat, tells the others, and a bot covers after a minute until they are back', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    expect(await table.say(0, { type: 'start' })).toBeNull()
    expect(await table.say(1, { type: 'out', out: true })).toBeNull()
    const hand = ((await table.room()).state as PresidentState).players[1].hand
    expect(present(await table.room(), table.people[0].id).players[1]).toMatchObject({ out: true, bot: false })
    expect(await takeOverSeats(await table.room())).toBeNull()
    now += TAKEOVER_MS
    expect((await takeOverSeats(await table.room()))!.seats[1]).toMatchObject({ bot: true, away: true })
    // A dropped connection that comes back while they are still in the lobby isn't them coming back.
    ok(await resume(table.people[1].token))
    expect((await table.room()).seats[1].away).toBe(true)
    expect(await table.say(1, { type: 'out', out: false })).toBeNull()
    const seat = (await table.room()).seats[1]
    expect(seat.bot).toBe(false)
    expect(seat.out).toBeUndefined()
    expect(((await table.room()).state as PresidentState).players[1].hand).toEqual(hand)
  })

  it('leaves a game alone when nobody is at the table to wait for it', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    await table.say(0, { type: 'start' })
    for (const who of [0, 1, 2]) await table.say(who, { type: 'out', out: true })
    now += TAKEOVER_MS * 10
    expect(await takeOverSeats(await table.room())).toBeNull()
  })
})

describe('coming back', () => {
  it('gives someone who left mid-game their own seat and cards back by the link', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    await table.say(0, { type: 'start' })
    expect(await table.say(1, { type: 'leave' })).toBeNull()
    expect((await table.room()).seats[1].bot).toBe(true)
    expect((await peekShared(table.code, 'ben')).table?.place).toBe('yours')
    const back = ok(await joinShared(table.code, 'ben'))
    expect(back.seat.id).toBe(table.people[1].id)
    expect(back.room.seats).toHaveLength(3)
    expect(back.seat).toMatchObject({ name: 'Ben', bot: false })
    // The old seat key is spent.
    expect(await resume(table.people[1].token)).toEqual({ error: 'That seat is gone.' })
  })

  it('keeps a seat that only just dropped for its own player, and frees it by name after a minute', async () => {
    const table = await open('president', ['Sam', 'Ben'], 3)
    await disconnect(table.people[0].token, table.people[0].epoch)
    const twin = ok(await joinShared(table.code, 'Sam'))
    expect(twin.seat.name).toBe('Sam 2')
    ok(await resume(table.people[0].token))
    await disconnect(table.people[1].token, table.people[1].epoch)
    now += TAKEOVER_MS
    expect(ok(await joinShared(table.code, 'Ben')).seat.id).toBe(table.people[1].id)
    // Nobody can take the seat of someone who is there.
    expect(ok(await joinShared(table.code, 'Sam')).seat.id).not.toBe(table.people[0].id)
  })

  it('never hands over the seat of someone looking at the lobby', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    await table.say(0, { type: 'start' })
    await table.say(1, { type: 'out', out: true })
    now += TAKEOVER_MS
    await takeOverSeats(await table.room())
    expect(ok(await joinShared(table.code, 'Ben')).seat).toMatchObject({ name: 'Ben 2', waiting: true })
  })
})

describe('late friends', () => {
  it('take over from a bot mid-game, under their own name', async () => {
    const table = await open('president', ['Ava', 'Ben'], 4)
    await table.say(0, { type: 'fill' })
    await table.say(0, { type: 'start' })
    expect((await peekShared(table.code, 'Cat')).table).toMatchObject({ place: 'bot', seated: 2 })
    const cat = ok(await joinShared(table.code, 'Cat'))
    expect(cat.seat.waiting).toBeUndefined()
    const view = present(cat.room, cat.seat.id)
    expect(view.players.filter((player) => !player.bot)).toHaveLength(3)
    expect((view.table!.seats as { name: string }[]).map((seat) => seat.name)).toEqual(cat.room.seats.map((seat) => seat.name))
  })

  it('with no bot to take over from, wait and are dealt in next', async () => {
    const table = await open('blank', ['Ava', 'Ben', 'Cat'])
    await table.say(0, { type: 'start' })
    const dan = ok(await joinShared(table.code, 'Dan'))
    expect(dan.seat.waiting).toBe(true)
    const view = present(dan.room, dan.seat.id)
    expect(view.table).toBeNull()
    expect(JSON.stringify(view)).not.toContain(String((dan.room.state as { word: string }).word))
    expect(botTurn(dan.room)).toBeNull()
    expect((await commit(table.code, dan.seat.id, { type: 'action', action: { type: 'continue' } })).error).toBe('You’re in from the next deal.')
    expect(await table.say(0, { type: 'restart' })).toBeNull()
    const room = await table.room()
    expect((room.state as { players: unknown[] }).players).toHaveLength(4)
    expect(present(room, dan.seat.id).table).not.toBeNull()
  })

  it('who leave while waiting just go, without a bot', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    await table.say(0, { type: 'start' })
    const dan = ok(await joinShared(table.code, 'Dan'))
    expect((await commit(table.code, dan.seat.id, { type: 'leave' })).closed).toBe(false)
    expect((await table.room()).seats).toHaveLength(3)
  })
})

describe('one table, many games', () => {
  it('changes to every game and deals it, with the same code and people', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    await table.say(0, { type: 'start' })
    for (const game of listedGames().filter((item) => item.max >= 3)) {
      expect(await table.say(1, { type: 'setup', game: game.id })).toBe('Only Ava can change the game here.')
      expect(await table.say(0, { type: 'setup', game: game.id })).toBeNull()
      const room = await table.room()
      expect(room).toMatchObject({ gameId: game.id, status: 'lobby' })
      expect(room.seats.map((seat) => seat.id)).toEqual(table.people.map((seat) => seat.id))
      await table.say(1, { type: 'fill' })
      expect(await table.say(2, { type: 'start' }), game.id).toBeNull()
      for (const seat of table.people) expect(present(await table.room(), seat.id).table).not.toBeNull()
      for (const seat of table.people) ok(await resume(seat.token))
    }
  })

  it('refuses a game that cannot seat everyone, and nonsense', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    expect(await table.say(0, { type: 'setup', game: 'ultimate' })).toBe('Ultimate seats 2, and there are 3 of you.')
    for (const game of ['solitaire', 'council', 'nope', null]) expect(await table.say(0, { type: 'setup', game } as never)).toBe('Pick a game for the table.')
    expect((await table.room()).gameId).toBe('president')
  })

  it('starts with whoever is here, instead of waiting for empty seats', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'], 6)
    expect(await table.say(0, { type: 'start' })).toBe('Waiting for 3 more.')
    expect(await table.say(0, { type: 'start', short: true })).toBeNull()
    expect(((await table.room()).state as PresidentState).players).toHaveLength(3)
    const two = await open('president', ['Ava', 'Ben'], 6)
    expect(await two.say(0, { type: 'start', short: true })).toBe('Waiting for 1 more.')
  })

  it('lets the host free the seat of someone who is gone, and nobody else’s', async () => {
    const table = await open('president', ['Ava', 'Ben', 'Cat'])
    const [, ben, cat] = table.people
    expect(await table.say(0, { type: 'unbot', target: cat.id })).toBe('That seat is not a bot.')
    await disconnect(cat.token, cat.epoch)
    expect(await table.say(1, { type: 'unbot', target: cat.id })).toBe('That seat is not a bot.')
    expect(await table.say(0, { type: 'unbot', target: cat.id })).toBeNull()
    expect((await table.room()).seats.map((seat) => seat.id)).toEqual([table.people[0].id, ben.id])
  })
})
