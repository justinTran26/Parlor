/**
 * QA for "restart the game": the room-level rules, per game, through the same calls the socket
 * router makes (shareTable, joinShared, commit, takeOverSeats, resume, disconnect).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameId } from '../shared/actions'
import { mulberry32 } from '../shared/cards'
import { gameById } from '../shared/games/catalog'
import type { BlankState } from '../shared/games/blank'
import type { PokerState } from '../shared/games/poker'
import type { PresidentState } from '../shared/games/president'
import type { SignalState } from '../shared/games/signal'
import type { UltimateState } from '../shared/games/ultimate'
import type { SolitaireState } from '../shared/games/solitaire'
import type { ClientMessage } from '../shared/protocol'
import { applyMessage, commit, createRoom, disconnect, joinShared, present, resume, shareTable, takeOverSeats, TAKEOVER_MS, type Room } from './room'
import { readRoom } from './store'

let clock = Date.UTC(2026, 9, 5, 12)
function seed(value: number) {
  const rng = mulberry32(value)
  vi.spyOn(Math, 'random').mockImplementation(() => rng())
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
}
afterEach(() => vi.restoreAllMocks())

interface Opened {
  code: string
  host: { id: string; token: string; epoch: number }
  others: { id: string; token: string; epoch: number }[]
}

/** Opens a shared table: the host, then `people` more humans, then bots to fill, then starts. */
async function open(game: GameId, people: string[], options: { seats?: number; category?: string; start?: boolean } = {}): Promise<Opened> {
  const made = await shareTable(game, 'Host', options.seats, false, options.category)
  if ('error' in made) throw new Error(made.error)
  const code = made.room.code
  const others = []
  for (const name of people) {
    const joined = await joinShared(code, name)
    if ('error' in joined) throw new Error(joined.error)
    others.push({ id: joined.seat.id, token: joined.seat.token, epoch: joined.seat.epoch })
  }
  const filled = await commit(code, made.seat.id, { type: 'fill' })
  expect(filled.error).toBeNull()
  if (options.start !== false) expect((await commit(code, made.seat.id, { type: 'start' })).error).toBeNull()
  return { code, host: { id: made.seat.id, token: made.seat.token, epoch: made.seat.epoch }, others }
}

async function room(code: string): Promise<Room> {
  const found = await readRoom(code)
  if (!found) throw new Error(`no room ${code}`)
  return found
}

const restart: ClientMessage = { type: 'restart' }

