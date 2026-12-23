import { fail, type GameAction, type SeatInfo, type Step } from '../actions'
import { shuffle, type Rng } from '../cards'

type Role = 'citizen' | 'insider' | 'patron'
type Policy = 'charter' | 'warrant'
type Power = 'none' | 'read' | 'peek' | 'session' | 'dismiss'

interface CouncilPlayer {
  id: string
  name: string
  role: Role
  alive: boolean
  notes: string[]
}

interface Government {
  speakerId: string
  clerkId: string
}

export interface CouncilState {
  players: CouncilPlayer[]
  phase:
    | 'nominate'
    | 'vote'
    | 'speaker'
    | 'clerk'
    | 'consent'
    | 'read'
    | 'session'
    | 'dismiss'
    | 'over'
  speaker: number
  resume: number | null
  clerkId: string | null
  votes: Record<string, 'aye' | 'nay'>
  fails: number
  charters: number
  warrants: number
  deck: Policy[]
  discard: Policy[]
  held: Policy[]
  lastGov: Government | null
  investigated: string[]
  vetoUnlocked: boolean
  vetoSpent: boolean
  winner: 'civic' | 'inner' | null
  reason: string
  log: string[]
  banner: string
}

export interface CouncilView {
  kind: 'council'
  phase: CouncilState['phase']
  you: { role: Role; alive: boolean; notes: string[] }
  allies: { id: string; name: string; role: Role }[]
  players: {
    id: string
    name: string
    alive: boolean
    speaker: boolean
    clerk: boolean
    voted: boolean
    eligible: boolean
    self: boolean
  }[]
  charters: number
  warrants: number
  fails: number
  vetoUnlocked: boolean
  held: Policy[] | null
  powers: Power[]
  banner: string
  winner: CouncilState['winner']
  reason: string
  log: string[]
  canNominate: boolean
  canVote: boolean
  canPolicy: boolean
  canVeto: boolean
  canConsent: boolean
  canPick: boolean
}

function rolesFor(count: number): Role[] {
  const insiders = count >= 9 ? 3 : count >= 7 ? 2 : 1
  const roles: Role[] = ['patron']
  for (let i = 0; i < insiders; i++) roles.push('insider')
  while (roles.length < count) roles.push('citizen')
  return roles
}

function powerOn(count: number, warrantNumber: number): Power {
  if (warrantNumber >= 6) return 'none'
  if (count <= 6) {
    if (warrantNumber === 3) return 'peek'
    if (warrantNumber === 4 || warrantNumber === 5) return 'dismiss'
    return 'none'
  }
  if (count <= 8) {
    if (warrantNumber === 2) return 'read'
    if (warrantNumber === 3) return 'session'
    if (warrantNumber === 4 || warrantNumber === 5) return 'dismiss'
    return 'none'
  }
  if (warrantNumber === 1 || warrantNumber === 2) return 'read'
  if (warrantNumber === 3) return 'session'
  if (warrantNumber === 4 || warrantNumber === 5) return 'dismiss'
  return 'none'
}

export function councilPowers(count: number): Power[] {
  return [1, 2, 3, 4, 5, 6].map((n) => (n === 6 ? 'none' : powerOn(count, n)))
}

function log(state: CouncilState, line: string) {
  state.log.push(line)
  if (state.log.length > 48) state.log.shift()
}

function living(state: CouncilState) {
  return state.players.filter((player) => player.alive)
}

function nextLiving(state: CouncilState, from: number): number {
  for (let step = 1; step <= state.players.length; step++) {
    const index = (from + step) % state.players.length
    if (state.players[index].alive) return index
  }
  return from
}

function blockedClerk(state: CouncilState, id: string): boolean {
  if (!state.lastGov) return false
  if (state.players.length === 5) return id === state.lastGov.clerkId
  return id === state.lastGov.clerkId || id === state.lastGov.speakerId
}

function eligibleClerks(state: CouncilState): CouncilPlayer[] {
  const speaker = state.players[state.speaker]
  return living(state).filter((player) => player.id !== speaker.id && !blockedClerk(state, player.id))
}

function closeIfAlone(state: CouncilState): boolean {
  const alive = living(state)
  if (alive.length >= 2) return false
  const patronAlive = alive.some((player) => player.role === 'patron')
  state.phase = 'over'
  state.winner = patronAlive ? 'inner' : 'civic'
  state.reason = patronAlive ? 'The Patron holds the council alone.' : 'The Patron is gone.'
  state.banner = patronAlive ? 'The inner circle wins.' : 'The civic side wins.'
  log(state, state.reason)
  return true
}

