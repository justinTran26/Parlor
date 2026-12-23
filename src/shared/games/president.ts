import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { cardKey, cardLabel, isJoker, jokers, JOKER, shuffle, standardDeck, takeCards, type Card, type Rng } from '../cards'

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
  /** Everyone who has played or passed on the current pile. Each player gets one turn per pile. */
  acted?: string[]
  finished: string[]
  phase: 'play' | 'give' | 'between'
  round: number
  leadId: string | null
  needClubThree: boolean
  giveQueue: Gift[]
  /** What the table is told about the card swap: who gave how many, never which cards. */
  note: string
  /** The swap card by card, seen only by the two players in each trade. */
  swaps?: Swap[]
  log: string[]
  banner: string
  /** Every play on the current pile, in order, so a series can be spotted and each seat shows its play. */
  pile?: { playerId: string; rank: number; count: number; cards: Card[] }[]
  /** The last series and who dropped a card for it. `id` goes up with each one, so it is announced once. */
  series?: Series | null
  /** Series so far at this table, across rounds, so each one gets an id of its own. */
  seriesCount?: number
  /** Players still choosing cards to drop for a series, and how many each. Play waits for them. */
  dropping?: { playerId: string; count: number }[]
  /** The pile as it stood when it last cleared, so the table can show the play that closed it. */
  cleared?: { seq: number; playerId: string; cards: Card[]; byJoker: boolean } | null
}

/** Three plays or more in a row on one pile, the same size and climbing by the same step: 3-4-5, 2-4-6, 3-6-9. */
export interface Series {
  id: number
  ranks: number[]
  /** Cards each player drops: 1 for singles, 2 for pairs, 3 for triples. */
  size: number
  /** Who has dropped for it so far, and which cards. */
  drops: { playerId: string; name: string; cards: Card[] }[]
}

/** One trade in the swap: everyone sees `open`; only the two players in it see `secret`, and which cards. */
interface Swap {
  ids: [string, string]
  open: string
  secret: string
  cards?: Card[]
  /** The President's (or Vice President's) cards going back, after the tax. */
  back?: boolean
}

export interface PresidentView {
  kind: 'president'
  yourHand: Card[]
  /** `place` is the order a seat went out in this round (1 for first), or null while it holds cards. */
  seats: { id: string; name: string; cards: number; title: string; turn: boolean; passed: boolean; out: boolean; place: number | null; played: Card[] | null }[]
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
  /** Cards are changing hands before the first play of the round. */
  swapping: boolean
  /**
   * This round's swap, trade by trade in order: who gave whom how many, the cards when you were
   * in the trade, and the line you read about it ('' when it goes without saying).
   */
  swaps: { from: string; to: string; count: number; cards: Card[] | null; line: string }[]
  /** The last pile to clear: its top play and who made it. `seq` goes up with each clear. */
  cleared: { seq: number; name: string; cards: Card[]; byJoker: boolean } | null
  /** The last series on this pile, for the table to call out. */
  series: { id: number; line: string; mine: Card[] | null } | null
  /** Cards you must choose to drop for a series before play goes on; 0 when none. */
  dropCount: number
  /** Who play is waiting on to drop. */
  dropWaiting: string[]
}

/** Threes are low, then up to aces, then 2s, then jokers above everything. */
function rankValue(rank: number): number {
  if (rank === JOKER) return 16
  return rank === 2 ? 15 : rank
}

const TWO = 15

