import type { GameAction, SeatInfo, Step } from '../actions'
import { cardKey, cardLabel, type Card, type Rng, shuffle, standardDeck } from '../cards'
import { bestOf, handTitle } from './pokerScore'

export interface PokerPlayer {
  id: string
  name: string
  chips: number
  hole: Card[]
  folded: boolean
  allIn: boolean
  committed: number
  streetBet: number
  acted: boolean
  canRaise: boolean
}

export interface PotAward {
  amount: number
  winners: string[]
  title: string
}

export interface PokerState {
  players: PokerPlayer[]
  deck: Card[]
  board: Card[]
  dealer: number
  smallBlind: number
  bigBlind: number
  phase: 'preflop' | 'flop' | 'turn' | 'river' | 'complete' | 'match-over'
  toAct: number | null
  currentBet: number
  minRaise: number
  sb: number
  bb: number
  handNo: number
  log: string[]
  result: { pots: PotAward[]; revealed: Record<string, Card[]> } | null
}

export interface PokerSeatView {
  id: string
  name: string
  chips: number
  streetBet: number
  folded: boolean
  allIn: boolean
  busted: boolean
  dealer: boolean
  smallBlind: boolean
  bigBlind: boolean
  toAct: boolean
  hole: Card[] | null
}

export interface PokerView {
  kind: 'poker'
  phase: PokerState['phase']
  board: Card[]
  pot: number
  handNo: number
  sb: number
  bb: number
  toActId: string | null
  yourHole: Card[]
  seats: PokerSeatView[]
  legal: {
    fold: boolean
    check: boolean
    call: number | null
    raise: { minTo: number; maxTo: number } | null
    allIn: number | null
  }
  result: PokerState['result']
  log: string[]
}

const STARTING_CHIPS = 1000

function pushLog(state: PokerState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function nextSeat(count: number, from: number, ok: (index: number) => boolean): number | null {
  for (let step = 1; step <= count; step++) {
    const index = (from + step) % count
    if (ok(index)) return index
  }
  return null
}

function pay(player: PokerPlayer, amount: number) {
  const chips = Math.min(player.chips, amount)
  player.chips -= chips
  player.streetBet += chips
  player.committed += chips
  if (player.chips === 0) player.allIn = true
}

function resetStreet(state: PokerState) {
  for (const player of state.players) {
    player.streetBet = 0
    player.acted = false
    player.canRaise = !player.folded && !player.allIn && player.chips > 0
  }
  state.currentBet = 0
  state.minRaise = state.bb
}

function firstActor(state: PokerState, start: number): number | null {
  const count = state.players.length
  for (let step = 0; step < count; step++) {
    const index = (start + step) % count
    const player = state.players[index]
    if (!player.folded && !player.allIn && !player.acted) return index
  }
  return null
}

function dealBoard(state: PokerState, count: number) {
  for (let i = 0; i < count; i++) {
    const card = state.deck.shift()
    if (!card) return
    state.board.push(card)
  }
}

function burnAndDeal(state: PokerState, count: number) {
  state.deck.shift()
  dealBoard(state, count)
}

function dealRunout(state: PokerState) {
  if (state.board.length < 3) burnAndDeal(state, 3 - state.board.length)
  if (state.board.length < 4) burnAndDeal(state, 1)
  if (state.board.length < 5) burnAndDeal(state, 1)
}

function livePlayers(state: PokerState) {
  return state.players.filter((player) => !player.folded)
}

function finishByFold(state: PokerState) {
  const winner = livePlayers(state)[0]
  const pot = state.players.reduce((sum, player) => sum + player.committed, 0)
  for (const player of state.players) player.committed = 0
  if (winner) winner.chips += pot
  state.phase = winner && state.players.filter((player) => player.chips > 0).length < 2 ? 'match-over' : 'complete'
  state.toAct = null
  state.result = {
    pots: [{ amount: pot, winners: winner ? [winner.id] : [], title: '' }],
    revealed: {},
  }
  pushLog(state, `${winner?.name ?? 'Nobody'} wins ${pot} chips.`)
}

function awardShowdown(state: PokerState) {
  if (state.board.length < 5) dealRunout(state)
  const levels = [...new Set(state.players.map((player) => player.committed).filter((amount) => amount > 0))].sort(
    (a, b) => a - b,
  )
  let previous = 0
  const pots: PotAward[] = []
  for (const level of levels) {
    const slice = level - previous
    const contributors = state.players.filter((player) => player.committed >= level)
    if (contributors.length === 1) {
      contributors[0].chips += slice
      pushLog(state, `${contributors[0].name} is returned ${slice} chips.`)
      previous = level
      continue
    }
    const amount = slice * contributors.length
    const eligible = contributors.filter((player) => !player.folded)
    if (eligible.length === 0) {
      previous = level
      continue
    }
    const scored = eligible.map((player) => ({
      player,
      score: bestOf([...player.hole, ...state.board]),
    }))
    scored.sort((a, b) => compare(b.score, a.score))
    const best = scored[0].score
    const winners = scored.filter((entry) => compare(entry.score, best) === 0).map((entry) => entry.player)
    const ordered = orderFromDealer(state, winners)
    const share = Math.floor(amount / ordered.length)
    let extra = amount % ordered.length
    for (const winner of ordered) {
      const bonus = extra > 0 ? 1 : 0
      extra -= bonus
      winner.chips += share + bonus
    }
    pots.push({ amount, winners: ordered.map((player) => player.id), title: handTitle(best) })
    const names = ordered.map((player) => player.name).join(' and ')
    pushLog(state, `${names} win ${amount} with ${handTitle(best)}.`)
    previous = level
  }
  for (const player of state.players) player.committed = 0
  const revealed: Record<string, Card[]> = {}
  for (const player of state.players) {
    if (!player.folded) revealed[player.id] = player.hole
  }
  state.result = { pots, revealed }
  state.toAct = null
  const stillIn = state.players.filter((player) => player.chips > 0)
  state.phase = stillIn.length < 2 ? 'match-over' : 'complete'
}

function orderFromDealer(state: PokerState, players: PokerPlayer[]): PokerPlayer[] {
  const start = state.dealer
  const count = state.players.length
  const indexes = players
    .map((player) => ({ player, index: state.players.indexOf(player) }))
    .sort((a, b) => {
      const da = (a.index - start - 1 + count) % count
      const db = (b.index - start - 1 + count) % count
      return da - db
    })
  return indexes.map((entry) => entry.player)
}

function compare(a: number[], b: number[]): number {
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0)
    if (diff) return diff
  }
  return 0
}

