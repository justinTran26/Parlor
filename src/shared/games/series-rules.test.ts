import { settleDrops } from './president-test-kit'
/**
 * QA pass on the President "series" house rule and the unforced 3 of clubs.
 * Hand-built tables; each case checks drops, finish order, turn order and the view strings.
 * Tests named "BUG:" use it.fails: they state the expected behaviour and fail while the bug is there.
 */
import { describe, expect, it } from 'vitest'
import { cardKey, mulberry32 } from '../cards'
import { addBot, applyMessage, createRoom, joinRoom } from '../../server/room'
import { applyPresident, createPresident, viewPresident, type PresidentState } from './president'

const rng = mulberry32(5)
const NAMES = ['Ava', 'Ben', 'Cho', 'Dee', 'Eli', 'Fay']
const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const
const c = (key: string) => ({ rank: Number(key.slice(0, -1)), suit: suits.find((item) => item[0] === key.at(-1))! })

/** Players Ava, Ben, ... with these hands, Ava to lead an empty pile. */
function table(hands: string[][]): PresidentState {
  const names = NAMES.slice(0, hands.length)
  const state = createPresident(names.map((name) => ({ id: name.toLowerCase(), name })), mulberry32(1))
  state.players.forEach((player, index) => {
    player.hand = hands[index].map(c)
  })
  state.current = 0
  state.trick = null
  state.pile = []
  state.passed = []
  state.acted = []
  state.finished = []
  state.needClubThree = false
  state.phase = 'play'
  state.series = null
  return state
}
function go(state: PresidentState, id: string, ...cards: string[]) {
  const raw = applyPresident(state, id, cards.length ? { type: 'play', cards } : { type: 'pass' }, rng)
  const step = raw.ok ? { ok: true as const, state: settleDrops(raw.state) } : raw
  if (!step.ok) throw new Error(`${id}: ${step.error}`)
  return step.state
}
function attempt(state: PresidentState, id: string, ...cards: string[]) {
  const raw = applyPresident(state, id, cards.length ? { type: 'play', cards } : { type: 'pass' }, rng)
  return raw.ok ? { ok: true as const, state: settleDrops(raw.state) } : raw
}
const hand = (state: PresidentState, id: string) => state.players.find((player) => player.id === id)!.hand.map(cardKey)
const droppers = (state: PresidentState) => state.series?.drops.map((drop) => drop.playerId) ?? []
const currentId = (state: PresidentState) => state.players[state.current].id

