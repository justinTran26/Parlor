import { fail, type CascadeColor, type GameAction, type SeatInfo, type Step } from '../actions'
import { shuffle, type Rng } from '../cards'

export type CascadeKind = 'number' | 'halt' | 'turn' | 'draw2' | 'prism' | 'prism4'

export interface CascadeCard {
  id: string
  kind: CascadeKind
  color?: CascadeColor
  n?: number
}

interface CascadePlayer {
  id: string
  name: string
  hand: CascadeCard[]
  score: number
}

export interface CascadeState {
  players: CascadePlayer[]
  draw: CascadeCard[]
  discard: CascadeCard[]
  color: CascadeColor | null
  direction: 1 | -1
  current: number
  dealer: number
  phase: 'play' | 'color' | 'challenge' | 'done' | 'match-over'
  pendingColor: CascadeCard | null
  wildIllegal: boolean
  openerNamesColor: boolean
  challenge: { from: number; victim: number; illegal: boolean } | null
  drawn: string | null
  lastCall: { id: string; called: boolean } | null
  winnerId: string | null
  roundPoints: number
  log: string[]
  banner: string
}

export interface CascadeView {
  kind: 'cascade'
  color: CascadeColor | null
  direction: 1 | -1
  discard: CascadeCard | null
  drawCount: number
  currentId: string | null
  phase: CascadeState['phase']
  yourHand: CascadeCard[]
  seats: { id: string; name: string; cards: number; score: number; you: boolean; turn: boolean }[]
  banner: string
  log: string[]
  canPlay: boolean
  canDraw: boolean
  canPass: boolean
  canColor: boolean
  canChallenge: boolean
  canLast: boolean
  drawnId: string | null
  winnerId: string | null
  roundPoints: number
}

const COLORS: CascadeColor[] = ['crimson', 'amber', 'green', 'cobalt']
const TARGET = 200

function deck(): CascadeCard[] {
  const cards: CascadeCard[] = []
  let n = 0
  const push = (card: Omit<CascadeCard, 'id'>) => cards.push({ ...card, id: `k${n++}` })
  for (const color of COLORS) {
    push({ kind: 'number', color, n: 0 })
    for (let value = 1; value <= 9; value++) {
      push({ kind: 'number', color, n: value })
      push({ kind: 'number', color, n: value })
    }
    for (const kind of ['halt', 'turn', 'draw2'] as const) {
      push({ kind, color })
      push({ kind, color })
    }
  }
  for (let i = 0; i < 4; i++) {
    push({ kind: 'prism' })
    push({ kind: 'prism4' })
  }
  return cards
}

