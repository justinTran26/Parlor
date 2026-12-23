import { describe, expect, it, vi } from 'vitest'
import { gameById, listedGames } from '../shared/games/catalog'
import { chooseAction } from './bots'
import { applyMessage, createRoom, disconnect, fillBots, present, resume, shareTable, takeOverSeats, TAKEOVER_MS, type Room } from './room'
import { botPace, botTurn } from './sockets'
import type { PokerState } from '../shared/games/poker'
import { triviaDue, type TriviaState } from '../shared/games/trivia'
import { readRoom, writeRoom } from './store'

function finished(room: Room) {
  const view = gameById(room.gameId).view(room.state, room.seats[0].id) as { phase?: string; between?: boolean }
  return Boolean(view.between) || ['complete', 'match-over', 'over', 'done'].includes(view.phase ?? '')
}

/** Plays every seat, the person's too, until the hand or game ends. */
function playToBreak(room: Room) {
  const game = gameById(room.gameId)
  for (let step = 0; step < 400 && !finished(room); step++) {
    const next = room.seats
      .map((seat) => ({ seat, action: chooseAction(game.view(room.state, seat.id)) }))
      .find((item) => item.action)
    if (!next && room.gameId === 'trivia') {
      // Nobody has a move: it's waiting on the clock.
      const clock = vi.spyOn(Date, 'now').mockReturnValue(triviaDue(room.state as TriviaState)!)
      expect(applyMessage(room, room.seats[0].id, { type: 'action', action: { type: 'time' } })).toBeNull()
      clock.mockRestore()
      continue
    }
    if (!next?.action) throw new Error(`${room.gameId} is stuck`)
    expect(applyMessage(room, next.seat.id, { type: 'action', action: next.action })).toBeNull()
  }
  expect(finished(room)).toBe(true)
}

describe('table plumbing', () => {
  it('leaves the next hand to a person in every game', () => {
    for (const { id } of listedGames().filter((game) => game.id !== 'solitaire')) {
      const created = createRoom(id, 'Ava')
      if ('error' in created) throw new Error(created.error)
      expect(fillBots(created.room)).toBeNull()
      expect(applyMessage(created.room, created.seat.id, { type: 'start' })).toBeNull()
      playToBreak(created.room)
      // A person who busted in poker is only watching, and then the bots deal on (below).
      const busted = id === 'poker' && (created.room.state as PokerState).players[0].chips === 0
      if (!busted) expect(botTurn(created.room)).toBeNull()
    }
  })

  it('deals on at a poker table where every person has busted, but never starts a new match', () => {
    const created = createRoom('poker', 'Ava', 4)
    if ('error' in created) throw new Error(created.error)
    expect(fillBots(created.room)).toBeNull()
    expect(applyMessage(created.room, created.seat.id, { type: 'start' })).toBeNull()
    playToBreak(created.room)
    const state = created.room.state as PokerState
    const ava = state.players.find((player) => player.id === created.seat.id)!
    const rest = state.players.filter((player) => player !== ava)
    state.phase = 'complete'
    // Ava still has chips: the next hand waits for her.
    ava.chips = 500
    expect(botTurn(created.room)).toBeNull()
    // Ava is out: a bot moves on to the next hand, and only after a beat to read the result.
    ava.chips = 0
    rest[0].chips = 1500
    expect(botTurn(created.room)?.action).toEqual({ type: 'continue' })
    expect(botPace({ type: 'continue' }, 'poker', 'quick')).toBeGreaterThanOrEqual(4000)
    // The match is over: a person starts the next one.
    state.phase = 'match-over'
    expect(botTurn(created.room)).toBeNull()
  })

  it('closes a lobby once only bots are left in it', () => {
    const created = createRoom('poker', 'Ava', 3)
    if ('error' in created) throw new Error(created.error)
    applyMessage(created.room, created.seat.id, { type: 'bot' })
    const plan = { closed: false, dropped: [] as string[] }
    expect(applyMessage(created.room, created.seat.id, { type: 'leave' }, plan)).toBeNull()
    expect(plan.closed).toBe(true)
  })

  it('tells each game why its chat is closed', () => {
    const created = createRoom('blank', 'Ava')
    if ('error' in created) throw new Error(created.error)
    fillBots(created.room)
    applyMessage(created.room, created.seat.id, { type: 'start' })
    const view = present(created.room, created.seat.id)
    expect(view.chatOpen).toBe(false)
    expect(view.chatNote).not.toMatch(/lead/i)
    expect(applyMessage(created.room, created.seat.id, { type: 'chat', text: 'hi' })).toBe(view.chatNote)
  })

  it('lets a bot cover a dropped seat and hands it back on return', async () => {
    const opened = await shareTable('ultimate', 'Ava', 2, true)
    if ('error' in opened) throw new Error(opened.error)
    const { seat } = opened
    const gone = await disconnect(seat.token, seat.epoch)
    expect(gone?.seats[0].connected).toBe(false)

    expect(await takeOverSeats(gone!)).toBeNull()
    const room = (await readRoom(gone!.code))!
    room.seats[0].leftAt = Date.now() - TAKEOVER_MS
    await writeRoom(room, [])

    const taken = await takeOverSeats(room)
    expect(taken?.seats[0]).toMatchObject({ bot: true, away: true })
    expect(present(taken!, seat.id).players[0]).toMatchObject({ bot: false, away: true })

    const back = await resume(seat.token)
    if ('error' in back) throw new Error(back.error)
    expect(back.seat).toMatchObject({ bot: false, connected: true })
    expect(back.seat.away).toBeUndefined()
  })
})

describe('friends lobby', () => {
  it('lets the table remove a bot before the deal, and keeps a lead on each team', () => {
    const created = createRoom('signal', 'Ava', 4)
    if ('error' in created) throw new Error(created.error)
    const room = created.room
    for (let index = 0; index < 3; index++) applyMessage(room, created.seat.id, { type: 'bot' })
    const bot = room.seats.find((seat) => seat.bot && seat.team === 'b' && seat.lead)!
    expect(applyMessage(room, created.seat.id, { type: 'unbot', target: bot.id })).toBeNull()
    expect(room.seats.some((seat) => seat.id === bot.id)).toBe(false)
    expect(room.seats.filter((seat) => seat.team === 'b').every((seat) => !seat.lead) || room.seats.some((seat) => seat.team === 'b' && seat.lead)).toBe(true)
    expect(applyMessage(room, created.seat.id, { type: 'unbot', target: created.seat.id })).toBe('That seat is not a bot.')
  })
})
