/** Bots that a person can play with, and beat. Shares are loose: they catch a broken bot, not a lucky one. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mulberry32 } from '../shared/cards'
import { gameById } from '../shared/games/catalog'
import type { BlankState } from '../shared/games/blank'
import type { PokerState } from '../shared/games/poker'
import type { SignalState } from '../shared/games/signal'
import { SIGNAL_WORDS } from '../shared/games/words'
import { wordsFor } from './associations'
import { chooseAction } from './bots'
import { applyMessage, createRoom, fillBots, type Room } from './room'
import { botTurn } from './sockets'

function seed(value: number) {
  const rng = mulberry32(value)
  vi.spyOn(Math, 'random').mockImplementation(() => rng())
}
afterEach(() => vi.restoreAllMocks())

const players = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `p${index}`, name: `P${index}` }))

describe('Imposter bots', () => {
  it.each([3, 5, 8])('let either side win at %i seats', (count) => {
    seed(count)
    const game = gameById('blank')
    const ids = players(count)
    let table = 0
    const games = 150
    for (let played = 0; played < games; played++) {
      let state = game.create(ids, Math.random) as BlankState
      for (let step = 0; step < 400 && state.phase !== 'over'; step++) {
        for (const { id } of ids) {
          const action = chooseAction(game.view(state, id))
          if (!action || action.type === 'continue') continue
          const result = game.apply(state, id, action, Math.random)
          if (!result.ok) continue
          state = result.state as BlankState
          break
        }
      }
      expect(state.phase).toBe('over')
      if (state.winner === 'table') table += 1
    }
    expect(table / games).toBeGreaterThan(0.25)
    expect(table / games).toBeLessThan(0.85)
  })
})

describe('Poker bots', () => {
  it('rarely lose a whole stack on the first hand', () => {
    seed(8)
    const game = gameById('poker')
    const ids = players(8)
    let busts = 0
    for (let hand = 0; hand < 200; hand++) {
      let state = game.create(ids, Math.random) as PokerState
      for (let step = 0; step < 300 && state.phase !== 'complete' && state.phase !== 'match-over'; step++) {
        for (const { id } of ids) {
          const action = chooseAction(game.view(state, id))
          if (!action || action.type === 'continue') continue
          const result = game.apply(state, id, action, Math.random)
          if (!result.ok) throw new Error(result.error)
          state = result.state as PokerState
          break
        }
      }
      if (state.players.some((player) => player.chips === 0)) busts += 1
    }
    expect(busts / 200).toBeLessThan(0.15)
  })
})

describe('Codeword bots', () => {
  /** Ava at a table of four bots' making, in the clue or guessing seat of the team to move. */
  function table(lead: boolean): { room: Room; ava: string; state: SignalState } {
    const created = createRoom('signal', 'Ava')
    if ('error' in created) throw new Error(created.error)
    const { room, seat } = created
    expect(fillBots(room)).toBeNull()
    expect(applyMessage(room, seat.id, { type: 'start' })).toBeNull()
    const state = room.state as SignalState
    const team = state.teams.a.includes(seat.id) ? 'a' : 'b'
    state.turn = team
    state.leads[team] = lead ? seat.id : state.teams[team].find((id) => id !== seat.id)!
    return { room, ava: seat.id, state }
  }

  it('know every word that can be on the board', () => {
    for (const [clue, word] of [['gambling', 'casino'], ['gambler', 'casino'], ['royalty', 'queen'], ['computers', 'mouse']]) {
      expect(wordsFor(clue).has(word), `${clue} for ${word}`).toBe(true)
    }
    const known = new Set(SIGNAL_WORDS.map((word) => word.toLowerCase()))
    expect(known.size).toBe(400)
  })

  it('leave the board to a person who is guessing', () => {
    const { room, state } = table(false)
    const clue = botTurn(room)
    expect(clue?.action.type).toBe('clue')
    expect(applyMessage(room, clue!.id, { type: 'action', action: clue!.action })).toBeNull()
    expect((room.state as SignalState).phase).toBe('guess')
    expect(state.turn).toBe((room.state as SignalState).turn)
    expect(botTurn(room)).toBeNull()
  })

  it('ask for another word when a clue means nothing to them, and the turn is kept', () => {
    const { room, ava } = table(true)
    const refused = applyMessage(room, ava, { type: 'action', action: { type: 'clue', word: 'zzyzx', count: 1 } })
    expect(refused).toContain('Try another')
    expect((room.state as SignalState).phase).toBe('clue')
  })

  it('follow a clue they know to the word it means', () => {
    const { room, ava } = table(true)
    const state = room.state as SignalState
    state.tiles.forEach((tile, index) => (tile.text = ['casino', 'moon', 'horse', 'nurse', 'maple'][index] ?? `blank${index}`))
    expect(applyMessage(room, ava, { type: 'action', action: { type: 'clue', word: 'gambling', count: 1 } })).toBeNull()
    const guess = botTurn(room)
    expect(guess?.action).toEqual({ type: 'guess', word: state.tiles[0].id })
  })
})
