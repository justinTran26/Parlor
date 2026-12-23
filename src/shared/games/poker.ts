import type { GameAction, SeatInfo, Step } from '../actions'
import { cardKey, cardLabel, type Card, type Rng, shuffle, standardDeck } from '../cards'
import { bestFive, bestOf, handTitle } from './pokerScore'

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
  /** What the player did last on this street, such as "raises to 40". */
  said?: string
}

export interface PotAward {
  amount: number
  winners: string[]
  title: string
  /** The five cards that won this pot at a showdown. Empty when everyone else folded. */
  cards?: Card[]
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
  /**
   * The bet as it stood after the last full bet or raise. Short all-in raises stack on top of
   * it; once they add up to a full raise, betting reopens for players who already acted.
   */
  lastFull?: number
  sb: number
  bb: number
  /** Where the blinds are on BLINDS, when that level started, and how many were out then. */
  level?: number
  levelSince?: number
  outAtLevel?: number
  /** The hand on which the blinds last went up, so the table can say so. */
  raisedOn?: number
  handNo: number
  /** The first hand of this match; hands keep counting up across matches. */
  firstHand?: number
  /** Where each player who is out finished. Two who go out level share a place. */
  places?: Record<string, number>
  /** What everyone sits down with, and gets again for a new match. */
  stack?: number
  log: string[]
  /** `paid`: what each player got back when the hand ended, pots and uncalled chips together. */
  result: { pots: PotAward[]; revealed: Record<string, Card[]>; paid?: Record<string, number> } | null
}

/** Small and big blind at each level. They go up when a player busts, or every LEVEL_MS. */
export const BLINDS: [number, number][] = [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000], [750, 1500], [1000, 2000]]
export const LEVEL_MS = 15 * 60 * 1000

/** The time, for blind levels. Tests swap it out. */
export const pokerClock = { now: () => Date.now() }

/** Between hands: raise the blinds if someone just went bust or the level has run its time. */
function maybeRaiseBlinds(state: PokerState) {
  const now = pokerClock.now()
  const out = state.players.filter((player) => player.chips === 0).length
  const level = state.level ?? 0
  const due = out > (state.outAtLevel ?? 0) || now - (state.levelSince ?? now) >= LEVEL_MS
  state.outAtLevel = out
  if (!due || level >= BLINDS.length - 1) return
  state.level = level + 1
  state.levelSince = now
  ;[state.sb, state.bb] = BLINDS[state.level]
  state.raisedOn = state.handNo + 1
  pushLog(state, `Blinds go up to ${chipText(state.sb)}/${chipText(state.bb)}.`)
}

export interface PokerSeatView {
  id: string
  name: string
  chips: number
  streetBet: number
  folded: boolean
  allIn: boolean
  busted: boolean
  /** What the player has put in this hand. */
  committed: number
  /** Where they finished, once they are out. */
  place: number | null
  dealer: boolean
  smallBlind: boolean
  bigBlind: boolean
  toAct: boolean
  hole: Card[] | null
  said: string | null
}