function advanceSpeaker(state: CouncilState) {
  if (closeIfAlone(state)) return
  if (state.resume !== null) {
    const resume = state.players[state.resume].alive ? state.resume : nextLiving(state, state.resume)
    state.speaker = resume
    state.resume = null
  } else {
    state.speaker = nextLiving(state, state.speaker)
  }
  state.clerkId = null
  state.votes = {}
  state.held = []
  state.vetoSpent = false
  state.phase = 'nominate'
  if (eligibleClerks(state).length === 0) {
    state.lastGov = null
    log(state, 'Term limits lift. Anyone else may serve.')
  }
  state.banner = `${state.players[state.speaker].name} nominates a clerk.`
}

function ensureDeck(state: CouncilState, need: number, rng: Rng) {
  if (state.deck.length >= need) return
  state.deck = shuffle([...state.deck, ...state.discard], rng)
  state.discard = []
}

function checkPolicyWin(state: CouncilState): boolean {
  if (state.charters >= 5) {
    state.phase = 'over'
    state.winner = 'civic'
    state.reason = 'Five charters have passed.'
    state.banner = 'The civic side wins.'
    return true
  }
  if (state.warrants >= 6) {
    state.phase = 'over'
    state.winner = 'inner'
    state.reason = 'Six warrants have passed.'
    state.banner = 'The inner circle wins.'
    return true
  }
  return false
}

function enact(state: CouncilState, policy: Policy, allowPower: boolean, rng: Rng) {
  if (policy === 'charter') {
    state.charters += 1
    log(state, `A charter is enacted (${state.charters}).`)
  } else {
    state.warrants += 1
    log(state, `A warrant is enacted (${state.warrants}).`)
  }
  state.held = []
  if (checkPolicyWin(state)) return
  if (policy === 'warrant' && allowPower) {
    const power = powerOn(state.players.length, state.warrants)
    if (state.players.length >= 9 && state.warrants >= 5) state.vetoUnlocked = true
    if (power === 'peek') {
      ensureDeck(state, 3, rng)
      const top = state.deck.slice(0, 3)
      state.players[state.speaker].notes.push(`Top of the deck: ${top.join(', ')}.`)
      log(state, `${state.players[state.speaker].name} looks at the top of the deck.`)
      advanceSpeaker(state)
      return
    }
    if (power === 'read') {
      const speaker = state.players[state.speaker]
      const readable = living(state).filter((player) => player.id !== speaker.id && !state.investigated.includes(player.id))
      if (readable.length === 0) {
        log(state, 'No ledger is left to read.')
        advanceSpeaker(state)
        return
      }
      state.phase = 'read'
      state.banner = `${speaker.name} may read one player's ledger.`
      return
    }
    if (power === 'session') {
      state.phase = 'session'
      state.banner = `${state.players[state.speaker].name} calls the next speaker.`
      return
    }
    if (power === 'dismiss') {
      state.phase = 'dismiss'
      state.banner = `${state.players[state.speaker].name} dismisses a player.`
      return
    }
  }
  advanceSpeaker(state)
}

function chaos(state: CouncilState, rng: Rng) {
  ensureDeck(state, 1, rng)
  const policy = state.deck.shift()
  state.fails = 0
  state.lastGov = null
  log(state, 'Three votes failed. The top policy enacts itself.')
  if (!policy) return
  enact(state, policy, false, rng)
}

function resolveVote(state: CouncilState) {
  const voters = living(state)
  if (voters.some((player) => !state.votes[player.id])) return
  const ayes = voters.filter((player) => state.votes[player.id] === 'aye')
  const nays = voters.length - ayes.length
  const clerk = state.players.find((player) => player.id === state.clerkId)
  log(state, `Vote ${ayes.length}–${nays} on ${clerk?.name ?? 'the clerk'}.`)
  if (ayes.length <= nays || !clerk) {
    state.fails += 1
    log(state, `The nomination fails (${state.fails}/3).`)
    state.votes = {}
    state.clerkId = null
    if (state.fails >= 3) return 'chaos' as const
    advanceSpeaker(state)
    return 'ok' as const
  }
  state.fails = 0
  state.lastGov = { speakerId: state.players[state.speaker].id, clerkId: clerk.id }
  if (state.warrants >= 3 && clerk.role === 'patron') {
    state.phase = 'over'
    state.winner = 'inner'
    state.reason = `${clerk.name}, the Patron, was seated as clerk.`
    state.banner = 'The inner circle wins.'
    log(state, state.reason)
    return 'ok' as const
  }
  return 'legislate' as const
}

