import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { cardKey, cardLabel, shuffle, sortCards, standardDeck, takeCards, type Card, type Rng } from '../cards'

interface RummyPlayer {
  id: string
  name: string
  hand: Card[]
  score: number
}

interface Meld {
  id: string
  cards: Card[]
  owner: string
}

export interface RummyState {
  players: RummyPlayer[]
  stock: Card[]
  discard: Card[]
  melds: Meld[]
  current: number
  dealer: number
  phase: 'draw' | 'play' | 'done' | 'match-over'
  took: string | null
  seq: number
  target: number
  winnerId: string | null
  log: string[]
  banner: string
}

export interface RummyView {
  kind: 'rummy'
  yourHand: Card[]
  discard: Card | null
  stock: number
  melds: { id: string; cards: Card[]; owner: string }[]
  seats: { id: string; name: string; cards: number; score: number; turn: boolean }[]
  phase: RummyState['phase']
  banner: string
  log: string[]
  canDrawStock: boolean
  canDrawDiscard: boolean
  canMeld: boolean
  canDiscard: boolean
  took: string | null
  winnerId: string | null
}

function log(state: RummyState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function dealCount(players: number) {
  if (players <= 2) return 10
  if (players <= 4) return 7
  return 6
}

export function rummyPoints(card: Card): number {
  if (card.rank === 14) return 1
  if (card.rank >= 11) return 10
  return card.rank
}

export function meldKind(cards: Card[]): 'set' | 'run' | null {
  if (cards.length < 3) return null
  if (cards.every((card) => card.rank === cards[0].rank) && new Set(cards.map((card) => card.suit)).size === cards.length && cards.length <= 4) {
    return 'set'
  }
  if (!cards.every((card) => card.suit === cards[0].suit)) return null
  const ranks = cards.map((card) => card.rank)
  if (new Set(ranks).size !== ranks.length) return null
  const rising = [...ranks].sort((a, b) => a - b)
  const consecutive = (list: number[]) => list.every((n, i) => i === 0 || n === list[i - 1] + 1)
  if (consecutive(rising)) return 'run'
  if (ranks.includes(14)) {
    const low = ranks.map((rank) => (rank === 14 ? 1 : rank)).sort((a, b) => a - b)
    if (consecutive(low)) return 'run'
  }
  return null
}

function refill(state: RummyState, rng: Rng) {
  if (state.stock.length > 0) return
  const keep = state.discard.pop()
  state.stock = shuffle(state.discard, rng)
  state.discard = keep ? [keep] : []
}

function deal(state: RummyState, rng: Rng) {
  const cards = shuffle(standardDeck(), rng)
  const count = dealCount(state.players.length)
  for (const player of state.players) player.hand = []
  for (let i = 0; i < count; i++) {
    for (const player of state.players) {
      const card = cards.pop()
      if (card) player.hand.push(card)
    }
  }
  state.discard = []
  const first = cards.pop()
  if (first) state.discard.push(first)
  state.stock = cards
  state.melds = []
  state.current = (state.dealer + 1) % state.players.length
  state.phase = 'draw'
  state.took = null
  state.winnerId = null
  state.banner = `${state.players[state.current].name} draws.`
}

export function createRummy(seats: SeatInfo[], rng: Rng): RummyState {
  const state: RummyState = {
    players: seats.map((seat) => ({ id: seat.id, name: seat.name, hand: [], score: 0 })),
    stock: [],
    discard: [],
    melds: [],
    current: 0,
    dealer: seats.length - 1,
    phase: 'draw',
    took: null,
    seq: 1,
    target: 100,
    winnerId: null,
    log: [],
    banner: '',
  }
  deal(state, rng)
  return state
}

function lowestHand(state: RummyState) {
  let best = state.current
  state.players.forEach((player, index) => {
    const score = player.hand.reduce((sum, card) => sum + rummyPoints(card), 0)
    const bestScore = state.players[best].hand.reduce((sum, card) => sum + rummyPoints(card), 0)
    if (score < bestScore || (score === bestScore && player.hand.length < state.players[best].hand.length)) best = index
  })
  return best
}

function scoreRound(state: RummyState, winner: number) {
  const gained = state.players.reduce((sum, player, index) => {
    if (index === winner) return sum
    return sum + player.hand.reduce((inner, card) => inner + rummyPoints(card), 0)
  }, 0)
  state.players[winner].score += gained
  state.winnerId = state.players[winner].id
  state.phase = state.players[winner].score >= state.target ? 'match-over' : 'done'
  state.banner =
    state.phase === 'match-over'
      ? `${state.players[winner].name} reaches ${state.players[winner].score} and wins.`
      : `${state.players[winner].name} goes out and scores ${gained}.`
  log(state, state.banner)
}

export function applyRummy(input: RummyState, playerId: string, action: GameAction, rng: Rng): Step<RummyState> {
  const state = structuredClone(input)
  if (action.type === 'continue' && (state.phase === 'done' || state.phase === 'match-over')) {
    if (state.phase === 'match-over') {
      for (const player of state.players) player.score = 0
      state.dealer = state.players.length - 1
    } else {
      state.dealer = (state.dealer + 1) % state.players.length
    }
    deal(state, rng)
    return { ok: true, state }
  }
  const index = state.players.findIndex((player) => player.id === playerId)
  if (index !== state.current) return fail('Wait for your turn.')
  const player = state.players[index]

  if (action.type === 'draw' && state.phase === 'draw') {
    if (action.from === 'stock') {
      refill(state, rng)
      const card = state.stock.pop()
      if (!card) {
        if (state.discard.length > 0) return fail('The stock is empty. Take the discard.')
        scoreRound(state, lowestHand(state))
        return { ok: true, state }
      }
      player.hand.push(card)
      state.took = null
    } else {
      const card = state.discard.pop()
      if (!card) return fail('The discard pile is empty.')
      player.hand.push(card)
      state.took = cardKey(card)
    }
    state.phase = 'play'
    state.banner = `${player.name} may meld, then discards.`
    return { ok: true, state }
  }

  if (state.phase !== 'play') return fail('Draw a card first.')

  if (action.type === 'meld' || action.type === 'layoff') {
    const keys = action.type === 'meld' ? action.cards : action.cards
    const picked = takeCards(player.hand, keys)
    if (!picked) return fail('Those cards are not in your hand.')
    if (action.type === 'meld') {
      if (!meldKind(picked.taken)) return fail('A meld is three or four of a rank, or a run of three in one suit.')
      state.melds.push({ id: `m${state.seq++}`, cards: picked.taken, owner: player.name })
      player.hand = picked.rest
      log(state, `${player.name} lays ${picked.taken.map(cardLabel).join(' ')}.`)
      if (player.hand.length === 0) scoreRound(state, index)
      return { ok: true, state }
    }
    const meld = state.melds.find((item) => item.id === action.meldId)
    if (!meld) return fail('That meld is not on the table.')
    const next = [...meld.cards, ...picked.taken]
    if (!meldKind(next)) return fail('Those cards do not extend that meld.')
    meld.cards = next
    player.hand = picked.rest
    log(state, `${player.name} adds ${picked.taken.map(cardLabel).join(' ')}.`)
    if (player.hand.length === 0) scoreRound(state, index)
    return { ok: true, state }
  }

  if (action.type === 'discard') {
    if (state.took && action.card === state.took) return fail('You cannot throw back the card you just picked up.')
    const picked = takeCards(player.hand, [action.card])
    if (!picked) return fail('That card is not in your hand.')
    state.discard.push(picked.taken[0])
    player.hand = picked.rest
    state.took = null
    if (player.hand.length === 0) {
      scoreRound(state, index)
      return { ok: true, state }
    }
    state.current = (state.current + 1) % state.players.length
    state.phase = 'draw'
    state.banner = `${state.players[state.current].name} draws.`
    return { ok: true, state }
  }

  return fail('That action is not available now.')
}

export function viewRummy(state: RummyState, playerId: string): RummyView {
  const you = state.players.find((player) => player.id === playerId)
  const turn = state.players[state.current]?.id === playerId
  return {
    kind: 'rummy',
    yourHand: sortCards(you?.hand ?? []),
    discard: state.discard[state.discard.length - 1] ?? null,
    stock: state.stock.length,
    melds: state.melds.map((meld) => ({ id: meld.id, cards: meld.cards, owner: meld.owner })),
    seats: state.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      cards: player.hand.length,
      score: player.score,
      turn: index === state.current && state.phase !== 'done' && state.phase !== 'match-over',
    })),
    phase: state.phase,
    banner: state.banner,
    log: state.log.slice(-8),
    canDrawStock: turn && state.phase === 'draw' && (state.stock.length > 0 || state.discard.length > 1),
    canDrawDiscard: turn && state.phase === 'draw' && state.discard.length > 0,
    canMeld: turn && state.phase === 'play',
    canDiscard: turn && state.phase === 'play',
    took: turn ? state.took : null,
    winnerId: state.winnerId,
  }
}

export function rummyChat(): { public: boolean } {
  return { public: true }
}