export interface PokerView {
  kind: 'poker'
  phase: PokerState['phase']
  board: Card[]
  pot: number
  handNo: number
  /** Hands dealt in this match so far, this one included. */
  handsPlayed: number
  /** What everyone sat down with. */
  stack: number
  sb: number
  bb: number
  /** True on the first hand at a new, higher blind level. */
  blindsUp: boolean
  /** The next level, and how long until it (ms, as of this view); null at the top level. */
  nextBlinds: [number, number] | null
  blindsLeft: number | null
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

/** The starting stacks a table can choose from. The blinds start at 10/20 whatever the stack, so a bigger one plays longer. */
export const STACKS = [500, 1000, 2500, 5000] as const
export const STARTING_CHIPS = 1000

/** A stack from the menu, or the usual one. */
export function startingStack(chips: unknown): number {
  return STACKS.includes(chips as (typeof STACKS)[number]) ? (chips as number) : STARTING_CHIPS
}

/** Chips as people read them: 1,000, not 1000. */
export const chipText = (amount: number) => amount.toLocaleString('en-US')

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
    if (!player.folded && !player.allIn) delete player.said
  }
  state.currentBet = 0
  state.minRaise = state.bb
  state.lastFull = 0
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
  const total = state.players.reduce((sum, player) => sum + player.committed, 0)
  // The part of the winner's bet nobody called goes back to them: it was never won.
  const called = Math.max(0, ...state.players.filter((player) => player !== winner).map((player) => player.committed))
  const uncalled = winner ? Math.max(0, winner.committed - called) : 0
  const pot = total - uncalled
  for (const player of state.players) player.committed = 0
  if (winner) winner.chips += total
  state.phase = winner && state.players.filter((player) => player.chips > 0).length < 2 ? 'match-over' : 'complete'
  state.toAct = null
  state.result = {
    pots: [{ amount: pot, winners: winner ? [winner.id] : [], title: '' }],
    revealed: {},
    paid: winner ? { [winner.id]: total } : {},
  }
  if (winner && uncalled > 0) pushLog(state, `${winner.name} gets back ${chipText(uncalled)} uncalled chips.`)
  pushLog(state, `${winner?.name ?? 'Nobody'} wins ${chipText(pot)} chips.`)
}

