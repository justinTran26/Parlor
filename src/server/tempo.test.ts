import { describe, expect, it } from 'vitest'
import { onlyBotsIn } from './sockets'
import { openTable } from './room'
import { facets, settle, think } from './tempo'

describe('Tempo', () => {
  it('waits for what just happened on screen before the next bot moves', () => {
    const before = facets('president', { trick: null, cleared: { seq: 2 }, series: null, phase: 'play' })
    const played = facets('president', { trick: { cards: [{ rank: 7, suit: 'hearts' }] }, cleared: { seq: 2 }, series: null, phase: 'play' })
    const cleared = facets('president', { trick: null, cleared: { seq: 3 }, series: null, phase: 'play' })
    const series = facets('president', { trick: { cards: [{ rank: 8, suit: 'hearts' }] }, cleared: { seq: 2 }, series: { id: 1 }, phase: 'play' })
    expect(settle('president', before, played)).toBe(600)
    expect(settle('president', played, cleared)).toBe(1500)
    expect(settle('president', played, series)).toBe(1800)
    expect(settle('president', played, played)).toBe(0)
    expect(settle('president', undefined, played)).toBe(0)
    const joker = facets('president', { trick: null, cleared: { seq: 3, byJoker: true }, series: null, phase: 'play' })
    expect(settle('president', played, joker)).toBe(2000)
    const give = facets('president', { trick: null, cleared: null, series: null, phase: 'give', swaps: [{}] })
    const gaveBack = facets('president', { trick: null, cleared: null, series: null, phase: 'give', swaps: [{}, {}] })
    expect(settle('president', give, gaveBack)).toBe(800)

    const voted = settle('blank', facets('blank', { players: [], lastVote: { id: 1 }, phase: 'clue' }), facets('blank', { players: [], lastVote: { id: 2 }, phase: 'clue' }))
    expect(voted).toBeGreaterThanOrEqual(2800)
    expect(settle('poker', facets('poker', { board: [], handNo: 1 }), facets('poker', { board: [1, 2, 3], handNo: 1 }))).toBe(1100)
  })

  it('knows when only bots are left in a round or a hand', () => {
    const table = (game: 'president' | 'poker' | 'ultimate') => {
      const made = openTable(game, 'Ava', game === 'ultimate' ? 2 : 4, true)
      if ('error' in made) throw new Error(made.error)
      return made
    }
    const cards = table('president')
    expect(onlyBotsIn(cards.room)).toBe(false)
    ;(cards.room.state as { finished: string[] }).finished = [cards.seat.id]
    expect(onlyBotsIn(cards.room)).toBe(true)
    const chips = table('poker')
    expect(onlyBotsIn(chips.room)).toBe(false)
    const hand = chips.room.state as { phase: string; players: { id: string; folded: boolean }[] }
    hand.players.find((player) => player.id === chips.seat.id)!.folded = true
    expect(onlyBotsIn(chips.room)).toBe(true)
    hand.phase = 'complete'
    expect(onlyBotsIn(chips.room)).toBe(false)
    expect(onlyBotsIn(table('ultimate').room)).toBe(false)
  })

  it('thinks in a range for each kind of move, scaled by bot speed', () => {
    for (let index = 0; index < 200; index++) {
      const pass = think({ type: 'pass' }, 'president')
      expect(pass).toBeGreaterThanOrEqual(400)
      expect(pass).toBeLessThanOrEqual(700)
      const clue = think({ type: 'clue', word: 'x', count: 1 }, 'signal')
      expect(clue).toBeLessThanOrEqual(1600)
      expect(think({ type: 'place', board: 0, cell: 0 }, 'ultimate', 'quick')).toBeLessThanOrEqual(475)
      expect(think({ type: 'fold' }, 'poker', 'relaxed')).toBeGreaterThanOrEqual(600)
      // Letting go of a 2 or a joker takes longer than a low card.
      expect(think({ type: 'play', cards: ['16h'] }, 'president')).toBeGreaterThanOrEqual(1000)
      expect(think({ type: 'play', cards: ['4c'] }, 'president')).toBeLessThanOrEqual(1950)
      // Nobody to wait for: a table of bots hurries, however slow the bots are set.
      expect(think({ type: 'play', cards: ['16h'] }, 'president', 'relaxed', true)).toBeLessThanOrEqual(300)
    }
  })
})
