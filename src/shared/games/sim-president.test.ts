import { settleDrops } from './president-test-kit'
/**
 * President stress test: many full games (several rounds each, with the card exchange) at every
 * table size, driven by a mix of the real bot, a random-legal player, and an adversary that also
 * fires illegal and malformed actions. Every step is checked against an independent reading of
 * the written rules and a set of invariants.
 *
 * Default run is light. For a heavy run: SIM_GAMES=2000 npx vitest run src/shared/games/sim-president.test.ts
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { chooseAction } from '../../server/bots'
import type { GameAction } from '../actions'
import { cardKey, jokers, mulberry32, shuffle, standardDeck, type Card, type Rng } from '../cards'
import { applyPresident, createPresident, viewPresident, type PresidentState } from './president'

const JOKER = 16
const TWO = 15
const CLUB3 = '3c'
const HEAVY = Number(process.env.SIM_GAMES ?? 0)
/** Games per table size. */
const GAMES = HEAVY > 0 ? Math.ceil(HEAVY / 4) : 15
const ROUNDS = 3
const ROUND_BUDGET = 600

const value = (rank: number) => (rank === JOKER ? 16 : rank === 2 ? TWO : rank)
const seatsFor = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }))

function titlesFor(n: number): string[] {
  if (n === 3) return ['President', 'Vice President', 'Asshole']
  const titles: string[] = Array(n).fill('')
  titles[0] = 'President'
  titles[1] = 'Vice President'
  titles[n - 2] = 'Vice Asshole'
  titles[n - 1] = 'Asshole'
  return titles
}

function nextHolder(state: PresidentState, from: number): number | null {
  for (let step = 1; step <= state.players.length; step++) {
    const index = (from + step) % state.players.length
    if (state.players[index].hand.length > 0) return index
  }
  return null
}

const holders = (state: PresidentState) => state.players.filter((player) => player.hand.length > 0)

/** Resolves keys against a hand: distinct, all present. */
function resolve(hand: Card[], keys: unknown): Card[] | null {
  if (!Array.isArray(keys)) return null
  if (!keys.every((key) => typeof key === 'string')) return null
  if (new Set(keys).size !== keys.length) return null
  const out: Card[] = []
  for (const key of keys) {
    const found = hand.find((card) => cardKey(card) === key)
    if (!found) return null
    out.push(found)
  }
  return out
}

/** Independent reading of the rules text: is this action legal for this player right now? */
function legal(state: PresidentState, playerId: string, action: GameAction): boolean {
  if (!action || typeof action !== 'object') return false
  if (state.phase === 'between') return action.type === 'continue'
  if (state.phase === 'give') {
    const gift = state.giveQueue[0]
    if (!gift || gift.fromId !== playerId || action.type !== 'play') return false
    const giver = state.players.find((player) => player.id === playerId)!
    const cards = resolve(giver.hand, action.cards)
    return Boolean(cards && cards.length === gift.count)
  }
  const player = state.players[state.current]
  if (!player || player.id !== playerId) return false
  if (action.type === 'pass') return Boolean(state.trick)
  if (action.type !== 'play') return false
  const cards = resolve(player.hand, action.cards)
  if (!cards || cards.length < 1 || cards.length > 4) return false
  if (!cards.every((card) => card.rank === cards[0].rank)) return false
  const joker = cards[0].rank === JOKER
  if (joker && cards.length !== 1) return false
  if (!state.trick) return true
  if (joker) return true
  const v = value(cards[0].rank)
  if (cards.length === state.trick.count && v > state.trick.rank) return true
  return v === TWO && state.trick.rank < TWO && cards.length === state.trick.count - 1
}

function subsets<T>(items: T[], max: number): T[][] {
  const out: T[][] = []
  const walk = (start: number, acc: T[]) => {
    if (acc.length) out.push([...acc])
    if (acc.length === max) return
    for (let i = start; i < items.length; i++) walk(i + 1, [...acc, items[i]])
  }
  walk(0, [])
  return out
}

/** Every same-rank set (any subset up to four), plus pass and continue. */
function candidates(state: PresidentState, playerId: string, rnd: Rng): GameAction[] {
  const player = state.players.find((item) => item.id === playerId)
  const out: GameAction[] = [{ type: 'pass' }, { type: 'continue' }]
  if (!player) return out
  if (state.phase === 'give') {
    const count = state.giveQueue[0]?.count ?? 1
    for (let i = 0; i < 6; i++) {
      const picked = shuffle(player.hand, rnd).slice(0, count)
      out.push({ type: 'play', cards: picked.map(cardKey) })
    }
    return out
  }
  const groups = new Map<number, Card[]>()
  for (const card of player.hand) groups.set(card.rank, [...(groups.get(card.rank) ?? []), card])
  for (const group of groups.values()) {
    for (const set of subsets(group, 4)) out.push({ type: 'play', cards: set.map(cardKey) })
  }
  return out
}

