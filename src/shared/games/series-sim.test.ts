import { settleDrops } from './president-test-kit'
/**
 * Long President runs under the series rule: bots and random-legal players, 3 to 6 seats, several
 * rounds each. Every step checks card accounting (hands + played + dropped = 54), that bots only
 * make legal moves, that every round ends, and that each series matches an independent reading of
 * the rule. Heavy run: AGENT_SIM_GAMES=2000 npx vitest run src/shared/games/agent-series-sim.test.ts
 */
import { describe, expect, it } from 'vitest'
import { chooseAction } from '../../server/bots'
import type { GameAction } from '../actions'
import { cardKey, jokers, mulberry32, standardDeck, type Card, type Rng } from '../cards'
import { applyPresident, createPresident, viewPresident, type PresidentState } from './president'

const GAMES = Number(process.env.AGENT_SIM_GAMES ?? 200)
const ROUNDS = 4
const BUDGET = 800
const value = (rank: number) => (rank === 16 ? 16 : rank === 2 ? 15 : rank)
const seatsFor = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }))
const ALL = new Set([...standardDeck(), ...jokers()].map(cardKey))

/** Every legal play or pass for the current player. */
function legalActions(state: PresidentState): GameAction[] {
  const player = state.players[state.current]
  const out: GameAction[] = []
  if (state.trick) out.push({ type: 'pass' })
  const groups = new Map<number, Card[]>()
  for (const card of player.hand) groups.set(card.rank, [...(groups.get(card.rank) ?? []), card])
  for (const [rank, cards] of groups) {
    const v = value(rank)
    for (let k = 1; k <= Math.min(4, cards.length); k++) {
      if (rank === 16 && k > 1) continue
      const play = { type: 'play', cards: cards.slice(0, k).map(cardKey) } as GameAction
      if (!state.trick || rank === 16) out.push(play)
      else if (k === state.trick.count && v > state.trick.rank) out.push(play)
      else if (v === 15 && state.trick.rank < 15 && k === state.trick.count - 1) out.push(play)
    }
  }
  return out
}

/** The rule as written: the run at the end of the pile with one count and one positive step. */
function expectedMakers(pile: { playerId: string; rank: number; count: number }[]): string[] {
  if (pile.length < 3) return []
  const last = pile.length - 1
  const step = pile[last].rank - pile[last - 1].rank
  if (step <= 0) return []
  let start = last
  while (start > 0 && pile[start - 1].count === pile[last].count && pile[start].rank - pile[start - 1].rank === step) start--
  const run = pile.slice(start)
  if (run.length < 3) return []
  return run.length === 3 ? [...new Set(run.map((play) => play.playerId))] : [run[run.length - 1].playerId]
}

interface Stats { rounds: number; series: number; extensions: number; multiOut: number; emptyEnds: number; seriesOuts: number; maxSteps: number }

