import { describe, expect, it } from 'vitest'
import type { GameAction } from '../actions'
import { isRed, mulberry32, SUITS, type Card, type Rng, type Suit } from '../cards'
import { chooseAction } from '../../server/bots'
import { applySolitaire, createSolitaire, viewSolitaire, type SolitaireState } from './solitaire'

// Stress simulation for Klondike. Default run stays light; set SIM_GAMES for a heavier soak.
// Each engine step structuredClones the state (~100µs here), so the default is sized to the time budget.
const GAMES = Number(process.env.SIM_GAMES) || 400

type Shift = Extract<GameAction, { type: 'shift' }>
type From = Shift['from']
type To = Shift['to']
type Pile = SolitaireState['tableau'][number]

const ME = 'ava'
const seats = [{ id: ME, name: 'Ava' }]
const key = (card: Card) => `${card.rank}${card.suit}`
const low = (rank: number) => (rank === 14 ? 1 : rank)
const pick = <T>(list: T[], rng: Rng): T => list[Math.floor(rng() * list.length)]

// Plain assertions: `expect` is far too slow for the checks made on every simulated move.
function assert(condition: unknown, message: string | (() => string)): asserts condition {
  if (!condition) throw new Error(typeof message === 'string' ? message : message())
}

// ---------- independent model of the written rules ----------

const fitsDown = (card: Card, onto: Card) => isRed(card) !== isRed(onto) && low(card.rank) + 1 === low(onto.rank)

function fitsUp(card: Card, pile: Card[]) {
  if (pile.length === 0) return low(card.rank) === 1
  const top = pile[pile.length - 1]
  return card.suit === top.suit && low(card.rank) === low(top.rank) + 1
}

function movable(state: SolitaireState, from: From): Card[] | null {
  if (from.pile === 'waste') return state.waste.length ? [state.waste[state.waste.length - 1]] : null
  const pile = state.tableau[from.column]
  if (!pile || from.index < 0 || from.index >= pile.length || !pile[from.index].up) return null
  for (let i = from.index; i < pile.length - 1; i++) {
    if (!pile[i + 1].up || !fitsDown(pile[i + 1].card, pile[i].card)) return null
  }
  return pile.slice(from.index).map((item) => item.card)
}

function legalShift(state: SolitaireState, from: From, to: To): boolean {
  if (state.phase !== 'play') return false
  const cards = movable(state, from)
  if (!cards) return false
  if (to.pile === 'foundation') return cards.length === 1 && cards[0].suit === to.suit && fitsUp(cards[0], state.foundations[to.suit])
  if (from.pile === 'tableau' && from.column === to.column) return false
  const pile = state.tableau[to.column]
  if (!pile) return false
  const top = pile[pile.length - 1]
  if (!top) return low(cards[0].rank) === 13
  return top.up && fitsDown(cards[0], top.card)
}

function canDraw(state: SolitaireState) {
  return state.phase === 'play' && (state.stock.length > 0 || state.waste.length > 0)
}

/** Every from/to pair, legal or not, including a few just off the table. */
function everyShift(state: SolitaireState): Shift[] {
  const froms: From[] = [{ pile: 'waste' }]
  state.tableau.forEach((pile, column) => {
    for (let index = -1; index <= pile.length; index++) froms.push({ pile: 'tableau', column, index })
  })
  froms.push({ pile: 'tableau', column: 7, index: 0 }, { pile: 'tableau', column: -1, index: 0 })
  const tos: To[] = [
    ...SUITS.map((suit) => ({ pile: 'foundation' as const, suit })),
    ...[-1, 0, 1, 2, 3, 4, 5, 6, 7].map((column) => ({ pile: 'tableau' as const, column })),
  ]
  return froms.flatMap((from) => tos.map((to) => ({ type: 'shift' as const, from, to })))
}

function legalShifts(state: SolitaireState): Shift[] {
  if (state.phase !== 'play') return []
  const out: Shift[] = []
  const froms: From[] = [{ pile: 'waste' }]
  state.tableau.forEach((pile, column) =>
    pile.forEach((item, index) => {
      if (item.up) froms.push({ pile: 'tableau', column, index })
    }),
  )
  for (const from of froms) {
    const cards = movable(state, from)
    if (!cards) continue
    if (cards.length === 1) {
      const to: To = { pile: 'foundation', suit: cards[0].suit }
      if (legalShift(state, from, to)) out.push({ type: 'shift', from, to })
    }
    for (let column = 0; column < 7; column++) {
      const to: To = { pile: 'tableau', column }
      if (legalShift(state, from, to)) out.push({ type: 'shift', from, to })
    }
  }
  return out
}