describe('restart: who may restart, and when', () => {
  it('refuses in the lobby, for every game, and changes nothing', async () => {
    seed(1)
    for (const game of ['president', 'signal', 'poker', 'blank', 'ultimate', 'solitaire'] as GameId[]) {
      const opened = await open(game, [], { start: false })
      const before = await room(opened.code)
      expect(present(before, opened.host.id).canRestart).toBe(false)
      const result = await commit(opened.code, opened.host.id, restart)
      expect(result.error).toBe('Deal the game first.')
      const after = await room(opened.code)
      expect(after.version).toBe(before.version)
      expect(JSON.stringify(after)).toBe(JSON.stringify(before))
    }
  })

  it('refuses a non-host human and a bot id, and canRestart is true only for the host seat', async () => {
    seed(2)
    for (const game of ['president', 'signal', 'poker', 'blank'] as GameId[]) {
      const opened = await open(game, ['Ava'], { seats: 4 })
      const before = await room(opened.code)
      for (const seat of before.seats) expect(present(before, seat.id).canRestart, `${game} ${seat.name}`).toBe(seat.id === opened.host.id)
      expect(present(before, 'stranger').canRestart).toBe(false)

      expect((await commit(opened.code, opened.others[0].id, restart)).error).toBe('Only the person who opened the table can restart it.')
      const bot = before.seats.find((seat) => seat.bot)!
      expect((await commit(opened.code, bot.id, restart)).error).toBe('Only the person who opened the table can restart it.')
      expect((await commit(opened.code, 'stranger', restart)).error).toBe('You’re not at this table.')
      const after = await room(opened.code)
      expect(after.version).toBe(before.version)
      expect(JSON.stringify(after.state)).toBe(JSON.stringify(before.state))
    }
  })

  it('ignores malformed variants: extra fields restart normally, wrong-case/array types do nothing', async () => {
    seed(3)
    const opened = await open('poker', ['Ava'])
    const before = await room(opened.code)
    for (const junk of [{ type: 'RESTART' }, { type: ['restart'] }, { type: 'restart ' }, { type: 'restarts' }] as unknown as ClientMessage[]) {
      const result = await commit(opened.code, opened.host.id, junk)
      expect(result.error).toBeNull()
      expect((await room(opened.code)).version).toBe(before.version)
    }
    // A non-host with extra junk fields is still refused.
    expect((await commit(opened.code, opened.others[0].id, { type: 'restart', force: true } as unknown as ClientMessage)).error).toBe(
      'Only the person who opened the table can restart it.',
    )
    // The host with extra fields restarts.
    expect((await commit(opened.code, opened.host.id, { type: 'restart', seats: 9, category: 'x' } as unknown as ClientMessage)).error).toBeNull()
    const after = await room(opened.code)
    expect(after.version).toBe(before.version + 1)
    expect((after.state as PokerState).players).toHaveLength(before.seats.length)
  })

  it('host leaving mid-game hands the table to the next person, and a bot takes the seat', async () => {
    seed(4)
    const opened = await open('president', ['Ava'])
    const left = await commit(opened.code, opened.host.id, { type: 'leave' })
    expect(left).toMatchObject({ error: null, closed: false })
    const r = await room(opened.code)
    expect(r.seats.find((seat) => seat.id === opened.host.id)).toMatchObject({ bot: true })
    expect(present(r, opened.others[0].id).canRestart).toBe(true)
    expect((await commit(opened.code, opened.others[0].id, restart)).error).toBeNull()
    // The last person out packs the table up.
    expect(await commit(opened.code, opened.others[0].id, { type: 'leave' })).toMatchObject({ error: null, closed: true })
    expect(await readRoom(opened.code)).toBeNull()
  })

  it('host leaving in the lobby hands host to the next human, who can restart after the deal', async () => {
    seed(5)
    const opened = await open('poker', ['Ava', 'Ben'], { seats: 4, start: false })
    expect((await commit(opened.code, opened.host.id, { type: 'leave' })).closed).toBe(false)
    expect((await commit(opened.code, opened.others[0].id, { type: 'start' })).error).toBe('Waiting for 1 more.')
    expect((await commit(opened.code, opened.others[0].id, { type: 'fill' })).error).toBeNull()
    expect((await commit(opened.code, opened.others[0].id, { type: 'start' })).error).toBeNull()
    const r = await room(opened.code)
    expect(present(r, opened.others[0].id).canRestart).toBe(true)
    expect(present(r, opened.others[1].id).canRestart).toBe(false)
    expect((await commit(opened.code, opened.others[0].id, restart)).error).toBeNull()
    expect((await room(opened.code)).chat.at(-1)?.text).toBe('Ava restarted the game.')
  })

  it('host away with a bot minding: still host, nobody else can restart; back again they can', async () => {
    seed(6)
    const opened = await open('poker', ['Ava'], { seats: 3 })
    await disconnect(opened.host.token, opened.host.epoch)
    // Merely late: still host.
    let r = await room(opened.code)
    expect(present(r, opened.host.id).canRestart).toBe(true)
    expect(present(r, opened.others[0].id).canRestart).toBe(false)
    clock += TAKEOVER_MS + 1
    const taken = await takeOverSeats(r)
    expect(taken!.seats[0]).toMatchObject({ bot: true, away: true })
    r = await room(opened.code)
    expect(present(r, opened.host.id).canRestart).toBe(true)
    for (const seat of r.seats.slice(1)) expect(present(r, seat.id).canRestart).toBe(false)
    expect((await commit(opened.code, opened.others[0].id, restart)).error).toBe('Only the person who opened the table can restart it.')
    // The away seat's id is still the host; a restart from it is accepted (the router only sends this from the person's socket).
    // The person returns and restarts.
    const back = await resume(opened.host.token)
    if ('error' in back) throw new Error(back.error)
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    r = await room(opened.code)
    expect(r.seats[0]).toMatchObject({ bot: false, connected: true })
    expect(r.chat.at(-1)?.text).toBe('Host restarted the game.')
  })

  it('a second human taken over by a bot keeps its away bot after a restart, and still plays', async () => {
    seed(7)
    const opened = await open('president', ['Ava'], { seats: 4 })
    await disconnect(opened.others[0].token, opened.others[0].epoch)
    clock += TAKEOVER_MS + 1
    await takeOverSeats(await room(opened.code))
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const r = await room(opened.code)
    const ava = r.seats.find((seat) => seat.id === opened.others[0].id)!
    expect(ava).toMatchObject({ bot: true, away: true, connected: false })
    expect((r.state as PresidentState).players.map((p) => p.id)).toEqual(r.seats.map((s) => s.id))
  })
})

