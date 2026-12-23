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
}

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
    state.banner = 'The deck is up.'
    log(state, 'The deck is up.')
    return
  }
  state.banner = up === 0 ? 'Build down. Aces start the piles.' : `${up} on the piles.`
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
    banner: 'Build down. Aces start the piles.',
    log: ['Klondike is dealt.'],
  }
}

export function applySolitaire(input: SolitaireState, playerId: string, action: GameAction, rng: Rng): Step<SolitaireState> {
  if (action.type === 'continue' && input.phase === 'over') {
    return { ok: true, state: createSolitaire([input.player], rng) }
  }
  const state = structuredClone(input)
  if (state.phase !== 'play') return fail('This deck is already up.')
  if (state.player.id !== playerId) return fail('This table is taken.')

  if (action.type === 'draw' && action.from === 'stock') {
    if (state.stock.length > 0) {
      const card = state.stock.pop()
      if (card) state.waste.push(card)
      return { ok: true, state }
    }
    if (state.waste.length === 0) return fail('Nothing left to turn.')
    state.stock = [...state.waste].reverse()
    state.waste = []
    log(state, 'The stock is turned.')
    return { ok: true, state }
  }

  if (action.type !== 'shift') return fail('That action is not available now.')
  const moving = take(state, action.from)
  if ('error' in moving) return fail(moving.error)
  const placed = put(state, moving.cards, action.to)
  if ('error' in placed) return fail(placed.error)
  if (moving.reveal) reveal(moving.reveal)
  refresh(state)
  return { ok: true, state }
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
  }
}

export function solitaireChat(): { public: boolean } {
  return { public: true }
}
