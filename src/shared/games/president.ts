import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { cardKey, cardLabel, shuffle, standardDeck, takeCards, type Card, type Rng } from '../cards'

interface PresPlayer {
  id: string
  name: string
  hand: Card[]
  title: string
}

interface Trick {
  playerId: string
  rank: number
  count: number
  cards: Card[]
}

interface Gift {
  fromId: string
  toId: string
  count: number
}

export interface PresidentState {
  players: PresPlayer[]
  current: number
  trick: Trick | null
  passed: string[]
  finished: string[]
  phase: 'play' | 'give' | 'between'
  round: number
  leadId: string | null
  needClubThree: boolean
  giveQueue: Gift[]
  note: string
  log: string[]
  banner: string
}

export interface PresidentView {
  kind: 'president'
  yourHand: Card[]
  seats: { id: string; name: string; cards: number; title: string; turn: boolean; passed: boolean; out: boolean }[]
  places: { name: string; title: string }[]
  trick: { name: string; cards: Card[] } | null
  banner: string
  note: string
  log: string[]
  canPlay: boolean
  canPass: boolean
  between: boolean
  giving: boolean
  giveCount: number
  giveTo: string
  round: number
  needClub: boolean
}

function rankValue(rank: number): number {
  return rank === 2 ? 15 : rank
}