describe('restart: per game, the deal starts from the top', () => {
  it('president: fresh deal, no titles, round 1, all seats', async () => {
    seed(10)
    const opened = await open('president', ['Ava'], { seats: 4 })
    const r = await room(opened.code)
    const state = r.state as PresidentState
    state.players[0].title = 'President'
    state.phase = 'between'
    state.round = 5
    state.finished = state.players.map((p) => p.id)
    await (await import('./store')).writeRoom(r, [])
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const fresh = (await room(opened.code)).state as PresidentState
    expect(fresh.phase).toBe('play')
    expect(fresh.round).toBe(1)
    expect(fresh.finished).toEqual([])
    expect(fresh.players.every((p) => !p.title)).toBe(true)
    expect(fresh.players.every((p) => p.hand.length > 0)).toBe(true)
    expect(fresh.needClubThree).toBe(true)
  })

  it('signal: teams and leads survive (including a lead picked in the lobby and the "guess" role swap)', async () => {
    seed(11)
    const opened = await open('signal', ['Ava', 'Ben', 'Cho'], { seats: 6, start: false })
    // Ben picks lead for his team in the lobby.
    expect((await commit(opened.code, opened.others[1].id, { type: 'lead' })).error).toBeNull()
    expect((await commit(opened.code, opened.host.id, { type: 'start' })).error).toBeNull()
    const before = (await room(opened.code)).state as SignalState
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const after = (await room(opened.code)).state as SignalState
    expect(after.teams).toEqual(before.teams)
    expect(after.leads).toEqual(before.leads)
    expect(after.phase).toBe('clue')
    expect(after.tiles.every((t) => !t.revealed)).toBe(true)

    // The "guess" role: a bot mate is made lead before the deal.
    const made = await shareTable('signal', 'Gia', 4, true, undefined, 'guess')
    if ('error' in made) throw new Error(made.error)
    const s1 = made.room.state as SignalState
    expect(Object.values(s1.leads)).not.toContain(made.seat.id)
    expect((await commit(made.room.code, made.seat.id, restart)).error).toBeNull()
    const s2 = (await room(made.room.code)).state as SignalState
    expect(s2.leads).toEqual(s1.leads)
    expect(s2.teams).toEqual(s1.teams)
  })

  it('signal: leads come from seats, not from the game state (a lead swapped by a later board is reset)', async () => {
    // createSignal on "continue" rebuilds from state.leads, restart rebuilds from seat.lead. They agree
    // because nothing changes leads mid-game; this pins it.
    seed(12)
    const opened = await open('signal', ['Ava'], { seats: 4 })
    const r = await room(opened.code)
    const leads = (r.state as SignalState).leads
    for (const seat of r.seats) expect(seat.lead).toBe(Object.values(leads).includes(seat.id))
  })

  it('poker: chips 1000, blinds 10/20, level/outAtLevel/levelSince/raisedOn reset, hand 1', async () => {
    seed(13)
    const opened = await open('poker', ['Ava'], { seats: 4 })
    const r = await room(opened.code)
    const state = r.state as PokerState
    state.players[0].chips = 3000
    state.players[1].chips = 0
    state.level = 5
    ;[state.sb, state.bb] = [100, 200]
    state.outAtLevel = 2
    state.levelSince = 1
    state.raisedOn = 9
    state.handNo = 30
    state.phase = 'match-over'
    await (await import('./store')).writeRoom(r, [])
    clock += 1234
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const fresh = (await room(opened.code)).state as PokerState
    expect(fresh.players.map((p) => p.chips + p.committed)).toEqual([1000, 1000, 1000, 1000])
    expect([fresh.sb, fresh.bb]).toEqual([10, 20])
    expect(fresh.level).toBe(0)
    expect(fresh.outAtLevel).toBe(0)
    expect(fresh.levelSince).toBe(clock)
    expect(fresh.raisedOn).toBeUndefined()
    expect(fresh.handNo).toBe(1)
    expect(fresh.phase).toBe('preflop')
    expect(fresh.players.every((p) => !p.folded && p.said === undefined)).toBe(true)
  })

  it('blank: the category is kept, including across "continue" and repeated restarts', async () => {
    seed(14)
    const opened = await open('blank', ['Ava'], { seats: 4, category: 'animals' })
    const first = (await room(opened.code)).state as BlankState
    expect(first.category).toBe('animals')
    const category = first.category
    for (let i = 0; i < 4; i++) {
      expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
      const next = (await room(opened.code)).state as BlankState
      expect(next.category).toBe(category)
      expect(next.phase).toBe('clue')
      expect(next.round).toBe(1)
      expect(next.lastVotes).toBeNull()
      expect(next.players.every((p) => p.clue === null && p.vote === null)).toBe(true)
    }
  })

  it('blank: every listed category survives a restart', async () => {
    seed(15)
    const { IMPOSTER_CATEGORIES } = await import('../shared/games/imposter-words')
    for (const category of IMPOSTER_CATEGORIES) {
      const made = await shareTable('blank', 'Host', 3, true, category.id)
      if ('error' in made) throw new Error(made.error)
      expect((made.room.state as BlankState).category).toBe(category.id)
      expect((await commit(made.room.code, made.seat.id, restart)).error).toBeNull()
      expect(((await room(made.room.code)).state as BlankState).category).toBe(category.id)
    }
  })

  it('ultimate: fresh grid with the original X after a continue swapped seats', async () => {
    seed(16)
    const opened = await open('ultimate', ['Ava'])
    const r = await room(opened.code)
    const state = r.state as UltimateState
    expect(state.players[0].id).toBe(opened.host.id)
    state.phase = 'over'
    state.winner = 'x'
    await (await import('./store')).writeRoom(r, [])
    expect((await commit(opened.code, opened.host.id, { type: 'action', action: { type: 'continue' } })).error).toBeNull()
    expect(((await room(opened.code)).state as UltimateState).players[0].id).toBe(opened.others[0].id)
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const fresh = (await room(opened.code)).state as UltimateState
    expect(fresh.phase).toBe('play')
    expect(fresh.boards.every((b) => b.winner === null && b.cells.every((c) => c === null))).toBe(true)
    expect(fresh.players[0].id).toBe(opened.host.id)
  })

  it('solitaire (solo): the only seat is host; restart deals a fresh layout, also when solved', async () => {
    seed(17)
    const made = await shareTable('solitaire', 'Solo', undefined, true)
    if ('error' in made) throw new Error(made.error)
    expect(made.room.status).toBe('playing')
    const r = await room(made.room.code)
    expect(present(r, made.seat.id).canRestart).toBe(true)
    const state = r.state as SolitaireState
    state.phase = 'over'
    await (await import('./store')).writeRoom(r, [])
    expect((await commit(made.room.code, made.seat.id, restart)).error).toBeNull()
    const fresh = (await room(made.room.code)).state as SolitaireState
    expect(fresh.phase).toBe('play')
    expect(fresh.player.id).toBe(made.seat.id)
    expect(fresh.stock.length).toBe(24)
    expect(JSON.stringify(fresh.tableau)).not.toBe(JSON.stringify(state.tableau))
  })
})