/** Apply a legal shift by the written rules, for comparison with the engine. */
function modelShift(before: SolitaireState, action: Shift): SolitaireState {
  const state: SolitaireState = {
    ...before,
    stock: [...before.stock],
    waste: [...before.waste],
    foundations: { clubs: [...before.foundations.clubs], diamonds: [...before.foundations.diamonds], hearts: [...before.foundations.hearts], spades: [...before.foundations.spades] },
    tableau: before.tableau.map((pile) => pile.map((item) => ({ ...item }))),
  }
  let cards: Card[]
  if (action.from.pile === 'waste') cards = [state.waste.pop() as Card]
  else {
    const pile = state.tableau[action.from.column]
    cards = pile.splice(action.from.index).map((item) => item.card)
    const top = pile[pile.length - 1]
    if (top) top.up = true
  }
  if (action.to.pile === 'foundation') state.foundations[action.to.suit].push(cards[0])
  else state.tableau[action.to.column].push(...cards.map((card) => ({ card, up: true })))
  return state
}

// A compact fingerprint of where every card is and which way up.
function layout(state: SolitaireState) {
  let out = state.stock.map(key).join() + '|' + state.waste.map(key).join()
  for (const suit of SUITS) out += '|' + state.foundations[suit].map(key).join()
  for (const pile of state.tableau) out += '|' + pile.map((item) => (item.up ? '+' : '-') + key(item.card)).join()
  return out
}

// ---------- invariants ----------

function checkState(state: SolitaireState) {
  const where = () => layout(state)
  const seen = new Set<string>()
  const add = (card: Card) => {
    assert(card && SUITS.includes(card.suit) && card.rank >= 2 && card.rank <= 14, () => `bad card ${JSON.stringify(card)}`)
    const id = key(card)
    assert(!seen.has(id), () => `duplicate ${id} ${where()}`)
    seen.add(id)
  }
  state.stock.forEach(add)
  state.waste.forEach(add)
  for (const suit of SUITS) {
    const pile = state.foundations[suit]
    pile.forEach((card, index) => {
      add(card)
      assert(card.suit === suit && low(card.rank) === index + 1, () => `foundation ${suit} out of order ${where()}`)
    })
  }
  assert(state.tableau.length === 7, 'seven columns')
  for (const pile of state.tableau) {
    let faceUp = false
    pile.forEach((item, index) => {
      add(item.card)
      if (item.up) faceUp = true
      else assert(!faceUp, () => `face-down card above a face-up one ${where()}`)
      if (index > 0 && pile[index - 1].up) {
        assert(item.up && fitsDown(item.card, pile[index - 1].card), () => `face-up run breaks ${where()}`)
      }
    })
    if (pile.length) assert(pile[pile.length - 1].up, () => `top card left face down ${where()}`)
  }
  assert(seen.size === 52, () => `${seen.size} cards on the table ${where()}`)
  const complete = SUITS.every((suit) => state.foundations[suit].length === 13)
  assert(complete === (state.phase === 'over'), () => `win flag ${state.phase} vs complete=${complete}`)
}

/** Walk any value and collect every {suit, rank} object in it. */
function cardsIn(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((item) => cardsIn(item, out))
  else if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.suit === 'string' && typeof record.rank === 'number') out.push(key(record as unknown as Card))
    Object.values(record).forEach((item) => cardsIn(item, out))
  }
  return out
}

function checkView(state: SolitaireState) {
  const view = viewSolitaire(state, ME)
  const hidden = new Set<string>([
    ...state.stock.map(key),
    ...state.waste.slice(0, -1).map(key),
    ...state.tableau.flatMap((pile) => pile.filter((item) => !item.up).map((item) => key(item.card))),
  ])
  for (const shown of cardsIn(view)) assert(!hidden.has(shown), () => `view leaks hidden card ${shown}`)
  assert(view.stock === state.stock.length, 'stock count')
  view.tableau.forEach((pile, column) =>
    pile.forEach((item, index) => {
      const real = state.tableau[column][index]
      assert(item.up === real.up, 'face matches')
      assert(real.up ? item.card !== null && key(item.card) === key(real.card) : item.card === null, 'face-down card is blank')
    }),
  )
  // Someone else sees no card identities at all apart from the public foundation tops.
  const stranger = viewSolitaire(state, 'ghost')
  assert(stranger.waste === null && stranger.tableau.flat().every((item) => item.card === null), 'stranger sees no cards')
}