function endStreet(state: PokerState) {
  const live = livePlayers(state)
  if (live.length <= 1) {
    finishByFold(state)
    return
  }
  const betting = live.filter((player) => !player.allIn)
  const doneBetting = betting.length <= 1
  if (state.phase === 'river' || doneBetting) {
    if (state.phase !== 'river' && doneBetting && state.board.length < 5) dealRunout(state)
    if (state.phase === 'river' || state.board.length === 5) {
      state.phase = 'river'
      awardShowdown(state)
      return
    }
  }
  if (state.phase === 'preflop') {
    state.phase = 'flop'
    burnAndDeal(state, 3)
  } else if (state.phase === 'flop') {
    state.phase = 'turn'
    burnAndDeal(state, 1)
  } else if (state.phase === 'turn') {
    state.phase = 'river'
    burnAndDeal(state, 1)
  }
  resetStreet(state)
  const actor = firstActor(state, (state.dealer + 1) % state.players.length)
  state.toAct = actor
  if (actor === null) awardShowdown(state)
}

function advance(state: PokerState) {
  if (livePlayers(state).length <= 1) {
    finishByFold(state)
    return
  }
  if (state.toAct === null) {
    endStreet(state)
    return
  }
  const next = nextSeat(state.players.length, state.toAct, (index) => {
    const player = state.players[index]
    return !player.folded && !player.allIn && !player.acted
  })
  if (next === null) endStreet(state)
  else state.toAct = next
}

