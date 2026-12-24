import { describe, expect, it } from 'vitest'
import type { RoomView } from '../shared/protocol'
import { moodOf } from './mood'

const mood = (table: object | null, status = 'playing') => moodOf({ status, table } as Pick<RoomView, 'status' | 'table'>)

describe('how tense the music gets', () => {
  it('stays calm away from play', () => {
    expect(mood(null, 'lobby')).toBe(0)
    expect(mood({ kind: 'solitaire' })).toBe(0)
  })

  it('follows the smallest hand in President, and not the players already out', () => {
    const seats = (...cards: number[]) => cards.map((count) => ({ cards: count }))
    expect(mood({ kind: 'president', seats: seats(9, 8, 0) })).toBe(0)
    expect(mood({ kind: 'president', seats: seats(9, 3, 0) })).toBe(1)
    expect(mood({ kind: 'president', seats: seats(9, 1, 4) })).toBe(2)
    expect(mood({ kind: 'president', between: true, seats: seats(9, 1, 4) })).toBe(0)
  })

  it('peaks on an all-in, and lets go when the hand is over', () => {
    const seats = [{ folded: false, allIn: true }, { folded: false, allIn: false }]
    expect(mood({ kind: 'poker', phase: 'turn', pot: 10, stack: 500, seats })).toBe(2)
    expect(mood({ kind: 'poker', phase: 'complete', pot: 10, stack: 500, seats })).toBe(0)
    expect(mood({ kind: 'poker', phase: 'flop', pot: 10, stack: 500, seats: [{ folded: true, allIn: true }, seats[1]] })).toBe(0)
  })

  it('rises as either team runs out of words in Codeword', () => {
    const scores = (a: number, b: number) => ({ a, b, aTotal: 9, bTotal: 8 })
    expect(mood({ kind: 'signal', phase: 'guess', scores: scores(2, 3) })).toBe(0)
    expect(mood({ kind: 'signal', phase: 'guess', scores: scores(7, 3) })).toBe(1)
    expect(mood({ kind: 'signal', phase: 'guess', scores: scores(2, 7) })).toBe(2)
  })

  it('hears a line about to be made in Ultimate, but not one that is blocked', () => {
    const boards = (...won: (string | null)[]) => Array.from({ length: 9 }, (_, index) => ({ winner: won[index] ?? null }))
    expect(mood({ kind: 'ultimate', phase: 'play', boards: boards('x', 'x') })).toBe(1)
    expect(mood({ kind: 'ultimate', phase: 'play', boards: boards('x', 'x', 'o') })).toBe(0)
  })
})
