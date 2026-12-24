import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { shuffle, type Rng } from '../cards'
import { TRIVIA_LEVELS, topicName, triviaCount, triviaLevel, triviaTopics, type Level, type TopicId } from './trivia-topics'

export type { Level }

export interface Question {
  id: string
  topic: TopicId
  level: Level
  ask: string
  answer: string
  /** Three believable wrong answers. */
  wrong: [string, string, string]
}

interface Asked {
  id: string
  topic: TopicId
  level: Level
  ask: string
  choices: string[]
  right: number
}

interface TriviaPlayer {
  id: string
  name: string
  score: number
  /** The choice locked in for this question. */
  choice: number | null
  /** Milliseconds it took them. */
  took: number
  /** Points this question brought, once it is over. */
  gained: number
  /** Right or wrong, for each question so far. */
  results: boolean[]
  /** Has read the answer and tapped Next. */
  ready: boolean
}

export interface TriviaState {
  phase: 'ready' | 'ask' | 'reveal' | 'over'
  players: TriviaPlayer[]
  questions: Asked[]
  index: number
  /** When this phase ends by itself. */
  endsAt: number
  /** The table's level, number of questions and topics, as it was set up. */
  setting: string
  /** Questions this table has had, latest last, so none comes round again until the topics run out. */
  used: string[]
  /** Counts up with each new game at this table. */
  round: number
  log: string[]
}

export interface TriviaView {
  kind: 'trivia'
  phase: TriviaState['phase']
  /** From 1. */
  number: number
  total: number
  topics: string
  topic: string
  level: Level
  /** The last question counts double. */
  double: boolean
  ask: string
  choices: string[]
  /** Which choice was right, only once the question is over. */
  right: number | null
  yourChoice: number | null
  canAnswer: boolean
  /** Milliseconds until this phase ends, when this view was made. */
  left: number
  players: { id: string; name: string; you: boolean; score: number; answered: boolean; choice: number | null; gained: number; correct: number; streak: number; ready: boolean }[]
  /** How you did on each question so far. */
  yourResults: boolean[]
  /** Everyone level at the top, once the game is over. */
  winners: string[]
  round: number
  log: string[]
}

export const ASK_MS = 15_000
/** The answer stays up this long, or until everyone at the table has tapped Next. */
export const REVEAL_MS = 5000
/** Three, two, one. */
export const READY_MS = 2400
/** An answer sent on the buzzer still counts if it arrives this soon after. */
const GRACE_MS = 700

/** What a right answer is worth with `left` ms on the clock: full marks at once, falling to half as time runs out. */
export function worth(level: Level, left: number, double: boolean) {
  const part = 0.5 + 0.5 * Math.max(0, Math.min(1, left / ASK_MS))
  const full = TRIVIA_LEVELS.find((item) => item.id === level)!.points
  return Math.ceil((full * part) / 10) * 10 * (double ? 2 : 1)
}

export const triviaClock = { now: () => Date.now() }

/** The questions live on the server, which hands them over here: the page never carries an answer. */
let bank: Question[] = []
export function loadQuestions(questions: Question[]) {
  bank = questions
}

/** Once a table has had everything, this many of its latest questions stay out for as long as others can do. */
const RECENT = 20

/** Questions at the table's level, spread over its topics: ones it has not had first, then the ones it had longest ago. */
function draw(setting: string, used: string[], rng: Rng): { questions: Asked[]; used: string[] } {
  const topics = triviaTopics(setting)
  const level = triviaLevel(setting)
  const count = triviaCount(setting)
  const had = new Map(used.map((id, index) => [id, index]))
  const all = bank.filter((item) => item.level === level && topics.includes(item.topic))
  const fresh = all.filter((item) => !had.has(item.id))
  const again = all.filter((item) => had.has(item.id)).sort((a, b) => had.get(a.id)! - had.get(b.id)!)

  // One from each topic in turn, starting from a different topic each game.
  const order = shuffle([...topics], rng)
  const picked: Question[] = []
  let turn = 0
  const take = (from: Question[]) => {
    const left = shuffle([...from], rng)
    for (; picked.length < count && left.length > 0; turn++) {
      const at = left.findIndex((item) => item.topic === order[turn % order.length])
      if (at >= 0) picked.push(...left.splice(at, 1))
    }
  }
  take(fresh)
  take(again.slice(0, Math.max(count - picked.length, again.length - RECENT)))

  const questions = shuffle(picked, rng).map((item) => {
    const choices = shuffle([item.answer, ...item.wrong], rng)
    return { id: item.id, topic: item.topic, level: item.level, ask: item.ask, choices, right: choices.indexOf(item.answer) }
  })
  const now = new Set(questions.map((item) => item.id))
  return { questions, used: [...used.filter((id) => !now.has(id)), ...now] }
}