/** Illegal or malformed actions, some from the wrong seat. */
function nasty(state: PresidentState, rnd: Rng): { id: string; action: GameAction }[] {
  const pick = <T,>(list: T[]) => list[Math.floor(rnd() * list.length)]
  const current = state.players[state.current]
  const actorId = state.phase === 'give' ? state.giveQueue[0]?.fromId ?? current.id : current.id
  const actor = state.players.find((player) => player.id === actorId)!
  const others = state.players.filter((player) => player.id !== actorId)
  const other = pick(others)
  const hand = actor.hand
  const out: { id: string; action: GameAction }[] = []
  const play = (cards: unknown) => ({ type: 'play', cards }) as unknown as GameAction
  // Wrong player, ghost player, someone who is already out.
  if (other.hand.length) out.push({ id: other.id, action: play([cardKey(pick(other.hand))]) })
  out.push({ id: other.id, action: { type: 'pass' } })
  out.push({ id: 'ghost', action: play(hand.length ? [cardKey(hand[0])] : []) })
  const outPlayer = state.players.find((player) => player.hand.length === 0)
  if (outPlayer) out.push({ id: outPlayer.id, action: { type: 'pass' } })
  // Cards that are not in the hand.
  if (other.hand.length) out.push({ id: actorId, action: play([cardKey(pick(other.hand))]) })
  out.push({ id: actorId, action: play(['99x']) })
  // Mixed ranks, jokers in sets, duplicates, empty, too many.
  const byRank = new Map<number, Card[]>()
  for (const card of hand) byRank.set(card.rank, [...(byRank.get(card.rank) ?? []), card])
  const ranks = [...byRank.keys()]
  if (ranks.length >= 2) out.push({ id: actorId, action: play([cardKey(byRank.get(ranks[0])![0]), cardKey(byRank.get(ranks[1])![0])]) })
  const joker = hand.find((card) => card.rank === JOKER)
  const plain = hand.find((card) => card.rank !== JOKER)
  if (joker && plain) out.push({ id: actorId, action: play([cardKey(joker), cardKey(plain)]) })
  if (hand.filter((card) => card.rank === JOKER).length === 2) out.push({ id: actorId, action: play(['16h', '16s']) })
  if (hand.length) out.push({ id: actorId, action: play([cardKey(hand[0]), cardKey(hand[0])]) })
  out.push({ id: actorId, action: play([]) })
  if (hand.length >= 5) out.push({ id: actorId, action: play(hand.slice(0, 5).map(cardKey)) })
  // Wrong counts / too low on a pile.
  if (state.trick) {
    for (const group of byRank.values()) {
      if (group.length >= state.trick.count + 1) out.push({ id: actorId, action: play(group.slice(0, state.trick.count + 1).map(cardKey)) })
      if (group.length >= state.trick.count && value(group[0].rank) <= state.trick.rank) {
        out.push({ id: actorId, action: play(group.slice(0, state.trick.count).map(cardKey)) })
      }
    }
  }
  // Pass on the lead, continue mid-hand, actions from other games.
  out.push({ id: actorId, action: { type: 'pass' } })
  out.push({ id: actorId, action: { type: 'continue' } })
  out.push({ id: actorId, action: { type: 'raise', to: 5 } as GameAction })
  out.push({ id: actorId, action: { type: 'bogus' } as unknown as GameAction })
  // Malformed payloads.
  out.push({ id: actorId, action: { type: 'play' } as unknown as GameAction })
  out.push({ id: actorId, action: play('3c') })
  out.push({ id: actorId, action: play([null, 5]) })
  out.push({ id: actorId, action: play({ length: 1 }) })
  if (state.phase === 'give') {
    const count = state.giveQueue[0]?.count ?? 1
    out.push({ id: actorId, action: play(hand.slice(0, count + 1).map(cardKey)) })
    if (count > 1) out.push({ id: actorId, action: play(hand.slice(0, count - 1).map(cardKey)) })
  }
  return out
}

interface Ledger {
  played: Set<string>
  pile: Set<string>
  dealt: number[]
}

function fail(message: string): never {
  throw new Error(message)
}

function check(cond: unknown, message: string) {
  if (!cond) fail(message)
}