function apply(state: SolitaireState, action: unknown, rng: Rng, id = ME) {
  try {
    return applySolitaire(state, id, action as GameAction, rng)
  } catch (error) {
    throw new Error(`threw on ${JSON.stringify(action)}: ${String(error)}`)
  }
}

function expectRejected(state: SolitaireState, action: unknown, rng: Rng, id = ME) {
  const snapshot = layout(state) + state.phase
  const result = apply(state, action, rng, id)
  assert(!result.ok, () => `${id} ${JSON.stringify(action)} should be refused in ${snapshot}`)
  assert(layout(state) + state.phase === snapshot, () => `refused action mutated the input ${JSON.stringify(action)}`)
}

function checkDraw(before: SolitaireState, after: SolitaireState) {
  if (before.stock.length) {
    assert(after.stock.length === before.stock.length - 1, 'draw takes one card')
    assert(key(after.waste[after.waste.length - 1]) === key(before.stock[before.stock.length - 1]), 'draw turns the stock top')
  } else {
    // Turning the waste back over: the first card turned is the first card drawn again.
    assert(after.waste.length === 0, 'waste emptied by recycle')
    assert(after.stock.map(key).join() === [...before.waste].reverse().map(key).join(), 'recycle keeps order')
  }
  const rest = (state: SolitaireState) => layout(state).split('|').slice(2).join('|')
  assert(rest(after) === rest(before), 'draw leaves the table and the piles alone')
}

// ---------- adversary ----------

function malformed(rng: Rng): unknown[] {
  const shift = (from: unknown, to: unknown) => ({ type: 'shift', from, to })
  const column = Math.floor(rng() * 7)
  return [
    null,
    undefined,
    'shift',
    {},
    { type: 'bogus' },
    { type: 'place', board: 0, cell: 0 },
    { type: 'pass' },
    { type: 'draw', from: 'discard' },
    { type: 'draw' },
    { type: 'shift' },
    shift(undefined, { pile: 'foundation', suit: 'spades' }),
    shift({ pile: 'waste' }, undefined),
    shift(null, null),
    shift({ pile: 'waste' }, { pile: 'foundation', suit: 'stars' }),
    shift({ pile: 'waste' }, { pile: 'foundation' }),
    shift({ pile: 'waste' }, { pile: 'nowhere', column }),
    shift({ pile: 'stock' }, { pile: 'tableau', column }),
    shift({ pile: 'foundation', suit: 'hearts' }, { pile: 'tableau', column }),
    shift({ pile: 'tableau', column: String(column), index: '0' }, { pile: 'tableau', column: (column + 1) % 7 }),
    shift({ pile: 'tableau', column, index: '0' }, { pile: 'tableau', column: (column + 1) % 7 }),
    shift({ pile: 'tableau', column, index: 0.5 }, { pile: 'tableau', column: (column + 1) % 7 }),
    shift({ pile: 'tableau', column: 1.5, index: 0 }, { pile: 'tableau', column: 0 }),
    shift({ pile: 'tableau', column, index: NaN }, { pile: 'foundation', suit: 'clubs' }),
    shift({ pile: 'tableau', column, index: null }, { pile: 'foundation', suit: 'clubs' }),
    shift({ pile: 'tableau', column }, { pile: 'tableau', column: 0 }),
    shift({ pile: 'waste' }, { pile: 'tableau', column: '0' }),
    shift({ pile: 'waste' }, { pile: 'tableau', column: 0.5 }),
    shift({ pile: 'waste' }, { pile: 'tableau', column: 99 }),
    shift({ pile: 'tableau', column: 99, index: 0 }, { pile: 'tableau', column: 0 }),
  ]
}

/** Known-illegal shifts drawn from the full from/to space. */
function illegalShifts(state: SolitaireState, rng: Rng, count: number): Shift[] {
  const all = everyShift(state).filter((action) => !legalShift(state, action.from, action.to))
  return Array.from({ length: Math.min(count, all.length) }, () => pick(all, rng))
}

// ---------- players ----------

type Player = 'random' | 'greedy'

interface Stats {
  deals: number
  moves: number
  draws: number
  recycles: number
  rejected: number
  wins: number
  stuck: number
  capped: number
  bruteForce: number
  deadEnds: number
}