function log(state: CascadeState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function top(state: CascadeState): CascadeCard | null {
  return state.discard[state.discard.length - 1] ?? null
}

export function cascadePlayable(card: CascadeCard, color: CascadeColor | null, pile: CascadeCard | null): boolean {
  if (card.kind === 'prism' || card.kind === 'prism4') return true
  if (!pile || !color) return false
  if (card.color === color) return true
  if (card.kind === 'number' && pile.kind === 'number' && card.n === pile.n) return true
  if (card.kind !== 'number' && card.kind === pile.kind) return true
  return false
}

function prism4Legal(hand: CascadeCard[], color: CascadeColor | null): boolean {
  if (!color) return true
  return !hand.some((card) => card.color === color)
}

function refill(state: CascadeState, rng: Rng) {
  if (state.draw.length > 0) return
  const keep = state.discard.pop()
  state.draw = shuffle(state.discard, rng)
  state.discard = keep ? [keep] : []
}

function give(state: CascadeState, index: number, count: number, rng: Rng) {
  const taken: CascadeCard[] = []
  for (let i = 0; i < count; i++) {
    refill(state, rng)
    const card = state.draw.pop()
    if (!card) break
    taken.push(card)
  }
  state.players[index].hand.push(...taken)
  return taken.length
}

function step(state: CascadeState, skips: number) {
  const count = state.players.length
  let index = state.current
  for (let i = 0; i < skips; i++) index = (index + state.direction + count) % count
  state.current = index
}

function catchLast(state: CascadeState, actorId: string, rng: Rng) {
  const watch = state.lastCall
  if (!watch || watch.called || watch.id === actorId) return
  const holder = state.players.findIndex((player) => player.id === watch.id)
  if (holder < 0) return
  if (state.players[holder].hand.length === 1) {
    const drew = give(state, holder, 2, rng)
    log(state, `${state.players[holder].name} forgot to call Last and draws ${drew}.`)
  }
  state.lastCall = null
}

function pointsOf(card: CascadeCard): number {
  if (card.kind === 'number') return card.n ?? 0
  if (card.kind === 'prism' || card.kind === 'prism4') return 50
  return 20
}

function finishHand(state: CascadeState, winner: number) {
  const gained = state.players.reduce((sum, player, index) => {
    if (index === winner) return sum
    return sum + player.hand.reduce((inner, card) => inner + pointsOf(card), 0)
  }, 0)
  state.players[winner].score += gained
  state.roundPoints = gained
  state.winnerId = state.players[winner].id
  state.lastCall = null
  state.phase = state.players[winner].score >= TARGET ? 'match-over' : 'done'
  state.banner =
    state.phase === 'match-over'
      ? `${state.players[winner].name} wins the match.`
      : `${state.players[winner].name} goes out and scores ${gained}.`
  log(state, state.banner)
}

function nobodyCanPlay(state: CascadeState) {
  return state.players.every((player) => !player.hand.some((card) => canPlayCard(state, card)))
}

function drawable(state: CascadeState) {
  return state.draw.length > 0 || state.discard.length > 1
}

function lowestHand(state: CascadeState) {
  let best = 0
  state.players.forEach((player, index) => {
    const score = player.hand.reduce((sum, card) => sum + pointsOf(card), 0)
    const bestScore = state.players[best].hand.reduce((sum, card) => sum + pointsOf(card), 0)
    if (score < bestScore || (score === bestScore && player.hand.length < state.players[best].hand.length)) best = index
  })
  return best
}

function afterPlay(state: CascadeState, index: number, card: CascadeCard, rng: Rng) {
  const player = state.players[index]
  state.discard.push(card)
  state.drawn = null
  if (player.hand.length === 0) {
    if (card.kind === 'draw2' || card.kind === 'prism4') {
      const count = card.kind === 'draw2' ? 2 : 4
      const next = (index + state.direction + state.players.length) % state.players.length
      const drew = give(state, next, count, rng)
      log(state, `${state.players[next].name} draws ${drew} before the points are counted.`)
    }
    state.color = card.color ?? state.color
    finishHand(state, index)
    return
  }
  if (player.hand.length === 1) state.lastCall = { id: player.id, called: false }
  else if (state.lastCall?.id === player.id) state.lastCall = null

  if (card.kind === 'prism' || card.kind === 'prism4') {
    state.pendingColor = card
    state.wildIllegal = card.kind === 'prism4' && !prism4Legal(player.hand, state.color)
    state.openerNamesColor = false
    state.phase = 'color'
    state.banner = `${player.name} names the next color.`
    log(state, `${player.name} plays ${card.kind === 'prism4' ? '+4' : 'Prism'}.`)
    return
  }
  state.color = card.color ?? state.color
  resolveEffect(state, index, card, rng)
}

function resolveEffect(state: CascadeState, index: number, card: CascadeCard, rng: Rng) {
  if (card.kind === 'halt') {
    step(state, 2)
    log(state, `${state.players[index].name} plays Halt.`)
  } else if (card.kind === 'turn') {
    state.direction = state.direction === 1 ? -1 : 1
    step(state, state.players.length === 2 ? 2 : 1)
    log(state, `${state.players[index].name} plays Turn.`)
  } else if (card.kind === 'draw2') {
    const next = (index + state.direction + state.players.length) % state.players.length
    const drew = give(state, next, 2, rng)
    step(state, 2)
    log(state, `${state.players[next].name} draws ${drew} and misses a turn.`)
  } else if (card.kind === 'prism4') {
    const victim = (index + state.direction + state.players.length) % state.players.length
    state.current = victim
    state.phase = 'challenge'
    state.challenge = { from: index, victim, illegal: false }
    state.banner = `${state.players[victim].name} may challenge the +4 or draw.`
    log(state, `${state.players[index].name} plays +4.`)
    return
  } else {
    step(state, 1)
    log(state, `${state.players[index].name} plays ${card.kind === 'number' ? card.n : 'Prism'}.`)
  }
  const current = state.players[state.current]
  state.phase = 'play'
  state.banner = `${current.name}'s turn.`
}

function deal(state: CascadeState, rng: Rng) {
  const cards = shuffle(deck(), rng)
  for (const player of state.players) player.hand = []
  for (let r = 0; r < 7; r++) {
    for (const player of state.players) {
      const card = cards.pop()
      if (card) player.hand.push(card)
    }
  }
  state.draw = cards
  state.discard = []
  state.direction = 1
  state.pendingColor = null
  state.wildIllegal = false
  state.openerNamesColor = false
  state.challenge = null
  state.drawn = null
  state.lastCall = null
  state.winnerId = null
  state.roundPoints = 0
  state.current = (state.dealer + 1) % state.players.length
  let guard = 0
  while (guard < 20) {
    guard += 1
    const card = state.draw.pop()
    if (!card) break
    if (card.kind === 'prism4') {
      state.draw.unshift(card)
      state.draw = shuffle(state.draw, rng)
      continue
    }
    state.discard.push(card)
    if (card.kind === 'prism') {
      state.color = null
      state.phase = 'color'
      state.pendingColor = card
      state.openerNamesColor = true
      state.banner = `${state.players[state.current].name} names the starting color.`
      return
    }
    state.color = card.color ?? null
    if (card.kind === 'halt') step(state, 1)
    if (card.kind === 'turn') {
      state.direction = -1
      state.current = state.dealer
    }
    if (card.kind === 'draw2') {
      give(state, state.current, 2, rng)
      step(state, 1)
    }
    state.phase = 'play'
    state.banner = `${state.players[state.current].name}'s turn.`
    return
  }
}

export function createCascade(seats: SeatInfo[], rng: Rng): CascadeState {
  const state: CascadeState = {
    players: seats.map((seat) => ({ id: seat.id, name: seat.name, hand: [], score: 0 })),
    draw: [],
    discard: [],
    color: null,
    direction: 1,
    current: 0,
    dealer: 0,
    phase: 'play',
    pendingColor: null,
    wildIllegal: false,
    openerNamesColor: false,
    challenge: null,
    drawn: null,
    lastCall: null,
    winnerId: null,
    roundPoints: 0,
    log: [],
    banner: '',
  }
  deal(state, rng)
  return state
}

export function applyCascade(input: CascadeState, playerId: string, action: GameAction, rng: Rng): Step<CascadeState> {
  const state = structuredClone(input)
  if (action.type === 'continue' && (state.phase === 'done' || state.phase === 'match-over')) {
    if (state.phase === 'match-over') {
      for (const player of state.players) player.score = 0
      state.dealer = 0
    } else {
      state.dealer = (state.dealer + 1) % state.players.length
    }
    deal(state, rng)
    return { ok: true, state }
  }
  const index = state.players.findIndex((player) => player.id === playerId)
  if (index < 0) return fail('You are not at this table.')
  const player = state.players[index]

  if (action.type === 'last') {
    if (player.hand.length !== 1) return fail('Call Last only when you have one card.')
    state.lastCall = { id: player.id, called: true }
    log(state, `${player.name} calls Last.`)
    return { ok: true, state }
  }

  if (action.type === 'color' && state.phase === 'color') {
    if (index !== state.current) return fail('Wait for your turn.')
    state.color = action.color
    const card = state.pendingColor ?? top(state)
    const opener = state.openerNamesColor
    const illegal = state.wildIllegal
    state.pendingColor = null
    state.openerNamesColor = false
    state.wildIllegal = false
    log(state, `${player.name} calls ${action.color}.`)
    if (card?.kind === 'prism4') {
      const victim = (index + state.direction + state.players.length) % state.players.length
      state.challenge = { from: index, victim, illegal }
      state.current = victim
      state.phase = 'challenge'
      state.banner = `${state.players[victim].name} may challenge the +4 or draw.`
      return { ok: true, state }
    }
    state.phase = 'play'
    if (!opener) step(state, 1)
    state.banner = `${state.players[state.current].name}'s turn.`
    return { ok: true, state }
  }

  if ((action.type === 'accept' || action.type === 'challenge') && state.phase === 'challenge' && state.challenge) {
    if (index !== state.challenge.victim) return fail('Only the next player can answer the +4.')
    if (action.type === 'challenge') {
      if (state.challenge.illegal) {
        const drew = give(state, state.challenge.from, 4, rng)
        log(state, `The +4 was illegal. ${state.players[state.challenge.from].name} draws ${drew}.`)
        state.phase = 'play'
        state.banner = `${player.name}'s turn.`
      } else {
        const drew = give(state, index, 6, rng)
        log(state, `The challenge fails. ${player.name} draws ${drew}.`)
        step(state, 1)
        state.phase = 'play'
        state.banner = `${state.players[state.current].name}'s turn.`
      }
    } else {
      const drew = give(state, index, 4, rng)
      log(state, `${player.name} draws ${drew}.`)
      step(state, 1)
      state.phase = 'play'
      state.banner = `${state.players[state.current].name}'s turn.`
    }
    state.challenge = null
    return { ok: true, state }
  }

  if (index !== state.current || state.phase !== 'play') return fail('Wait for your turn.')

  if (action.type === 'draw') {
    if (state.drawn) return fail('You already drew.')
    const playable = player.hand.some((card) => canPlayCard(state, card))
    if (playable) return fail('You have a card you can play.')
    catchLast(state, player.id, rng)
    const drew = give(state, index, 1, rng)
    const card = player.hand[player.hand.length - 1]
    if (!drew || !card) {
      if (!drawable(state) && nobodyCanPlay(state)) {
        log(state, 'No cards left to draw, and nobody can play.')
        finishHand(state, lowestHand(state))
        return { ok: true, state }
      }
      step(state, 1)
      state.banner = `${state.players[state.current].name}'s turn.`
      return { ok: true, state }
    }
    if (canPlayCard(state, card)) {
      state.drawn = card.id
      state.banner = `${player.name} drew a playable card.`
      log(state, `${player.name} draws.`)
      return { ok: true, state }
    }
    log(state, `${player.name} draws and cannot play.`)
    step(state, 1)
    state.banner = `${state.players[state.current].name}'s turn.`
    return { ok: true, state }
  }

  if (action.type === 'pass') {
    if (!state.drawn) return fail('Play a card, or draw if you cannot.')
    state.drawn = null
    step(state, 1)
    state.banner = `${state.players[state.current].name}'s turn.`
    log(state, `${player.name} holds the draw.`)
    return { ok: true, state }
  }

  if (action.type === 'play') {
    const id = action.cards[0]
    const cardIndex = player.hand.findIndex((card) => card.id === id)
    if (cardIndex < 0) return fail('That card is not in your hand.')
    if (state.drawn && state.drawn !== id) return fail('Play the card you just drew, or hold it.')
    const card = player.hand[cardIndex]
    if (!canPlayCard(state, card)) return fail('That card does not match.')
    catchLast(state, player.id, rng)
    player.hand.splice(cardIndex, 1)
    afterPlay(state, index, card, rng)
    return { ok: true, state }
  }

  return fail('That action is not available now.')
}

function canPlayCard(state: CascadeState, card: CascadeCard): boolean {
  return cascadePlayable(card, state.color, top(state))
}

export function viewCascade(state: CascadeState, playerId: string): CascadeView {
  const you = state.players.find((player) => player.id === playerId)
  const mine = you?.hand ?? []
  const turn = state.players[state.current]?.id === playerId
  const playable = mine.some((card) => canPlayCard(state, card))
  return {
    kind: 'cascade',
    color: state.color,
    direction: state.direction,
    discard: top(state),
    drawCount: state.draw.length,
    currentId: state.players[state.current]?.id ?? null,
    phase: state.phase,
    yourHand: sortHand(mine),
    seats: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      cards: player.hand.length,
      score: player.score,
      you: player.id === playerId,
      turn: player.id === state.players[state.current]?.id,
    })),
    banner: state.banner,
    log: state.log.slice(-8),
    canPlay: turn && state.phase === 'play',
    canDraw: turn && state.phase === 'play' && !state.drawn && !playable,
    canPass: turn && state.phase === 'play' && Boolean(state.drawn),
    canColor: turn && state.phase === 'color',
    canChallenge: Boolean(state.challenge && state.players[state.challenge.victim]?.id === playerId && state.phase === 'challenge'),
    canLast: mine.length === 1 && !state.lastCall?.called,
    drawnId: turn && state.phase === 'play' ? state.drawn : null,
    winnerId: state.winnerId,
    roundPoints: state.roundPoints,
  }
}

function sortHand(cards: CascadeCard[]): CascadeCard[] {
  const order: Record<string, number> = { crimson: 0, amber: 1, green: 2, cobalt: 3 }
  return [...cards].sort((a, b) => {
    const ac = a.color ? order[a.color] : 4
    const bc = b.color ? order[b.color] : 4
    if (ac !== bc) return ac - bc
    return (a.n ?? 20) - (b.n ?? 20)
  })
}

export function cascadeChat(): { public: boolean } {
  return { public: true }
}