/** Invariants that hold after every step. */
function checkState(state: PresidentState, ledger: Ledger) {
  const n = state.players.length
  // Every card exactly once across hands and the round's played cards.
  const keys = [...state.players.flatMap((player) => player.hand.map(cardKey)), ...ledger.played]
  check(keys.length === 54, `card count ${keys.length}`)
  check(new Set(keys).size === 54, 'duplicate card')
  const full = new Set([...standardDeck(), ...jokers()].map(cardKey))
  check(keys.every((key) => full.has(key)), 'unknown card')
  if (state.trick) check(state.trick.cards.every((card) => ledger.played.has(cardKey(card))), 'trick card not played')

  // Finishing order: unique, out players are exactly the finished ones while play is on.
  check(new Set(state.finished).size === state.finished.length, 'finished duplicate')
  if (state.phase === 'play') {
    for (const player of state.players) {
      check(player.hand.length === 0 ? state.finished.includes(player.id) : !state.finished.includes(player.id), `finished mismatch ${player.id}`)
    }
    check(holders(state).length >= 2, 'play phase with fewer than two holders')
    const current = state.players[state.current]
    check(current && current.hand.length > 0, 'current player has no cards')
    if (state.needClubThree) check(!state.trick && current.hand.some((card) => cardKey(card) === CLUB3), '3 of clubs lead by someone without it')
    if (state.trick) check(state.trick.cards.length === state.trick.count, 'trick count mismatch')
  }
  if (state.phase === 'give') {
    const gift = state.giveQueue[0]
    check(gift, 'give phase without a gift')
    check(state.players[state.current].id === gift.fromId, 'give phase current is not the giver')
  }
  if (state.phase === 'between') {
    check(holders(state).length === 1, `between with ${holders(state).length} holders`)
    check(state.finished.length === n, 'finished incomplete')
    const titles = titlesFor(n)
    state.finished.forEach((id, index) => {
      check(state.players.find((player) => player.id === id)!.title === titles[index], `title ${id}`)
    })
    check(state.players[state.players.findIndex((p) => p.hand.length > 0)].id === state.finished[n - 1], 'last holder is not last place')
  }

  // Views: own hand only, exactly one seat may act, bots agree.
  let acting = 0
  for (const player of state.players) {
    const view = viewPresident(state, player.id)
    check(
      JSON.stringify(view.yourHand.map(cardKey).sort()) === JSON.stringify(player.hand.map(cardKey).sort()),
      `view hand mismatch ${player.id}`,
    )
    const { yourHand: _h, trick: _t, log: _l, note: _n, series, seats, cleared, swaps, ...rest } = view
    // The swap shows cards only to the two players in each trade.
    ;(state.swaps ?? []).forEach((swap, index) => {
      if (!swap.ids.includes(player.id)) check(swaps[index]?.cards === null, `swap shows ${player.id} cards from someone else's trade`)
    })
    // The pile that last cleared was on the table for everyone.
    if (cleared) check(Boolean(state.cleared) && sortKeys(cleared.cards) === sortKeys(state.cleared!.cards), 'cleared pile mismatch')
    check(!JSON.stringify(rest).includes('suit'), `view for ${player.id} carries cards`)
    // A seat shows only what it played on this pile, which everyone has seen.
    const onPile = new Set((state.pile ?? []).flatMap((play) => play.cards.map(cardKey)))
    for (const seat of seats) for (const card of seat.played ?? []) check(onPile.has(cardKey(card)), `seat ${seat.id} shows ${cardKey(card)} that is not on the pile`)
    // A series names only your own dropped card.
    if (series?.mine) check(Boolean(state.series?.drops.some((drop) => drop.playerId === player.id && drop.cards.map(cardKey).join() === series.mine!.map(cardKey).join())), `series shows a card ${player.id} did not drop`)
    if (view.trick) check(JSON.stringify(view.trick.cards) === JSON.stringify(state.trick?.cards), 'view trick mismatch')
    view.seats.forEach((seat, index) => check(seat.cards === state.players[index].hand.length, 'seat count'))
    if (view.canPlay) acting += 1
    if (view.canPass) check(view.canPlay && state.trick, 'canPass without a pile')
    const bot = chooseAction(view)
    if (state.phase === 'between') check(bot?.type === 'continue', 'bot does not continue')
    else if (!view.canPlay) check(bot === null, `bot acts out of turn for ${player.id}`)
    if (view.canPlay && state.phase === 'play') check(player.hand.length > 0, 'asked to act with no cards')
  }
  check(acting === (state.phase === 'between' ? 0 : 1), `${acting} seats can act in ${state.phase}`)
  check(viewPresident(state, 'ghost').yourHand.length === 0, 'ghost sees cards')
}

/** Replays the deal the engine will make with this seed. */
function replayDeal(n: number, seed: number): Card[][] {
  const cards = shuffle([...standardDeck(), ...jokers()], mulberry32(seed))
  const hands: Card[][] = Array.from({ length: n }, () => [])
  cards.forEach((card, index) => hands[index % n].push(card))
  return hands
}

const sortKeys = (cards: Card[]) => cards.map(cardKey).sort().join(',')

