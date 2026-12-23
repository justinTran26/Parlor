import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { shuffle, type Rng } from '../cards'
import { SIGNAL_WORDS } from './words'

export type SignalOwner = 'a' | 'b' | 'neutral' | 'snare'

export function teamName(team: 'a' | 'b') {
  return team === 'a' ? 'Red' : 'Blue'
}

export interface SignalTile {
  id: string
  text: string
  owner: SignalOwner
  revealed: boolean
}

export interface SignalState {
  tiles: SignalTile[]
  teams: { a: string[]; b: string[] }
  names: Record<string, string>
  leads: { a: string; b: string }
  start: 'a' | 'b'
  turn: 'a' | 'b'
  phase: 'clue' | 'guess' | 'over'
  clue: { word: string; count: number } | null
  guessesLeft: number
  madeGuess: boolean
  winner: 'a' | 'b' | null
  log: string[]
  banner: string
}

export interface SignalView {
  kind: 'signal'
  tiles: { id: string; text: string; owner: SignalOwner | null; revealed: boolean; yours: boolean }[]
  teams: { a: string[]; b: string[] }
  names: Record<string, string>
  leads: { a: string; b: string }
  turn: 'a' | 'b'
  phase: SignalState['phase']
  youAreLead: boolean
  yourTeam: 'a' | 'b' | null
  clue: SignalState['clue']
  guessesLeft: number
  scores: { a: number; b: number; aTotal: number; bTotal: number }
  banner: string
  log: string[]
  canClue: boolean
  canGuess: boolean
  canEnd: boolean
  winner: 'a' | 'b' | null
}

function log(state: SignalState, line: string) {
  state.log.push(line)
  if (state.log.length > 40) state.log.shift()
}

function remaining(state: SignalState, team: 'a' | 'b') {
  return state.tiles.filter((tile) => tile.owner === team && !tile.revealed).length
}

function found(state: SignalState, team: 'a' | 'b') {
  return state.tiles.filter((tile) => tile.owner === team && tile.revealed).length
}

function total(state: SignalState, team: 'a' | 'b') {
  return state.tiles.filter((tile) => tile.owner === team).length
}

function passTurn(state: SignalState) {
  state.turn = state.turn === 'a' ? 'b' : 'a'
  state.phase = 'clue'
  state.clue = null
  state.guessesLeft = 0
  state.madeGuess = false
  const lead = state.names[state.leads[state.turn]]
  state.banner = `${lead} gives one word.`
}

export function createSignal(seats: SeatInfo[], rng: Rng): SignalState {
  const teams = {
    a: seats.filter((seat) => seat.team === 'a').map((seat) => seat.id),
    b: seats.filter((seat) => seat.team !== 'a').map((seat) => seat.id),
  }
  const leadFor = (team: 'a' | 'b') =>
    seats.find((seat) => seat.team === team && seat.lead)?.id ?? teams[team][0]
  const words = shuffle(SIGNAL_WORDS, rng).slice(0, 25)
  const start: 'a' | 'b' = rng() < 0.5 ? 'a' : 'b'
  const other = start === 'a' ? 'b' : 'a'
  const owners: SignalOwner[] = shuffle(
    [
      ...Array(9).fill(start),
      ...Array(8).fill(other),
      ...Array(7).fill('neutral'),
      'snare',
    ] as SignalOwner[],
    rng,
  )
  const names = Object.fromEntries(seats.map((seat) => [seat.id, seat.name]))
  const leads = { a: leadFor('a'), b: leadFor('b') }
  return {
    tiles: words.map((text, index) => ({
      id: `w${index}`,
      text,
      owner: owners[index],
      revealed: false,
    })),
    teams,
    names,
    leads,
    start,
    turn: start,
    phase: 'clue',
    clue: null,
    guessesLeft: 0,
    madeGuess: false,
    winner: null,
    log: [`${teamName(start)} opens.`],
    banner: `${names[leads[start]]} gives one word.`,
  }
}