function awardShowdown(state: PokerState) {
  if (state.board.length < 5) dealRunout(state)
  const levels = [...new Set(state.players.map((player) => player.committed).filter((amount) => amount > 0))].sort(
    (a, b) => a - b,
  )
  let previous = 0
  const pots: PotAward[] = []
  // Refunds go in the log before the pots, so the last line always names a winner.
  const refunds: string[] = []
  const wins: string[] = []
  const paid: Record<string, number> = {}
  const give = (player: PokerPlayer, amount: number) => {
    player.chips += amount
    paid[player.id] = (paid[player.id] ?? 0) + amount
  }
  for (const level of levels) {
    const slice = level - previous
    const contributors = state.players.filter((player) => player.committed >= level)
    if (contributors.length === 1) {
      give(contributors[0], slice)
      refunds.push(`${contributors[0].name} gets back ${chipText(slice)} uncalled chips.`)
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
      give(winner, share + bonus)
    }
    pots.push({ amount, winners: ordered.map((player) => player.id), title: handTitle(best), cards: bestFive([...ordered[0].hole, ...state.board]) })
    const names = ordered.map((player) => player.name).join(' and ')
    wins.push(`${names} ${ordered.length === 1 ? 'wins' : 'split'} ${chipText(amount)} with ${handTitle(best)}.`)
    previous = level
  }
  for (const line of [...refunds, ...wins]) pushLog(state, line)
  // Whoever goes out here put in all they had, so what they put in is what they started with.
  const out = state.players.filter((player) => player.chips === 0 && player.committed > 0)
  const left = state.players.filter((player) => player.chips > 0).length
  state.places = { ...state.places }
  for (const player of out) state.places[player.id] = left + 1 + out.filter((other) => other.committed > player.committed).length
  for (const player of state.players) player.committed = 0
  const revealed: Record<string, Card[]> = {}
  for (const player of state.players) {
    if (!player.folded) revealed[player.id] = player.hole
  }
  state.result = { pots, revealed, paid }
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

/**
 * Nobody needs to act when at most one player can still bet and they owe nothing.
 * Asking them anyway would let them fold a side pot nobody else can win.
 */
function bettingClosed(state: PokerState): boolean {
  const open = state.players.filter((player) => !player.folded && !player.allIn)
  if (open.length !== 1) return open.length === 0
  // What the others really have in, not the size of a big blind that couldn't be paid in full.
  return state.players.every((player) => player.folded || player.streetBet <= open[0].streetBet)
}

function advance(state: PokerState) {
  if (livePlayers(state).length <= 1) {
    finishByFold(state)
    return
  }
  if (state.toAct === null || bettingClosed(state)) {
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
    delete player.said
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
  // The price is the full big blind, even when that player couldn't cover it.
  state.currentBet = state.bb
  state.minRaise = state.bb
  state.lastFull = state.currentBet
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
  if (actor === null || bettingClosed(state)) awardShowdown(state)
}

export function createPoker(seats: SeatInfo[], rng: Rng, deck?: Card[], chips?: number): PokerState {
  const stack = startingStack(chips)
  const state: PokerState = {
    players: seats.map((seat) => ({
      id: seat.id,
      name: seat.name,
      chips: stack,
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
    sb: BLINDS[0][0],
    bb: BLINDS[0][1],
    level: 0,
    levelSince: pokerClock.now(),
    outAtLevel: 0,
    handNo: 0,
    stack,
    log: [],
    result: null,
  }
  beginHand(state, deck ?? null, rng)
  return state
}

export function applyPoker(input: PokerState, playerId: string, action: GameAction, rng: Rng): Step<PokerState> {
  if (!action || typeof action !== 'object') return { ok: false, error: 'You can’t do that right now.' }
  const step = playPoker(input, playerId, action, rng)
  if (!step.ok || action.type === 'continue') return step
  // Remember the actor's move from its log line ("Nell raises to 40." -> "raises to 40").
  const actor = step.state.players.find((player) => player.id === playerId)
  const line = [...step.state.log].reverse().find((item) => actor && item.startsWith(`${actor.name} `))
  // A new street clears what everyone said, so only label moves that stay on this street.
  if (actor && line && step.state.phase === input.phase) actor.said = line.slice(actor.name.length + 1).replace(/\.$/, '')
  return step
}

function playPoker(input: PokerState, playerId: string, action: GameAction, rng: Rng): Step<PokerState> {
  const state = structuredClone(input)
  if (action.type === 'continue') {
    if (state.phase !== 'complete' && state.phase !== 'match-over') return { ok: false, error: 'The hand is still going.' }
    if (state.phase === 'match-over') {
      for (const player of state.players) player.chips = state.stack ?? STARTING_CHIPS
      state.dealer = -1
      state.log = []
      ;[state.sb, state.bb] = BLINDS[0]
      state.level = 0
      state.levelSince = pokerClock.now()
      state.outAtLevel = 0
      state.places = {}
      state.raisedOn = undefined
      state.firstHand = state.handNo + 1
    } else {
      maybeRaiseBlinds(state)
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
    pushLog(state, before <= need ? `${actor.name} calls all in.` : `${actor.name} calls ${chipText(need)}.`)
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
      // Short of the bet is only allowed as an all-in call.
      if (target !== maxTo) return { ok: false, error: 'Raise at least to the current bet, or call.' }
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
    const lastFull = state.lastFull ?? previous
    // Short all-ins since the last full raise count together: enough of them reopen betting.
    const reopens = full || actor.streetBet - lastFull >= state.minRaise
    if (reopens) {
      state.minRaise = Math.max(state.minRaise, full ? increment : actor.streetBet - lastFull)
      state.currentBet = actor.streetBet
      state.lastFull = actor.streetBet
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
    pushLog(
      state,
      allIn ? `${actor.name} goes all in for ${chipText(actor.streetBet)}.` : previous === 0 ? `${actor.name} bets ${chipText(actor.streetBet)}.` : `${actor.name} raises to ${chipText(actor.streetBet)}.`,
    )
    advance(state)
    return { ok: true, state }
  }
  return { ok: false, error: 'You can’t do that right now.' }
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
    handsPlayed: state.handNo - (state.firstHand ?? 1) + 1,
    blindsUp: state.raisedOn === state.handNo,
    nextBlinds: BLINDS[(state.level ?? 0) + 1] ?? null,
    blindsLeft: BLINDS[(state.level ?? 0) + 1] ? Math.max(0, (state.levelSince ?? pokerClock.now()) + LEVEL_MS - pokerClock.now()) : null,
    stack: state.stack ?? STARTING_CHIPS,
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
      busted: player.chips === 0 && player.hole.length === 0,
      committed: player.committed,
      place: state.places?.[player.id] ?? null,
      dealer: index === state.dealer,
      smallBlind: index === state.smallBlind,
      bigBlind: index === state.bigBlind,
      toAct: index === state.toAct,
      hole:
        player.id === playerId
          ? player.hole
          : state.result?.revealed[player.id] ?? null,
      said: player.said ?? null,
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
