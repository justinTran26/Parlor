import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { shuffle, type Rng } from '../cards'
import { imposterCategory } from './imposter-words'

interface BlankPlayer {
  id: string
  name: string
  clue: string | null
  vote: string | null
  /** Words this player gave in earlier rounds of the same word, oldest first. */
  past?: string[]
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
  /** Seat index that speaks first this round. Always 0 after a fresh shuffle of `players`. */
  start: number
  /** Votes each player got in the last vote, kept so the table can see them during the next round. */
  lastVotes: Record<string, number> | null
  /** How the last vote went: who voted for whom, and what came of it. Kept for the announcement. */
  lastVote?: VoteResult | null
  /** Votes taken at this table so far, across words, so each vote's announcement has its own id. */
  votesTaken?: number
  /** Words this table has already had, so none comes round again until the category runs out. */
  used?: string[]
  /** Kept on older tables; speaking order is shuffled each deal instead of rotating from this. */
  opener?: number
  /** Words dealt at this table so far, so each new word gets its own opening. */
  deal?: number
  /** What a caught Imposter guessed the word was. */
  guessed?: string | null
}

export interface VoteResult {
  /** Which vote this was, so the table announces each one once. */
  id: number
  outcome: 'caught' | 'missed' | 'tie' | 'escaped'
  accusedId: string | null
  /** Voter id to the id they voted for. */
  ballots: Record<string, string>
  round: number
}

/** If the Imposter is still in after this many rounds, they win. */
export const IMPOSTER_ROUNDS = 3