describe('series: steps', () => {
  it('step 1 (3-4-5)', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '12c'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.series?.ranks).toEqual([3, 4, 5])
    expect(droppers(s)).toEqual(['ava', 'ben', 'cho'])
  })
  it('step 3 (3-6-9) and step 4 (3-7-11)', () => {
    let s = table([['3c', '14c'], ['6c', '13c'], ['9c', '12c'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '6c'), 'cho', '9c')
    expect(s.series?.ranks).toEqual([3, 6, 9])
    let t = table([['3c', '14c'], ['7c', '13c'], ['11c', '12c'], ['10s', '10d']])
    t = go(go(go(t, 'ava', '3c'), 'ben', '7c'), 'cho', '11c')
    expect(t.series?.ranks).toEqual([3, 7, 11])
  })
  it('a big step: 3-9-2 (values 3, 9, 15; step 6)', () => {
    let s = table([['3c', '14c'], ['9c', '13c'], ['2c', '12c'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '9c'), 'cho', '2c')
    expect(s.series?.ranks).toEqual([3, 9, 2])
    expect(viewPresident(s, 'dee').series?.line).toBe('Series 3-9-2: Ava, Ben and Cho each drop a card.')
  })
  it('K-A-2 counts (13-14-15) and reads "K-A-2"', () => {
    let s = table([['13c', '5c'], ['14c', '6c'], ['2c', '7c'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '13c'), 'ben', '14c'), 'cho', '2c')
    expect(s.series?.ranks).toEqual([13, 14, 2])
    expect(viewPresident(s, 'dee').series?.line).toBe('Series K-A-2: Ava, Ben and Cho each drop a card.')
  })
  it('Q-A-2 does not (steps 2 then 1); J-K-2 does (step 2)', () => {
    let s = table([['12c', '5c'], ['14c', '6c'], ['2c', '7c'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '12c'), 'ben', '14c'), 'cho', '2c')
    expect(s.series ?? null).toBeNull()
    let t = table([['11c', '5c'], ['13c', '6c'], ['2c', '7c'], ['10s', '10d']])
    t = go(go(go(t, 'ava', '11c'), 'ben', '13c'), 'cho', '2c')
    expect(t.series?.ranks).toEqual([11, 13, 2])
  })
  it('A then 2 (14-15) only counts with a third play before it at 13', () => {
    let s = table([['10c', '5c'], ['14c', '6c'], ['2c', '7c'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '10c'), 'ben', '14c'), 'cho', '2c')
    expect(s.series ?? null).toBeNull()
  })
  it('a joker never extends a run: K-A-2-joker', () => {
    let s = table([['13c', '5c', '9c'], ['14c', '6c', '9d'], ['2c', '7c', '9h'], ['16h', '10d', '11d']])
    s = go(go(go(s, 'ava', '13c'), 'ben', '14c'), 'cho', '2c')
    expect(s.series?.id).toBe(1)
    s = go(s, 'dee', '16h')
    expect(s.series?.id).toBe(1)
    expect(hand(s, 'dee')).toEqual(['10d', '11d'])
    expect(s.trick).toBeNull()
    expect(s.pile).toEqual([])
    expect(currentId(s)).toBe('dee')
  })
})

describe('series: runs that should not count', () => {
  /** Puts a fake pile on the table and lets `who` play onto it. */
  function rigged(pile: { id: string; rank: number; key: string }[], trickRank: number) {
    const s = table([['3c', '14c'], ['4c', '13c'], ['5c', '12c', '6c'], ['9s', '10s']])
    s.pile = pile.map((play) => ({ playerId: play.id, rank: play.rank, count: 1, cards: [c(play.key)] }))
    const top = s.pile.at(-1)!
    s.trick = { playerId: top.playerId, rank: trickRank, count: 1, cards: top.cards }
    s.acted = pile.map((play) => play.id)
    s.current = 2
    return s
  }
  it('descending ranks do not count (9-7 then 5 on a rigged low trick)', () => {
    const s = go(rigged([{ id: 'ava', rank: 9, key: '9h' }, { id: 'ben', rank: 7, key: '7h' }], 4), 'cho', '5c')
    expect(s.series ?? null).toBeNull()
  })
  it('equal ranks do not count (5-5 then 5)', () => {
    const s = go(rigged([{ id: 'ava', rank: 5, key: '5h' }, { id: 'ben', rank: 5, key: '5d' }], 4), 'cho', '5c')
    expect(s.series ?? null).toBeNull()
  })
  it('equal then climbing (4-4-5) does not count', () => {
    const s = go(rigged([{ id: 'ava', rank: 4, key: '4h' }, { id: 'ben', rank: 4, key: '4d' }], 4), 'cho', '5c')
    expect(s.series ?? null).toBeNull()
  })
  it('3-4-6 is broken; 8 after it makes 4-6-8, and the 3 player does not drop', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['6c', '12c'], ['8s', '10s'], ['9d', '11d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '6c')
    expect(s.series ?? null).toBeNull()
    s = go(s, 'dee', '8s')
    expect(s.series?.ranks).toEqual([4, 6, 8])
    expect(droppers(s)).toEqual(['ben', 'cho', 'dee'])
    expect(hand(s, 'ava')).toEqual(['14c'])
    expect(viewPresident(s, 'ava').series?.mine).toBeNull()
  })
})