function log(state: PresidentState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function holding(state: PresidentState) {
  return state.players.filter((player) => player.hand.length > 0)
}

function nextIndex(state: PresidentState, from: number, skipPassed: boolean): number | null {
  for (let step = 1; step <= state.players.length; step++) {
    const index = (from + step) % state.players.length
    const player = state.players[index]
    if (player.hand.length === 0) continue
    if (skipPassed && state.trick && state.passed.includes(player.id)) continue
    return index
  }
  return null
}

function titlesFor(count: number): string[] {
  if (count === 3) return ['President', 'Vice President', 'Asshole']
  const titles = Array(count).fill('')
  titles[0] = 'President'
  titles[1] = 'Vice President'
  titles[count - 2] = 'Vice Asshole'
  titles[count - 1] = 'Asshole'
  return titles
}

function markOut(state: PresidentState, player: PresPlayer) {
  if (player.hand.length === 0 && !state.finished.includes(player.id)) state.finished.push(player.id)
}

function endRound(state: PresidentState) {
  for (const player of holding(state)) {
    if (!state.finished.includes(player.id)) state.finished.push(player.id)
  }
  const titles = titlesFor(state.players.length)
  state.finished.forEach((id, index) => {
    const player = state.players.find((item) => item.id === id)
    if (player) player.title = titles[index] ?? ''
  })
  state.phase = 'between'
  state.trick = null
  state.passed = []
  state.giveQueue = []
  const places = state.finished
    .map((id) => state.players.find((player) => player.id === id))
    .filter((player): player is PresPlayer => Boolean(player))
    .map((player) => (player.title ? `${player.name}: ${player.title}` : player.name))
  state.banner = `Round over. ${places.join(' · ')}`
  log(state, 'The round is over.')
}

function othersHavePassed(state: PresidentState): boolean {
  if (!state.trick) return false
  return state.players.every((player) => {
    if (player.id === state.trick?.playerId) return true
    if (player.hand.length === 0) return true
    return state.passed.includes(player.id)
  })
}

function closeTrick(state: PresidentState) {
  const leaderId = state.trick?.playerId
  const leader = state.players.findIndex((player) => player.id === leaderId)
  state.trick = null
  state.passed = []
  if (holding(state).length <= 1) {
    endRound(state)
    return
  }
  const next = leader >= 0 && state.players[leader].hand.length > 0 ? leader : nextIndex(state, Math.max(leader, 0), false)
  if (next === null || holding(state).length <= 1) {
    endRound(state)
    return
  }
  state.current = next
  state.banner = `${state.players[next].name} leads.`
  log(state, `The pile is cleared. ${state.players[next].name} leads.`)
}

function moveTurn(state: PresidentState) {
  if (holding(state).length <= 1) {
    endRound(state)
    return
  }
  if (othersHavePassed(state)) {
    closeTrick(state)
    return
  }
  const next = nextIndex(state, state.current, Boolean(state.trick))
  if (next === null) {
    if (state.trick) closeTrick(state)
    else endRound(state)
    return
  }
  if (state.trick && state.players[next].id === state.trick.playerId) {
    closeTrick(state)
    return
  }
  state.current = next
  state.banner = state.trick ? `${state.players[next].name}'s turn.` : `${state.players[next].name} leads.`
}

function byRank(cards: Card[], high: boolean): Card[] {
  return [...cards].sort((a, b) => (high ? rankValue(b.rank) - rankValue(a.rank) : rankValue(a.rank) - rankValue(b.rank)))
}

function moveCards(from: PresPlayer, to: PresPlayer, cards: Card[]) {
  const keys = new Set(cards.map(cardKey))
  from.hand = from.hand.filter((card) => !keys.has(cardKey(card)))
  to.hand.push(...cards)
}

function findTitle(state: PresidentState, title: string) {
  return state.players.find((player) => player.title === title)
}

function tax(state: PresidentState): string {
  const notes: string[] = []
  const queue: Gift[] = []
  const claim = (lowTitle: string, highTitle: string, count: number) => {
    const low = findTitle(state, lowTitle)
    const high = findTitle(state, highTitle)
    if (!low || !high || count < 1) return
    const given = byRank(low.hand, true).slice(0, Math.min(count, low.hand.length))
    if (given.length === 0) return
    moveCards(low, high, given)
    notes.push(`${low.name} gives ${given.map(cardLabel).join(' ')} to ${high.name}.`)
    queue.push({ fromId: high.id, toId: low.id, count: given.length })
  }
  claim('Asshole', 'President', 2)
  if (state.players.length >= 4) claim('Vice Asshole', 'Vice President', 1)
  state.giveQueue = queue
  return notes.join(' ')
}

function openPlay(state: PresidentState) {
  state.phase = 'play'
  state.giveQueue = []
  state.needClubThree = state.round === 1
  if (state.leadId) {
    const index = state.players.findIndex((player) => player.id === state.leadId)
    state.current = index >= 0 ? index : 0
    state.banner = `${state.players[state.current].name} leads.`
  } else {
    const opener = state.players.findIndex((player) => player.hand.some((card) => card.rank === 3 && card.suit === 'clubs'))
    state.current = opener >= 0 ? opener : 0
    state.banner = `${state.players[state.current].name} leads with the 3 of clubs.`
  }
}

function askGive(state: PresidentState) {
  const gift = state.giveQueue[0]
  if (!gift) {
    openPlay(state)
    return
  }
  const from = state.players.find((player) => player.id === gift.fromId)
  const to = state.players.find((player) => player.id === gift.toId)
  if (!from || !to) {
    state.giveQueue.shift()
    askGive(state)
    return
  }
  state.phase = 'give'
  state.current = Math.max(0, state.players.findIndex((player) => player.id === from.id))
  const word = gift.count === 1 ? 'card' : 'cards'
  state.banner = `${from.name} chooses ${gift.count} ${word} to give ${to.name}.`
}

function startHand(state: PresidentState) {
  if (state.round > 1 && state.players.some((player) => player.title)) {
    state.note = tax(state)
    askGive(state)
    return
  }
  state.note = ''
  openPlay(state)
}

function deal(state: PresidentState, rng: Rng) {
  const cards = shuffle(standardDeck(), rng)
  for (const player of state.players) player.hand = []
  cards.forEach((card, index) => {
    state.players[index % state.players.length].hand.push(card)
  })
  state.trick = null
  state.passed = []
  state.finished = []
  state.giveQueue = []
  state.needClubThree = false
  state.round += 1
  state.phase = 'play'
}

function arrange(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => rankValue(a.rank) - rankValue(b.rank) || a.suit.localeCompare(b.suit))
}

export function createPresident(seats: SeatInfo[], rng: Rng): PresidentState {
  const state: PresidentState = {
    players: seats.map((seat) => ({ id: seat.id, name: seat.name, hand: [], title: '' })),
    current: 0,
    trick: null,
    passed: [],
    finished: [],
    phase: 'play',
    round: 0,
    leadId: null,
    needClubThree: true,
    giveQueue: [],
    note: '',
    log: [],
    banner: '',
  }
  deal(state, rng)
  startHand(state)
  return state
}