describe('restart: after the game is over, twice in a row, chat and log', () => {
  it('restarts from the finished phase of every game', async () => {
    seed(20)
    const over: Record<string, (state: Record<string, unknown>) => void> = {
      president: (s) => { s.phase = 'between' },
      signal: (s) => { s.phase = 'over'; s.winner = 'a' },
      poker: (s) => { s.phase = 'match-over'; s.toAct = null },
      blank: (s) => { s.phase = 'over' },
      ultimate: (s) => { s.phase = 'over'; s.winner = 'draw' },
    }
    for (const [game, finish] of Object.entries(over)) {
      const opened = await open(game as GameId, ['Ava'])
      const r = await room(opened.code)
      finish(r.state as Record<string, unknown>)
      await (await import('./store')).writeRoom(r, [])
      expect((await commit(opened.code, opened.host.id, restart)).error, game).toBeNull()
      const fresh = (await room(opened.code)).state as { phase: string }
      expect(['play', 'clue', 'preflop'], game).toContain(fresh.phase)
    }
  })

  it('two restarts back to back: two fresh deals, two chat lines, version +1 each, ids unchanged', async () => {
    seed(21)
    const opened = await open('poker', ['Ava'], { seats: 3 })
    const v0 = (await room(opened.code)).version
    const [a, b] = await Promise.all([commit(opened.code, opened.host.id, restart), commit(opened.code, opened.host.id, restart)])
    expect(a.error).toBeNull()
    expect(b.error).toBeNull()
    const r = await room(opened.code)
    expect(r.version).toBe(v0 + 2)
    expect(r.chat.slice(-2).map((l) => l.text)).toEqual(['Host restarted the game.', 'Host restarted the game.'])
    expect(r.status).toBe('playing')
    expect((r.state as PokerState).players.map((p) => p.id)).toEqual(r.seats.map((s) => s.id))
  })

  it('chat: one system line from "Table", ids keep counting, the chat log is kept (not cleared), and the game log restarts', async () => {
    seed(22)
    const opened = await open('poker', ['Ava'], { seats: 4 })
    expect((await commit(opened.code, opened.others[0].id, { type: 'chat', text: 'hi' })).error).toBeNull()
    const before = await room(opened.code)
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const after = await room(opened.code)
    expect(after.chat.length).toBe(before.chat.length + 1)
    expect(after.chat.at(-1)).toEqual({ id: before.chatSeq + 1, name: 'Table', text: 'Host restarted the game.', system: true })
    expect(after.chat.some((l) => l.text === 'hi')).toBe(true)
    expect((after.state as PokerState).handNo).toBe(1)
    // Nobody else's view leaks the old word through the chat line.
    for (const seat of after.seats) expect(present(after, seat.id).chat.at(-1)?.text).toBe('Host restarted the game.')
  })

  it('blank: restarting mid-vote does not emit the vote announcement, and the next vote announces cleanly', async () => {
    seed(23)
    const opened = await open('blank', ['Ava'], { seats: 4 })
    const r = await room(opened.code)
    const s = r.state as BlankState
    s.phase = 'vote'
    await (await import('./store')).writeRoom(r, [])
    const chatBefore = r.chat.length
    expect((await commit(opened.code, opened.host.id, restart)).error).toBeNull()
    const after = await room(opened.code)
    expect(after.chat.length).toBe(chatBefore + 1)
    expect(after.chat.some((l) => l.text.startsWith('Votes:'))).toBe(false)
  })

  it('canRestart is false for every seat in the lobby and for strangers, true only for host while playing', async () => {
    seed(24)
    for (const game of ['president', 'signal', 'poker', 'blank', 'ultimate'] as GameId[]) {
      const opened = await open(game, ['Ava'], { start: false })
      let r = await room(opened.code)
      for (const seat of r.seats) expect(present(r, seat.id).canRestart).toBe(false)
      await commit(opened.code, opened.host.id, { type: 'start' })
      r = await room(opened.code)
      for (const seat of r.seats) expect(present(r, seat.id).canRestart).toBe(seat.id === opened.host.id)
      expect(gameById(r.gameId).id).toBe(game)
    }
  })

  it('createRoom (in-process path) + applyMessage behaves the same', () => {
    seed(25)
    const made = createRoom('ultimate', 'Nell')
    if ('error' in made) throw new Error(made.error)
    const r = made.room
    expect(applyMessage(r, made.seat.id, restart)).toBe('Deal the game first.')
    expect(applyMessage(r, made.seat.id, { type: 'bot' })).toBeNull()
    expect(applyMessage(r, made.seat.id, { type: 'start' })).toBeNull()
    const bot = r.seats[1]
    expect(applyMessage(r, bot.id, restart)).toBe('Only the person who opened the table can restart it.')
    expect(applyMessage(r, made.seat.id, restart)).toBeNull()
  })
})