function beginHand(state: PokerState, deck: Card[] | null, rng: Rng) {
  const seated = state.players.map((player, index) => ({ player, index })).filter(({ player }) => player.chips > 0)
  if (seated.length < 2) {
    state.phase = 'match-over'
    state.toAct = null
    state.result = null
    return
  }
  for (const player of state.players) {
    player.hole = []
    player.folded = player.chips === 0
    player.allIn = false
    player.committed = 0
    player.streetBet = 0
    player.acted = false
    player.canRaise = false
  }
  state.board = []
  state.result = null
  state.handNo += 1
  const dealer = nextSeat(state.players.length, state.dealer, (index) => state.players[index].chips > 0)
  if (dealer === null) return
  state.dealer = dealer
  const sbIndex =
    seated.length === 2
      ? dealer
      : nextSeat(state.players.length, dealer, (index) => state.players[index].chips > 0)!
  const bbIndex = nextSeat(state.players.length, sbIndex, (index) => state.players[index].chips > 0)!
  state.smallBlind = sbIndex
  state.bigBlind = bbIndex
  resetStreet(state)
  pay(state.players[sbIndex], state.sb)
  pay(state.players[bbIndex], state.bb)
  state.currentBet = Math.max(...state.players.map((player) => player.streetBet))
  state.minRaise = state.bb
  for (const player of state.players) {
    player.acted = false
    player.canRaise = !player.folded && !player.allIn
  }
  const cards = deck ? [...deck] : shuffle(standardDeck(), rng)
  const firstCard = nextSeat(state.players.length, dealer, (index) => state.players[index].chips > 0 || state.players[index].streetBet > 0)
  const order: number[] = []
  let cursor = firstCard ?? sbIndex
  do {
    if (state.players[cursor].chips > 0 || state.players[cursor].streetBet > 0) order.push(cursor)
    cursor = (cursor + 1) % state.players.length
  } while (cursor !== (firstCard ?? sbIndex))
  let draw = 0
  for (let round = 0; round < 2; round++) {
    for (const index of order) state.players[index].hole.push(cards[draw++])
  }
  state.deck = cards.slice(draw)
  state.phase = 'preflop'
  pushLog(state, `Hand ${state.handNo}.`)
  const actor = firstActor(state, (bbIndex + 1) % state.players.length)
  state.toAct = actor
  if (actor === null) awardShowdown(state)
}

export function createPoker(seats: SeatInfo[], rng: Rng, deck?: Card[]): PokerState {
  const state: PokerState = {
    players: seats.map((seat) => ({
      id: seat.id,
      name: seat.name,
      chips: STARTING_CHIPS,
      hole: [],
      folded: false,
      allIn: false,
      committed: 0,
      streetBet: 0,
      acted: false,
      canRaise: true,
    })),
    deck: [],
    board: [],
    dealer: -1,
    smallBlind: -1,
    bigBlind: -1,
    phase: 'preflop',
    toAct: null,
    currentBet: 0,
    minRaise: 20,
    sb: 10,
    bb: 20,
    handNo: 0,
    log: [],
    result: null,
  }
  beginHand(state, deck ?? null, rng)
  return state
}

