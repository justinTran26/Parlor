import { describe, expect, it } from 'vitest'
import { mulberry32 } from '../cards'
import { gameById } from './catalog'
import { applyPoker, createPoker, STARTING_CHIPS, startingStack, type PokerState } from './poker'

const seats = [
  { id: 'a', name: 'Ann' },
  { id: 'b', name: 'Ben' },
  { id: 'c', name: 'Cal' },
]
const total = (state: PokerState) => state.players.reduce((sum, player) => sum + player.chips + player.committed, 0)

describe('poker starting stack', () => {
  it('seats everyone with the chosen stack', () => {
    const state = createPoker(seats, mulberry32(1), undefined, 2500)
    expect(state.stack).toBe(2500)
    expect(total(state)).toBe(7500)
  })

  it('falls back to the usual stack for anything off the menu', () => {
    expect(startingStack(123)).toBe(STARTING_CHIPS)
    expect(startingStack('5000')).toBe(STARTING_CHIPS)
    expect(startingStack(undefined)).toBe(STARTING_CHIPS)
    expect(createPoker(seats, mulberry32(1), undefined, 99999).stack).toBe(STARTING_CHIPS)
  })

  it('goes through the catalog options', () => {
    const state = gameById('poker').create(seats, mulberry32(2), { chips: 500 }) as PokerState
    expect(total(state)).toBe(1500)
  })

  it('a new match deals the same stack again', () => {
    const state = createPoker(seats, mulberry32(3), undefined, 5000)
    state.phase = 'match-over'
    state.players[0].chips = 15000
    state.players[1].chips = 0
    state.players[2].chips = 0
    const next = applyPoker(state, 'a', { type: 'continue' }, mulberry32(4))
    expect(next.ok).toBe(true)
    if (next.ok) expect(total(next.state)).toBe(15000)
  })
})