function revealsOrClears(state: SolitaireState, action: Shift) {
  if (action.from.pile !== 'tableau') return false
  const pile = state.tableau[action.from.column]
  const below = pile[action.from.index - 1]
  if (action.to.pile === 'tableau' && state.tableau[action.to.column].length === 0 && !below) return false
  return !below || !below.up
}

function greedyChoice(state: SolitaireState, moves: Shift[]): Shift | 'draw' | null {
  const foundation = moves.find((move) => move.to.pile === 'foundation')
  if (foundation) return foundation
  const reveal = moves.find((move) => revealsOrClears(state, move))
  if (reveal) return reveal
  const fromWaste = moves.find((move) => move.from.pile === 'waste')
  if (fromWaste) return fromWaste
  return canDraw(state) ? 'draw' : null
}

function playDeal(seed: number, player: Player, stats: Stats, options: { adversary: boolean; brute: boolean }) {
  const rng = mulberry32(seed)
  let state = createSolitaire(seats, rng)
  checkState(state)
  checkView(state)
  const cap = player === 'random' ? 150 : 3000
  // Greedy gives up after a full pass through the stock with no progress.
  let idleDraws = 0
  for (let step = 0; step < cap; step++) {
    if (state.phase === 'over') break
    const moves = legalShifts(state)
    if (options.adversary && rng() < 0.15) {
      for (const bad of [...malformed(rng), ...illegalShifts(state, rng, 12)]) {
        expectRejected(state, bad, rng)
        stats.rejected++
      }
      expectRejected(state, { type: 'shift', from: { pile: 'waste' }, to: { pile: 'tableau', column: 0 } }, rng, 'ghost')
      expectRejected(state, { type: 'draw', from: 'stock' }, rng, 'ghost')
      if (!canDraw(state)) expectRejected(state, { type: 'draw', from: 'stock' }, rng)
    }
    if (options.brute && rng() < 0.02) {
      // Every from/to pair: the engine accepts exactly what the written rules allow.
      for (const action of everyShift(state)) {
        const result = apply(state, action, rng)
        assert(result.ok === legalShift(state, action.from, action.to), () => `engine ${result.ok ? 'accepted' : 'refused'} ${JSON.stringify(action)} in ${layout(state)}`)
        stats.bruteForce++
      }
    }
    let choice: Shift | 'draw' | null
    if (player === 'greedy') choice = greedyChoice(state, moves)
    else {
      const options = [...moves, ...(canDraw(state) ? (['draw'] as const) : [])]
      choice = options.length ? pick(options, rng) : null
    }
    if (choice === null) {
      if (moves.length === 0 && !canDraw(state)) {
        // A true dead end: the engine must refuse cleanly rather than hang, and a fresh deal is the way out.
        expectRejected(state, { type: 'draw', from: 'stock' }, rng)
        for (const action of everyShift(state)) expectRejected(state, action, rng)
        stats.deadEnds++
        const redeal = apply(state, { type: 'continue' }, rng)
        assert(redeal.ok && redeal.state.phase === 'play', 'continue deals again')
        checkState(redeal.state)
      }
      stats.stuck++
      return
    }
    if (choice === 'draw') {
      const result = apply(state, { type: 'draw', from: 'stock' }, rng)
      assert(result.ok, () => `draw refused: ${!result.ok ? result.error : ''}`)
      checkDraw(state, result.state)
      if (state.stock.length === 0) stats.recycles++
      stats.draws++
      idleDraws++
      state = result.state
      if (player === 'greedy' && idleDraws > state.stock.length + state.waste.length + 1) {
        stats.stuck++
        return
      }
    } else {
      const result = apply(state, choice, rng)
      assert(result.ok, () => `legal move refused ${JSON.stringify(choice)}: ${!result.ok ? result.error : ''} in ${layout(state)}`)
      const expected = modelShift(state, choice)
      assert(layout(result.state) === layout(expected), () => `move result differs from the rules ${JSON.stringify(choice)}`)
      state = result.state
      stats.moves++
      idleDraws = 0
    }
    checkState(state)
    // The leak check walks the whole view; a sample of steps (and every win) is plenty.
    if (rng() < 0.3 || state.phase === 'over') checkView(state)
  }
  if (state.phase === 'over') {
    stats.wins++
    // Nothing moves once the deck is up, but a fresh deal is still allowed.
    expectRejected(state, { type: 'draw', from: 'stock' }, rng)
    expectRejected(state, { type: 'shift', from: { pile: 'waste' }, to: { pile: 'foundation', suit: 'spades' } }, rng)
    const again = apply(state, { type: 'continue' }, rng)
    assert(again.ok && again.state.phase === 'play', 'continue after a win deals again')
  } else stats.capped++
}