export function applyPoker(input: PokerState, playerId: string, action: GameAction, rng: Rng): Step<PokerState> {
  const state = structuredClone(input)
  if (action.type === 'continue') {
    if (state.phase !== 'complete' && state.phase !== 'match-over') return { ok: false, error: 'The hand is still going.' }
    if (state.phase === 'match-over') {
      for (const player of state.players) player.chips = STARTING_CHIPS
      state.dealer = -1
      state.log = []
    }
    beginHand(state, null, rng)
    return { ok: true, state }
  }
  if (state.phase === 'complete' || state.phase === 'match-over' || state.toAct === null) {
    return { ok: false, error: 'Wait for the next hand.' }
  }
  const actor = state.players[state.toAct]
  if (actor.id !== playerId) return { ok: false, error: 'Wait for your turn.' }

  if (action.type === 'fold') {
    actor.folded = true
    actor.acted = true
    pushLog(state, `${actor.name} folds.`)
    advance(state)
    return { ok: true, state }
  }
  if (action.type === 'check') {
    if (actor.streetBet !== state.currentBet) return { ok: false, error: 'You need to call or raise.' }
    actor.acted = true
    pushLog(state, `${actor.name} checks.`)
    advance(state)
    return { ok: true, state }
  }
  if (action.type === 'call') {
    const need = state.currentBet - actor.streetBet
    if (need <= 0) {
      actor.acted = true
      pushLog(state, `${actor.name} checks.`)
      advance(state)
      return { ok: true, state }
    }
    const before = actor.chips
    pay(actor, need)
    actor.acted = true
    pushLog(state, before <= need ? `${actor.name} calls all in.` : `${actor.name} calls ${Math.min(before, need)}.`)
    advance(state)
    return { ok: true, state }
  }
  if (action.type === 'raise') {
    const maxTo = actor.streetBet + actor.chips
    const target = action.to
    if (!Number.isInteger(target) || target > maxTo || target <= actor.streetBet) {
      return { ok: false, error: 'That amount does not fit your stack.' }
    }
    if (target < state.currentBet) {
      pay(actor, actor.chips)
      actor.acted = true
      pushLog(state, `${actor.name} calls all in.`)
      advance(state)
      return { ok: true, state }
    }
    if (target === state.currentBet) {
      pay(actor, target - actor.streetBet)
      actor.acted = true
      pushLog(state, `${actor.name} calls.`)
      advance(state)
      return { ok: true, state }
    }
    if (!actor.canRaise) return { ok: false, error: 'You can only call.' }
    const previous = state.currentBet
    const increment = target - previous
    const allIn = target === maxTo
    if (!allIn && increment < state.minRaise) {
      return { ok: false, error: `The minimum raise is to ${previous + state.minRaise}.` }
    }
    pay(actor, target - actor.streetBet)
    const full = increment >= state.minRaise
    if (full) {
      state.minRaise = increment
      state.currentBet = actor.streetBet
      for (const player of state.players) {
        if (player === actor || player.folded || player.allIn) continue
        player.acted = false
        player.canRaise = true
      }
    } else {
      state.currentBet = actor.streetBet
      for (const player of state.players) {
        if (player === actor || player.folded || player.allIn) continue
        if (player.streetBet < state.currentBet) {
          if (player.acted) player.canRaise = false
          player.acted = false
        }
      }
    }
    actor.acted = true
    pushLog(state, previous === 0 ? `${actor.name} bets ${actor.streetBet}.` : `${actor.name} raises to ${actor.streetBet}.`)
    advance(state)
    return { ok: true, state }
  }
  return { ok: false, error: 'That action does not belong to this game.' }
}

export function viewPoker(state: PokerState, playerId: string): PokerView {
  const you = state.players.find((player) => player.id === playerId)
  const actor = state.toAct === null ? null : state.players[state.toAct]
  const yourTurn = actor?.id === playerId && state.phase !== 'complete' && state.phase !== 'match-over'
  let legal: PokerView['legal'] = { fold: false, check: false, call: null, raise: null, allIn: null }
  if (yourTurn && you) {
    const call = state.currentBet - you.streetBet
    const maxTo = you.streetBet + you.chips
    legal.fold = true
    if (call <= 0) legal.check = true
    else legal.call = Math.min(call, you.chips)
    if (you.canRaise && you.chips > call) {
      const minTo = state.currentBet === 0 ? Math.min(state.bb, maxTo) : state.currentBet + state.minRaise
      legal.raise = { minTo: Math.min(Math.max(minTo, state.currentBet + 1), maxTo), maxTo }
    }
    if (you.chips > 0 && (you.canRaise || maxTo <= state.currentBet)) legal.allIn = maxTo
  }
  return {
    kind: 'poker',
    phase: state.phase,
    board: state.board,
    pot: state.players.reduce((sum, player) => sum + player.committed, 0),
    handNo: state.handNo,
    sb: state.sb,
    bb: state.bb,
    toActId: actor?.id ?? null,
    yourHole: you?.hole ?? [],
    seats: state.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      chips: player.chips,
      streetBet: player.streetBet,
      folded: player.folded,
      allIn: player.allIn,
      busted: player.chips === 0 && state.phase !== 'preflop' && player.hole.length === 0,
      dealer: index === state.dealer,
      smallBlind: index === state.smallBlind,
      bigBlind: index === state.bigBlind,
      toAct: index === state.toAct,
      hole:
        player.id === playerId
          ? player.hole
          : state.result?.revealed[player.id] ?? null,
    })),
    legal,
    result: state.result,
    log: state.log.slice(-8),
  }
}

export function pokerChat(): { public: boolean; private: boolean } {
  return { public: true, private: false }
}

export function describeCards(cards: Card[]): string {
  return cards.map(cardLabel).join(' ')
}

export { cardKey }