export function createTrivia(seats: SeatInfo[], rng: Rng, options?: { category?: string; used?: string[]; round?: number }): TriviaState {
  const setting = [triviaLevel(options?.category), triviaCount(options?.category), ...triviaTopics(options?.category)].join(',')
  const { questions, used } = draw(setting, options?.used ?? [], rng)
  return {
    phase: 'ready',
    players: seats.map((seat) => ({ id: seat.id, name: seat.name, score: 0, choice: null, took: 0, gained: 0, results: [], ready: false })),
    questions,
    index: 0,
    endsAt: triviaClock.now() + READY_MS,
    setting,
    used,
    round: options?.round ?? 1,
    log: [],
  }
}

/** When the table moves on by itself, or null when it waits for someone. */
export function triviaDue(state: TriviaState): number | null {
  if (state.phase === 'over') return null
  return state.endsAt + (state.phase === 'ask' ? GRACE_MS : 0)
}

const log = (state: TriviaState, line: string) => {
  state.log = [...state.log, line].slice(-30)
}

const last = (state: TriviaState) => state.index + 1 >= state.questions.length

function reveal(state: TriviaState, now: number) {
  const question = state.questions[state.index]
  for (const player of state.players) {
    const right = player.choice === question.right
    player.gained = right ? worth(question.level, ASK_MS - player.took, last(state)) : 0
    player.score += player.gained
    player.results.push(right)
    player.ready = false
  }
  state.phase = 'reveal'
  state.endsAt = now + REVEAL_MS
  const right = state.players.filter((player) => player.gained > 0).map((player) => player.name)
  log(state, `The answer was ${question.choices[question.right]}. ${right.length > 0 ? `${right.length > 1 ? `${right.slice(0, -1).join(', ')} and ${right.at(-1)}` : right[0]} got it.` : 'Nobody got it.'}`)
}

/** The table moves on: the question opens, the answer comes up, the next one follows, or the game ends. */
function moveOn(state: TriviaState, now: number) {
  if (state.phase === 'ask') return reveal(state, now)
  if (state.phase === 'reveal' && last(state)) {
    state.phase = 'over'
    const top = winners(state)
    const names = state.players.filter((player) => top.includes(player.id)).map((player) => player.name)
    log(state, names.length > 1 ? `${names.join(' and ')} tie.` : `${names[0]} wins.`)
    return
  }
  if (state.phase === 'reveal') state.index += 1
  state.phase = 'ask'
  state.endsAt = now + ASK_MS
  for (const player of state.players) Object.assign(player, { choice: null, took: 0, gained: 0, ready: false })
  log(state, `Question ${state.index + 1}. ${state.questions[state.index].ask}`)
}

/** True when nobody in `ids` is still answering, or still reading the answer. */
export function allIn(state: TriviaState, ids: string[]) {
  const here = state.players.filter((player) => ids.includes(player.id))
  if (here.length === 0) return false
  return state.phase === 'ask' ? here.every((player) => player.choice !== null) : state.phase === 'reveal' && here.every((player) => player.ready)
}

/** For the server, once everyone who is here is done: moves on without waiting for the clock. */
export function hurryTrivia(input: TriviaState): TriviaState {
  const state = structuredClone(input)
  moveOn(state, triviaClock.now())
  return state
}

/** Someone is back at a table that held for them: if the time ran out meanwhile, they get it again. */
export function resumeTrivia(input: TriviaState): TriviaState {
  const now = triviaClock.now()
  const due = triviaDue(input)
  if (due === null || now < due) return input
  const wait = { ready: READY_MS, ask: ASK_MS, reveal: REVEAL_MS, over: 0 }[input.phase]
  return { ...structuredClone(input), endsAt: now + wait }
}

