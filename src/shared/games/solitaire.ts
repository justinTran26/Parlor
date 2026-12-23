import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { isRed, shuffle, standardDeck, SUITS, type Card, type Rng, type Suit } from '../cards'

interface TableauCard {
  card: Card
  up: boolean
}

export interface SolitaireState {
  player: { id: string; name: string }
  stock: Card[]
  waste: Card[]
  foundations: Record<Suit, Card[]>
  tableau: TableauCard[][]
  phase: 'play' | 'over'
  banner: string
  log: string[]
  /** Moves made this deal: turns of the stock and cards shifted. */
  moves?: number
  /** Earlier layouts, newest last, for undo. Packed small and capped, since the room is stored. */
  history?: string[]
}

export interface SolitaireView {
  kind: 'solitaire'
  stock: number
  waste: Card | null
  foundations: { suit: Suit; top: Card | null }[]
  tableau: { up: boolean; card: Card | null }[][]
  phase: 'play' | 'over'
  banner: string
  log: string[]
  /** No move left that gets anywhere: time for a fresh deal. */
  stuck: boolean
  /** Cards built up on the foundations. */
  home: number
  moves: number
  /** A move can be taken back. */
  canUndo: boolean
  /** Every card on the table is face up, so the deal is won: it can be played out for you. */
  decided: boolean
}

const HISTORY = 100
const RANKS = '0123456789TJQKA'
const SUIT_CODE = 'cdhs'

function low(rank: number) {
  return rank === 14 ? 1 : rank
}