export interface BlankView {
  kind: 'blank'
  phase: BlankState['phase']
  word: string | null
  youAreBlank: boolean
  banner: string
  players: { id: string; name: string; clue: string | null; past: string[]; you: boolean; turn: boolean; voted: boolean; votes: number | null; order: number }[]
  /** Who you voted for this round. */
  yourVote: string | null
  lastVote: VoteResult | null
  /** Named only once the round is over. */
  imposterName: string | null
  rounds: number
  canHint: boolean
  canVote: boolean
  canGuess: boolean
  round: number
  winner: BlankState['winner']
  reason: string
  log: string[]
  category: string
  /** Counts up with each new word at this table. */
  deal: number
  /** The caught Imposter's guess, once the game is over. */
  guessed: string | null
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

function speakerAt(state: BlankState, turn: number) {
  return state.players[(state.start + turn) % state.players.length]
}

/** Fresh speaking order for this round: Fisher–Yates via the table rng, first seat speaks. */
function reseat<T>(players: T[], rng: Rng) {
  return shuffle(players, rng)
}

function tally(state: BlankState, rng: Rng) {
  const counts = voteCounts(state)
  const ballots = Object.fromEntries(state.players.filter((player) => player.vote).map((player) => [player.id, player.vote!]))
  const id = (state.votesTaken ?? state.lastVote?.id ?? 0) + 1
  state.votesTaken = id
  state.lastVotes = Object.fromEntries(state.players.map((player) => [player.id, counts.get(player.id) ?? 0]))
  let best = 0
  let leaders: string[] = []
  for (const [id, count] of counts) {
    if (count > best) {
      best = count
      leaders = [id]
    } else if (count === best) leaders.push(id)
  }
  log(state, `Votes: ${state.players.filter((player) => counts.get(player.id)).map((player) => `${counts.get(player.id)} for ${player.name}`).join(', ')}.`)
  const blank = state.players.find((player) => player.id === state.blankId)
  if (leaders.length === 1 && leaders[0] === state.blankId) {
    state.lastVote = { id, outcome: 'caught', accusedId: state.blankId, ballots, round: state.round }
    state.phase = 'guess'
    state.banner = `${blank?.name ?? 'The Imposter'} was the Imposter. One guess at the word.`
    log(state, `${blank?.name ?? 'The Imposter'} was voted out.`)
    return
  }
  const accused = leaders.length === 1 ? state.players.find((player) => player.id === leaders[0]) : null
  const miss = accused ? `${accused.name} was not the Imposter.` : 'A tie. Nobody is out.'
  const last = state.round >= IMPOSTER_ROUNDS
  state.lastVote = { id, outcome: last ? 'escaped' : accused ? 'missed' : 'tie', accusedId: accused?.id ?? null, ballots, round: state.round }
  if (last) {
    finish(state, 'blank', `${miss} ${blank?.name ?? 'The Imposter'} got away after ${IMPOSTER_ROUNDS} rounds.`)
    return
  }
  for (const player of state.players) {
    if (player.clue) player.past = [...(player.past ?? []), player.clue]
    player.clue = null
    player.vote = null
  }
  state.phase = 'clue'
  state.turn = 0
  state.round += 1
  state.players = reseat(state.players, rng)
  state.start = 0
  state.winner = null
  state.reason = ''
  state.banner = `${miss} Round ${state.round} of ${IMPOSTER_ROUNDS}: ${speakerAt(state, 0).name} goes first.`
  log(state, `${miss} Same word, round ${state.round}.`)
}

export function createBlank(seats: SeatInfo[], rng: Rng, options?: { category?: string; used?: string[] }): BlankState {
  const category = imposterCategory(options?.category)
  const seen = new Set(options?.used ?? [])
  const fresh = category.words.filter((item) => !seen.has(item))
  // Every word in the category has come up: start the list again, never with the last one.
  const pool = fresh.length > 0 ? fresh : category.words.filter((item) => item !== options?.used?.at(-1))
  const word = shuffle([...pool], rng)[0] ?? category.words[0]
  const seated = reseat(seats, rng)
  const blank = seated[Math.floor(rng() * seated.length)] ?? seated[0]
  const first = seated[0]
  return {
    players: seated.map((seat) => ({ id: seat.id, name: seat.name, clue: null, vote: null })),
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
    start: 0,
    lastVotes: null,
    used: [...(fresh.length > 0 ? options?.used ?? [] : []), word],
    opener: 0,
    deal: 1,
  }
}

/** The same word, or one is the plural of the other: cat/cats, box/boxes, berry/berries. */
function sameWord(a: string, b: string) {
  const forms = (word: string) => [word, `${word}s`, `${word}es`, word.replace(/y$/, 'ies')]
  return forms(a).includes(b) || forms(b).includes(a)
}

/** Other ways people write a word on the lists. */
const SPELLINGS: Record<string, string> = {
  yoghurt: 'yogurt', doughnut: 'donut', barbeque: 'barbecue', bbq: 'barbecue', omelette: 'omelet', fries: 'french fries',
  hippopotamus: 'hippo', rhinoceros: 'rhino', chimp: 'chimpanzee', rabbits: 'rabbit', bunny: 'rabbit', roach: 'cockroach', croc: 'crocodile', gator: 'alligator',
  jeweller: 'jeweler', counsellor: 'counselor', fireman: 'firefighter', fisherman: 'fisher', vet: 'veterinarian', nyc: 'new york', la: 'los angeles', kiev: 'kyiv',
}

/** Whether a guess names the word: its plural, spacing, and the usual other spellings all count. */
export function namesWord(secret: string, guess: string) {
  const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/^(the|an?) /, '').replace(/ city$/, '').trim()
  const word = plain(secret)
  const said = plain(guess)
  const tight = (text: string) => text.replace(/ /g, '')
  const known = SPELLINGS[said] ?? SPELLINGS[said.replace(/s$/, '')] ?? SPELLINGS[word] ?? ''
  return sameWord(tight(word), tight(said)) || tight(known) === tight(word) || (known !== '' && tight(known) === tight(said))
}

/**
 * Why a word can't be given, or null when it's fine. `secret` is the word for a player who
 * knows it: they can't give the word itself. The Imposter (no secret) can say anything.
 */
export function hintError(secret: string | null, input: string) {
  const word = input.trim().toLowerCase()
  if (!/^[a-z]{2,16}$/.test(word)) return 'One word, letters only.'
  const parts = secret ? [...secret.split(/\s+/), secret.replace(/\s+/g, '')] : []
  if (parts.some((part) => sameWord(part, word))) return 'That’s the word itself. Say something near it.'
  return null
}