function log(state: PresidentState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function holding(state: PresidentState) {
  return state.players.filter((player) => player.hand.length > 0)
}

/** The next seat after `from` that still holds cards. */
function nextIndex(state: PresidentState, from: number): number | null {
  for (let step = 1; step <= state.players.length; step++) {
    const index = (from + step) % state.players.length
    if (state.players[index].hand.length > 0) return index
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
  // The play that ended the round is shown on the pile like any other last play.
  if (state.trick) {
    state.cleared = {
      seq: (state.cleared?.seq ?? 0) + 1,
      playerId: state.trick.playerId,
      cards: state.trick.cards,
      byJoker: state.trick.rank === rankValue(JOKER),
    }
  }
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

function closeTrick(state: PresidentState) {
  const leaderId = state.trick?.playerId
  if (state.trick) {
    state.cleared = {
      seq: (state.cleared?.seq ?? 0) + 1,
      playerId: state.trick.playerId,
      cards: state.trick.cards,
      byJoker: state.trick.rank === rankValue(JOKER),
    }
  }
  const leader = state.players.findIndex((player) => player.id === leaderId)
  state.trick = null
  state.passed = []
  state.acted = []
  state.pile = []
  if (holding(state).length <= 1) {
    endRound(state)
    return
  }
  // Whoever played last leads the next pile; if they just went out, the next player with cards does.
  const next = leader >= 0 && state.players[leader].hand.length > 0 ? leader : nextIndex(state, Math.max(leader, 0))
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
  const next = nextIndex(state, state.current)
  if (next === null) {
    if (state.trick) closeTrick(state)
    else endRound(state)
    return
  }
  // Once the turn comes back to someone who has already played or passed on this pile,
  // everyone has had their turn: the pile clears.
  if (state.trick && (state.acted ?? []).includes(state.players[next].id)) {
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
  state.swaps = []
  const claim = (lowTitle: string, highTitle: string, count: number) => {
    const low = findTitle(state, lowTitle)
    const high = findTitle(state, highTitle)
    if (!low || !high || count < 1) return
    const given = byRank(low.hand, true).slice(0, Math.min(count, low.hand.length))
    if (given.length === 0) return
    moveCards(low, high, given)
    const open = `${low.name} gives ${high.name} ${given.length === 1 ? 'their best card' : `their ${given.length} best cards`}.`
    notes.push(open)
    state.swaps!.push({ ids: [low.id, high.id], open, secret: `${low.name} gives ${given.map(cardLabel).join(' ')} to ${high.name}.`, cards: given })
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
    state.banner = `${state.players[state.current].name} has the 3 of clubs and starts.`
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
  state.swaps = []
  openPlay(state)
}

function deal(state: PresidentState, rng: Rng) {
  const cards = shuffle([...standardDeck(), ...jokers()], rng)
  for (const player of state.players) player.hand = []
  cards.forEach((card, index) => {
    state.players[index % state.players.length].hand.push(card)
  })
  state.trick = null
  state.passed = []
  state.acted = []
  state.pile = []
  state.series = null
  state.dropping = []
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
    acted: [],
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
  // The table hears that cards went back, not which ones.
  const open = `${from.name} gives ${picked.taken.length === 1 ? 'a card' : `${picked.taken.length} cards`} back to ${to.name}.`
  log(state, open)
  state.swaps = [...(state.swaps ?? []), { ids: [from.id, to.id], open, secret: `${from.name} gives ${picked.taken.map(cardLabel).join(' ')} back to ${to.name}.`, cards: picked.taken, back: true }]
  state.note = [state.note, open].filter(Boolean).join(' ')
  state.giveQueue.shift()
  askGive(state)
  return { ok: true, state }
}

/** The longest run at the end of the pile with the same count and a steady climb (2-4-6, 3-4-5). */
function seriesRun(pile: NonNullable<PresidentState['pile']>) {
  if (pile.length < 3) return []
  const last = pile.length - 1
  const step = pile[last].rank - pile[last - 1].rank
  if (step <= 0) return []
  let start = last
  while (start > 0 && pile[start - 1].count === pile[last].count && pile[start].rank - pile[start - 1].rank === step) start -= 1
  return pile.slice(start)
}

/**
 * House rule: a series is three or more plays in a row on a pile, the same size, each a fixed step
 * above the last. When one forms, everyone who played in it drops their lowest card; each play
 * that carries it on drops one more for whoever made it.
 */
function dropForSeries(state: PresidentState) {
  const run = seriesRun(state.pile ?? [])
  if (run.length < 3) return
  const size = run[run.length - 1].count
  const makers = run.length === 3 ? [...new Set(run.map((play) => play.playerId))] : [run[run.length - 1].playerId]
  // Work out how many each maker drops. A round always has a last place: the last player
  // holding cards keeps at least one.
  let holders = holding(state).length
  const queue: NonNullable<PresidentState['dropping']> = []
  for (const id of makers) {
    const player = state.players.find((item) => item.id === id)
    if (!player || player.hand.length === 0) continue
    let count = Math.min(size, player.hand.length)
    if (count === player.hand.length && holders === 1) count -= 1
    if (count <= 0) continue
    if (count === player.hand.length) holders -= 1
    queue.push({ playerId: id, count })
  }
  if (queue.length === 0) return
  const ranks = run.map((play) => play.cards[0].rank)
  const id = (state.seriesCount ?? state.series?.id ?? 0) + 1
  state.seriesCount = id
  state.series = { id, ranks, size, drops: [] }
  state.dropping = queue
  const names = queue.map((item) => state.players.find((player) => player.id === item.playerId)?.name ?? '')
  log(state, `A series: ${ranks.map(rankWord).join('-')}. ${listNames(names)} ${names.length === 1 ? 'drops' : 'each drop'} ${queue.some((item) => item.count < size) ? 'up to ' : ''}${cardCount(size)}.`)
  state.banner = `A series! ${listNames(names)} ${names.length === 1 ? 'chooses' : 'choose'} what to drop.`
}

function listNames(names: string[]) {
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

function cardCount(count: number) {
  return count === 1 ? 'a card' : `${count} cards`
}

/** A player in a series puts down the cards they chose. Play goes on once everyone has. */
function chooseDrop(state: PresidentState, playerId: string, action: GameAction): Step<PresidentState> {
  const waiting = state.dropping ?? []
  const mine = waiting.find((item) => item.playerId === playerId)
  const names = waiting.map((item) => state.players.find((player) => player.id === item.playerId)?.name ?? '')
  if (!mine) return fail(`Waiting for ${listNames(names)} to drop.`)
  if (action.type !== 'drop' || !Array.isArray(action.cards) || !action.cards.every((key) => typeof key === 'string')) {
    return fail(`Choose ${cardCount(mine.count)} to drop.`)
  }
  if (new Set(action.cards).size !== mine.count || action.cards.length !== mine.count) return fail(`Choose ${cardCount(mine.count)} to drop.`)
  const player = state.players.find((item) => item.id === playerId)!
  const picked = takeCards(player.hand, action.cards)
  if (!picked) return fail('Those cards are not in your hand.')
  player.hand = picked.rest
  state.dropping = waiting.filter((item) => item !== mine)
  state.series?.drops.push({ playerId, name: player.name, cards: picked.taken })
  log(state, `${player.name} drops ${cardCount(picked.taken.length)}.`)
  if (state.dropping.length > 0) {
    const left = state.dropping.map((item) => state.players.find((p) => p.id === item.playerId)?.name ?? '')
    state.banner = `Waiting for ${listNames(left)} to drop.`
    return { ok: true, state }
  }
  // Players who went out on the same series finish in the order they played into it, however fast
  // each of them tapped Drop.
  for (const play of state.pile ?? []) {
    const maker = state.players.find((item) => item.id === play.playerId)
    if (maker) markOut(state, maker)
  }
  // Everyone has dropped: the turn moves on from the play that made the series.
  moveTurn(state)
  return { ok: true, state }
}

/** For bots, and for tests: drop the lowest cards. */
export function lowestDrop(hand: Card[], count: number): string[] {
  return byRank(hand, false).slice(0, count).map(cardKey)
}

function rankWord(rank: number) {
  return ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' } as Record<number, string>)[rank] ?? String(rank)
}

export function applyPresident(input: PresidentState, playerId: string, action: GameAction, rng: Rng): Step<PresidentState> {
  // Actions arrive straight off the socket: a play without a card list is rejected, never thrown on.
  if (!action || typeof action !== 'object') return fail('You can’t do that right now.')
  if (action.type === 'play' && (!Array.isArray(action.cards) || !action.cards.every((key) => typeof key === 'string'))) {
    return fail('Choose the cards to play.')
  }
  const state = structuredClone(input)
  if (action.type === 'continue' && state.phase === 'between') {
    state.leadId = state.finished[0] ?? state.leadId
    deal(state, rng)
    startHand(state)
    return { ok: true, state }
  }
  const gift = giveBack(state, playerId, action)
  if (gift) return gift
  if (state.dropping?.length) return chooseDrop(state, playerId, action)
  if (state.phase !== 'play') return fail('The round is over.')

  if (holding(state).length <= 1 || state.players[state.current]?.hand.length === 0) {
    moveTurn(state)
    if (state.phase !== 'play' || state.players[state.current]?.id !== playerId) return { ok: true, state }
  }

  const player = state.players[state.current]
  if (!player || player.id !== playerId) return fail('Wait for your turn.')

  if (action.type === 'pass') {
    if (!state.trick) return fail('You have the lead.')
    if (!state.passed.includes(player.id)) state.passed.push(player.id)
    state.acted = [...(state.acted ?? []), player.id]
    log(state, `${player.name} passes.`)
    moveTurn(state)
    return { ok: true, state }
  }

  if (action.type === 'play') {
    const picked = takeCards(player.hand, action.cards)
    if (!picked || picked.taken.length === 0 || picked.taken.length > 4) return fail('Choose one to four cards of the same rank.')
    if (!picked.taken.every((card) => card.rank === picked.taken[0].rank)) return fail('Those cards have to match.')
    const value = rankValue(picked.taken[0].rank)
    const joker = isJoker(picked.taken[0])
    if (joker && picked.taken.length !== 1) return fail('A joker is played on its own.')
    // 2s beat a bigger set: one 2 beats a pair, two 2s beat three of a kind, and so on.
    const twosOverSet = Boolean(state.trick && value === TWO && state.trick.rank < TWO && picked.taken.length === state.trick.count - 1)
    if (state.trick && !joker && !twosOverSet && (picked.taken.length !== state.trick.count || value <= state.trick.rank)) {
      return fail('Match the count with a higher rank, beat a set with one fewer 2s, or play a joker.')
    }
    player.hand = picked.rest
    state.needClubThree = false
    // A lead starts a new pile; anything else is this player's one turn on it.
    state.acted = state.trick ? [...(state.acted ?? []), player.id] : [player.id]
    if (!state.trick) {
      state.passed = []
      state.pile = []
    }
    state.trick = { playerId: player.id, rank: value, count: picked.taken.length, cards: picked.taken }
    state.pile = [...(state.pile ?? []), { playerId: player.id, rank: value, count: picked.taken.length, cards: picked.taken }]
    // The card swap note has done its job once the first play lands.
    state.note = ''
    state.swaps = []
    log(state, `${player.name} plays ${picked.taken.map(cardLabel).join(' ')}.`)
    markOut(state, player)
    if (!joker) dropForSeries(state)
    // A series waits for its players to choose what to drop before the turn moves on.
    if (state.dropping?.length) return { ok: true, state }
    // A joker takes the pile outright: it clears, and the same player leads the next one.
    if (joker) {
      log(state, `The joker takes the pile.`)
      closeTrick(state)
      return { ok: true, state }
    }
    moveTurn(state)
    return { ok: true, state }
  }

  return fail('You can’t do that right now.')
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
      // While a series waits on drops, nobody is up: everyone it named is choosing at once.
      turn: (state.phase === 'play' || state.phase === 'give') && !state.dropping?.length && index === state.current,
      passed: state.passed.includes(player.id),
      out: player.hand.length === 0,
      place: state.phase === 'play' && state.finished.includes(player.id) ? state.finished.indexOf(player.id) + 1 : null,
      played: state.trick ? [...(state.pile ?? [])].reverse().find((play) => play.playerId === player.id)?.cards ?? null : null,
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
    banner: state.dropping?.some((item) => item.playerId === playerId)
      ? `A series! Choose ${cardCount(state.dropping.find((item) => item.playerId === playerId)!.count)} to drop.`
      : state.dropping?.length
        ? state.banner
        : gift && gift.fromId === playerId
        ? `Give ${state.players.find((player) => player.id === gift.toId)?.name ?? ''} ${cardCount(gift.count)} back.`
        : gift && gift.toId === playerId
        ? `${state.players.find((player) => player.id === gift.fromId)?.name ?? ''} picks ${cardCount(gift.count)} to give you back.`
        : turn && state.phase === 'play'
        ? state.needClubThree && !state.trick
          ? 'You have the 3 of clubs. You start.'
          : state.trick
            ? 'Your turn.'
            : 'Your lead.'
        : state.banner,
    // Each player reads the swap about themselves, with the cards of their own trades filled in.
    note: state.swaps?.length ? swapLines(state, playerId).filter(Boolean).join(' ') : state.note,
    log: state.log.slice(-8),
    canPlay: !state.dropping?.length && ((state.phase === 'play' && turn) || (state.phase === 'give' && gift?.fromId === playerId)),
    canPass: !state.dropping?.length && state.phase === 'play' && turn && Boolean(state.trick),
    between: state.phase === 'between',
    giving: state.phase === 'give' && gift?.fromId === playerId,
    giveCount: gift?.count ?? 0,
    giveTo: state.players.find((player) => player.id === gift?.toId)?.name ?? '',
    round: state.round,
    needClub: state.needClubThree && state.phase === 'play' && !state.trick,
    swapping: state.phase === 'give',
    swaps: (state.swaps ?? []).map((swap, index) => ({
      from: state.players.find((player) => player.id === swap.ids[0])?.name ?? '',
      to: state.players.find((player) => player.id === swap.ids[1])?.name ?? '',
      count: swap.cards?.length ?? 0,
      cards: swap.ids.includes(playerId) ? swap.cards ?? null : null,
      line: swapLines(state, playerId)[index],
    })),
    cleared: state.cleared
      ? {
          seq: state.cleared.seq,
          name: state.players.find((player) => player.id === state.cleared?.playerId)?.name ?? '',
          cards: state.cleared.cards,
          byJoker: state.cleared.byJoker,
        }
      : null,
    series: state.series
      ? {
          id: state.series.id,
          line: seriesLine(state, state.series, playerId),
          mine: state.series.drops.find((drop) => drop.playerId === playerId)?.cards ?? null,
        }
      : null,
    dropCount: state.dropping?.find((item) => item.playerId === playerId)?.count ?? 0,
    dropWaiting: (state.dropping ?? []).map((item) => state.players.find((player) => player.id === item.playerId)?.name ?? ''),
  }
}

/** "Red Joker", "2♦ and red Joker": cards the way you'd read them out. */
function cardList(cards: Card[]) {
  const labels = cards.map(cardLabel)
  return labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`
}

/**
 * The swap told to one player: their own trades in the second person, card by card ("You give
 * Dev your red Joker and 2♦." "Dev gives you 3♣ and 4♦."). Trades between other players get
 * one short clause, and only when they start. One line per swap, in order; '' says nothing.
 */
function swapLines(state: PresidentState, playerId: string): string[] {
  const name = (id: string) => state.players.find((player) => player.id === id)?.name ?? ''
  const swaps = state.swaps ?? []
  const mine = swaps.some((swap) => swap.ids.includes(playerId))
  return swaps.map((swap, index) => {
    const [from, to] = swap.ids
    const cards = swap.cards ?? []
    if (from === playerId) return swap.back ? `You give ${name(to)} ${cardList(cards)} back.` : `You give ${name(to)} your ${cardList(cards)}.`
    if (to === playerId) return swap.back ? `${name(from)} gives you ${cardList(cards)} back.` : `${name(from)} gives you ${cardList(cards)}.`
    // Someone else's trade: you only hear that it happened.
    if (swap.back) return mine ? '' : swap.open
    if (!mine) return swap.open
    const after = swaps.slice(0, index).some((earlier) => earlier.ids.includes(playerId))
    return `${name(from)} and ${name(to)} swap${after ? ' too' : ''}.`
  })
}

function seriesLine(state: PresidentState, series: Series, playerId: string) {
  // Everyone the series touched: those still choosing and those who already have.
  const ids = [...series.drops.map((drop) => drop.playerId), ...(state.dropping ?? []).map((item) => item.playerId)]
  const ordered = state.players.filter((player) => ids.includes(player.id))
  const names = ordered.map((player) => (player.id === playerId ? 'you' : player.name))
  const who = listNames(names)
  const verb = names.length > 1 ? 'each drop' : names[0] === 'you' ? 'drop' : 'drops'
  const run = series.ranks.map(rankWord).join('-')
  const shape = series.size === 2 ? ' in pairs' : series.size === 3 ? ' in triples' : series.size === 4 ? ' in fours' : ''
  return `Series ${run}${shape}: ${who.charAt(0).toUpperCase()}${who.slice(1)} ${verb} ${cardCount(series.size)}.`
}

export function presidentChat(): { public: boolean } {
  return { public: true }
}