/** Checks one accepted step against the rules. */
function checkStep(prev: PresidentState, next: PresidentState, actorId: string, action: GameAction, ledger: Ledger, seed: number) {
  const n = prev.players.length
  const pIndex = (state: PresidentState, id: string) => state.players.findIndex((player) => player.id === id)
  if (action.type === 'continue') {
    check(prev.phase === 'between', 'continue outside between')
    check(next.round === prev.round + 1, 'round did not advance')
    ledger.played.clear()
    ledger.pile.clear()
    const dealt = replayDeal(n, seed)
    ledger.dealt = dealt.map((hand) => hand.length)
    // Exchange: Asshole's two best to the President; with 4+, Vice Asshole's best to the Vice President.
    const expected = dealt.map((hand) => [...hand])
    const byTitle = (title: string) => prev.players.findIndex((player) => player.title === title)
    const best = (hand: Card[], count: number) => [...hand].sort((a, b) => value(b.rank) - value(a.rank)).slice(0, count)
    const move = (from: number, to: number, count: number) => {
      const given = best(expected[from], count)
      const gone = new Set(given.map(cardKey))
      expected[from] = expected[from].filter((card) => !gone.has(cardKey(card)))
      expected[to].push(...given)
    }
    const president = byTitle('President')
    move(byTitle('Asshole'), president, 2)
    if (n >= 4) move(byTitle('Vice Asshole'), byTitle('Vice President'), 1)
    next.players.forEach((player, index) => check(sortKeys(player.hand) === sortKeys(expected[index]), `exchange hand ${player.id}`))
    check(next.phase === 'give', 'no give phase after a titled round')
    const queue = next.giveQueue.map((gift) => `${gift.fromId}>${gift.toId}:${gift.count}`)
    const want = [`${prev.players[president].id}>${prev.players[byTitle('Asshole')].id}:2`]
    if (n >= 4) want.push(`${prev.players[byTitle('Vice President')].id}>${prev.players[byTitle('Vice Asshole')].id}:1`)
    check(JSON.stringify(queue) === JSON.stringify(want), `give queue ${queue}`)
    check(next.leadId === prev.finished[0], 'President does not lead')
    return
  }
  if (prev.phase === 'give') {
    const gift = prev.giveQueue[0]
    const from = pIndex(prev, gift.fromId)
    const to = pIndex(prev, gift.toId)
    const keys = new Set((action as { cards: string[] }).cards)
    check(sortKeys(next.players[from].hand) === sortKeys(prev.players[from].hand.filter((card) => !keys.has(cardKey(card)))), 'giver hand')
    check(next.players[to].hand.length === prev.players[to].hand.length + gift.count, 'receiver hand')
    if (next.giveQueue.length === 0) {
      check(next.phase === 'play', 'play did not open after the exchange')
      check(next.players[next.current].id === next.leadId, 'President is not on lead')
      check(!next.needClubThree, '3 of clubs demanded after round 1')
      next.players.forEach((player, index) => check(player.hand.length === ledger.dealt[index], 'hand size after exchange'))
    }
    return
  }
  check(prev.phase === 'play', 'action outside play')
  check(JSON.stringify(next.finished.slice(0, prev.finished.length)) === JSON.stringify(prev.finished), 'finished order rewritten')
  const actor = pIndex(prev, actorId)
  check(!ledger.pile.has(actorId) || !prev.trick, `${actorId} acted twice on one pile`)
  if (!prev.trick) ledger.pile.clear()
  ledger.pile.add(actorId)
  let lastPlayer: string
  if (action.type === 'pass') {
    check(sortKeys(next.players[actor].hand) === sortKeys(prev.players[actor].hand), 'pass changed a hand')
    lastPlayer = prev.trick!.playerId
  } else {
    const keys = (action as { cards: string[] }).cards
    // A series drops a card from each player in it: each one their lowest, and gone from play.
    const drops = next.series && next.series.id !== prev.series?.id ? next.series.drops : []
    for (const drop of drops) {
      const before = prev.players[pIndex(prev, drop.playerId)].hand.filter((card) => drop.playerId !== actorId || !keys.includes(cardKey(card)))
      const lowest = Math.min(...before.map((card) => value(card.rank)))
      check(value(drop.cards[0].rank) === lowest, `${drop.playerId} dropped ${cardKey(drop.cards[0])}, not their lowest`)
      for (const card of drop.cards) ledger.played.add(cardKey(card))
    }
    const mine = drops.find((drop) => drop.playerId === actorId)
    check(
      sortKeys(next.players[actor].hand) === sortKeys(prev.players[actor].hand.filter((card) => !keys.includes(cardKey(card)) && !(mine?.cards ?? []).some((drop) => cardKey(drop) === cardKey(card)))),
      'play hand diff',
    )
    for (const key of keys) ledger.played.add(key)
    lastPlayer = actorId
    // Going out on a play records you; a series can take someone else out on the same play, after you.
    if (next.players[actor].hand.length === 0) check(next.finished.includes(actorId) || next.phase === 'between', 'out player not recorded')
    for (const drop of drops) if (next.players[pIndex(next, drop.playerId)].hand.length === 0) check(next.finished.includes(drop.playerId) || next.phase === 'between', 'player out on a drop not recorded')
    if (next.trick) check(next.trick.playerId === actorId && sortKeys(next.trick.cards) === [...keys].sort().join(','), 'trick not the play')
  }
  if (next.phase === 'between') {
    check(holders(next).length === 1, 'round ended early')
    return
  }
  check(holders(next).length >= 2, 'round should have ended')
  const isJoker = action.type === 'play' && (action as { cards: string[] }).cards[0]?.startsWith('16')
  const leader = pIndex(next, lastPlayer)
  const expectedLead = next.players[leader].hand.length > 0 ? leader : nextHolder(next, leader)
  if (isJoker) {
    check(!next.trick, 'joker did not take the pile')
    check(next.current === expectedLead, 'wrong leader after joker')
    ledger.pile.clear()
    return
  }
  if (!next.trick) {
    // Pile closed: everyone still holding cards has had their turn.
    for (const player of holders(next)) check(ledger.pile.has(player.id), `pile closed before ${player.id} acted`)
    check(next.current === expectedLead, `wrong leader after the pile: got ${next.current} want ${expectedLead}`)
    ledger.pile.clear()
  } else {
    check(next.current === nextHolder(next, actor), 'turn skipped a player')
    check(!ledger.pile.has(next.players[next.current].id), 'turn returned to someone who already acted')
  }
}