function log(state: SolitaireState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function foundations(): Record<Suit, Card[]> {
  return { clubs: [], diamonds: [], hearts: [], spades: [] }
}

function built(state: SolitaireState) {
  return SUITS.reduce((sum, suit) => sum + state.foundations[suit].length, 0)
}

function refresh(state: SolitaireState) {
  const up = built(state)
  if (up === 52) {
    state.phase = 'over'
    state.banner = 'Solved.'
    log(state, 'Solved.')
    return
  }
  state.banner = up === 0 ? 'Aces start the piles.' : `${up} of 52 home.`
}

// A layout in a few bytes: two characters a card (rank, then suit, capital when face up).
function code(card: Card, up = true) {
  const suit = SUIT_CODE[SUITS.indexOf(card.suit)]
  return RANKS[card.rank] + (up ? suit.toUpperCase() : suit)
}

function decode(text: string): TableauCard[] {
  const cards: TableauCard[] = []
  for (let at = 0; at + 1 < text.length; at += 2) {
    const suit = text[at + 1]
    cards.push({ card: { rank: RANKS.indexOf(text[at]), suit: SUITS[SUIT_CODE.indexOf(suit.toLowerCase())] }, up: suit !== suit.toLowerCase() })
  }
  return cards
}

function pack(state: SolitaireState) {
  const cards = (list: Card[]) => list.map((card) => code(card)).join('')
  const tableau = state.tableau.map((pile) => pile.map((item) => code(item.card, item.up)).join('')).join('|')
  const home = SUITS.map((suit) => state.foundations[suit].length).join(',')
  return [cards(state.stock), cards(state.waste), home, tableau, state.moves ?? 0].join('/')
}

function unpack(state: SolitaireState, packed: string) {
  const [stock, waste, home, tableau, moves] = packed.split('/')
  state.stock = decode(stock).map((item) => item.card)
  state.waste = decode(waste).map((item) => item.card)
  const counts = home.split(',').map(Number)
  SUITS.forEach((suit, index) => {
    state.foundations[suit] = Array.from({ length: counts[index] }, (_, at) => ({ rank: at === 0 ? 14 : at + 1, suit }))
  })
  state.tableau = tableau.split('|').map(decode)
  state.moves = Number(moves) || 0
}

/** Keeps the layout as it was before a move, and counts the move. */
function remember(state: SolitaireState, before: SolitaireState) {
  state.history = [...(before.history ?? []), pack(before)].slice(-HISTORY)
  state.moves = (before.moves ?? 0) + 1
}

/** The lowest card left anywhere off the foundations: with every card face up, it always fits. */
function lowest(state: SolitaireState) {
  const spots: { card: Card; take: () => void }[] = []
  state.tableau.forEach((pile) => {
    const top = pile[pile.length - 1]
    if (top) spots.push({ card: top.card, take: () => pile.pop() })
  })
  for (const list of [state.waste, state.stock]) {
    list.forEach((card, index) => spots.push({ card, take: () => list.splice(index, 1) }))
  }
  return spots.filter((spot) => fitsUp(spot.card, state.foundations[spot.card.suit])).sort((a, b) => low(a.card.rank) - low(b.card.rank))[0] ?? null
}

/** Every card on the table is face up: the rest plays out on its own, whatever is in the stock. */
export function decided(state: SolitaireState) {
  return state.phase === 'play' && state.tableau.every((pile) => pile.every((item) => item.up))
}

function reveal(pile: TableauCard[]) {
  const top = pile[pile.length - 1]
  if (top && !top.up) top.up = true
}

function fitsDown(card: Card, onto: Card) {
  return isRed(card) !== isRed(onto) && low(card.rank) + 1 === low(onto.rank)
}

function fitsUp(card: Card, pile: Card[]) {
  if (pile.length === 0) return low(card.rank) === 1
  const top = pile[pile.length - 1]
  return card.suit === top.suit && low(card.rank) === low(top.rank) + 1
}

function runFits(pile: TableauCard[], index: number) {
  if (!pile[index]?.up) return false
  for (let cursor = index; cursor < pile.length - 1; cursor++) {
    const next = pile[cursor + 1]
    if (!next.up || !fitsDown(next.card, pile[cursor].card)) return false
  }
  return true
}

export function createSolitaire(seats: SeatInfo[], rng: Rng): SolitaireState {
  const deck = shuffle(standardDeck(), rng)
  const tableau: TableauCard[][] = []
  for (let column = 0; column < 7; column++) {
    const pile: TableauCard[] = []
    for (let row = 0; row <= column; row++) {
      const card = deck.pop()
      if (!card) break
      pile.push({ card, up: row === column })
    }
    tableau.push(pile)
  }
  const player = seats[0]
  return {
    player: { id: player?.id ?? 'you', name: player?.name ?? 'You' },
    stock: deck,
    waste: [],
    foundations: foundations(),
    tableau,
    phase: 'play',
    banner: 'Aces start the piles.',
    log: ['Klondike is dealt.'],
    moves: 0,
    history: [],
  }
}

export function applySolitaire(input: SolitaireState, playerId: string, action: GameAction, rng: Rng): Step<SolitaireState> {
  // One player, so a fresh deal is always allowed: that is the way out of a dead layout.
  if (!action || typeof action !== 'object') return fail('You can’t do that right now.')
  if (action.type === 'continue') {
    return { ok: true, state: createSolitaire([input.player], rng) }
  }
  const state = structuredClone(input)
  if (state.phase !== 'play') return fail('This one’s already solved.')
  if (state.player.id !== playerId) return fail('This table is taken.')

  if (action.type === 'undo') {
    const previous = state.history?.pop()
    if (!previous) return fail('Nothing to take back.')
    unpack(state, previous)
    refresh(state)
    log(state, 'A move is taken back.')
    return { ok: true, state }
  }

  // Once every card is face up the deal is won: each step sends the lowest card left home, from
  // wherever it is, so the client can play the finish out one card at a time.
  if (action.type === 'finish') {
    if (!decided(state)) return fail('Not every card is showing yet.')
    const next = lowest(state)
    if (!next) return fail('Nothing fits yet.')
    next.take()
    state.foundations[next.card.suit].push(next.card)
    refresh(state)
    return { ok: true, state }
  }

  if (action.type === 'draw' && action.from === 'stock') {
    if (state.stock.length > 0) {
      const card = state.stock.pop()
      if (card) state.waste.push(card)
      remember(state, input)
      return { ok: true, state }
    }
    if (state.waste.length === 0) return fail('Nothing left to turn.')
    state.stock = [...state.waste].reverse()
    state.waste = []
    log(state, 'The stock is turned.')
    remember(state, input)
    return { ok: true, state }
  }

  if (action.type !== 'shift' || !wellFormed(action)) return fail('You can’t do that right now.')
  if (action.from.pile === 'tableau' && action.to.pile === 'tableau' && action.from.column === action.to.column) {
    return fail('Pick another column.')
  }
  const moving = take(state, action.from)
  if ('error' in moving) return fail(moving.error)
  const placed = put(state, moving.cards, action.to)
  if ('error' in placed) return fail(placed.error)
  if (moving.reveal) reveal(moving.reveal)
  remember(state, input)
  refresh(state)
  return { ok: true, state }
}

// Actions arrive as raw JSON: reject missing piles, unknown suits, and non-integer columns or indices.
function wellFormed(action: Extract<GameAction, { type: 'shift' }>) {
  const { from, to } = action
  if (!from || typeof from !== 'object' || !to || typeof to !== 'object') return false
  if (from.pile === 'tableau') {
    if (!Number.isInteger(from.column) || !Number.isInteger(from.index)) return false
  } else if (from.pile !== 'waste') return false
  if (to.pile === 'tableau') return Number.isInteger(to.column)
  return to.pile === 'foundation' && SUITS.includes(to.suit)
}

function take(
  state: SolitaireState,
  from: { pile: 'waste' } | { pile: 'tableau'; column: number; index: number },
): { cards: Card[]; reveal?: TableauCard[] } | { error: string } {
  if (from.pile === 'waste') {
    const card = state.waste.pop()
    if (!card) return { error: 'The waste is empty.' }
    return { cards: [card] }
  }
  const pile = state.tableau[from.column]
  if (!pile || from.index < 0 || from.index >= pile.length) return { error: 'That card is not on the table.' }
  if (!runFits(pile, from.index)) return { error: 'Those cards do not move together.' }
  return { cards: pile.splice(from.index).map((item) => item.card), reveal: pile }
}

function put(state: SolitaireState, cards: Card[], to: { pile: 'foundation'; suit: Suit } | { pile: 'tableau'; column: number }): { ok: true } | { error: string } {
  if (to.pile === 'foundation') {
    if (cards.length !== 1) return { error: 'Only one card builds up.' }
    const card = cards[0]
    if (card.suit !== to.suit || !fitsUp(card, state.foundations[to.suit])) return { error: 'That card does not build there.' }
    state.foundations[to.suit].push(card)
    return { ok: true }
  }
  const pile = state.tableau[to.column]
  if (!pile) return { error: 'That column is not on the table.' }
  const head = cards[0]
  const top = pile[pile.length - 1]
  if (!top) {
    if (low(head.rank) !== 13) return { error: 'Only a king fills an empty column.' }
  } else if (!top.up || !fitsDown(head, top.card)) {
    return { error: 'That card does not fit.' }
  }
  pile.push(...cards.map((card) => ({ card, up: true })))
  return { ok: true }
}

/**
 * Whether any move still gets somewhere. Cards are turned one at a time with no limit on passes,
 * so every card in the stock and waste is reachable. A move counts if it builds up a foundation,
 * gets a card out of the stock, turns over a face-down card, empties a column for a king, or
 * uncovers a card that can then build up. Shuffling a run back and forth does not.
 */
export function stuck(state: SolitaireState): boolean {
  if (state.phase !== 'play') return false
  const tops = state.tableau.map((pile) => pile[pile.length - 1])
  const lands = (card: Card, from = -1) =>
    tops.some((top, column) => column !== from && (top ? top.up && fitsDown(card, top.card) : low(card.rank) === 13))
  const builds = (card: Card) => fitsUp(card, state.foundations[card.suit])
  for (const card of [...state.stock, ...state.waste]) if (builds(card) || lands(card)) return false
  for (let column = 0; column < state.tableau.length; column++) {
    const pile = state.tableau[column]
    const top = pile[pile.length - 1]
    if (top?.up && builds(top.card)) return false
    for (let index = 0; index < pile.length; index++) {
      if (!runFits(pile, index)) continue
      const head = pile[index].card
      // A king already heading a column has nowhere better to be.
      if (index === 0 && low(head.rank) === 13) continue
      // Moving a whole column empties it; moving part of one helps only if it turns a card over or
      // uncovers one that builds up.
      const below = pile[index - 1]
      const useful = index === 0 || !below.up || builds(below.card)
      if (useful && lands(head, column)) return false
    }
  }
  return true
}

export function viewSolitaire(state: SolitaireState, playerId: string): SolitaireView {
  const yours = state.player.id === playerId
  return {
    kind: 'solitaire',
    stock: state.stock.length,
    waste: yours ? (state.waste[state.waste.length - 1] ?? null) : null,
    foundations: SUITS.map((suit) => ({
      suit,
      top: state.foundations[suit][state.foundations[suit].length - 1] ?? null,
    })),
    tableau: state.tableau.map((pile) =>
      pile.map((item) => ({ up: yours && item.up, card: yours && item.up ? item.card : null })),
    ),
    phase: state.phase,
    banner: state.banner,
    log: state.log.slice(-8),
    stuck: stuck(state),
    home: built(state),
    moves: state.moves ?? 0,
    canUndo: yours && state.phase === 'play' && (state.history?.length ?? 0) > 0,
    decided: decided(state),
  }
}

export function solitaireChat(): { public: boolean } {
  return { public: true }
}