export function applyBlank(input: BlankState, playerId: string, action: GameAction, rng: Rng): Step<BlankState> {
  if (!action || typeof action !== 'object') return fail('You can’t do that right now.')
  if (!input.players.some((item) => item.id === playerId)) return fail('You’re not at this table.')
  if (action.type === 'continue' && input.phase === 'over') {
    const next = createBlank(input.players, rng, { category: input.category, used: input.used ?? [input.word] })
    next.votesTaken = input.votesTaken ?? input.lastVote?.id ?? 0
    next.deal = (input.deal ?? 1) + 1
    return { ok: true, state: next }
  }
  const state = structuredClone(input)
  const player = state.players.find((item) => item.id === playerId)
  if (!player) return fail('You’re not at this table.')

  if (action.type === 'hint' && state.phase === 'clue') {
    const speaker = speakerAt(state, state.turn)
    if (speaker?.id !== playerId) return fail('Wait for your turn.')
    if (typeof action.word !== 'string') return fail('One word, letters only.')
    const problem = hintError(playerId === state.blankId ? null : state.word, action.word)
    if (problem) return fail(problem)
    const word = action.word.trim().toLowerCase()
    speaker.clue = word
    log(state, `${speaker.name} says ${word}.`)
    state.turn += 1
    if (state.turn >= state.players.length) {
      state.phase = 'vote'
      state.banner = 'Tap who is the Imposter.'
      log(state, 'Words')
      for (const item of state.players) log(state, `${item.name}: ${item.clue}`)
    } else {
      state.banner = `${speakerAt(state, state.turn).name} says one word.`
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
    if (state.players.every((item) => item.vote)) tally(state, rng)
    else state.banner = `Tap who is the Imposter. ${state.players.filter((item) => item.vote).length} of ${state.players.length} voted.`
    return { ok: true, state }
  }

  if (action.type === 'guess' && state.phase === 'guess') {
    if (playerId !== state.blankId) return fail('Only the Imposter can name the word.')
    if (typeof action.word !== 'string') return fail('Name the word.')
    const word = action.word.trim().toLowerCase().replace(/\s+/g, ' ')
    state.guessed = word.slice(0, 40)
    if (namesWord(state.word, word)) finish(state, 'blank', `${player.name} named the word.`)
    else finish(state, 'table', `The word was ${state.word}.`)
    return { ok: true, state }
  }

  return fail('You can’t do that right now.')
}

export function viewBlank(state: BlankState, playerId: string): BlankView {
  const youAreBlank = state.blankId === playerId
  const showWord = state.phase === 'over' || !youAreBlank
  const start = state.start ?? 0
  const speaker = state.phase === 'clue' ? state.players[(start + state.turn) % state.players.length] : null
  const you = state.players.find((player) => player.id === playerId)
  // Counts stay hidden while the vote is open, so nobody just follows the table. They show once
  // it closes, through the guess and the end.
  const counts = state.phase === 'clue' || state.phase === 'vote' ? null : voteCounts(state)
  const shown = (id: string) => (counts ? counts.get(id) ?? 0 : state.phase === 'clue' && state.lastVotes ? state.lastVotes[id] ?? 0 : null)
  return {
    kind: 'blank',
    phase: state.phase,
    word: showWord ? state.word : null,
    youAreBlank,
    banner: state.banner,
    players: state.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      clue: player.clue,
      past: player.past ?? [],
      you: player.id === playerId,
      turn: player.id === speaker?.id,
      voted: Boolean(player.vote),
      votes: shown(player.id),
      order: (index - start + state.players.length) % state.players.length,
    })),
    yourVote: you?.vote ?? null,
    lastVote: state.lastVote ?? null,
    imposterName: state.phase === 'over' ? state.players.find((player) => player.id === state.blankId)?.name ?? null : null,
    rounds: IMPOSTER_ROUNDS,
    canHint: state.phase === 'clue' && speaker?.id === playerId,
    canVote: state.phase === 'vote' && !you?.vote,
    canGuess: state.phase === 'guess' && youAreBlank,
    round: state.round,
    winner: state.winner,
    reason: state.phase === 'over' ? state.reason : '',
    log: state.log.slice(-8),
    category: imposterCategory(state.category).name,
    deal: state.deal ?? 1,
    guessed: state.phase === 'over' ? state.guessed ?? null : null,
  }
}

export function blankChat(state: BlankState, _playerId: string): { public: boolean; note?: string } {
  if (state.phase === 'over') return { public: true }
  return { public: false, note: 'Chat opens after the round.' }
}