type Kind = 'bot' | 'random' | 'adversary'

interface Stats {
  games: number
  rounds: number
  steps: number
  rejected: number
  exchanges: number
  jokers: number
  twosOver: number
}

function simulate(n: number, seed: number, stats: Stats, mismatches: string[]) {
  const rnd = mulberry32(seed * 7919 + n)
  const kinds: Kind[] = Array.from({ length: n }, () => (['bot', 'random', 'adversary'] as Kind[])[Math.floor(rnd() * 3)])
  let state = createPresident(seatsFor(n), mulberry32(seed))
  const ledger: Ledger = { played: new Set(), pile: new Set(), dealt: replayDeal(n, seed).map((hand) => hand.length) }
  // Round 1: the 3 of clubs holder opens.
  check(state.needClubThree && state.players[state.current].hand.some((card) => cardKey(card) === CLUB3), 'round 1 opener')
  checkState(state, ledger)
  stats.games += 1
  let roundSteps = 0
  let rounds = 0
  const where = () => `n=${n} seed=${seed} round=${state.round} step=${roundSteps}`
  const tryApply = (id: string, action: GameAction, rng: Rng = rnd) => {
    const before = JSON.stringify(state)
    let result
    try {
      result = applyPresident(state, id, action, rng)
      if (result.ok) result = { ok: true as const, state: settleDrops(result.state) }
    } catch (error) {
      fail(`${where()} applyPresident threw on ${id} ${JSON.stringify(action)}: ${(error as Error).message}`)
    }
    check(JSON.stringify(state) === before, `${where()} input state mutated`)
    return result
  }

  while (rounds < ROUNDS) {
    check(roundSteps++ < ROUND_BUDGET, `${where()} round did not finish`)
    if (state.phase === 'between') {
      rounds += 1
      stats.rounds += 1
      if (rounds >= ROUNDS) break
      const id = state.players[Math.floor(rnd() * n)].id
      // Nothing but continue is accepted between hands.
      for (const action of candidates(state, id, rnd)) {
        if (action.type === 'continue') continue
        const result = tryApply(id, action)
        check(!result.ok, `${where()} accepted ${JSON.stringify(action)} between hands`)
      }
      const dealSeed = seed * 31 + rounds
      const result = tryApply(id, { type: 'continue' }, mulberry32(dealSeed))
      check(result.ok, `${where()} continue rejected`)
      if (!result.ok) return
      checkStep(state, result.state, id, { type: 'continue' }, ledger, dealSeed)
      state = result.state
      stats.exchanges += 1
      roundSteps = 0
      checkState(state, ledger)
      continue
    }
    const actorId = state.phase === 'give' ? state.giveQueue[0].fromId : state.players[state.current].id
    const seat = state.players.findIndex((player) => player.id === actorId)
    const kind = kinds[seat]
    const options = candidates(state, actorId, rnd)
    const legalOptions = options.filter((action) => legal(state, actorId, action))
    check(legalOptions.length > 0, `${where()} ${actorId} has no legal action`)

    if (kind === 'adversary' || rnd() < 0.15) {
      // A random handful each turn keeps the default run quick; the heavy run sees them all.
      const all = nasty(state, rnd)
      const fired = HEAVY > 0 ? all : shuffle(all, rnd).slice(0, 6)
      for (const { id, action } of fired) {
        const result = tryApply(id, action)
        const want = legal(state, id, action)
        if (result.ok !== want) mismatches.push(`${where()} ${id} ${JSON.stringify(action)} engine=${result.ok} rules=${want}${result.ok ? '' : ` (${result.error})`}`)
        if (!result.ok) stats.rejected += 1
      }
    }
    // Spot-check the engine against the rules on a sample of candidate moves.
    for (let i = 0; i < 3; i++) {
      const action = options[Math.floor(rnd() * options.length)]
      const result = tryApply(actorId, action)
      const want = legal(state, actorId, action)
      if (result.ok !== want) mismatches.push(`${where()} ${actorId} ${JSON.stringify(action)} engine=${result.ok} rules=${want}${result.ok ? '' : ` (${result.error})`}`)
    }

    let action: GameAction
    if (kind === 'bot') {
      const bot = chooseAction(viewPresident(state, actorId))
      check(bot, `${where()} bot returned nothing on its turn`)
      action = bot!
      if (!legal(state, actorId, action)) {
        mismatches.push(`${where()} BOT illegal ${JSON.stringify(action)}`)
        action = legalOptions[Math.floor(rnd() * legalOptions.length)]
      }
    } else {
      action = legalOptions[Math.floor(rnd() * legalOptions.length)]
    }
    const result = tryApply(actorId, action)
    if (!result.ok) {
      mismatches.push(`${where()} legal move rejected ${actorId} ${JSON.stringify(action)}: ${result.error}`)
      return
    }
    if (action.type === 'play' && state.phase === 'play') {
      if (action.cards[0].startsWith('16')) stats.jokers += 1
      else if (state.trick && action.cards.length === state.trick.count - 1) stats.twosOver += 1
    }
    try {
      checkStep(state, result.state, actorId, action, ledger, 0)
      state = result.state
      checkState(state, ledger)
    } catch (error) {
      fail(`${where()} after ${actorId} ${JSON.stringify(action)}: ${(error as Error).message}`)
    }
    stats.steps += 1
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('president simulation', () => {
  for (const n of [3, 4, 5, 6]) {
    it(`plays ${GAMES} multi-round games with ${n} players without breaking a rule`, async () => {
      const stats: Stats = { games: 0, rounds: 0, steps: 0, rejected: 0, exchanges: 0, jokers: 0, twosOver: 0 }
      const mismatches: string[] = []
      for (let game = 0; game < GAMES; game++) {
        const seed = 1000 * n + game
        vi.spyOn(Math, 'random').mockImplementation(mulberry32(seed ^ 0x5eed))
        simulate(n, seed, stats, mismatches)
        vi.restoreAllMocks()
        if (mismatches.length > 20) break
        // Let the vitest worker breathe on long heavy runs.
        if (game % 50 === 49) await new Promise((resolve) => setTimeout(resolve, 0))
      }
      expect(mismatches.slice(0, 20)).toEqual([])
      expect(stats.rounds).toBe(GAMES * ROUNDS)
      expect(stats.exchanges).toBe(GAMES * (ROUNDS - 1))
      expect(stats.rejected).toBeGreaterThan(0)
      expect(stats.jokers).toBeGreaterThan(0)
      if (process.env.SIM_VERBOSE) console.log(n, stats)
    }, HEAVY > 0 ? 3_600_000 : 30_000)
  }
})

// ---------------------------------------------------------------------------------------------
// Targeted edge cases.

function c(key: string): Card {
  const suit = ({ c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' } as const)[key.slice(-1) as 'c' | 'd' | 'h' | 's']
  return { rank: Number(key.slice(0, -1)), suit }
}

/** A hand in progress with fixed cards. Unused cards are treated as already played. */
function table(hands: string[][], opts: Partial<PresidentState> = {}): PresidentState {
  const state = createPresident(seatsFor(hands.length), mulberry32(1))
  state.players.forEach((player, index) => {
    player.hand = hands[index].map(c)
    player.title = ''
  })
  Object.assign(state, {
    current: 0,
    trick: null,
    passed: [],
    acted: [],
    finished: [],
    phase: 'play',
    round: 2,
    leadId: null,
    needClubThree: false,
    giveQueue: [],
    ...opts,
  })
  return state
}

function act(state: PresidentState, id: string, action: GameAction): PresidentState {
  const result = applyPresident(state, id, action, mulberry32(3))
  if (!result.ok) throw new Error(`${id} ${JSON.stringify(action)}: ${result.error}`)
  return result.state
}

function rejects(state: PresidentState, id: string, action: GameAction) {
  const before = JSON.stringify(state)
  const result = applyPresident(state, id, action, mulberry32(3))
  expect(result.ok).toBe(false)
  expect(JSON.stringify(state)).toBe(before)
}

const play = (...cards: string[]): GameAction => ({ type: 'play', cards })
const pass: GameAction = { type: 'pass' }
const turnOf = (state: PresidentState) => state.players[state.current].id

describe('president edge cases', () => {
  it('a joker lead takes the pile and the same player leads again', () => {
    let state = table([['16h', '5c', '9c'], ['6c', '7c'], ['8c', '10c']])
    state = act(state, 'p0', play('16h'))
    expect(state.trick).toBeNull()
    expect(turnOf(state)).toBe('p0')
    rejects(state, 'p0', pass)
    state = act(state, 'p0', play('5c'))
    expect(turnOf(state)).toBe('p1')
  })

  it('a joker on a pair takes the pile', () => {
    let state = table([['5c', '5d', '9c'], ['16s', '7c'], ['8c', '8d', '10c']])
    state = act(state, 'p0', play('5c', '5d'))
    state = act(state, 'p1', play('16s'))
    expect(state.trick).toBeNull()
    expect(turnOf(state)).toBe('p1')
  })

  it('two jokers never go down together, but each takes a pile', () => {
    let state = table([['16h', '16s', '4c'], ['6c', '7c'], ['8c', '10c']])
    rejects(state, 'p0', play('16h', '16s'))
    rejects(state, 'p0', play('16h', '4c'))
    state = act(state, 'p0', play('16h'))
    state = act(state, 'p0', play('16s'))
    expect(turnOf(state)).toBe('p0')
    expect(state.players[0].hand.map(cardKey)).toEqual(['4c'])
  })

  it('a joker answers a joker-less pile even after 2s', () => {
    let state = table([['9c', '9d', '4c'], ['2c', '7c'], ['16h', '10c']])
    state = act(state, 'p0', play('9c', '9d'))
    state = act(state, 'p1', play('2c'))
    expect(state.trick?.count).toBe(1)
    state = act(state, 'p2', play('16h'))
    expect(turnOf(state)).toBe('p2')
  })

  it('2s beat bigger sets with one fewer, and only then', () => {
    const base = [['9c', '9d', '9h', '9s', '4c'], ['2c', '2d', '2h', '7c', '7d'], ['8c', '10c']]
    // Four 9s: three 2s beat it, two do not.
    let state = act(table(base), 'p0', play('9c', '9d', '9h', '9s'))
    rejects(state, 'p1', play('2c', '2d'))
    rejects(state, 'p1', play('2c'))
    expect(applyPresident(state, 'p1', play('2c', '2d', '2h'), mulberry32(1)).ok).toBe(true)
    // Three 9s: two 2s.
    state = act(table(base), 'p0', play('9c', '9d', '9h'))
    rejects(state, 'p1', play('2c'))
    rejects(state, 'p1', play('2c', '2d', '2h', '7c'))
    state = act(state, 'p1', play('2c', '2d'))
    expect(state.trick).toMatchObject({ count: 2, rank: TWO })
    // Pair: one 2; a pair of 2s is also just a higher pair.
    state = act(table(base), 'p0', play('9c', '9d'))
    expect(applyPresident(state, 'p1', play('2c', '2d'), mulberry32(1)).ok).toBe(true)
    state = act(state, 'p1', play('2c'))
    // Nothing but a joker beats a single 2.
    rejects(state, 'p2', play('10c'))
  })

  it('a single 2 never beats a pair of 2s', () => {
    let state = table([['2c', '2d', '4c'], ['2h', '7c'], ['8c', '10c']])
    state = act(state, 'p0', play('2c', '2d'))
    rejects(state, 'p1', play('2h'))
  })

  it('the 3 of clubs opener starts and may lead anything', () => {
    const state = createPresident(seatsFor(4), mulberry32(42))
    const opener = state.players[state.current]
    expect(opener.hand.some((card) => cardKey(card) === CLUB3)).toBe(true)
    const custom = table(
      [
        ['3c', '3d', '3h', '9c'],
        ['3s', '7c'],
        ['8c', '10c'],
      ],
      { needClubThree: true, round: 1 },
    )
    rejects(custom, 'p1', play('3s'))
    for (const set of [['3c'], ['3c', '3d'], ['3d', '3h'], ['9c']]) {
      const next = act(custom, 'p0', play(...set))
      expect(next.needClubThree).toBe(false)
    }
  })

  it('a player going out on the last play of a pile passes the lead on', () => {
    // p0 leads, p1 passes, p2 goes out with the last play; p3 then passes and the pile clears.
    let state = table([['5c', '9c'], ['4c', '6c'], ['7c'], ['4d', '8d']])
    state = act(state, 'p0', play('5c'))
    state = act(state, 'p1', pass)
    state = act(state, 'p2', play('7c'))
    expect(state.finished).toEqual(['p2'])
    state = act(state, 'p3', pass)
    expect(state.trick).toBeNull()
    expect(turnOf(state)).toBe('p3')
  })

  it('when the last turn on a pile goes out, the next seat with cards leads', () => {
    let state = table([['5c', '9c'], ['4c', '6c'], ['7c', '4h'], ['8d']])
    state = act(state, 'p0', play('5c'))
    state = act(state, 'p1', pass)
    state = act(state, 'p2', pass)
    state = act(state, 'p3', play('8d'))
    expect(state.trick).toBeNull()
    expect(state.finished).toEqual(['p3'])
    expect(turnOf(state)).toBe('p0')
  })

  it('everyone passing hands the lead back with a fresh pile', () => {
    let state = table([['5c', '9c'], ['4c', '6c'], ['3d', '4h'], ['3h', '4d']])
    state = act(state, 'p0', play('9c'))
    for (const id of ['p1', 'p2', 'p3']) state = act(state, id, pass)
    expect(state.trick).toBeNull()
    expect(turnOf(state)).toBe('p0')
    rejects(state, 'p0', pass)
    expect(state.acted).toEqual([])
  })

  it('going out with a joker clears the pile and the next seat with cards leads', () => {
    // p0 holds only a joker and plays it on a pile.
    let state = table([['16h'], ['4c', '6c'], ['3d', '4h']], { current: 1 })
    state = act(state, 'p1', play('4c'))
    state = act(state, 'p2', pass)
    state = act(state, 'p0', play('16h'))
    expect(state.finished).toEqual(['p0'])
    expect(state.trick).toBeNull()
    expect(turnOf(state)).toBe('p1')
  })

  it('a joker as the last card of the last two players ends the round', () => {
    let state = table([[], ['16h'], ['3d', '4h']], { current: 1, finished: ['p0'] })
    state = act(state, 'p1', play('16h'))
    expect(state.phase).toBe('between')
    expect(state.finished).toEqual(['p0', 'p1', 'p2'])
    expect(state.players.map((player) => player.title)).toEqual(['President', 'Vice President', 'Asshole'])
  })

  it('last two players: alternate until one goes out, then titles and continue', () => {
    let state = table([[], ['5c', '9c'], [], ['4c', '8c']], { current: 1, finished: ['p0', 'p2'] })
    state = act(state, 'p1', play('5c'))
    expect(turnOf(state)).toBe('p3')
    state = act(state, 'p3', play('8c'))
    expect(state.trick).toBeNull() // p1 already acted: pile clears, p3 played last and leads.
    expect(turnOf(state)).toBe('p3')
    state = act(state, 'p3', play('4c'))
    expect(state.phase).toBe('between')
    expect(state.finished).toEqual(['p0', 'p2', 'p3', 'p1'])
    expect(state.players.map((player) => player.title)).toEqual(['President', 'Asshole', 'Vice President', 'Vice Asshole'])
    rejects(state, 'p1', pass)
    rejects(state, 'p1', play('9c'))
    state = act(state, 'p1', { type: 'continue' })
    expect(state.phase).toBe('give')
    expect(state.giveQueue.map((gift) => [gift.fromId, gift.toId, gift.count])).toEqual([
      ['p0', 'p1', 2],
      ['p2', 'p3', 1],
    ])
  })

  it('exchange with three players: only the Asshole and President swap, two cards', () => {
    let state = table([[], ['9c', '4c'], ['5c']], { finished: ['p0'], current: 2 })
    state = act(state, 'p2', play('5c'))
    expect(state.phase).toBe('between')
    expect(state.players.map((player) => player.title)).toEqual(['President', 'Asshole', 'Vice President'])
    // Make p2 President to check the swap does not depend on seat order.
    state.finished = ['p2', 'p0', 'p1']
    state.players.forEach((player) => (player.title = titlesFor(3)[state.finished.indexOf(player.id)]))
    const seed = 77
    const result = applyPresident(state, 'p0', { type: 'continue' }, mulberry32(seed))
    if (!result.ok) throw new Error(result.error)
    const dealt = replayDeal(3, seed)
    const s = result.state
    expect(s.giveQueue).toEqual([{ fromId: 'p2', toId: 'p1', count: 2 }])
    expect(s.players[0].hand.length).toBe(dealt[0].length) // VP untouched
    expect(sortKeys(s.players[0].hand)).toBe(sortKeys(dealt[0]))
    expect(s.players[2].hand.length).toBe(dealt[2].length + 2)
    expect(s.players[1].hand.length).toBe(dealt[1].length - 2)
    const top = Math.max(...s.players[1].hand.map((card) => value(card.rank)))
    const given = s.players[2].hand.filter((card) => !dealt[2].some((own) => cardKey(own) === cardKey(card)))
    expect(given.every((card) => value(card.rank) >= top)).toBe(true)
    // Only the President may give back, exactly two of their own cards.
    rejects(s, 'p1', play(cardKey(s.players[1].hand[0])))
    rejects(s, 'p2', play(cardKey(s.players[2].hand[0])))
    rejects(s, 'p2', pass)
    const back = act(s, 'p2', play(cardKey(s.players[2].hand[0]), cardKey(s.players[2].hand[1])))
    expect(back.phase).toBe('play')
    expect(turnOf(back)).toBe('p2')
    expect(back.needClubThree).toBe(false)
    expect(back.players.map((player) => player.hand.length)).toEqual(dealt.map((hand) => hand.length))
  })

  it('exchange with five players: the middle seat keeps its cards', () => {
    const state = table([[], [], [], [], ['9c']], { phase: 'between', finished: ['p3', 'p1', 'p0', 'p2', 'p4'] })
    const titles = titlesFor(5)
    state.finished.forEach((id, index) => (state.players[Number(id.slice(1))].title = titles[index]))
    const result = applyPresident(state, 'p4', { type: 'continue' }, mulberry32(5))
    if (!result.ok) throw new Error(result.error)
    const dealt = replayDeal(5, 5)
    expect(sortKeys(result.state.players[0].hand)).toBe(sortKeys(dealt[0]))
    expect(result.state.giveQueue).toEqual([
      { fromId: 'p3', toId: 'p4', count: 2 },
      { fromId: 'p1', toId: 'p2', count: 1 },
    ])
    let s = act(result.state, 'p3', play(...result.state.players[3].hand.slice(0, 2).map(cardKey)))
    expect(s.phase).toBe('give')
    rejects(s, 'p1', play(...s.players[1].hand.slice(0, 2).map(cardKey)))
    s = act(s, 'p1', play(cardKey(s.players[1].hand[0])))
    expect(s.phase).toBe('play')
    expect(turnOf(s)).toBe('p3')
  })

  it('never throws on a play with no card list', () => {
    const state = table([['5c', '9c'], ['4c', '6c'], ['3d', '4h']])
    for (const action of [{ type: 'play' }, { type: 'play', cards: '5c' }, { type: 'play', cards: [null] }] as unknown as GameAction[]) {
      expect(() => applyPresident(state, 'p0', action, mulberry32(1))).not.toThrow()
      expect(applyPresident(state, 'p0', action, mulberry32(1)).ok).toBe(false)
    }
    const giving = { ...table([['5c', '9c'], ['4c', '6c'], ['3d', '4h']]), phase: 'give' as const, giveQueue: [{ fromId: 'p0', toId: 'p1', count: 1 }] }
    expect(() => applyPresident(giving, 'p0', { type: 'play' } as unknown as GameAction, mulberry32(1))).not.toThrow()
  })
})
