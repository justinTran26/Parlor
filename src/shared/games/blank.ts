import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { shuffle, type Rng } from '../cards'
import { imposterCategory } from './imposter-words'

interface BlankPlayer {
  id: string
  name: string
  clue: string | null
  vote: string | null
}

export interface BlankState {
  players: BlankPlayer[]
  word: string
  blankId: string
  phase: 'clue' | 'vote' | 'guess' | 'over'
  turn: number
  round: number
  winner: 'table' | 'blank' | null
  reason: string
  banner: string
  log: string[]
  category: string
}

export interface BlankView {
  kind: 'blank'
  phase: BlankState['phase']
  word: string | null
  youAreBlank: boolean
  banner: string
  players: { id: string; name: string; clue: string | null; you: boolean; turn: boolean; voted: boolean; votes: number | null }[]
  canHint: boolean
  canVote: boolean
  canGuess: boolean
  round: number
  winner: BlankState['winner']
  reason: string
  log: string[]
  category: string
}

function log(state: BlankState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function finish(state: BlankState, winner: 'table' | 'blank', reason: string) {
  state.phase = 'over'
  state.winner = winner
  state.reason = reason
  state.banner = winner === 'blank' ? 'The Imposter wins.' : 'The table wins.'
  log(state, reason)
}

function voteCounts(state: BlankState) {
  const counts = new Map<string, number>()
  for (const player of state.players) {
    if (!player.vote) continue
    counts.set(player.vote, (counts.get(player.vote) ?? 0) + 1)
  }
  return counts
}

function tally(state: BlankState) {
  const counts = voteCounts(state)
  let best = 0
  let leaders: string[] = []
  for (const [id, count] of counts) {
    if (count > best) {
      best = count
      leaders = [id]
    } else if (count === best) leaders.push(id)
  }
  if (leaders.length === 1 && leaders[0] === state.blankId) {
    state.phase = 'guess'
    const blank = state.players.find((player) => player.id === state.blankId)
    state.banner = `${blank?.name ?? 'The Imposter'} was found. Name the word.`
    log(state, `${blank?.name ?? 'The Imposter'} was voted out.`)
    return
  }
  log(state, 'Votes')
  for (const player of state.players) log(state, `${player.name}: ${counts.get(player.id) ?? 0}`)
  for (const player of state.players) {
    player.clue = null
    player.vote = null
  }
  state.phase = 'clue'
  state.turn = 0
  state.round += 1
  state.winner = null
  state.reason = ''
  const first = state.players[0]
  state.banner = `Same word. ${first?.name ?? 'The table'} says one word.`
  log(state, 'The Imposter stays. Same word. Another round.')
}

export function createBlank(seats: SeatInfo[], rng: Rng, options?: { category?: string }): BlankState {
  const category = imposterCategory(options?.category)
  const word = shuffle([...category.words], rng)[0] ?? category.words[0]
  const blank = seats[Math.floor(rng() * seats.length)] ?? seats[0]
  const first = seats[0]
  return {
    players: seats.map((seat) => ({ id: seat.id, name: seat.name, clue: null, vote: null })),
    word,
    blankId: blank.id,
    phase: 'clue',
    turn: 0,
    round: 1,
    winner: null,
    reason: '',
    banner: `${first.name} says one word.`,
    log: [`The category is ${category.name}. One player does not know the word.`],
    category: category.id,
  }
}

export function applyBlank(input: BlankState, playerId: string, action: GameAction, rng: Rng): Step<BlankState> {
  if (action.type === 'continue' && input.phase === 'over') {
    return { ok: true, state: createBlank(input.players, rng, { category: input.category }) }
  }
  const state = structuredClone(input)
  const player = state.players.find((item) => item.id === playerId)
  if (!player) return fail('You are not at this table.')

  if (action.type === 'hint' && state.phase === 'clue') {
    const speaker = state.players[state.turn]
    if (speaker?.id !== playerId) return fail('Wait for your turn.')
    const word = action.word.trim().toLowerCase()
    if (!/^[a-z]{2,16}$/.test(word)) return fail('Use one word, letters only.')
    if (playerId !== state.blankId && word === state.word) return fail('Say something related. Not the word itself.')
    speaker.clue = word
    log(state, `${speaker.name} says ${word}.`)
    state.turn += 1
    if (state.turn >= state.players.length) {
      state.phase = 'vote'
      state.banner = 'Tap who is the Imposter.'
      log(state, 'Words')
      for (const item of state.players) log(state, `${item.name}: ${item.clue}`)
    } else {
      state.banner = `${state.players[state.turn].name} says one word.`
    }
    return { ok: true, state }
  }

  if (action.type === 'pick' && state.phase === 'vote') {
    if (player.vote) return fail('You already voted.')
    const target = state.players.find((item) => item.id === action.target)
    if (!target) return fail('Choose a player.')
    if (target.id === playerId) return fail('Vote for someone else.')
    player.vote = target.id
    log(state, `${player.name} voted.`)
    if (state.players.every((item) => item.vote)) tally(state)
    else state.banner = 'Tap who is the Imposter.'
    return { ok: true, state }
  }

  if (action.type === 'guess' && state.phase === 'guess') {
    if (playerId !== state.blankId) return fail('Only the Imposter can name the word.')
    const word = action.word.trim().toLowerCase().replace(/\s+/g, ' ')
    if (word === state.word) finish(state, 'blank', `${player.name} named the word.`)
    else finish(state, 'table', `The word was ${state.word}.`)
    return { ok: true, state }
  }

  return fail('That action is not available now.')
}

export function viewBlank(state: BlankState, playerId: string): BlankView {
  const youAreBlank = state.blankId === playerId
  const showWord = state.phase === 'over' || !youAreBlank
  const speaker = state.phase === 'clue' ? state.players[state.turn] : null
  const you = state.players.find((player) => player.id === playerId)
  const counts = new Map<string, number>()
  if (state.phase === 'over') {
    for (const player of state.players) {
      if (!player.vote) continue
      counts.set(player.vote, (counts.get(player.vote) ?? 0) + 1)
    }
  }
  return {
    kind: 'blank',
    phase: state.phase,
    word: showWord ? state.word : null,
    youAreBlank,
    banner: state.banner,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      clue: player.clue,
      you: player.id === playerId,
      turn: player.id === speaker?.id,
      voted: Boolean(player.vote),
      votes: state.phase === 'over' ? counts.get(player.id) ?? 0 : null,
    })),
    canHint: state.phase === 'clue' && speaker?.id === playerId,
    canVote: state.phase === 'vote' && !you?.vote,
    canGuess: state.phase === 'guess' && youAreBlank,
    round: state.round,
    winner: state.winner,
    reason: state.phase === 'over' ? state.reason : '',
    log: state.log.slice(-8),
    category: imposterCategory(state.category).name,
  }
}

export function blankChat(state: BlankState, _playerId: string): { public: boolean } {
  return { public: state.phase === 'over' }
}