export function applySignal(input: SignalState, playerId: string, action: GameAction, rng: Rng): Step<SignalState> {
  const state = structuredClone(input)
  if (state.phase === 'over') {
    if (action.type !== 'continue') return fail('This board is finished.')
    const seats: SeatInfo[] = [
      ...state.teams.a.map((id) => ({ id, name: state.names[id], team: 'a' as const, lead: state.leads.a === id })),
      ...state.teams.b.map((id) => ({ id, name: state.names[id], team: 'b' as const, lead: state.leads.b === id })),
    ]
    return { ok: true, state: createSignal(seats, rng) }
  }
  const team = state.teams.a.includes(playerId) ? 'a' : state.teams.b.includes(playerId) ? 'b' : null
  if (!team) return fail('You are not on a team.')
  const lead = state.leads[state.turn] === playerId

  if (action.type === 'clue' && state.phase === 'clue') {
    if (!lead || team !== state.turn) return fail('The lead gives the code.')
    const word = action.word.trim().toLowerCase()
    if (!/^[a-z]{2,20}$/.test(word)) return fail('Use one word, letters only.')
    if (state.tiles.some((tile) => tile.text.toLowerCase() === word)) return fail('That word is already on the board.')
    const left = remaining(state, state.turn)
    if (!Number.isInteger(action.count) || action.count < 0 || action.count > left) {
      return fail(`The number has to be between 0 and ${left}.`)
    }
    state.clue = { word, count: action.count }
    state.guessesLeft = action.count === 0 ? 25 : action.count + 1
    state.madeGuess = false
    state.phase = 'guess'
    state.banner = `${word} ${action.count}. ${state.names[state.teams[state.turn].find((id) => id !== state.leads[state.turn]) ?? ''] || 'The team'} guesses.`
    log(state, `${state.names[playerId]} says “${word}” for ${action.count}.`)
    return { ok: true, state }
  }

  if (action.type === 'end-turn' && state.phase === 'guess') {
    if (lead || team !== state.turn) return fail('The guessing team ends the turn.')
    if (!state.madeGuess) return fail('Make at least one guess first.')
    passTurn(state)
    log(state, 'The turn ends.')
    return { ok: true, state }
  }

  if (action.type === 'guess' && state.phase === 'guess') {
    if (lead || team !== state.turn) return fail('Only the guessing team can choose.')
    const tile = state.tiles.find((item) => item.id === action.word || item.text === action.word)
    if (!tile || tile.revealed) return fail('Choose a covered word.')
    tile.revealed = true
    state.madeGuess = true
    state.guessesLeft -= 1
    if (tile.owner === 'snare') {
      state.winner = state.turn === 'a' ? 'b' : 'a'
      state.phase = 'over'
      state.banner = `${state.names[playerId]} hit the snare.`
      log(state, state.banner)
      return { ok: true, state }
    }
    if (tile.owner === state.turn) {
      log(state, `${tile.text} belongs to this team.`)
      if (remaining(state, state.turn) === 0) {
        state.winner = state.turn
        state.phase = 'over'
        state.banner = `${teamName(state.turn)} finds every word.`
        log(state, state.banner)
        return { ok: true, state }
      }
      if (state.guessesLeft <= 0) passTurn(state)
      return { ok: true, state }
    }
    if (tile.owner === 'a' || tile.owner === 'b') {
      log(state, `${tile.text} belongs to the other team.`)
      if (remaining(state, tile.owner) === 0) {
        state.winner = tile.owner
        state.phase = 'over'
        state.banner = `${teamName(tile.owner)} finds every word.`
        log(state, state.banner)
        return { ok: true, state }
      }
    } else {
      log(state, `${tile.text} is neutral.`)
    }
    passTurn(state)
    return { ok: true, state }
  }

  return fail('That action is not available now.')
}

export function viewSignal(state: SignalState, playerId: string): SignalView {
  const yourTeam = state.teams.a.includes(playerId) ? 'a' : state.teams.b.includes(playerId) ? 'b' : null
  const youAreLead = yourTeam ? state.leads[yourTeam] === playerId : false
  const showMap = youAreLead
  return {
    kind: 'signal',
    tiles: state.tiles.map((tile) => ({
      id: tile.id,
      text: tile.text,
      owner: tile.revealed || showMap ? tile.owner : null,
      revealed: tile.revealed,
      yours: Boolean(showMap && yourTeam && tile.owner === yourTeam && !tile.revealed),
    })),
    teams: state.teams,
    names: state.names,
    leads: state.leads,
    turn: state.turn,
    phase: state.phase,
    youAreLead,
    yourTeam,
    clue: state.clue,
    guessesLeft: state.phase === 'guess' ? state.guessesLeft : 0,
    scores: {
      a: found(state, 'a'),
      b: found(state, 'b'),
      aTotal: total(state, 'a'),
      bTotal: total(state, 'b'),
    },
    banner: state.banner,
    log: state.log.slice(-8),
    canClue: state.phase === 'clue' && youAreLead && yourTeam === state.turn,
    canGuess: state.phase === 'guess' && !youAreLead && yourTeam === state.turn,
    canEnd: state.phase === 'guess' && state.madeGuess && !youAreLead && yourTeam === state.turn,
    winner: state.winner,
  }
}

export function signalChat(state: SignalState, playerId: string): { public: boolean } {
  const leading = state.leads.a === playerId || state.leads.b === playerId
  return { public: !(leading && state.phase !== 'over') }
}