export function applyTrivia(input: TriviaState, playerId: string, action: GameAction, rng: Rng): Step<TriviaState> {
  if (!action || typeof action !== 'object') return fail('You can’t do that right now.')
  if (!input.players.some((item) => item.id === playerId)) return fail('You’re not at this table.')
  const now = triviaClock.now()
  if (action.type === 'continue' && input.phase === 'over') {
    return { ok: true, state: createTrivia(input.players, rng, { category: input.setting, used: input.used, round: input.round + 1 }) }
  }
  const state = structuredClone(input)

  // An answer to a question that has gone by, or one sent twice because the connection dropped:
  // the table already shows how that went, so there is nothing to say and nothing to change.
  if (action.type === 'answer' && action.number !== undefined) {
    const given = state.players.find((item) => item.id === playerId)!.choice
    if (state.phase !== 'ask' || action.number !== state.index + 1 || given === action.choice) return { ok: true, state }
  }

  if (action.type === 'answer' && state.phase === 'ask') {
    const player = state.players.find((item) => item.id === playerId)!
    if (now > state.endsAt + GRACE_MS) return fail('Time’s up.')
    if (player.choice !== null) return fail('You’ve already answered.')
    const question = state.questions[state.index]
    if (!Number.isInteger(action.choice) || action.choice < 0 || action.choice >= question.choices.length) return fail('Pick one of the answers.')
    player.choice = action.choice
    const spent = Math.max(0, now - (state.endsAt - ASK_MS))
    player.took = Math.min(ASK_MS, Math.max(spent, Number.isFinite(action.after) ? action.after! : 0))
    if (state.players.every((item) => item.choice !== null)) reveal(state, now)
    return { ok: true, state }
  }

  // Read it: on to the next one. The server moves on once everyone here has said so.
  if (action.type === 'next') {
    // A late or second tap is nothing to complain about, and changes nothing.
    if (state.phase === 'reveal' && action.number === state.index + 1) state.players.find((item) => item.id === playerId)!.ready = true
    return { ok: true, state }
  }

  // The clock ran out. It doesn't matter who says so, only that it's true.
  if (action.type === 'time' && state.phase !== 'over') {
    if (now < triviaDue(state)!) return fail('There’s still time.')
    moveOn(state, now)
    return { ok: true, state }
  }

  return fail('You can’t do that right now.')
}

function winners(state: TriviaState) {
  const best = Math.max(...state.players.map((player) => player.score))
  return state.players.filter((player) => player.score === best).map((player) => player.id)
}

export function viewTrivia(state: TriviaState, playerId: string): TriviaView {
  const question = state.questions[state.index]
  const shown = state.phase === 'reveal' || state.phase === 'over'
  const waiting = state.phase === 'ready'
  const you = state.players.find((player) => player.id === playerId)
  return {
    kind: 'trivia',
    phase: state.phase,
    number: state.index + 1,
    total: state.questions.length,
    topics: triviaTopics(state.setting).length === triviaTopics().length ? 'Every topic' : triviaTopics(state.setting).map(topicName).join(', '),
    topic: topicName(question.topic),
    level: question.level,
    double: last(state),
    // Nothing about a question goes out before its time starts.
    ask: waiting ? '' : question.ask,
    choices: waiting ? [] : question.choices,
    right: shown ? question.right : null,
    yourChoice: you?.choice ?? null,
    canAnswer: state.phase === 'ask' && you !== undefined && you.choice === null,
    left: Math.max(0, state.endsAt - triviaClock.now()),
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      you: player.id === playerId,
      score: player.score,
      answered: player.choice !== null,
      choice: shown ? player.choice : null,
      gained: player.gained,
      correct: player.results.filter(Boolean).length,
      streak: player.results.length - 1 - player.results.lastIndexOf(false),
      ready: player.ready,
    })),
    yourResults: you?.results ?? [],
    winners: state.phase === 'over' ? winners(state) : [],
    round: state.round,
    log: state.log,
  }
}

export function triviaChat(state: TriviaState): { public: boolean; note?: string } {
  return state.phase === 'ask' ? { public: false, note: 'Chat opens between questions.' } : { public: true }
}
