import { describe, expect, it } from 'vitest'
import type { GameAction } from '../actions'
import { cardKey, mulberry32, standardDeck, type Card, type Rng } from '../cards'
import { chooseAction } from '../../server/bots'
import { applyPoker, BLINDS, createPoker, viewPoker, type PokerState, type PokerView } from './poker'
import { bestOf, compareScores, handName, handShort, handTitle } from './pokerScore'

/**
 * Stress test for hold'em: many full matches at every table size, with bots, random
 * legal players, calling stations, shovers and an adversary sending illegal moves.
 * SIM_GAMES sets matches per table size (default keeps the run to a few seconds).
 */

const START = 1000
const NAMES = ['Ava', 'Ben', 'Cho', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']
const seats = (n: number) => NAMES.slice(0, n).map((name) => ({ id: name.toLowerCase(), name }))
const ACTIVE = new Set(['preflop', 'flop', 'turn', 'river'])
const BOARD_FOR: Record<string, number> = { preflop: 0, flop: 3, turn: 4, river: 5 }
const BURNS: Record<number, number> = { 0: 0, 3: 1, 4: 2, 5: 3 }
const HEAVY = Number(process.env.SIM_GAMES ?? 0) > 0
const GAMES = Number(process.env.SIM_GAMES ?? 0) || 5
const STEP_CAP = 200_000

type Strategy = 'bot' | 'random' | 'station' | 'shover'

function card(rank: number, suit: Card['suit']): Card {
  return { rank, suit }
}

function nextSeat(count: number, from: number, ok: (index: number) => boolean): number | null {
  for (let step = 1; step <= count; step++) {
    const index = (((from + step) % count) + count) % count
    if (ok(index)) return index
  }
  return null
}

// ---------- strategies ----------

function randomLegal(view: PokerView, rng: Rng): GameAction {
  const { fold, check, call, raise, allIn } = view.legal
  const options: GameAction[] = []
  if (check) options.push({ type: 'check' }, { type: 'check' })
  if (call !== null) options.push({ type: 'call' }, { type: 'call' })
  if (fold && (rng() < 0.3 || options.length === 0)) options.push({ type: 'fold' })
  if (raise) {
    const { minTo, maxTo } = raise
    options.push({ type: 'raise', to: minTo })
    options.push({ type: 'raise', to: maxTo })
    if (maxTo - 1 >= minTo) options.push({ type: 'raise', to: maxTo - 1 })
    options.push({ type: 'raise', to: minTo + Math.floor(rng() * (maxTo - minTo + 1)) })
  }
  if (allIn !== null) options.push({ type: 'raise', to: allIn })
  return options[Math.floor(rng() * options.length)]
}

function station(view: PokerView): GameAction {
  if (view.legal.check) return { type: 'check' }
  if (view.legal.call !== null) return { type: 'call' }
  return { type: 'fold' }
}

function shover(view: PokerView): GameAction {
  if (view.legal.allIn !== null) return { type: 'raise', to: view.legal.allIn }
  return station(view)
}

// ---------- invariants ----------

interface Problems {
  list: string[]
}

function fail(problems: Problems, text: string) {
  if (problems.list.length < 50) problems.list.push(text)
}

function chipsInPlay(state: PokerState) {
  return state.players.reduce((sum, player) => sum + player.chips + player.committed, 0)
}

function checkState(state: PokerState, n: number, problems: Problems, where: string) {
  const say = (text: string) => fail(problems, `${where}: ${text}`)
  if (chipsInPlay(state) !== START * n) say(`chips not conserved: ${chipsInPlay(state)} != ${START * n}`)
  for (const player of state.players) {
    for (const key of ['chips', 'committed', 'streetBet'] as const) {
      if (!Number.isInteger(player[key]) || player[key] < 0) say(`${player.id}.${key} = ${player[key]}`)
    }
    if (player.hole.length !== 0 && player.hole.length !== 2) say(`${player.id} holds ${player.hole.length} cards`)
  }
  // Cards: hole + board + deck are unique and, with the burns, make one deck.
  const keys = [...state.players.flatMap((player) => player.hole), ...state.board, ...state.deck].map(cardKey)
  if (new Set(keys).size !== keys.length) say('duplicate card')
  const burns = BURNS[state.board.length]
  if (burns === undefined) say(`board has ${state.board.length} cards`)
  else if (keys.length + burns !== 52) say(`card count ${keys.length} + ${burns} burns != 52`)

  if (ACTIVE.has(state.phase)) {
    if (state.board.length !== BOARD_FOR[state.phase]) say(`${state.phase} with ${state.board.length} board cards`)
    if (state.toAct === null) {
      say('active hand with nobody to act')
      return
    }
    const actor = state.players[state.toAct]
    if (actor.folded || actor.allIn || actor.chips <= 0) say(`asked ${actor.id} to act while folded/all-in/busted`)
    if (actor.acted) say(`asked ${actor.id} to act after they already acted`)
    const live = state.players.filter((player) => !player.folded)
    const open = live.filter((player) => !player.allIn)
    if (live.length < 2) say('active hand with one live player')
    if (open.length < 2 && actor.streetBet >= state.currentBet) say(`asked lone ${actor.id} to act with nobody left to bet against`)
    const top = Math.max(0, ...state.players.map((player) => player.streetBet))
    // A big blind who can't cover it doesn't make the round cheaper for everyone else.
    const price = state.phase === 'preflop' ? Math.max(top, state.bb) : top
    if (state.currentBet !== price) say(`currentBet ${state.currentBet} != ${price}`)
    for (const player of state.players) {
      if (player.streetBet > player.committed) say(`${player.id} street bet above committed`)
      if (player.chips === 0 && !player.folded && !player.allIn) say(`${player.id} has no chips but is not all in`)
    }
  } else {
    if (state.toAct !== null) say('finished hand still has an actor')
    if (state.players.some((player) => player.committed !== 0)) say('chips left committed after the hand')
    if (!state.result) say('finished hand without a result')
    else {
      for (const pot of state.result.pots) {
        for (const id of pot.winners) {
          const winner = state.players.find((player) => player.id === id)
          if (!winner || winner.folded) say(`pot won by folded/unknown ${id}`)
        }
        if (pot.cards && pot.cards.length > 0 && state.board.length !== 5) say('showdown before the river')
      }
      for (const id of Object.keys(state.result.revealed)) {
        if (state.players.find((player) => player.id === id)?.folded) say(`revealed folded hand of ${id}`)
      }
    }
    if (state.phase === 'match-over') {
      const holders = state.players.filter((player) => player.chips > 0)
      if (holders.length !== 1 || holders[0].chips !== START * n) say('match over without one player holding every chip')
    } else if (state.players.filter((player) => player.chips > 0).length < 2) say('hand complete but only one player has chips')
  }
}

function collectCards(value: unknown, out: string[]) {
  if (!value || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectCards(item, out)
    return
  }
  const record = value as Record<string, unknown>
  if (typeof record.rank === 'number' && typeof record.suit === 'string') {
    out.push(cardKey(record as unknown as Card))
    return
  }
  for (const item of Object.values(record)) collectCards(item, out)
}

function checkViews(state: PokerState, problems: Problems, where: string) {
  const finished = !ACTIVE.has(state.phase)
  const revealed = finished ? (state.result?.revealed ?? {}) : {}
  for (const me of state.players) {
    const view = viewPoker(state, me.id)
    const say = (text: string) => fail(problems, `${where} [view ${me.id}]: ${text}`)
    if (view.yourHole.map(cardKey).join() !== me.hole.map(cardKey).join()) say('yourHole wrong')
    const allowed = new Set([...me.hole, ...state.board, ...Object.values(revealed).flat()].map(cardKey))
    const seen: string[] = []
    collectCards(view, seen)
    for (const key of seen) if (!allowed.has(key)) say(`leaks ${key}`)
    for (const seat of view.seats) {
      if (seat.id === me.id) continue
      const player = state.players.find((item) => item.id === seat.id)!
      if (seat.hole && (!finished || player.folded)) say(`shows ${seat.id}'s hole cards`)
    }
    const legal = view.legal
    const anyLegal = legal.fold || legal.check || legal.call !== null || legal.raise !== null || legal.allIn !== null
    if (anyLegal && view.toActId !== me.id) say('legal moves offered out of turn')
    if (!anyLegal && view.toActId === me.id && !finished) say('no legal moves on your turn')
    if (view.pot !== state.players.reduce((sum, player) => sum + player.committed, 0)) say('pot total wrong')
  }
}

/** Reference side-pot payout. Returns chip counts after the pot is paid, or an error. */
function referencePayout(
  players: Array<{ id: string; chips: number; committed: number; folded: boolean; hole: Card[] }>,
  board: Card[],
  dealer: number,
): number[] | string {
  const chips = players.map((player) => player.chips)
  const levels = [...new Set(players.map((player) => player.committed).filter((amount) => amount > 0))].sort((a, b) => a - b)
  const count = players.length
  let previous = 0
  for (const level of levels) {
    const slice = level - previous
    previous = level
    const contributors = players.map((player, index) => ({ player, index })).filter(({ player }) => player.committed >= level)
    if (contributors.length === 1) {
      chips[contributors[0].index] += slice
      continue
    }
    const amount = slice * contributors.length
    const eligible = contributors.filter(({ player }) => !player.folded)
    if (eligible.length === 0) return `dead money: ${amount} chips at level ${level} with no live contributor`
    let winners = eligible
    if (eligible.length > 1) {
      if (board.length !== 5) return `showdown with ${board.length} board cards`
      const scored = eligible.map((entry) => ({ ...entry, score: bestOf([...entry.player.hole, ...board]) }))
      const best = scored.reduce((top, entry) => (compareScores(entry.score, top) > 0 ? entry.score : top), scored[0].score)
      winners = scored.filter((entry) => compareScores(entry.score, best) === 0)
    }
    winners = [...winners].sort((a, b) => ((a.index - dealer - 1 + count) % count) - ((b.index - dealer - 1 + count) % count))
    const share = Math.floor(amount / winners.length)
    let extra = amount % winners.length
    for (const winner of winners) {
      chips[winner.index] += share + (extra > 0 ? 1 : 0)
      extra -= 1
    }
  }
  return chips
}

/** What the actor pays for an accepted action. */
function paid(prev: PokerState, actorIndex: number, action: GameAction): number {
  const actor = prev.players[actorIndex]
  if (action.type === 'call') return Math.min(actor.chips, Math.max(0, prev.currentBet - actor.streetBet))
  if (action.type === 'raise') return action.to - actor.streetBet
  return 0
}

function checkTransition(prev: PokerState, actorIndex: number, action: GameAction, next: PokerState, problems: Problems, where: string) {
  const say = (text: string) => fail(problems, `${where}: ${text}`)
  const pay = paid(prev, actorIndex, action)
  const after = prev.players.map((player, index) => {
    if (index !== actorIndex) return { ...player }
    const chips = player.chips - pay
    return {
      ...player,
      chips,
      committed: player.committed + pay,
      streetBet: player.streetBet + pay,
      folded: player.folded || action.type === 'fold',
      allIn: player.allIn || chips === 0,
      acted: true,
    }
  })
  const currentBet = Math.max(prev.currentBet, after[actorIndex].streetBet)
  const live = after.filter((player) => !player.folded)
  const ended = next.phase !== prev.phase
  if (live.length <= 1 && ACTIVE.has(next.phase)) say('hand did not end when everyone else folded')

  // A betting round may only end when everyone left to act has matched the bet.
  if (ended && live.length > 1) {
    const open = after.map((player, index) => ({ player, index })).filter(({ player }) => !player.folded && !player.allIn)
    const raised = after[actorIndex].streetBet > prev.currentBet
    // A short big blind still sets the price at a full blind, but nobody owes more than it really put in.
    const lone = open.length === 1 && live.every((player) => player.streetBet <= open[0].player.streetBet)
    if (open.length > 1 || (open.length === 1 && !lone)) {
      for (const { player, index } of open) {
        if (player.streetBet !== currentBet) say(`street ended with ${player.id} at ${player.streetBet} of ${currentBet}`)
        if (index !== actorIndex && (!player.acted || raised)) say(`street ended before ${player.id} acted`)
      }
    }
  }

  // New street: first live, non-all-in seat left of the button opens.
  if (ended && ACTIVE.has(next.phase) && next.phase !== 'preflop' && next.toAct !== null) {
    const expect = nextSeat(next.players.length, next.dealer, (index) => !next.players[index].folded && !next.players[index].allIn)
    if (next.toAct !== expect) say(`${next.phase} opened by seat ${next.toAct}, expected ${expect}`)
  }

  // Hand over: chips must match an independent side-pot calculation.
  if (!ACTIVE.has(next.phase)) {
    const reference = referencePayout(after, next.board, prev.dealer)
    if (typeof reference === 'string') say(reference)
    else {
      const actual = next.players.map((player) => player.chips)
      if (actual.join() !== reference.join()) {
        say(`payout ${actual.join('/')} != reference ${reference.join('/')} (committed ${after.map((p) => p.committed).join('/')}, folded ${after.map((p) => (p.folded ? 1 : 0)).join('')})`)
      }
    }
    const pots = next.result?.pots ?? []
    const committed = after.reduce((sum, player) => sum + player.committed, 0)
    const awarded = pots.reduce((sum, pot) => sum + pot.amount, 0)
    if (awarded > committed) say(`pots ${awarded} exceed committed ${committed}`)
    if (live.length > 1 && next.board.length !== 5) say('showdown without a full board')
  }
}

/** Button and blinds of a freshly dealt hand. */
function checkNewHand(startChips: number[], prevDealer: number, next: PokerState, problems: Problems, where: string) {
  const say = (text: string) => fail(problems, `${where}: ${text}`)
  const count = next.players.length
  const alive = (index: number) => startChips[index] > 0
  const seated = startChips.filter((chips) => chips > 0).length
  const dealer = nextSeat(count, prevDealer, alive)
  if (next.dealer !== dealer) say(`button at ${next.dealer}, expected ${dealer}`)
  if (dealer === null) return
  const sb = seated === 2 ? dealer : nextSeat(count, dealer, alive)!
  const bb = nextSeat(count, sb, alive)!
  if (next.smallBlind !== sb || next.bigBlind !== bb) say(`blinds ${next.smallBlind}/${next.bigBlind}, expected ${sb}/${bb}`)
  // Blinds are always a level from the schedule.
  if (!BLINDS.some(([small, big]) => small === next.sb && big === next.bb)) say(`blinds ${next.sb}/${next.bb} are not a level`)
  next.players.forEach((player, index) => {
    if (!alive(index)) {
      if (!player.folded || player.hole.length !== 0 || player.committed !== 0) say(`busted ${player.id} dealt in`)
      return
    }
    if (player.hole.length !== 2) say(`${player.id} not dealt two cards`)
    // Chips can already have moved if the hand ended on the deal (everyone all in).
    if (ACTIVE.has(next.phase)) {
      const blind = index === sb ? Math.min(next.sb, startChips[index]) : index === bb ? Math.min(next.bb, startChips[index]) : 0
      if (player.committed !== blind) say(`${player.id} posted ${player.committed}, expected ${blind}`)
    }
  })
  if (ACTIVE.has(next.phase) && next.toAct !== null) {
    const open = (index: number) => !next.players[index].folded && !next.players[index].allIn
    const expect = open(nextSeat(count, bb, () => true)!) ? nextSeat(count, bb, () => true)! : nextSeat(count, bb, open)
    if (next.toAct !== expect) say(`preflop opened by ${next.toAct}, expected ${expect}`)
    if (seated === 2 && open(dealer) && next.toAct !== dealer) say('heads-up dealer did not act first preflop')
  }
}

// ---------- illegal moves ----------

function illegalMoves(state: PokerState, rng: Rng): Array<{ id: string; action: unknown; label: string }> {
  const out: Array<{ id: string; action: unknown; label: string }> = []
  const ids = state.players.map((player) => player.id)
  const pick = <T,>(list: T[]) => list[Math.floor(rng() * list.length)]
  const basics: GameAction[] = [{ type: 'fold' }, { type: 'check' }, { type: 'call' }, { type: 'raise', to: 1000 }, { type: 'raise', to: 40 }]
  if (!ACTIVE.has(state.phase) || state.toAct === null) {
    for (const id of ids) out.push({ id, action: pick(basics), label: 'between hands' })
    out.push({ id: pick(ids), action: { type: 'raise', to: 20 }, label: 'raise between hands' })
    return out
  }
  const actor = state.players[state.toAct]
  const others = state.players.filter((player) => player !== actor)
  const view = viewPoker(state, actor.id)
  const maxTo = actor.streetBet + actor.chips
  const cb = state.currentBet
  for (const other of others) out.push({ id: other.id, action: pick(basics), label: `${other.folded ? 'folded ' : ''}${other.chips === 0 ? 'busted ' : ''}out of turn` })
  out.push({ id: 'stranger', action: { type: 'fold' }, label: 'unknown player' })
  out.push({ id: actor.id, action: { type: 'continue' }, label: 'continue mid-hand' })
  const amounts: unknown[] = [NaN, Infinity, -Infinity, -20, 0, cb + 0.5, String(cb + 40), null, undefined, maxTo + 1, maxTo * 10 + 7, Number.MAX_SAFE_INTEGER, actor.streetBet]
  for (const to of amounts) out.push({ id: actor.id, action: { type: 'raise', to }, label: `raise to ${String(to)}` })
  out.push({ id: actor.id, action: { type: 'raise' }, label: 'raise with no amount' })
  if (view.legal.raise && view.legal.raise.minTo < view.legal.raise.maxTo && view.legal.raise.minTo - 1 > cb) {
    out.push({ id: actor.id, action: { type: 'raise', to: view.legal.raise.minTo - 1 }, label: 'one below min raise' })
    out.push({ id: actor.id, action: { type: 'raise', to: cb + 1 }, label: 'tiny raise' })
  }
  if (!view.legal.raise && view.legal.allIn === null && maxTo > cb) {
    out.push({ id: actor.id, action: { type: 'raise', to: maxTo }, label: 'reraise when betting is closed' })
  }
  if (!view.legal.raise && maxTo > cb + 1 && view.legal.allIn === null) {
    out.push({ id: actor.id, action: { type: 'raise', to: cb + 1 }, label: 'raise when only calling is allowed' })
  }
  if (actor.streetBet < cb && maxTo > actor.streetBet && maxTo !== cb) {
    // Short of the current bet but not all in.
    const short = Math.min(cb - 1, maxTo - 1)
    if (short > actor.streetBet) out.push({ id: actor.id, action: { type: 'raise', to: short }, label: 'raise short of the bet' })
  }
  if (!view.legal.check) out.push({ id: actor.id, action: { type: 'check' }, label: 'check facing a bet' })
  out.push({ id: actor.id, action: { type: 'play', cards: [] }, label: 'wrong game action' })
  out.push({ id: actor.id, action: { type: 'draw', from: 'stock' }, label: 'wrong game action' })
  out.push({ id: actor.id, action: {}, label: 'empty payload' })
  out.push({ id: actor.id, action: null, label: 'null payload' })
  out.push({ id: actor.id, action: 'fold', label: 'string payload' })
  out.push({ id: actor.id, action: { type: 'FOLD' }, label: 'wrong case' })
  return out
}

function probe(state: PokerState, moves: ReturnType<typeof illegalMoves>, rng: Rng, problems: Problems, where: string) {
  const snapshot = JSON.stringify(state)
  for (const move of moves) {
    let ok = false
    try {
      ok = applyPoker(state, move.id, move.action as GameAction, rng).ok
    } catch (error) {
      fail(problems, `${where}: threw on ${move.label} ${JSON.stringify(move.action)}: ${String(error)}`)
      continue
    }
    if (ok) fail(problems, `${where}: accepted illegal ${move.label} from ${move.id}: ${JSON.stringify(move.action)}`)
    if (JSON.stringify(state) !== snapshot) {
      fail(problems, `${where}: ${move.label} mutated the state`)
      return
    }
  }
}

// ---------- match driver ----------

interface Tally {
  matches: number
  hands: number
  steps: number
  probes: number
  showdowns: number
  splits: number
  sidePots: number
}

function playMatch(n: number, seed: number, problems: Problems, tally: Tally, adversary = true) {
  const rng = mulberry32(seed * 7919 + n)
  const choice = mulberry32(seed * 104729 + n * 31)
  const flavors: Strategy[][] = [
    // Bots alone are passive: at big tables a match takes thousands of hands, so the
    // default run seats a random player with them and leaves bots-only to SIM_GAMES.
    Array.from({ length: n }, (_, index) => (n <= 3 || HEAVY || index > 1 ? 'bot' : 'random')),
    Array(n).fill('random'),
    Array.from({ length: n }, (_, index) => (index === 0 ? 'shover' : 'bot')),
    Array.from({ length: n }, () => (['bot', 'random', 'station', 'shover'] as Strategy[])[Math.floor(choice() * 4)]),
    Array.from({ length: n }, (_, index) => (['station', 'shover', 'random'] as Strategy[])[index % 3]),
  ]
  const lineup = flavors[seed % flavors.length]
  let state: PokerState
  try {
    state = createPoker(seats(n), rng)
  } catch (error) {
    fail(problems, `n=${n} seed=${seed}: createPoker threw ${String(error)}`)
    return
  }
  const where = () => `n=${n} seed=${seed} hand=${state.handNo} ${state.phase}`
  checkState(state, n, problems, where())
  checkNewHand(Array(n).fill(START), -1, state, problems, where())
  checkViews(state, problems, where())
  tally.hands += 1
  let steps = 0
  while (state.phase !== 'match-over') {
    if (++steps > STEP_CAP) {
      fail(problems, `${where()}: match did not finish in ${STEP_CAP} steps`)
      return
    }
    if (adversary && choice() < 0.25) {
      const moves = illegalMoves(state, choice)
      tally.probes += moves.length
      probe(state, moves, rng, problems, where())
    }
    const prev = state
    let actorIndex: number
    let action: GameAction | null
    if (!ACTIVE.has(state.phase)) {
      // Anyone may deal the next hand. Busted seats included.
      actorIndex = Math.floor(choice() * n)
      action = { type: 'continue' }
    } else {
      actorIndex = state.toAct!
      const actor = state.players[actorIndex]
      const view = viewPoker(state, actor.id)
      const strategy = lineup[actorIndex]
      if (strategy === 'bot') action = chooseAction(view)
      else if (strategy === 'random') action = randomLegal(view, choice)
      else if (strategy === 'station') action = station(view)
      else action = shover(view)
      if (!action) {
        fail(problems, `${where()}: bot returned nothing on its turn (legal ${JSON.stringify(view.legal)})`)
        action = station(view)
      }
    }
    const id = state.players[actorIndex].id
    let step
    try {
      step = applyPoker(state, id, action, rng)
    } catch (error) {
      fail(problems, `${where()}: threw on ${JSON.stringify(action)}: ${String(error)}`)
      return
    }
    if (!step.ok) {
      fail(problems, `${where()}: rejected legal ${lineup[actorIndex] ?? ''} move ${JSON.stringify(action)} from ${id}: ${step.error}`)
      return
    }
    state = step.state
    tally.steps += 1
    const label = where()
    checkState(state, n, problems, label)
    if (action.type === 'continue') {
      tally.hands += 1
      checkNewHand(prev.players.map((player) => player.chips), prev.dealer, state, problems, label)
    } else {
      checkTransition(prev, actorIndex, action, state, problems, label)
    }
    if (!ACTIVE.has(state.phase) && ACTIVE.has(prev.phase) && state.result) {
      const shown = state.result.pots.filter((pot) => pot.cards && pot.cards.length > 0)
      if (shown.length > 0) tally.showdowns += 1
      if (state.result.pots.some((pot) => pot.winners.length > 1)) tally.splits += 1
      if (state.result.pots.length > 1) tally.sidePots += 1
    }
    checkViews(state, problems, label)
    if (problems.list.length > 0) return
  }
  tally.matches += 1
}

describe('poker simulation', () => {
  for (let n = 2; n <= 8; n++) {
    it(`plays ${GAMES} full matches with ${n} players without breaking a rule`, () => {
      const problems: Problems = { list: [] }
      const tally: Tally = { matches: 0, hands: 0, steps: 0, probes: 0, showdowns: 0, splits: 0, sidePots: 0 }
      for (let seed = 1; seed <= GAMES; seed++) {
        playMatch(n, seed, problems, tally)
        if (problems.list.length > 0) break
      }
      if (process.env.SIM_VERBOSE) console.log(`n=${n}`, tally)
      expect(problems.list).toEqual([])
      expect(tally.matches).toBe(GAMES)
    })
  }
})

// ---------- rigged hands ----------

const rng = mulberry32(5)

/** A deck that deals these hole cards (by seat) and this board, with the dealer at seat 0. */
function rig(holes: Card[][], board: Card[]): Card[] {
  const n = holes.length
  const order = Array.from({ length: n }, (_, step) => (step + 1) % n)
  const used = [...holes.flat(), ...board]
  const spare = standardDeck().filter((item) => !used.some((other) => cardKey(other) === cardKey(item)))
  const deck: Card[] = []
  for (let round = 0; round < 2; round++) for (const index of order) deck.push(holes[index][round])
  deck.push(spare.shift()!, board[0], board[1], board[2], spare.shift()!, board[3], spare.shift()!, board[4])
  return [...deck, ...spare]
}

function act(state: PokerState, id: string, action: GameAction): PokerState {
  const step = applyPoker(state, id, action, rng)
  if (!step.ok) throw new Error(`${id} ${JSON.stringify(action)} rejected: ${step.error}`)
  return step.state
}

function actorId(state: PokerState) {
  return state.toAct === null ? null : state.players[state.toAct].id
}

function checkDown(state: PokerState): PokerState {
  for (let guard = 0; guard < 50 && ACTIVE.has(state.phase); guard++) {
    const id = actorId(state)!
    state = act(state, id, viewPoker(state, id).legal.check ? { type: 'check' } : { type: 'call' })
  }
  return state
}

const chips = (state: PokerState) => state.players.map((player) => player.chips)
const total = (state: PokerState) => state.players.reduce((sum, player) => sum + player.chips + player.committed, 0)

describe('poker rigged hands', () => {
  it('splits a three-way all-in into a main pot and a side pot', () => {
    // Ava (button) 100, Ben (SB) 300, Cho (BB) 1000. Ava best, Ben second, Cho worst.
    const deck = rig(
      [[card(14, 'spades'), card(14, 'hearts')], [card(13, 'spades'), card(13, 'hearts')], [card(7, 'clubs'), card(2, 'diamonds')]],
      [card(14, 'clubs'), card(13, 'diamonds'), card(9, 'hearts'), card(4, 'spades'), card(3, 'clubs')],
    )
    let state = createPoker(seats(3), rng, deck)
    state.players[0].chips = 100
    state.players[1].chips = 290
    state.players[2].chips = 980
    expect(actorId(state)).toBe('ava')
    state = act(state, 'ava', { type: 'raise', to: 100 })
    state = act(state, 'ben', { type: 'raise', to: 300 })
    // Cho is the only one left with chips behind: calling ends the betting.
    state = act(state, 'cho', { type: 'call' })
    expect(state.phase).toBe('complete')
    expect(state.board).toHaveLength(5)
    expect(chips(state)).toEqual([300, 400, 700])
    expect(state.result?.pots.map((pot) => [pot.amount, pot.winners])).toEqual([
      [300, ['ava']],
      [400, ['ben']],
    ])
    expect(total(state)).toBe(1400)
  })

  it('gives the side pot to the best hand among the players who paid into it', () => {
    // Shortest stack has the worst hand; the deep stacks fight for both pots.
    const deck = rig(
      [[card(2, 'spades'), card(7, 'hearts')], [card(13, 'spades'), card(13, 'hearts')], [card(14, 'spades'), card(14, 'diamonds')]],
      [card(14, 'clubs'), card(13, 'diamonds'), card(9, 'hearts'), card(4, 'spades'), card(3, 'clubs')],
    )
    let state = createPoker(seats(3), rng, deck)
    state.players[0].chips = 100
    state = act(state, 'ava', { type: 'raise', to: 100 })
    state = act(state, 'ben', { type: 'raise', to: 990 + 10 })
    state = act(state, 'cho', { type: 'call' })
    expect(state.phase).toBe('match-over')
    expect(chips(state)).toEqual([0, 0, 2100])
  })

  it('splits an exact tie and gives the odd chip to the first winner left of the button', () => {
    // Ava and Cho both play the same straight; Ben has less. Pot 99 between two winners.
    const deck = rig(
      [[card(9, 'spades'), card(2, 'hearts')], [card(3, 'spades'), card(3, 'hearts')], [card(9, 'diamonds'), card(2, 'clubs')]],
      [card(5, 'clubs'), card(6, 'diamonds'), card(7, 'hearts'), card(8, 'spades'), card(13, 'clubs')],
    )
    let state = createPoker(seats(3), rng, deck)
    state.players[0].chips = 33
    state = act(state, 'ava', { type: 'raise', to: 33 })
    state = act(state, 'ben', { type: 'call' })
    state = act(state, 'cho', { type: 'call' })
    state = checkDown(state)
    expect(state.phase).toBe('complete')
    const pot = state.result!.pots[0]
    expect(pot.amount).toBe(99)
    expect(pot.winners).toEqual(['cho', 'ava'])
    expect(pot.title).toBe('a nine-high straight')
    expect(chips(state)).toEqual([49, 967, 967 + 50])
  })

  it('lets the board play and splits the pot', () => {
    const deck = rig(
      [[card(2, 'spades'), card(3, 'hearts')], [card(4, 'spades'), card(2, 'diamonds')]],
      [card(14, 'clubs'), card(13, 'diamonds'), card(12, 'hearts'), card(11, 'spades'), card(10, 'clubs')],
    )
    const state = checkDown(createPoker(seats(2), rng, deck))
    expect(state.result!.pots[0].winners.sort()).toEqual(['ava', 'ben'])
    expect(state.result!.pots[0].title).toBe('an ace-high straight')
    expect(chips(state)).toEqual([1000, 1000])
  })

  it('keeps betting closed after a short all-in for those who already acted', () => {
    // Ava raises to 100, Ben shoves 130 (not a full raise). Cho has not acted and may
    // re-raise; Ava already acted and may only call or fold.
    let state = createPoker(seats(3), rng)
    state.players[1].chips = 120
    state = act(state, 'ava', { type: 'raise', to: 100 })
    state = act(state, 'ben', { type: 'raise', to: 130 })
    expect(state.players[1].allIn).toBe(true)
    expect(viewPoker(state, 'cho').legal.raise).not.toBeNull()
    state = act(state, 'cho', { type: 'fold' })
    const ava = viewPoker(state, 'ava')
    expect(ava.legal.call).toBe(30)
    expect(ava.legal.raise).toBeNull()
    expect(ava.legal.allIn).toBeNull()
    const snapshot = JSON.stringify(state)
    expect(applyPoker(state, 'ava', { type: 'raise', to: 300 }, rng).ok).toBe(false)
    expect(applyPoker(state, 'ava', { type: 'raise', to: 1000 }, rng).ok).toBe(false)
    expect(JSON.stringify(state)).toBe(snapshot)
    state = act(state, 'ava', { type: 'call' })
    expect(state.phase).toBe('complete')
    expect(state.board).toHaveLength(5)
    expect(total(state)).toBe(3000 - 870)
  })

  it('reopens betting after a full raise', () => {
    let state = createPoker(seats(3), rng)
    state = act(state, 'ava', { type: 'raise', to: 100 })
    state = act(state, 'ben', { type: 'raise', to: 180 })
    state = act(state, 'cho', { type: 'fold' })
    expect(viewPoker(state, 'ava').legal.raise?.minTo).toBe(260)
  })

  it('gives the blinds to the big blind when everyone folds', () => {
    let state = createPoker(seats(4), rng)
    expect(actorId(state)).toBe('dee')
    state = act(state, 'dee', { type: 'fold' })
    state = act(state, 'ava', { type: 'fold' })
    state = act(state, 'ben', { type: 'fold' })
    expect(state.phase).toBe('complete')
    expect(chips(state)).toEqual([1000, 990, 1010, 1000])
    // Cho's big blind was only called up to 10: the other 10 goes back to her and is not won.
    expect(state.result).toEqual({ pots: [{ amount: 20, winners: ['cho'], title: '' }], revealed: {}, paid: { cho: 30 } })
    expect(state.log.slice(-2)).toEqual(['Cho gets back 10 uncalled chips.', 'Cho wins 20 chips.'])
    for (const id of ['ava', 'ben', 'dee']) {
      expect(viewPoker(state, id).seats.filter((seat) => seat.id !== id).every((seat) => seat.hole === null)).toBe(true)
    }
  })

  it('goes heads-up when a third player busts, with the button on the small blind', () => {
    const deck = rig(
      [[card(2, 'spades'), card(7, 'hearts')], [card(3, 'clubs'), card(8, 'diamonds')], [card(14, 'spades'), card(14, 'diamonds')]],
      [card(14, 'clubs'), card(13, 'diamonds'), card(9, 'hearts'), card(4, 'spades'), card(5, 'clubs')],
    )
    let state = createPoker(seats(3), rng, deck)
    state = act(state, 'ava', { type: 'raise', to: 1000 })
    state = act(state, 'ben', { type: 'fold' })
    state = act(state, 'cho', { type: 'call' })
    expect(chips(state)).toEqual([0, 990, 2010])
    expect(viewPoker(state, 'ben').seats[0].hole).toHaveLength(2)
    state = act(state, 'ben', { type: 'continue' })
    expect(state.dealer).toBe(1)
    expect(state.smallBlind).toBe(1)
    expect(state.bigBlind).toBe(2)
    expect(state.players[0].hole).toEqual([])
    expect(viewPoker(state, 'ben').seats[0].busted).toBe(true)
    expect(actorId(state)).toBe('ben')
    expect(applyPoker(state, 'ava', { type: 'fold' }, rng).ok).toBe(false)
    state = act(state, 'ben', { type: 'call' })
    state = act(state, 'cho', { type: 'check' })
    expect(state.phase).toBe('flop')
    expect(actorId(state)).toBe('cho')
    state = checkDown(state)
    state = act(state, 'cho', { type: 'continue' })
    // The button moves to Cho, who now posts the small blind; Ava stays skipped.
    expect([state.dealer, state.smallBlind, state.bigBlind]).toEqual([2, 2, 1])
  })

  it('moves the button past a busted big blind', () => {
    // Four players; Cho (big blind) busts. Next hand: button Ben, blinds Dee and Ava.
    const deck = rig(
      [[card(14, 'spades'), card(14, 'diamonds')], [card(3, 'clubs'), card(8, 'diamonds')], [card(2, 'spades'), card(7, 'hearts')], [card(4, 'clubs'), card(9, 'diamonds')]],
      [card(14, 'clubs'), card(13, 'diamonds'), card(9, 'hearts'), card(4, 'spades'), card(5, 'clubs')],
    )
    let state = createPoker(seats(4), rng, deck)
    state = act(state, 'dee', { type: 'fold' })
    state = act(state, 'ava', { type: 'raise', to: 1000 })
    state = act(state, 'ben', { type: 'fold' })
    state = act(state, 'cho', { type: 'call' })
    expect(chips(state)).toEqual([2010, 990, 0, 1000])
    state = act(state, 'dee', { type: 'continue' })
    expect([state.dealer, state.smallBlind, state.bigBlind]).toEqual([1, 3, 0])
    expect(actorId(state)).toBe('ben')
  })

  it('scores a wheel as a five-high straight that beats trips but loses to a six-high straight', () => {
    const board = [card(3, 'clubs'), card(4, 'diamonds'), card(5, 'hearts'), card(13, 'spades'), card(9, 'clubs')]
    const wheel = checkDown(createPoker(seats(2), rng, rig([[card(14, 'spades'), card(2, 'hearts')], [card(13, 'clubs'), card(13, 'hearts')]], board)))
    expect(wheel.result!.pots[0].winners).toEqual(['ava'])
    expect(wheel.result!.pots[0].title).toBe('a five-high straight')
    expect(bestOf([card(14, 'spades'), card(2, 'hearts'), ...board])).toEqual([4, 5])
    const six = checkDown(createPoker(seats(2), rng, rig([[card(14, 'spades'), card(2, 'hearts')], [card(6, 'clubs'), card(2, 'diamonds')]], board)))
    expect(six.result!.pots[0].winners).toEqual(['ben'])
  })

  it('compares kickers', () => {
    const board = [card(14, 'clubs'), card(7, 'diamonds'), card(5, 'hearts'), card(3, 'spades'), card(2, 'clubs')]
    // A-2-3-5-7 has no four, so no wheel. Ava's king kicker beats Ben's queen.
    const state = checkDown(createPoker(seats(2), rng, rig([[card(14, 'spades'), card(13, 'hearts')], [card(14, 'hearts'), card(12, 'diamonds')]], board)))
    expect(state.result!.pots[0].winners).toEqual(['ava'])
    expect(state.result!.pots[0].title).toBe('a pair of aces')
    // Two pair with the same pairs falls to the fifth card.
    const twoPair = [card(13, 'clubs'), card(13, 'diamonds'), card(8, 'hearts'), card(8, 'spades'), card(2, 'clubs')]
    const kick = checkDown(createPoker(seats(2), rng, rig([[card(12, 'spades'), card(3, 'hearts')], [card(11, 'hearts'), card(4, 'diamonds')]], twoPair)))
    expect(kick.result!.pots[0].winners).toEqual(['ava'])
    expect(kick.result!.pots[0].title).toBe('two pair, kings and eights')
  })

  it('ranks a flush above a straight', () => {
    const board = [card(9, 'hearts'), card(8, 'hearts'), card(7, 'clubs'), card(2, 'hearts'), card(13, 'spades')]
    const state = checkDown(createPoker(seats(2), rng, rig([[card(14, 'hearts'), card(3, 'hearts')], [card(10, 'spades'), card(6, 'diamonds')]], board)))
    expect(state.result!.pots[0].winners).toEqual(['ava'])
    expect(state.result!.pots[0].title).toBe('an ace-high flush')
  })

  it('names a royal flush', () => {
    const board = [card(14, 'spades'), card(13, 'spades'), card(12, 'spades'), card(2, 'hearts'), card(3, 'clubs')]
    const state = checkDown(createPoker(seats(2), rng, rig([[card(11, 'spades'), card(10, 'spades')], [card(14, 'hearts'), card(14, 'clubs')]], board)))
    expect(state.result!.pots[0].winners).toEqual(['ava'])
    expect(state.result!.pots[0].title).toBe('a royal flush')
    expect(handTitle([8, 13])).toBe('a king-high straight flush')
  })

  it('names hands the way players say them', () => {
    expect(handTitle([0, 14, 9, 7, 4, 2])).toBe('ace high')
    expect(handTitle([1, 10, 14, 5, 3])).toBe('a pair of tens')
    expect(handTitle([1, 6, 14, 5, 3])).toBe('a pair of sixes')
    expect(handTitle([2, 14, 13, 4])).toBe('two pair, aces and kings')
    expect(handTitle([3, 7, 14, 2])).toBe('three sevens')
    expect(handTitle([4, 8])).toBe('an eight-high straight')
    expect(handTitle([6, 13, 5])).toBe('kings full of fives')
    expect(handTitle([7, 9, 2])).toBe('four nines')
    expect(handName([1, 10, 14, 5, 3])).toBe('Pair of tens')
    expect(handName([5, 14, 9, 7, 4, 2])).toBe('Ace-high flush')
    expect(handShort([2, 14, 13, 4])).toBe('Two pair')
    expect(handShort([3, 7, 14, 2])).toBe('Three sevens')
  })

  it('returns an uncalled bet when everyone folds, and only counts the called part as won', () => {
    // Ava (button) shoves 1000 preflop; both blinds fold. The pot is the blinds and the 20 of hers
    // they covered; the other 980 was never called and goes straight back.
    let state = createPoker(seats(3), rng)
    state = act(state, 'ava', { type: 'raise', to: 1000 })
    expect(state.log.at(-1)).toBe('Ava goes all in for 1,000.')
    state = act(state, 'ben', { type: 'fold' })
    state = act(state, 'cho', { type: 'fold' })
    expect(state.phase).toBe('complete')
    expect(chips(state)).toEqual([1030, 990, 980])
    expect(state.result?.pots).toEqual([{ amount: 50, winners: ['ava'], title: '' }])
    expect(state.result?.paid).toEqual({ ava: 1030 })
    expect(state.log.slice(-2)).toEqual(['Ava gets back 980 uncalled chips.', 'Ava wins 50 chips.'])
  })

  it('does not ask the last player with chips to act when nobody can bet against them', () => {
    // Cho is all in for 50; Ava and Ben have matched 500 each. On the flop Ava folds:
    // Ben has nobody left to bet against and must not be able to fold the side pot away.
    let state = createPoker(seats(3), rng)
    state.players[2].chips = 30
    state = act(state, 'ava', { type: 'raise', to: 500 })
    state = act(state, 'ben', { type: 'call' })
    state = act(state, 'cho', { type: 'call' })
    expect(state.phase).toBe('flop')
    const first = actorId(state)!
    state = act(state, first, { type: 'fold' })
    expect(ACTIVE.has(state.phase)).toBe(false)
    expect(total(state)).toBe(2050)
    const winners = state.result!.pots.flatMap((pot) => pot.winners)
    expect(winners).not.toContain(first)
    expect(state.players.find((player) => player.id === first)!.chips).toBe(500)
  })

  it('keeps a side pot alive when two all-in players are left behind the betting', () => {
    // Cho and Dee are all in for 50; Ava and Ben put in 500 each. Once one of them folds
    // the other has nobody to bet against, so the hand runs out and nothing is lost.
    let state = createPoker(seats(4), rng)
    state.players[2].chips = 30
    state.players[3].chips = 50
    state = act(state, 'dee', { type: 'raise', to: 50 })
    state = act(state, 'ava', { type: 'raise', to: 500 })
    state = act(state, 'ben', { type: 'call' })
    state = act(state, 'cho', { type: 'call' })
    expect(state.phase).toBe('flop')
    expect(actorId(state)).toBe('ben')
    state = act(state, 'ben', { type: 'fold' })
    expect(ACTIVE.has(state.phase)).toBe(false)
    expect(chips(state).reduce((sum, value) => sum + value, 0)).toBe(2100)
    // Ava, the only one left in it, collects the 900-chip side pot.
    expect(state.players[0].chips).toBeGreaterThanOrEqual(1400)
  })

  it('does not ask a lone big blind to act when the small blind is all in on the blind', () => {
    let state = createPoker(seats(2), rng)
    state = act(state, 'ava', { type: 'fold' })
    // Next hand Ben has the button and the small blind, with only 10 chips left.
    state.players[1].chips = 10
    state.players[0].chips = 1990
    state = act(state, 'ava', { type: 'continue' })
    expect(state.smallBlind).toBe(1)
    expect(state.players[1].allIn).toBe(true)
    expect(state.toAct).toBeNull()
    expect(ACTIVE.has(state.phase)).toBe(false)
    expect(state.board).toHaveLength(5)
    expect(total(state)).toBe(2000)
  })

  it('rejects malformed actions without throwing', () => {
    const state = createPoker(seats(3), rng)
    for (const action of [null, undefined, 'fold', 7, [], {}, { type: 'raise', to: '100' }, { type: 'raise', to: 1e400 }]) {
      expect(applyPoker(state, 'ava', action as unknown as GameAction, rng).ok).toBe(false)
    }
  })
})
