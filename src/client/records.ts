import type { GameId } from '../shared/actions'

/**
 * How your games have gone, kept on this device so the lobby can pick up where you left off:
 * "Last time, you were Vice President." and small notes like "Caught the Imposter twice".
 * No account, nothing sent anywhere.
 */
export interface LastGame {
  game: GameId
  /** "you were Vice President" */
  line: string
  /** A nudge for next time, only where there is something to say: "One more seat and you’ve got the crown." */
  nudge: string
  at: number
}

interface Tally {
  /** Wins, boards taken, deals solved, Imposters caught: whatever counts as a good night. */
  wins: number
  /** Times you got away as the Imposter. */
  escapes: number
  /** President only: your best seat, 0 for President. */
  bestSeat: number | null
}

export interface GameEnd {
  line: string
  nudge: string
  win?: boolean
  escape?: boolean
  seat?: number
}

const LAST = 'parlor-last-game'
const TALLY = 'parlor-tally'

function load<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback
  } catch {
    return fallback
  }
}

function store(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private mode: nothing to remember.
  }
}

export function remember(game: GameId, end: GameEnd) {
  store(LAST, { game, line: end.line, nudge: end.nudge, at: Date.now() } satisfies LastGame)
  const all = load<Partial<Record<GameId, Tally>>>(TALLY, {})
  const tally = all[game] ?? { wins: 0, escapes: 0, bestSeat: null }
  if (end.win) tally.wins += 1
  if (end.escape) tally.escapes += 1
  if (end.seat !== undefined) tally.bestSeat = tally.bestSeat === null ? end.seat : Math.min(tally.bestSeat, end.seat)
  all[game] = tally
  store(TALLY, all)
}

/** Puts away the lobby's "Last time" card until the next game ends. */
export function forgetLast() {
  try {
    localStorage.removeItem(LAST)
  } catch {
    // Private mode: nothing was kept.
  }
}

export function lastGame(): LastGame | null {
  const saved = load<LastGame | null>(LAST, null)
  // After a couple of weeks the line is stale; let the lobby start fresh.
  if (!saved || Date.now() - saved.at > 14 * 24 * 3600 * 1000) return null
  return saved
}

const TIMES = ['', 'once', 'twice']
const times = (count: number) => TIMES[count] ?? `${count} times`
const SEATS = ['President', 'Vice President', 'third', 'fourth', 'fifth', 'sixth']

/** A short note for a game's row in the lobby, or null if there is nothing worth saying yet. */
export function noteFor(game: GameId): string | null {
  const tally = load<Partial<Record<GameId, Tally>>>(TALLY, {})[game]
  if (!tally) return null
  if (game === 'president' && tally.bestSeat !== null) {
    const best = SEATS[tally.bestSeat] ?? `${tally.bestSeat + 1}th`
    return tally.bestSeat <= 1 ? `Your best: ${best}` : `Your best: ${best} place`
  }
  if (game === 'blank') {
    if (tally.wins > 0) return `Caught the Imposter ${times(tally.wins)}`
    if (tally.escapes > 0) return `Got away ${times(tally.escapes)} as the Imposter`
    return null
  }
  if (tally.wins === 0) return null
  if (game === 'signal') return `Your team has taken ${tally.wins} board${tally.wins === 1 ? '' : 's'}`
  if (game === 'poker') return `Took every chip ${times(tally.wins)}`
  if (game === 'trivia') return `Won ${times(tally.wins)}`
  if (game === 'ultimate') return `Won ${times(tally.wins)}`
  if (game === 'solitaire') return `Solved ${tally.wins} deal${tally.wins === 1 ? '' : 's'}`
  return null
}

const ORDINAL = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth']
const COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five']

/** Reads a finished table and says how it went for you, or null while the game is still on. */
export function describeEnd(table: Record<string, unknown>, youId: string, youName: string): GameEnd | null {
  if (table.kind === 'president' && table.between) {
    const places = (table.places as { name: string; title: string }[]) ?? []
    const seat = places.findIndex((item) => item.name === youName)
    if (seat < 0) return null
    const title = places[seat].title
    const nudge = seat === 0 ? 'Keep the crown.' : `${COUNT[seat] ?? 'A few'} more seat${seat === 1 ? '' : 's'} and you’ve got the crown.`
    return { line: title ? `you were ${title}` : `you finished ${ORDINAL[seat] ?? 'last'}`, nudge, seat, win: seat === 0 }
  }
  if (table.kind === 'poker' && table.phase === 'match-over') {
    const seats = (table.seats as { id: string; name: string; chips: number }[]) ?? []
    const champ = seats.find((seat) => seat.chips > 0)
    const won = champ?.id === youId
    return { line: won ? 'you took every chip at Poker' : `${champ?.name ?? 'someone'} took every chip at Poker`, nudge: '', win: won }
  }
  if (table.kind === 'blank' && table.phase === 'over') {
    const blankWon = table.winner === 'blank'
    const name = (table.imposterName as string | null) ?? 'the Imposter'
    if (table.youAreBlank) {
      return { line: blankWon ? 'you got away as the Imposter' : 'they caught you as the Imposter', nudge: '', escape: blankWon }
    }
    return { line: blankWon ? `${name} got past you` : `you caught ${name}`, nudge: '', win: !blankWon }
  }
  if (table.kind === 'signal' && table.phase === 'over') {
    const won = table.winner === table.yourTeam
    return { line: won ? 'your team took the Codeword board' : 'the other team took the Codeword board', nudge: '', win: won }
  }
  if (table.kind === 'ultimate' && table.phase === 'over') {
    const seats = (table.seats as { id: string; name: string; mark: string }[]) ?? []
    if (table.winner === 'draw') return { line: 'Ultimate ended in a draw', nudge: '' }
    const champ = seats.find((seat) => seat.mark === table.winner)
    const won = champ?.id === youId
    return { line: won ? 'you won at Ultimate' : `${champ?.name ?? 'someone'} beat you at Ultimate`, nudge: won ? '' : 'Fancy another go?', win: won }
  }
  if (table.kind === 'trivia' && table.phase === 'over') {
    const seats = (table.players as { id: string; name: string; score: number }[]) ?? []
    const top = (table.winners as string[]) ?? []
    const you = seats.find((seat) => seat.id === youId)
    const champ = seats.find((seat) => seat.id === top[0])
    if (!you) return null
    const won = top.includes(youId)
    if (won && top.length > 1) return { line: `you tied for first at Trivia with ${you.score}`, nudge: '', win: true }
    return { line: won ? `you won at Trivia with ${you.score}` : `${champ?.name ?? 'someone'} won at Trivia with ${champ?.score ?? 0}`, nudge: won ? '' : 'Fancy another go?', win: won }
  }
  if (table.kind === 'solitaire' && table.phase === 'over') return { line: 'you solved a game of Solitaire', nudge: '', win: true }
  return null
}