describe('series: card counts', () => {
  it('pairs', () => {
    // A series of pairs drops two cards each.
    let s = table([['5c', '5d', '14c', '13c', '12h'], ['6c', '6d', '13d', '12c', '11d'], ['7c', '7d', '12d', '11c', '10h'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '5c', '5d'), 'ben', '6c', '6d'), 'cho', '7c', '7d')
    expect(s.series?.ranks).toEqual([5, 6, 7])
    expect(s.series?.size).toBe(2)
    expect(hand(s, 'ava')).toEqual(['14c'])
    expect(s.series?.drops.map((drop) => drop.cards.length)).toEqual([2, 2, 2])
  })
  it('triples', () => {
    // A series of triples drops three cards each.
    let s = table([['3c', '3d', '3h', '14c', '9h', '8h', '7s'], ['5c', '5d', '5h', '13c', '9d', '8d', '6s'], ['7c', '7d', '7h', '12d', '9c', '8c', '6h'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '3c', '3d', '3h'), 'ben', '5c', '5d', '5h'), 'cho', '7c', '7d', '7h')
    expect(s.series?.ranks).toEqual([3, 5, 7])
    expect(hand(s, 'ava')).toEqual(['14c'])
    expect(hand(s, 'ben')).toEqual(['13c'])
    expect(hand(s, 'cho')).toEqual(['12d'])
  })
  it('quads', () => {
    let s = table([['3c', '3d', '3h', '3s', '14c', '8h'], ['4c', '4d', '4h', '4s', '13c', '8d'], ['5c', '5d', '5h', '5s', '12d', '8c'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '3c', '3d', '3h', '3s'), 'ben', '4c', '4d', '4h', '4s'), 'cho', '5c', '5d', '5h', '5s')
    expect(s.series?.ranks).toEqual([3, 4, 5])
  })
  it('a single then pairs never mix (count must match)', () => {
    // Counts can't change mid-pile except by 2s-over-a-set; rig a pile of single 3, single 4, then a pair of 5s.
    const s = table([['3c'], ['4c'], ['5c', '5d', '9c'], ['10s']])
    s.pile = [
      { playerId: 'ava', rank: 3, count: 1, cards: [c('3h')] },
      { playerId: 'ben', rank: 4, count: 2, cards: [c('4h'), c('4d')] },
    ]
    s.trick = { playerId: 'ben', rank: 4, count: 2, cards: [c('4h'), c('4d')] }
    s.acted = ['ava', 'ben']
    s.current = 2
    expect(go(s, 'cho', '5c', '5d').series ?? null).toBeNull()
  })
})

describe('series: 2s over a set', () => {
  it('a pair-run then a single 2 over it: the 2 never extends, and the pair series stands once', () => {
    let s = table([['12c', '12d', '9c', '11c', '8h', '7h'], ['13c', '13d', '9d', '11d', '8d', '7d'], ['14c', '14d', '9h', '11h', '8c', '7c'], ['2s', '10s', '10d']])
    s = go(go(go(s, 'ava', '12c', '12d'), 'ben', '13c', '13d'), 'cho', '14c', '14d')
    expect(s.series?.ranks).toEqual([12, 13, 14])
    s = go(s, 'dee', '2s')
    expect(s.series?.id).toBe(1)
    expect(hand(s, 'dee')).toEqual(['10s', '10d'])
  })
  it('K-A pairs then one 2 (13-14-15 by value, but counts 2-2-1) is not a series', () => {
    let s = table([['13c', '13d', '9c'], ['14c', '14d', '9d'], ['2c', '9h'], ['10s', '10d']])
    s = go(go(go(s, 'ava', '13c', '13d'), 'ben', '14c', '14d'), 'cho', '2c')
    expect(s.series ?? null).toBeNull()
  })
  it('after a 2-over-set only a joker can follow, so 2s-over-sets can never chain into a run', () => {
    let s = table([['13c', '13d', '9c'], ['2c', '9h'], ['2d', '2h', '9d'], ['10s', '10d']])
    s = go(go(s, 'ava', '13c', '13d'), 'ben', '2c')
    expect(attempt(s, 'cho', '2d').ok).toBe(false)
    expect(attempt(s, 'cho', '2d', '2h').ok).toBe(false)
  })
})