function game(n: number, seed: number, mode: 'bots' | 'mixed', stats: Stats) {
  const rnd: Rng = mulberry32(seed * 977 + n)
  const kinds = Array.from({ length: n }, (_, i) => (mode === 'bots' ? 'bot' : i % 2 ? 'bot' : 'random'))
  let state = createPresident(seatsFor(n), mulberry32(seed))
  const where = () => `n=${n} seed=${seed} mode=${mode} round=${state.round}`
  let played = new Set<string>()
  let dropped = new Set<string>()
  let rounds = 0
  let steps = 0
  const account = () => {
    const keys = [...state.players.flatMap((player) => player.hand.map(cardKey)), ...played, ...dropped]
    if (keys.length !== 54 || new Set(keys).size !== 54 || !keys.every((key) => ALL.has(key))) throw new Error(`${where()} accounting: ${keys.length} cards, ${new Set(keys).size} distinct`)
  }
  account()
  while (rounds < ROUNDS) {
    if (++steps > BUDGET) throw new Error(`${where()} round did not finish in ${BUDGET} steps`)
    if (state.phase === 'between') {
      rounds++
      stats.rounds++
      if (state.players.every((player) => player.hand.length === 0)) stats.emptyEnds++
      if (state.finished.length !== n || new Set(state.finished).size !== n) throw new Error(`${where()} finished ${state.finished}`)
      if (rounds >= ROUNDS) break
      const step = applyPresident(state, state.players[0].id, { type: 'continue' }, mulberry32(seed * 31 + rounds))
      if (!step.ok) throw new Error(`${where()} continue: ${step.error}`)
      state = step.state
      if (state.series != null || (state.pile ?? []).length) throw new Error(`${where()} pile/series not reset on continue`)
      played = new Set()
      dropped = new Set()
      stats.maxSteps = Math.max(stats.maxSteps, steps)
      steps = 0
      account()
      continue
    }
    const actorId = state.phase === 'give' ? state.giveQueue[0].fromId : state.players[state.current].id
    const seat = state.players.findIndex((player) => player.id === actorId)
    const view = viewPresident(state, actorId)
    // Nobody else may act, and bots for other seats stay quiet.
    for (const player of state.players) {
      if (player.id === actorId) continue
      if (chooseAction(viewPresident(state, player.id)) !== null) throw new Error(`${where()} bot ${player.id} acts out of turn`)
    }
    let action: GameAction
    if (kinds[seat] === 'bot' || state.phase === 'give') {
      const bot = chooseAction(view)
      if (!bot) throw new Error(`${where()} bot ${actorId} stalls`)
      action = bot
      if (state.phase === 'play') {
        const shape = (option: GameAction) => (option.type === 'play' ? `${option.cards.length}x${option.cards[0]?.slice(0, -1)}` : option.type)
        const hand = new Set(state.players[seat].hand.map(cardKey))
        const own = bot.type !== 'play' || (new Set(bot.cards).size === bot.cards.length && bot.cards.every((key) => hand.has(key) && key.slice(0, -1) === bot.cards[0].slice(0, -1)))
        const legal = own && legalActions(state).some((option) => shape(option) === shape(bot))
        if (!legal) throw new Error(`${where()} bot ${actorId} illegal ${JSON.stringify(bot)} on ${JSON.stringify(state.trick)}`)
      }
    } else {
      const options = legalActions(state)
      action = options[Math.floor(rnd() * options.length)]
    }
    const prev = state
    const raw = applyPresident(prev, actorId, action, rnd)
    const step = raw.ok ? { ok: true as const, state: settleDrops(raw.state) } : raw
    if (!step.ok) throw new Error(`${where()} ${actorId} ${JSON.stringify(action)} rejected: ${step.error}`)
    const next = step.state
    if (prev.phase === 'play' && action.type === 'play') {
      for (const key of action.cards) played.add(key)
      const joker = action.cards[0].startsWith('16')
      const fresh = next.series && next.series.id !== prev.series?.id ? next.series : null
      // Independent series check.
      const pile = [...(prev.trick ? prev.pile ?? [] : []), { playerId: actorId, rank: value(Number(action.cards[0].slice(0, -1))), count: action.cards.length }]
      const makers = joker ? [] : expectedMakers(pile)
      const afterPlay = (id: string) => prev.players.find((player) => player.id === id)!.hand.filter((card) => id !== actorId || !action.cards.includes(cardKey(card)))
      // The last player holding cards keeps their last card, so a round always has a last place.
      const left = new Map(prev.players.map((player) => [player.id, afterPlay(player.id).length]))
      let holders = [...left.values()].filter((count) => count > 0).length
      const want = makers.filter((id) => {
        const count = left.get(id) ?? 0
        // As many as the plays were: a series of pairs drops two each.
        let drop = Math.min(action.cards.length, count)
        if (drop === count && holders === 1) drop -= 1
        if (drop <= 0) return false
        left.set(id, count - drop)
        if (drop === count) holders -= 1
        return true
      })
      const got = fresh?.drops.map((drop) => drop.playerId) ?? []
      if (JSON.stringify(want) !== JSON.stringify(got)) throw new Error(`${where()} series drops ${got} want ${want} on pile ${JSON.stringify(pile)}`)
      if (fresh) {
        stats.series++
        if (fresh.ranks.length > 3) stats.extensions++
        for (const drop of fresh.drops) {
          const lowest = Math.min(...afterPlay(drop.playerId).map((card) => value(card.rank)))
          if (value(drop.cards[0].rank) !== lowest) throw new Error(`${where()} ${drop.playerId} dropped ${cardKey(drop.cards[0])}, not lowest`)
          for (const card of drop.cards) dropped.add(cardKey(card))
          if (next.players.find((player) => player.id === drop.playerId)!.hand.length === 0) {
            stats.seriesOuts++
            if (!next.finished.includes(drop.playerId)) throw new Error(`${where()} ${drop.playerId} out on a drop but not finished`)
          }
        }
        if (fresh.drops.filter((drop) => next.players.find((player) => player.id === drop.playerId)!.hand.length === 0).length >= 2) stats.multiOut++
        // Privacy: only the dropper sees their card.
        for (const player of next.players) {
          const mine = viewPresident(next, player.id).series?.mine
          const own = fresh.drops.find((drop) => drop.playerId === player.id)
          if ((mine ? mine.map(cardKey).join() : null) !== (own ? own.cards.map(cardKey).join() : null)) throw new Error(`${where()} mine leak for ${player.id}`)
        }
      } else if (next.series?.id !== prev.series?.id) throw new Error(`${where()} series changed without drops`)
    } else if (next.series?.id !== prev.series?.id && prev.phase === 'play') {
      throw new Error(`${where()} series changed on ${action.type}`)
    }
    state = next
    if (state.phase === 'play') {
      if (state.players.filter((player) => player.hand.length > 0).length < 2) throw new Error(`${where()} play phase with <2 holders`)
      if (state.players[state.current].hand.length === 0) throw new Error(`${where()} current has no cards`)
      for (const player of state.players) if ((player.hand.length === 0) !== state.finished.includes(player.id)) throw new Error(`${where()} finished mismatch ${player.id}`)
      // A pile has one play per player at most.
      const ids = (state.pile ?? []).map((play) => play.playerId)
      if (new Set(ids).size !== ids.length) throw new Error(`${where()} a player played twice on one pile`)
      // Seats show only their latest play on this pile.
      for (const seat of viewPresident(state, 'p0').seats) {
        const last = [...(state.pile ?? [])].reverse().find((play) => play.playerId === seat.id)
        if (JSON.stringify(seat.played) !== JSON.stringify(state.trick && last ? last.cards : null)) throw new Error(`${where()} seat played mismatch ${seat.id}`)
      }
    }
    account()
  }
}

describe('agent series sim', () => {
  for (const mode of ['bots', 'mixed'] as const) {
    for (const n of [3, 4, 5, 6]) {
      it(`${GAMES} ${mode} games x ${ROUNDS} rounds, ${n} players`, () => {
        const stats: Stats = { rounds: 0, series: 0, extensions: 0, multiOut: 0, emptyEnds: 0, seriesOuts: 0, maxSteps: 0 }
        for (let g = 0; g < GAMES; g++) game(n, 50_000 + n * 1000 + g + (mode === 'mixed' ? 500 : 0), mode, stats)
        expect(stats.rounds).toBe(GAMES * ROUNDS)
        expect(stats.series).toBeGreaterThan(0)
        console.log(mode, n, JSON.stringify(stats))
      }, 120_000)
    }
  }
})
