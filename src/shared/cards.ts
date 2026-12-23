export type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades'

export interface Card {
  suit: Suit
  rank: number
}

export const SUITS: Suit[] = ['clubs', 'diamonds', 'hearts', 'spades']

const RANK_LABEL = ['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']

const SUIT_LABEL: Record<Suit, string> = {
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
  spades: '♠',
}

export type Rng = () => number

export function mulberry32(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Jokers (President only) sit above every rank: one red, one black. */
export const JOKER = 16

export function isJoker(card: Card) {
  return card.rank === JOKER
}

export function jokers(): Card[] {
  return [{ suit: 'hearts', rank: JOKER }, { suit: 'spades', rank: JOKER }]
}

export function standardDeck(): Card[] {
  const cards: Card[] = []
  for (const suit of SUITS) {
    for (let rank = 2; rank <= 14; rank++) cards.push({ suit, rank })
  }
  return cards
}

export function shuffle<T>(list: T[], rng: Rng): T[] {
  const next = [...list]
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const swap = next[i]
    next[i] = next[j]
    next[j] = swap
  }
  return next
}

export function cardKey(card: Card): string {
  return `${card.rank}${card.suit[0]}`
}

export function cardLabel(card: Card): string {
  if (card.rank === JOKER) return card.suit === 'hearts' ? 'red Joker' : 'black Joker'
  return `${RANK_LABEL[card.rank]}${SUIT_LABEL[card.suit]}`
}

export function rankLabel(rank: number): string {
  if (rank === JOKER) return 'Joker'
  return RANK_LABEL[rank] ?? String(rank)
}

export function isRed(card: Card): boolean {
  return card.suit === 'hearts' || card.suit === 'diamonds'
}

export function sortCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => a.rank - b.rank || a.suit.localeCompare(b.suit))
}

export function takeCards(hand: Card[], keys: string[]): { taken: Card[]; rest: Card[] } | null {
  const rest = [...hand]
  const taken: Card[] = []
  for (const key of keys) {
    const index = rest.findIndex((card) => cardKey(card) === key)
    if (index < 0) return null
    taken.push(rest.splice(index, 1)[0])
  }
  return { taken, rest }
}