export function createCouncil(seats: SeatInfo[], rng: Rng): CouncilState {
  const roles = shuffle(rolesFor(seats.length), rng)
  const deck = shuffle(
    [...Array(6).fill('charter'), ...Array(11).fill('warrant')] as Policy[],
    rng,
  )
  const players = seats.map((seat, index) => ({
    id: seat.id,
    name: seat.name,
    role: roles[index],
    alive: true,
    notes: [] as string[],
  }))
  return {
    players,
    phase: 'nominate',
    speaker: 0,
    resume: null,
    clerkId: null,
    votes: {},
    fails: 0,
    charters: 0,
    warrants: 0,
    deck,
    discard: [],
    held: [],
    lastGov: null,
    investigated: [],
    vetoUnlocked: false,
    vetoSpent: false,
    winner: null,
    reason: '',
    log: ['The council is seated. Roles stay hidden.'],
    banner: `${players[0].name} nominates a clerk.`,
  }
}

export function applyCouncil(input: CouncilState, playerId: string, action: GameAction, rng: Rng): Step<CouncilState> {
  const state = structuredClone(input)
  if (state.phase === 'over') {
    if (action.type === 'continue') return { ok: true, state: createCouncil(state.players, rng) }
    return fail('This council has already ended.')
  }
  const actor = state.players.find((player) => player.id === playerId)
  if (!actor || !actor.alive) return fail('You are out of this council.')
  const speaker = state.players[state.speaker]
  if (state.phase === 'read') {
    const readable = living(state).filter((player) => player.id !== speaker.id && !state.investigated.includes(player.id))
    if (readable.length === 0) {
      log(state, 'No ledger is left to read.')
      advanceSpeaker(state)
      return { ok: true, state }
    }
  }
  if (state.phase === 'nominate' && eligibleClerks(state).length === 0 && living(state).length >= 2) {
    state.lastGov = null
    log(state, 'Term limits lift. Anyone else may serve.')
  }
  if (closeIfAlone(state)) return { ok: true, state }

  if (action.type === 'nominate' && state.phase === 'nominate') {
    if (actor.id !== speaker.id) return fail('Only the speaker nominates.')
    const target = state.players.find((player) => player.id === action.target)
    if (!target || !target.alive) return fail('Choose a living player.')
    if (target.id === speaker.id) return fail('The speaker cannot also be the clerk.')
    if (blockedClerk(state, target.id)) return fail('That player sat on the last government.')
    state.clerkId = target.id
    state.votes = {}
    state.phase = 'vote'
    state.banner = `Vote on ${speaker.name} and ${target.name}.`
    log(state, `${speaker.name} nominates ${target.name}.`)
    return { ok: true, state }
  }

  if (action.type === 'ballot' && state.phase === 'vote') {
    state.votes[actor.id] = action.vote
    const result = resolveVote(state)
    if (result === 'chaos') chaos(state, rng)
    if (result === 'legislate') {
      ensureDeck(state, 3, rng)
      state.held = state.deck.splice(0, 3)
      state.phase = 'speaker'
      state.banner = `${speaker.name} sets one policy aside.`
    }
    return { ok: true, state }
  }

  if (action.type === 'policy' && state.phase === 'speaker') {
    if (actor.id !== speaker.id) return fail('The speaker chooses the discard.')
    if (action.index < 0 || action.index >= state.held.length) return fail('Choose a policy.')
    const [discarded] = state.held.splice(action.index, 1)
    state.discard.push(discarded)
    state.phase = 'clerk'
    state.vetoSpent = false
    const clerk = state.players.find((player) => player.id === state.clerkId)
    state.banner = `${clerk?.name ?? 'The clerk'} enacts one policy.`
    return { ok: true, state }
  }

  if (action.type === 'veto' && state.phase === 'clerk') {
    if (actor.id !== state.clerkId) return fail('Only the clerk can ask to set the policies aside.')
    if (!state.vetoUnlocked) return fail('Set-aside is not open yet.')
    if (state.vetoSpent) return fail('The speaker already refused.')
    state.phase = 'consent'
    state.banner = `${speaker.name} may agree to set both policies aside.`
    return { ok: true, state }
  }

  if (action.type === 'consent' && state.phase === 'consent') {
    if (actor.id !== speaker.id) return fail('The speaker answers the request.')
    if (!action.agree) {
      state.phase = 'clerk'
      state.vetoSpent = true
      state.banner = 'The speaker refused. The clerk must enact a policy.'
      log(state, `${speaker.name} refuses to set the policies aside.`)
      return { ok: true, state }
    }
    state.discard.push(...state.held)
    state.held = []
    state.fails += 1
    log(state, `Both policies are set aside (${state.fails}/3).`)
    if (state.fails >= 3) chaos(state, rng)
    else advanceSpeaker(state)
    return { ok: true, state }
  }

  if (action.type === 'policy' && state.phase === 'clerk') {
    if (actor.id !== state.clerkId) return fail('The clerk enacts the policy.')
    if (action.index < 0 || action.index >= state.held.length) return fail('Choose a policy.')
    const [chosen] = state.held.splice(action.index, 1)
    state.discard.push(...state.held)
    enact(state, chosen, true, rng)
    return { ok: true, state }
  }

  if (action.type === 'pick' && state.phase === 'read') {
    if (actor.id !== speaker.id) return fail('The speaker reads the ledger.')
    const target = state.players.find((player) => player.id === action.target)
    if (!target || !target.alive || target.id === speaker.id) return fail('Choose another living player.')
    if (state.investigated.includes(target.id)) return fail('That ledger was already read.')
    state.investigated.push(target.id)
    const side = target.role === 'citizen' ? 'Civic' : 'Inner'
    speaker.notes.push(`${target.name} is ${side}.`)
    log(state, `${speaker.name} reads a ledger.`)
    advanceSpeaker(state)
    return { ok: true, state }
  }

  if (action.type === 'pick' && state.phase === 'session') {
    if (actor.id !== speaker.id) return fail('The speaker calls the session.')
    const target = state.players.find((player) => player.id === action.target)
    if (!target || !target.alive) return fail('Choose a living player.')
    state.resume = nextLiving(state, state.speaker)
    state.speaker = state.players.indexOf(target)
    state.clerkId = null
    state.votes = {}
    state.held = []
    state.vetoSpent = false
    state.phase = 'nominate'
    state.banner = `${target.name} nominates a clerk for this session.`
    log(state, `${actor.name} calls ${target.name} to speak next.`)
    return { ok: true, state }
  }

  if (action.type === 'pick' && state.phase === 'dismiss') {
    if (actor.id !== speaker.id) return fail('The speaker dismisses.')
    const target = state.players.find((player) => player.id === action.target)
    if (!target || !target.alive || target.id === speaker.id) return fail('Choose another living player.')
    target.alive = false
    log(state, `${target.name} is dismissed.`)
    if (target.role === 'patron') {
      state.phase = 'over'
      state.winner = 'civic'
      state.reason = `${target.name}, the Patron, was dismissed.`
      state.banner = 'The civic side wins.'
      return { ok: true, state }
    }
    advanceSpeaker(state)
    return { ok: true, state }
  }

  return fail('That action is not available now.')
}