function giveBack(state: PresidentState, playerId: string, action: GameAction): Step<PresidentState> | null {
  if (state.phase !== 'give') return null
  const gift = state.giveQueue[0]
  const from = state.players.find((player) => player.id === gift?.fromId)
  const to = state.players.find((player) => player.id === gift?.toId)
  if (!gift || !from || !to) return fail('The exchange is already done.')
  if (from.id !== playerId) return fail(`Wait for ${from.name} to give cards back.`)
  if (action.type !== 'play') return fail(`Choose ${gift.count} cards to give ${to.name}.`)
  if (action.cards.length !== gift.count) return fail(`Choose ${gift.count} cards to give ${to.name}.`)
  const picked = takeCards(from.hand, action.cards)
  if (!picked) return fail('Those cards are not in your hand.')
  from.hand = picked.rest
  to.hand.push(...picked.taken)
  log(state, `${from.name} gives ${picked.taken.map(cardLabel).join(' ')} to ${to.name}.`)
  state.giveQueue.shift()
  askGive(state)
  return { ok: true, state }
}

export function applyPresident(input: PresidentState, playerId: string, action: GameAction, rng: Rng): Step<PresidentState> {
  const state = structuredClone(input)
  if (action.type === 'continue' && state.phase === 'between') {
    state.leadId = state.finished[0] ?? state.leadId
    deal(state, rng)
    startHand(state)
    return { ok: true, state }
  }
  const gift = giveBack(state, playerId, action)
  if (gift) return gift
  if (state.phase !== 'play') return fail('The round is over.')

  if (holding(state).length <= 1 || state.players[state.current]?.hand.length === 0 || othersHavePassed(state)) {
    moveTurn(state)
    if (state.phase !== 'play' || state.players[state.current]?.id !== playerId) return { ok: true, state }
  }

  const player = state.players[state.current]
  if (!player || player.id !== playerId) return fail('Wait for your turn.')

  if (action.type === 'pass') {
    if (!state.trick) return fail('You have the lead.')
    if (!state.passed.includes(player.id)) state.passed.push(player.id)
    log(state, `${player.name} passes.`)
    moveTurn(state)
    return { ok: true, state }
  }

  if (action.type === 'play') {
    const picked = takeCards(player.hand, action.cards)
    if (!picked || picked.taken.length === 0 || picked.taken.length > 4) return fail('Choose one to four cards of the same rank.')
    if (!picked.taken.every((card) => card.rank === picked.taken[0].rank)) return fail('Those cards have to match.')
    const value = rankValue(picked.taken[0].rank)
    if (state.trick && (picked.taken.length !== state.trick.count || value <= state.trick.rank)) {
      return fail('Match the count and play a higher rank.')
    }
    if (state.needClubThree && !picked.taken.some((card) => card.rank === 3 && card.suit === 'clubs')) {
      return fail('The first lead includes the 3 of clubs.')
    }
    player.hand = picked.rest
    state.needClubThree = false
    state.trick = { playerId: player.id, rank: value, count: picked.taken.length, cards: picked.taken }
    state.passed = []
    log(state, `${player.name} plays ${picked.taken.map(cardLabel).join(' ')}.`)
    markOut(state, player)
    moveTurn(state)
    return { ok: true, state }
  }

  return fail('That action is not available now.')
}

export function viewPresident(state: PresidentState, playerId: string): PresidentView {
  const you = state.players.find((player) => player.id === playerId)
  const gift = state.phase === 'give' ? state.giveQueue[0] : undefined
  const turn = state.players[state.current]?.id === playerId
  return {
    kind: 'president',
    yourHand: arrange(you?.hand ?? []),
    seats: state.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      cards: player.hand.length,
      title: player.title,
      turn: (state.phase === 'play' || state.phase === 'give') && index === state.current,
      passed: state.passed.includes(player.id),
      out: player.hand.length === 0,
    })),
    places:
      state.phase === 'between'
        ? state.finished.flatMap((id) => {
            const player = state.players.find((item) => item.id === id)
            return player ? [{ name: player.name, title: player.title }] : []
          })
        : [],
    trick: state.trick
      ? {
          name: state.players.find((player) => player.id === state.trick?.playerId)?.name ?? '',
          cards: state.trick.cards,
        }
      : null,
    banner: state.banner,
    note: state.note,
    log: state.log.slice(-8),
    canPlay: (state.phase === 'play' && turn) || (state.phase === 'give' && gift?.fromId === playerId),
    canPass: state.phase === 'play' && turn && Boolean(state.trick),
    between: state.phase === 'between',
    giving: state.phase === 'give' && gift?.fromId === playerId,
    giveCount: gift?.count ?? 0,
    giveTo: state.players.find((player) => player.id === gift?.toId)?.name ?? '',
    round: state.round,
    needClub: state.needClubThree && state.phase === 'play' && !state.trick,
  }
}

export function presidentChat(): { public: boolean } {
  return { public: true }
}