function freshStats(): Stats {
  return { deals: 0, moves: 0, draws: 0, recycles: 0, rejected: 0, wins: 0, stuck: 0, capped: 0, bruteForce: 0, deadEnds: 0 }
}

/** A layout one sweep from done: four alternating king-to-two runs, aces in the stock. */
function nearlySolved(): SolitaireState {
  const state = createSolitaire(seats, mulberry32(1))
  const run = (even: Suit, odd: Suit): Pile =>
    [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2].map((rank, index) => ({ card: { rank, suit: index % 2 ? odd : even }, up: index > 0 }))
  state.tableau = [run('spades', 'hearts'), run('hearts', 'spades'), run('clubs', 'diamonds'), run('diamonds', 'clubs'), [], [], []]
  // The bottom king is face down until the run above it leaves.
  state.stock = SUITS.map((suit) => ({ rank: 14, suit }))
  state.waste = []
  state.foundations = { clubs: [], diamonds: [], hearts: [], spades: [] }
  return state
}

describe('solitaire simulation', () => {
  it('plays random and greedy deals with every invariant intact', () => {
    const stats = freshStats()
    for (let deal = 0; deal < GAMES; deal++) {
      playDeal(5000 + deal, deal % 2 ? 'greedy' : 'random', stats, { adversary: false, brute: false })
      stats.deals++
    }
    expect(stats.deals).toBe(GAMES)
    expect(stats.recycles).toBeGreaterThan(0)
    expect(stats.stuck).toBeGreaterThan(0)
    // Greedy play wins a fair share of random deals, so the win path is exercised end to end.
    expect(stats.wins).toBeGreaterThan(0)
    console.info(`solitaire sim: ${JSON.stringify(stats)}`)
  }, 120_000)

  it('matches the written rules on every from/to pair and refuses an adversary', () => {
    const stats = freshStats()
    for (let deal = 0; deal < Math.max(10, Math.floor(GAMES / 50)); deal++) {
      playDeal(70_000 + deal, deal % 2 ? 'greedy' : 'random', stats, { adversary: true, brute: true })
      stats.deals++
    }
    expect(stats.bruteForce).toBeGreaterThan(5_000)
    expect(stats.rejected).toBeGreaterThan(1000)
    expect(stats.wins + stats.stuck + stats.capped).toBe(stats.deals)
    console.info(`solitaire adversary: ${JSON.stringify(stats)}`)
  }, 120_000)

  it('finishes a nearly solved layout', () => {
    const rng = mulberry32(3)
    let state = nearlySolved()
    checkState(state)
    checkView(state)
    for (let step = 0; step < 200 && state.phase === 'play'; step++) {
      const choice = greedyChoice(state, legalShifts(state))
      if (!choice) throw new Error('stuck on a winnable layout')
      const result = apply(state, choice === 'draw' ? { type: 'draw', from: 'stock' } : choice, rng)
      if (!result.ok) throw new Error(result.error)
      state = result.state
      checkState(state)
      checkView(state)
    }
    expect(state.phase).toBe('over')
    expect(state.banner).toBe('Solved.')
    expect(SUITS.every((suit) => state.foundations[suit].length === 13)).toBe(true)
  })

  it('handles a dead layout without hanging', () => {
    const rng = mulberry32(4)
    // Every top card is red and no ace is showing, the stock and waste are spent: nothing can move.
    const tops: Card[] = [5, 7, 9, 11, 13, 3, 6].map((rank, index) => ({ rank, suit: index < 5 ? 'hearts' : 'diamonds' }))
    const topKeys = new Set(tops.map(key))
    const rest = SUITS.flatMap((suit) => [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((rank) => ({ rank, suit }))).filter((card) => !topKeys.has(key(card)))
    const dead = createSolitaire(seats, rng)
    dead.stock = []
    dead.waste = []
    dead.tableau = tops.map((top, column) => [
      ...rest.slice(column * 7, column === 6 ? rest.length : column * 7 + 7).map((card) => ({ card, up: false })),
      { card: top, up: true },
    ])
    checkState(dead)
    checkView(dead)
    expect(legalShifts(dead)).toHaveLength(0)
    expect(canDraw(dead)).toBe(false)
    for (const action of everyShift(dead)) expectRejected(dead, action, rng)
    expectRejected(dead, { type: 'draw', from: 'stock' }, rng)
    // A fresh deal is the way out.
    const redeal = apply(dead, { type: 'continue' }, rng)
    expect(redeal.ok).toBe(true)
    if (redeal.ok) checkState(redeal.state)
  })

  it('turns the waste back over in the order it was drawn', () => {
    const rng = mulberry32(8)
    let state = createSolitaire(seats, rng)
    const order: string[] = []
    while (state.stock.length) {
      const result = apply(state, { type: 'draw', from: 'stock' }, rng)
      if (!result.ok) throw new Error(result.error)
      state = result.state
      order.push(key(state.waste[state.waste.length - 1]))
    }
    const turned = apply(state, { type: 'draw', from: 'stock' }, rng)
    if (!turned.ok) throw new Error(turned.error)
    state = turned.state
    expect(state.waste).toHaveLength(0)
    const again: string[] = []
    while (state.stock.length) {
      const result = apply(state, { type: 'draw', from: 'stock' }, rng)
      if (!result.ok) throw new Error(result.error)
      state = result.state
      again.push(key(state.waste[state.waste.length - 1]))
    }
    expect(again).toEqual(order)
  })

  it('refuses the classic illegal moves by name', () => {
    const rng = mulberry32(2)
    const state = createSolitaire(seats, rng)
    state.waste = [{ rank: 5, suit: 'hearts' }]
    state.stock = state.stock.filter((card) => !(card.rank === 5 && card.suit === 'hearts'))
    const deep = state.tableau[6]
    // Moving a face-down card.
    expectRejected(state, { type: 'shift', from: { pile: 'tableau', column: 6, index: 0 }, to: { pile: 'tableau', column: 0 } }, rng)
    // Non-king to an empty column, non-ace to an empty foundation, a run off a pile that is not a run.
    state.tableau[0] = []
    state.tableau[1] = [{ card: { rank: 6, suit: 'diamonds' }, up: true }]
    expectRejected(state, { type: 'shift', from: { pile: 'waste' }, to: { pile: 'tableau', column: 0 } }, rng)
    expectRejected(state, { type: 'shift', from: { pile: 'waste' }, to: { pile: 'foundation', suit: 'hearts' } }, rng)
    // Wrong colour onto the table.
    expectRejected(state, { type: 'shift', from: { pile: 'waste' }, to: { pile: 'tableau', column: 1 } }, rng)
    // Moving from an empty column and an empty waste.
    expectRejected(state, { type: 'shift', from: { pile: 'tableau', column: 0, index: 0 }, to: { pile: 'tableau', column: 1 } }, rng)
    const bare = structuredClone(state)
    bare.waste = []
    expectRejected(bare, { type: 'shift', from: { pile: 'waste' }, to: { pile: 'foundation', suit: 'hearts' } }, rng)
    expect(deep[0].up).toBe(false)
  })

  it('rejects malformed shifts and same-column moves instead of throwing (regression)', () => {
    const rng = mulberry32(6)
    const state = createSolitaire(seats, rng)
    // A string index used to crash the run check; a missing `from` or `to` crashed on property access.
    state.tableau[2] = [
      { card: { rank: 9, suit: 'spades' }, up: true },
      { card: { rank: 8, suit: 'hearts' }, up: true },
    ]
    state.tableau[0] = [{ card: { rank: 13, suit: 'clubs' }, up: true }]
    for (const action of malformed(rng)) expectRejected(state, action, rng)
    expectRejected(state, { type: 'shift', from: { pile: 'tableau', column: 2, index: '0' }, to: { pile: 'tableau', column: 3 } }, rng)
    // Lifting a run and dropping it back where it was is not a move.
    expectRejected(state, { type: 'shift', from: { pile: 'tableau', column: 2, index: 1 }, to: { pile: 'tableau', column: 2 } }, rng)
    expectRejected(state, { type: 'shift', from: { pile: 'tableau', column: 0, index: 0 }, to: { pile: 'tableau', column: 0 } }, rng)
  })

  it('has no bot, so a solitaire view never gets an automatic move', () => {
    expect(chooseAction(viewSolitaire(createSolitaire(seats, mulberry32(1)), ME))).toBeNull()
  })
})
