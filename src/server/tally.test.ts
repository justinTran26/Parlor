import { afterEach, describe, expect, it, vi } from 'vitest'
import { gameById, listedGames } from '../shared/games/catalog'
import { triviaDue, type TriviaState } from '../shared/games/trivia'
import { REACTIONS, type Reaction } from '../shared/protocol'
import { chooseAction } from './bots'
import { applyMessage, createRoom, fillBots, joinRoom, present, type Room } from './room'
import { winnersOf } from './tally'

afterEach(() => vi.restoreAllMocks())

function table(game: Parameters<typeof createRoom>[0], seats?: number) {
  const made = createRoom(game, 'Ava', seats)
  if ('error' in made) throw new Error(made.error)
  expect(fillBots(made.room)).toBeNull()
  expect(applyMessage(made.room, made.seat.id, { type: 'start' })).toBeNull()
  return made
}

/** Plays every seat until somebody has won, dealing on between poker hands. */
function finish(room: Room) {
  const game = gameById(room.gameId)
  for (let step = 0; step < 6000; step++) {
    if (winnersOf(room.gameId, room.state)) return
    const next = room.seats.map((seat) => ({ seat, action: chooseAction(game.view(room.state, seat.id)) })).find((item) => item.action)
    if (next?.action) expect(applyMessage(room, next.seat.id, { type: 'action', action: next.action })).toBeNull()
    else {
      const clock = vi.spyOn(Date, 'now').mockReturnValue(triviaDue(room.state as TriviaState)!)
      expect(applyMessage(room, room.seats[0].id, { type: 'action', action: { type: 'time' } })).toBeNull()
      clock.mockRestore()
    }
  }
  throw new Error(`${room.gameId} never ended`)
}

const wins = (room: Room) => present(room, room.seats[0].id).players.map((player) => player.wins)
const total = (room: Room) => wins(room).reduce((sum, count) => sum + count, 0)

describe('the night’s score', () => {
  it('counts one finished game for its winners, in every game', () => {
    for (const { id } of listedGames().filter((game) => game.id !== 'solitaire')) {
      const { room, seat } = table(id)
      expect(total(room), id).toBe(0)
      finish(room)
      const winners = winnersOf(id, room.state)!
      const view = present(room, seat.id)
      expect(view.played, id).toBe(1)
      expect(view.players.filter((player) => player.wins === 1).map((player) => player.id).sort(), id).toEqual([...winners].sort())
      expect(total(room), id).toBe(winners.length)
      // A chat line on the end screen is not another win.
      applyMessage(room, seat.id, { type: 'chat', text: 'gg' })
      expect(total(room), id).toBe(winners.length)
    }
  })

  it('agrees with what the end screen says', () => {
    for (let game = 0; game < 12; game++) {
      const { room, seat } = table('blank')
      finish(room)
      const view = gameById('blank').view(room.state, seat.id) as unknown as { youAreBlank: boolean; winner: string }
      expect(winnersOf('blank', room.state)!.includes(seat.id)).toBe(view.youAreBlank === (view.winner === 'blank'))
    }
    const { room, seat } = table('ultimate')
    finish(room)
    const view = gameById('ultimate').view(room.state, seat.id) as unknown as { you: string; winner: string }
    expect(winnersOf('ultimate', room.state)).toEqual(view.winner === 'draw' ? [] : [view.winner === view.you ? seat.id : room.seats[1].id])
  })

  it('carries over to another game, and a newcomer does not inherit a bot’s wins', () => {
    const { room, seat } = table('president', 4)
    finish(room)
    room.wins = { [seat.id]: 2, [room.seats[1].id]: 3 }
    // Ben takes over the bot that has three.
    for (const other of room.seats.slice(2)) other.bot = false
    const ben = joinRoom(room.code, 'Ben')
    if ('error' in ben) throw new Error(ben.error)
    expect(ben.seat.id).toBe(room.seats[1].id)
    expect(wins(room)).toEqual([2, 0, 0, 0])
    for (const other of room.seats.slice(2)) other.bot = true
    expect(applyMessage(room, seat.id, { type: 'setup', game: 'poker' })).toBeNull()
    expect(present(room, seat.id).players.map((player) => [player.name, player.wins])).toEqual([['Ava', 2], ['Ben', 0]])
    expect(present(room, seat.id).played).toBe(1)
  })
})

describe('reactions', () => {
  const at = (time: number) => vi.spyOn(Date, 'now').mockReturnValue(time)
  const react = (room: Room, id: string, mark: Reaction) => applyMessage(room, id, { type: 'react', mark })

  it('reach everyone, in order, and fade', () => {
    const { room, seat } = table('president', 3)
    at(1000)
    expect(react(room, seat.id, 'laugh')).toBeNull()
    expect(react(room, room.seats[1].id, 'fire')).toBeNull()
    expect(present(room, room.seats[2].id).reacts).toEqual([{ id: 1, seat: seat.id, mark: 'laugh' }, { id: 2, seat: room.seats[1].id, mark: 'fire' }])
    at(9000)
    expect(present(room, seat.id).reacts).toEqual([])
    // Ids go on from where they were, so a page never mistakes a new one for one it has shown.
    react(room, seat.id, 'gg')
    expect(present(room, seat.id).reacts).toEqual([{ id: 3, seat: seat.id, mark: 'gg' }])
  })

  it('hold back someone hammering the button without changing the table', () => {
    const { room, seat } = table('poker')
    at(1000)
    react(room, seat.id, 'clap')
    const before = JSON.stringify(room)
    at(1200)
    for (let tap = 0; tap < 20; tap++) expect(react(room, seat.id, 'clap')).toBeNull()
    expect(JSON.stringify(room)).toBe(before)
  })

  it('are refused when they could give something away, and when they are made up', () => {
    const { room, seat } = table('signal')
    const state = room.state as { leads: { a: string; b: string } }
    expect([state.leads.a, state.leads.b]).toContain(seat.id)
    expect(present(room, seat.id).canReact).toBe(false)
    react(room, seat.id, 'wow')
    expect(present(room, seat.id).reacts).toEqual([])
    const trivia = table('trivia')
    ;(trivia.room.state as TriviaState).phase = 'ask'
    expect(present(trivia.room, trivia.seat.id).canReact).toBe(false)
    expect(react(room, seat.id, '<b>hi</b>' as Reaction)).toBe('Bad message.')
    expect(react(room, seat.id, ['laugh'] as unknown as Reaction)).toBe('Bad message.')
    expect(REACTIONS.length).toBe(10)
  })
})