describe('series: jokers and pile clears', () => {
  it('a joker mid-run clears the pile; the next pile starts a fresh run', () => {
    let s = table([['3c', '14c', '14d'], ['4c', '13c', '13d'], ['16h', '5c', '6c', '7c'], ['8s', '10s', '10d']])
    s = go(go(s, 'ava', '3c'), 'ben', '4c')
    s = go(s, 'cho', '16h')
    expect(s.pile).toEqual([])
    expect(s.series ?? null).toBeNull()
    expect(currentId(s)).toBe('cho')
    s = go(s, 'cho', '5c')
    expect(s.pile?.map((play) => play.rank)).toEqual([5])
    expect(s.series ?? null).toBeNull()
  })
  it('the last series is kept across a pile clear (view still carries it, same id)', () => {
    let s = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c', '12c', '11h'], ['16h', '10s', '10d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    s = go(s, 'dee', '16h')
    expect(s.trick).toBeNull()
    expect(s.series?.id).toBe(1)
    expect(viewPresident(s, 'ava').series?.id).toBe(1)
    expect(viewPresident(s, 'ava').seats.every((seat) => seat.played === null)).toBe(true)
  })
  it('passes do not break a run: 3, pass, 4, 5 is a series for the three who played', () => {
    let s = table([['3c', '14c'], ['9c', '13c'], ['4c', '12c'], ['5s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben'), 'cho', '4c')
    s = go(s, 'dee', '5s')
    expect(s.series?.ranks).toEqual([3, 4, 5])
    expect(droppers(s)).toEqual(['ava', 'cho', 'dee'])
    expect(hand(s, 'ben')).toEqual(['9c', '13c'])
  })
  it('a run never carries across a normal pile clear', () => {
    // 3 players: 3, 4, pass -> clears; Ben leads 5: no series.
    let s = table([['3c', '6c', '14c'], ['4c', '5c', '13c'], ['9c', '12c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho')
    expect(s.trick).toBeNull()
    expect(currentId(s)).toBe('ben')
    s = go(s, 'ben', '5c')
    expect(s.series ?? null).toBeNull()
  })
})

describe('series: the same player twice', () => {
  it('cannot happen in real play: each player gets one turn per pile', () => {
    let s = table([['3c', '5c', '14c'], ['4c', '13c'], ['9c', '12c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho')
    // Ava does not get a second turn on the 3-4 pile: it cleared and Ben leads.
    expect(s.trick).toBeNull()
    expect(attempt(s, 'ava', '5c').ok).toBe(false)
  })
  it('on a rigged pile (A, B, A) the repeated player drops only once', () => {
    const s = table([['5c', '9c', '14c'], ['13c', '12c'], ['11c', '10c']])
    s.pile = [
      { playerId: 'ava', rank: 3, count: 1, cards: [c('3h')] },
      { playerId: 'ben', rank: 4, count: 1, cards: [c('4h')] },
    ]
    s.trick = { playerId: 'ben', rank: 4, count: 1, cards: [c('4h')] }
    s.acted = []
    s.current = 0
    const next = go(s, 'ava', '5c')
    expect(droppers(next)).toEqual(['ava', 'ben'])
    expect(hand(next, 'ava')).toEqual(['14c'])
  })
})

describe('series: extensions', () => {
  it('6 players 3-4-5-6-7-8: three drop at 5, then one each at 6, 7 and 8', () => {
    let s = table([['3c', '9c', '14c'], ['4c', '9d', '14d'], ['5c', '9h', '14h'], ['6c', '9s', '13c'], ['7c', '10c', '13d'], ['8c', '10d', '13h']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect([s.series?.id, droppers(s)]).toEqual([1, ['ava', 'ben', 'cho']])
    s = go(s, 'dee', '6c')
    expect([s.series?.id, s.series?.ranks, droppers(s)]).toEqual([2, [3, 4, 5, 6], ['dee']])
    s = go(s, 'eli', '7c')
    expect([s.series?.id, droppers(s)]).toEqual([3, ['eli']])
    s = go(s, 'fay', '8c')
    expect([s.series?.id, s.series?.ranks, droppers(s)]).toEqual([4, [3, 4, 5, 6, 7, 8], ['fay']])
    expect(viewPresident(s, 'ava').series?.line).toBe('Series 3-4-5-6-7-8: Fay drops a card.')
    expect(viewPresident(s, 'fay').series?.line).toBe('Series 3-4-5-6-7-8: You drop a card.')
    expect(s.players.map((player) => player.hand.length)).toEqual([1, 1, 1, 1, 1, 1])
  })
  it('overlapping runs: 3-4-5 then 7-9 makes 5-7-9, so the 5 player drops twice on one pile', () => {
    let s = table([['3c', '6c', '14c'], ['4c', '6d', '14d'], ['5c', '6h', '8c', '14h'], ['7c', '10c', '13c'], ['9c', '10d', '13d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(hand(s, 'cho')).toEqual(['8c', '14h'])
    s = go(go(s, 'dee', '7c'), 'eli', '9c')
    expect(s.series?.ranks).toEqual([5, 7, 9])
    expect(droppers(s)).toEqual(['cho', 'dee', 'eli'])
    expect(hand(s, 'cho')).toEqual(['14h'])
  })
})

describe('series: going out', () => {
  it('the player who forms the series goes out on the play: they are first out and do not drop', () => {
    let s = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(droppers(s)).toEqual(['ava', 'ben'])
    expect(s.finished).toEqual(['cho'])
    expect(viewPresident(s, 'cho').series?.line).toBe('Series 3-4-5: Ava and Ben each drop a card.')
    expect(viewPresident(s, 'cho').series?.mine).toBeNull()
    expect(currentId(s)).toBe('dee')
  })
  it('the forming player out on the play, then droppers out: order is player, then run order', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.finished).toEqual(['cho', 'ava', 'ben', 'dee'])
    expect(s.phase).toBe('between')
    expect(s.players.map((player) => [player.id, player.title])).toEqual([
      ['ava', 'Vice President'],
      ['ben', 'Vice Asshole'],
      ['cho', 'President'],
      ['dee', 'Asshole'],
    ])
  })
  it('two droppers out leaves the forming player and Dee; Dee is next (not acted on this pile)', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '6c', '12c'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.finished).toEqual(['ava', 'ben'])
    expect(s.phase).toBe('play')
    expect(currentId(s)).toBe('dee')
    s = go(s, 'dee')
    expect(s.trick).toBeNull()
    expect(currentId(s)).toBe('cho')
  })
  it('a drop takes out the player who played last: the next holder after them leads', () => {
    let s = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c', '6c'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(hand(s, 'cho')).toEqual([])
    expect(s.finished).toEqual(['cho'])
    expect(currentId(s)).toBe('dee')
    s = go(s, 'dee')
    expect(s.trick).toBeNull()
    expect(currentId(s)).toBe('dee')
  })
  it('3 players: the last player out on a drop, pile clears, the next holder leads', () => {
    let s = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c', '6c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.trick).toBeNull()
    expect(currentId(s)).toBe('ava')
  })
  it('the series ends the round when only one holder is left', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '6c', '12c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.phase).toBe('between')
    expect(s.finished).toEqual(['ava', 'ben', 'cho'])
    expect(s.players.map((player) => player.title)).toEqual(['President', 'Vice President', 'Asshole'])
    expect(s.banner).toBe('Round over. Ava: President · Ben: Vice President · Cho: Asshole')
    expect(viewPresident(s, 'cho').places.map((place) => place.name)).toEqual(['Ava', 'Ben', 'Cho'])
  })
  it('a series never empties every hand: the last holder keeps their last card', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '12c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.phase).toBe('between')
    expect(s.players.map((player) => player.hand.length)).toEqual([0, 0, 1])
    expect(s.series?.drops.map((drop) => drop.name)).toEqual(['Ava', 'Ben'])
    expect(s.finished).toEqual(['ava', 'ben', 'cho'])
    expect(s.players.map((player) => player.title)).toEqual(['President', 'Vice President', 'Asshole'])
    // The next round still deals.
    const next = applyPresident(s, 'ava', { type: 'continue' }, mulberry32(3))
    expect(next.ok).toBe(true)
  })
})

describe('series: id and the view', () => {
  it('id goes up on a second pile in the same round', () => {
    let s = table([['3c', '4d', '7c', '14c'], ['4c', '5d', '8c', '14d'], ['5c', '6d', '13c', '13d'], ['16h', '6h', '12c', '12d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect([s.series?.id, s.series?.drops.map((drop) => cardKey(drop.cards[0]))]).toEqual([1, ['4d', '5d', '6d']])
    s = go(s, 'dee', '16h')
    expect(currentId(s)).toBe('dee')
    s = go(go(go(s, 'dee', '6h'), 'ava', '7c'), 'ben', '8c')
    expect([s.series?.id, s.series?.ranks, droppers(s)]).toEqual([2, [6, 7, 8], ['dee', 'ava', 'ben']])
  })
  it('continue (deal) clears the series and the next round restarts the id at 1', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '6c', '12c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(s.series?.id).toBe(1)
    const next = applyPresident(s, 'ava', { type: 'continue' }, mulberry32(3))
    if (!next.ok) throw new Error(next.error)
    expect(next.state.series).toBeNull()
    expect(next.state.pile).toEqual([])
    expect(viewPresident(next.state, 'ava').series).toBeNull()
    // There is no counter outside `series`, so the next series of round 2 will be id 1 again.
    expect((next.state.series?.id ?? 0) + 1).toBe(1)
  })
  // The client's SeriesCall keeps the last id it showed in a ref and skips a series with the same id
  // (src/client/boards.tsx:415-425). It is never reset when series goes null on a deal or a restart.
  it('the first series of round 2 gets a new id, so the table calls it out', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '6c', '12c']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    const lastShown = s.series!.id
    const next = applyPresident(s, 'ava', { type: 'continue' }, mulberry32(3))
    if (!next.ok) throw new Error(next.error)
    let r2 = next.state
    while (r2.phase === 'give') {
      const gift = r2.giveQueue[0]
      const giver = r2.players.find((player) => player.id === gift.fromId)!
      const step = applyPresident(r2, giver.id, { type: 'play', cards: giver.hand.slice(0, gift.count).map(cardKey) }, rng)
      if (!step.ok) throw new Error(step.error)
      r2 = step.state
    }
    // Rig round 2's opening pile into a 6-7-8 series.
    r2.players[0].hand = [c('6c'), c('9c'), c('14c')]
    r2.players[1].hand = [c('7c'), c('9d'), c('14d')]
    r2.players[2].hand = [c('8c'), c('9h'), c('14h')]
    r2.current = 0
    r2 = go(go(go(r2, 'ava', '6c'), 'ben', '7c'), 'cho', '8c')
    expect(r2.series).not.toBeNull()
    expect(r2.series!.id).not.toBe(lastShown)
  })

  it('line grammar: 1, 2 and 3 droppers, and "you" anywhere', () => {
    let s = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c', '12c', '11h'], ['9s', '10s']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    const line = (id: string) => viewPresident(s, id).series?.line
    expect(line('dee')).toBe('Series 3-4-5: Ava, Ben and Cho each drop a card.')
    expect(line('ava')).toBe('Series 3-4-5: You, Ben and Cho each drop a card.')
    expect(line('ben')).toBe('Series 3-4-5: Ava, you and Cho each drop a card.')
    expect(line('cho')).toBe('Series 3-4-5: Ava, Ben and you each drop a card.')
    expect(line('ghost')).toBe('Series 3-4-5: Ava, Ben and Cho each drop a card.')
    expect(s.log).toContain('A series: 3-4-5. Ava, Ben and Cho each drop a card.')

    let two = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c'], ['9s', '10s']])
    two = go(go(go(two, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    expect(viewPresident(two, 'dee').series?.line).toBe('Series 3-4-5: Ava and Ben each drop a card.')
    expect(viewPresident(two, 'ben').series?.line).toBe('Series 3-4-5: Ava and you each drop a card.')
    expect(viewPresident(two, 'ava').series?.line).toBe('Series 3-4-5: You and Ben each drop a card.')

    let one = table([['3c', '14c', '11c'], ['4c', '13c', '11d'], ['5c', '12c', '11h'], ['6s', '10s', '9s']])
    one = go(go(go(go(one, 'ava', '3c'), 'ben', '4c'), 'cho', '5c'), 'dee', '6s')
    expect(viewPresident(one, 'ava').series?.line).toBe('Series 3-4-5-6: Dee drops a card.')
    expect(viewPresident(one, 'dee').series?.line).toBe('Series 3-4-5-6: You drop a card.')
    expect(one.log).toContain('A series: 3-4-5-6. Dee drops a card.')
  })
})

describe('series: privacy', () => {
  it('mine is only set for the dropper, and no other view carries a dropped card', () => {
    let s = table([['3c', '8h', '14c'], ['4c', '8d', '13c'], ['5c', '9h', '12c'], ['9s', '10s'], ['11s', '11d']])
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    const dropped = s.series!.drops.flatMap((drop) => drop.cards.map(cardKey))
    expect(dropped).toEqual(['8h', '8d', '9h'])
    for (const player of s.players) {
      const view = viewPresident(s, player.id)
      const own = s.series!.drops.find((drop) => drop.playerId === player.id)
      expect(view.series?.mine ? view.series.mine.map(cardKey).join() : null).toBe(own ? own.cards.map(cardKey).join() : null)
      const { yourHand: _hand, ...rest } = view
      const text = JSON.stringify(rest)
      for (const drop of s.series!.drops) {
        if (drop.playerId === player.id) continue
        for (const card of drop.cards) expect(text.includes(JSON.stringify(card)), `${player.id} sees ${cardKey(card)}`).toBe(false)
      }
    }
    expect(s.log.join(' ')).not.toMatch(/8♥|8♦|9♥/)
  })
})

describe('3 of clubs: holder leads anything, round 1 only', () => {
  const fresh = (seed: number, n = 4) => createPresident(NAMES.slice(0, n).map((name) => ({ id: name.toLowerCase(), name })), mulberry32(seed))
  const holderOf = (s: PresidentState) => s.players.find((player) => player.hand.some((card) => cardKey(card) === '3c'))!

  it('the holder starts, and the banner, view banner and needClub say so', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = fresh(seed)
      const holder = holderOf(s)
      expect(s.players[s.current].id).toBe(holder.id)
      expect(s.needClubThree).toBe(true)
      expect(s.banner).toBe(`${holder.name} has the 3 of clubs and starts.`)
      expect(viewPresident(s, holder.id).banner).toBe('You have the 3 of clubs. You start.')
      for (const player of s.players) expect(viewPresident(s, player.id).needClub).toBe(true)
      const other = s.players.find((player) => player.id !== holder.id)!
      expect(viewPresident(s, other.id).banner).toBe(s.banner)
      expect(attempt(s, other.id, cardKey(other.hand[0])).ok).toBe(false)
    }
  })
  it('the holder may lead any single, any set, or a joker', () => {
    let tried = { single: 0, set: 0, joker: 0 }
    for (let seed = 1; seed <= 60; seed++) {
      const s = fresh(seed)
      const holder = holderOf(s)
      const single = holder.hand.find((card) => card.rank !== 3 && card.rank !== 16)!
      const r1 = attempt(s, holder.id, cardKey(single))
      expect(r1.ok).toBe(true)
      if (r1.ok) {
        expect(r1.state.needClubThree).toBe(false)
        expect(viewPresident(r1.state, holder.id).needClub).toBe(false)
        tried.single += 1
      }
      const byRank = new Map<number, string[]>()
      for (const card of holder.hand) if (card.rank !== 3 && card.rank !== 16) byRank.set(card.rank, [...(byRank.get(card.rank) ?? []), cardKey(card)])
      const set = [...byRank.values()].find((keys) => keys.length >= 2)
      if (set) {
        expect(attempt(s, holder.id, ...set).ok).toBe(true)
        tried.set += 1
      }
      const joker = holder.hand.find((card) => card.rank === 16)
      if (joker) {
        const r = attempt(s, holder.id, cardKey(joker))
        expect(r.ok).toBe(true)
        if (r.ok) {
          expect(r.state.trick).toBeNull()
          expect(r.state.players[r.state.current].id).toBe(holder.id)
          expect(viewPresident(r.state, holder.id).needClub).toBe(false)
          expect(viewPresident(r.state, holder.id).banner).toBe('Your lead.')
        }
        tried.joker += 1
      }
    }
    expect(tried.single).toBe(60)
    expect(tried.set).toBeGreaterThan(0)
    expect(tried.joker).toBeGreaterThan(0)
  })
  it('round 2 has no 3-of-clubs banner and needClub stays false', () => {
    let s = table([['3c', '14c'], ['4c', '13c'], ['5c', '6c', '12c']])
    s.round = 1
    s = go(go(go(s, 'ava', '3c'), 'ben', '4c'), 'cho', '5c')
    const next = applyPresident(s, 'ava', { type: 'continue' }, mulberry32(3))
    if (!next.ok) throw new Error(next.error)
    let r2 = next.state
    expect(r2.round).toBe(2)
    expect(r2.needClubThree).toBe(false)
    // Through the swap.
    for (let i = 0; i < 4 && r2.phase === 'give'; i++) {
      const gift = r2.giveQueue[0]
      const giver = r2.players.find((player) => player.id === gift.fromId)!
      const step = applyPresident(r2, giver.id, { type: 'play', cards: giver.hand.slice(0, gift.count).map(cardKey) }, rng)
      if (!step.ok) throw new Error(step.error)
      r2 = step.state
    }
    expect(r2.phase).toBe('play')
    expect(r2.players[r2.current].id).toBe('ava')
    for (const player of r2.players) expect(viewPresident(r2, player.id).needClub).toBe(false)
    expect(viewPresident(r2, 'ava').banner).toBe('Your lead.')
    expect(r2.banner).not.toMatch(/3 of clubs/)
  })
})

describe('restart and continue reset pile and series', () => {
  it('restart deals a fresh table with an empty pile and no series', () => {
    const made = createRoom('president', 'Ava', 3)
    if ('error' in made) throw new Error(made.error)
    const room = made.room
    const friend = joinRoom(room.code, 'Ben')
    if ('error' in friend) throw new Error(friend.error)
    expect(addBot(room)).toBeNull()
    expect(applyMessage(room, made.seat.id, { type: 'start' })).toBeNull()
    const state = room.state as PresidentState
    state.series = { id: 7, ranks: [3, 4, 5], size: 1, drops: [] }
    state.pile = [{ playerId: made.seat.id, rank: 3, count: 1, cards: [c('3c')] }]
    expect(applyMessage(room, made.seat.id, { type: 'restart' })).toBeNull()
    const fresh = room.state as PresidentState
    expect(fresh.series ?? null).toBeNull()
    expect(fresh.pile).toEqual([])
    expect(fresh.round).toBe(1)
    expect(fresh.needClubThree).toBe(true)
  })
})