export function viewCouncil(state: CouncilState, playerId: string): CouncilView {
  const you = state.players.find((player) => player.id === playerId)!
  const speaker = state.players[state.speaker]
  const allies =
    you.role === 'insider'
      ? state.players
          .filter((player) => player.id !== you.id && player.role !== 'citizen')
          .map((player) => ({ id: player.id, name: player.name, role: player.role }))
      : []
  const seeHeld =
    (state.phase === 'speaker' && you.id === speaker.id) ||
    ((state.phase === 'clerk' || state.phase === 'consent') && you.id === state.clerkId)
  return {
    kind: 'council',
    phase: state.phase,
    you: { role: you.role, alive: you.alive, notes: you.notes },
    allies,
    players: state.players.map((player, index) => ({
      id: player.id,
      name: player.name,
      alive: player.alive,
      speaker: index === state.speaker,
      clerk: player.id === state.clerkId,
      voted: Boolean(state.votes[player.id]),
      eligible: state.phase === 'nominate' && eligibleClerks(state).some((candidate) => candidate.id === player.id),
      self: player.id === playerId,
    })),
    charters: state.charters,
    warrants: state.warrants,
    fails: state.fails,
    vetoUnlocked: state.vetoUnlocked,
    held: seeHeld ? state.held : null,
    powers: councilPowers(state.players.length),
    banner: state.banner,
    winner: state.winner,
    reason: state.phase === 'over' ? state.reason : '',
    log: state.log.slice(-10),
    canNominate: state.phase === 'nominate' && you.alive && you.id === speaker.id,
    canVote: state.phase === 'vote' && you.alive && !state.votes[you.id],
    canPolicy:
      you.alive &&
      ((state.phase === 'speaker' && you.id === speaker.id) || (state.phase === 'clerk' && you.id === state.clerkId)),
    canVeto: state.phase === 'clerk' && you.id === state.clerkId && state.vetoUnlocked && !state.vetoSpent,
    canConsent: state.phase === 'consent' && you.id === speaker.id,
    canPick: you.alive && you.id === speaker.id && (state.phase === 'read' || state.phase === 'session' || state.phase === 'dismiss'),
  }
}

export function councilChat(state: CouncilState, playerId: string): { public: boolean } {
  const you = state.players.find((player) => player.id === playerId)
  return { public: Boolean(you?.alive) }
}
