import type { GameAction } from '../shared/actions'
import type { Pace } from '../shared/protocol'

/**
 * The table's tempo: how long a bot waits before its move. Two parts, added together:
 *
 *  - settle: what just happened has to finish on screen first. A card in flight, a pile turning
 *    over, a vote being announced. This depends on the change, not on the bot, and the bot
 *    speed setting doesn't touch it, so a fast table is quick without things piling up.
 *  - think: the bot's own beat, by game and kind of move. People are quick to pass and slow to
 *    commit, and now and then stop to think. Bot speed scales this part.
 */

type Range = [number, number]

const THINK: Record<string, Partial<Record<GameAction['type'] | 'default', Range>>> = {
  // A series drop is a small choice, and the call has already given everyone time to look.
  president: { play: [600, 1050], pass: [400, 700], drop: [350, 650], default: [600, 1050] },
  // A poker bot only deals the next hand when every person is out and watching: long enough to read the result.
  poker: { fold: [400, 750], check: [400, 750], call: [600, 1100], raise: [850, 1500], continue: [4000, 5000], default: [600, 1050] },
  signal: { clue: [900, 1600], guess: [750, 1250], 'end-turn': [450, 750], default: [600, 1050] },
  blank: { hint: [800, 1350], pick: [450, 1200], guess: [1100, 1800], default: [600, 1050] },
  ultimate: { place: [500, 950], default: [500, 950] },
  trivia: { answer: [600, 1700], default: [600, 1700] },
  default: { default: [600, 1050] },
}

const SPEED: Record<Pace, number> = { relaxed: 1.5, normal: 1, quick: 0.5 }

/** `alone`: no person is left in this hand or round. They are only watching, so the bots just get on with it. */
export function think(action: GameAction, game: string, pace: Pace = 'normal', alone = false) {
  if (alone && action.type !== 'continue') return 150 + Math.round(Math.random() * 150)
  const table = THINK[game] ?? THINK.default
  const [low, high] = table[action.type] ?? table.default ?? THINK.default.default!
  let wait = low + Math.random() * (high - low)
  // Now and then a raise gets a longer look.
  if (action.type === 'raise' && Math.random() < 0.1) wait += 500 + Math.random() * 500
  // Moving on to the next hand waits for the result to be read, whatever the bots' speed.
  if (action.type === 'continue') return Math.round(wait)
  if (game === 'president' && action.type === 'play') {
    // A 2 or a joker is a card people hold on to: letting it go takes a moment. And now and then
    // any play gets a second look, so the table never ticks like a metronome.
    if (action.cards.some((key) => /^(2|16)[a-z]$/.test(key))) wait += 400 + Math.random() * 500
    else if (Math.random() < 0.1) wait += 500 + Math.random() * 400
  }
  return Math.max(400, Math.round(wait * (SPEED[pace] ?? 1)))
}

/** The parts of a table's state whose change shows up on screen as something to watch. */
export type Facets = Record<string, string | number>

export function facets(game: string, state: unknown): Facets {
  const s = (state ?? {}) as Record<string, unknown>
  if (game === 'president') {
    const trick = s.trick as { cards?: { rank: number; suit: string }[] } | null
    return {
      trick: trick?.cards?.map((card) => `${card.rank}${card.suit}`).join() ?? '',
      cleared: (s.cleared as { seq?: number } | null)?.seq ?? 0,
      joker: (s.cleared as { byJoker?: boolean } | null)?.byJoker ? 1 : 0,
      swaps: (s.swaps as unknown[] | undefined)?.length ?? 0,
      series: (s.series as { id?: number } | null)?.id ?? 0,
      phase: String(s.phase ?? ''),
    }
  }
  if (game === 'poker') {
    return { board: (s.board as unknown[] | undefined)?.length ?? 0, hand: Number(s.handNo ?? 0), phase: String(s.phase ?? '') }
  }
  if (game === 'signal') {
    const tiles = (s.tiles as { revealed: boolean }[] | undefined) ?? []
    return { revealed: tiles.filter((tile) => tile.revealed).length, turn: String(s.turn ?? ''), clue: JSON.stringify(s.clue ?? null) }
  }
  if (game === 'blank') {
    const players = (s.players as { clue: string | null }[] | undefined) ?? []
    return { clues: players.filter((player) => player.clue).length, vote: (s.lastVote as { id?: number } | null)?.id ?? 0, phase: String(s.phase ?? '') }
  }
  if (game === 'ultimate') {
    const boards = (s.boards as { cells: unknown[] }[] | undefined) ?? []
    return { marks: boards.reduce((sum, board) => sum + board.cells.filter(Boolean).length, 0) }
  }
  if (game === 'trivia') return { question: Number(s.index ?? 0), phase: String(s.phase ?? '') }
  return {}
}

/**
 * How long the screen is busy with the change from `before` to `after`, in ms at normal
 * animation speed. Zero when nothing worth watching changed.
 */
export function settle(game: string, before: Facets | undefined, after: Facets): number {
  if (!before) return 0
  const changed = (key: string) => before[key] !== after[key]
  if (game === 'president') {
    let busy = 0
    // A play flies onto the pile and settles.
    if (changed('trick') && after.trick) busy = 600
    // A pile that clears holds its last play, then turns over: the next lead waits for that.
    // A joker gets a longer look before the pile goes.
    if (changed('cleared')) busy = after.joker ? 2000 : 1500
    // Cards change hands in the swap and travel between the seats.
    if (Number(after.swaps) > Number(before.swaps ?? 0)) busy = Math.max(busy, 800)
    // A series is called out; everyone takes it in before the drops come in.
    if (changed('series') && after.series) busy = Math.max(busy, 1800)
    return busy
  }
  if (game === 'poker') {
    // Community cards turn over one after another.
    if (changed('board')) return 350 + 250 * Math.max(1, Number(after.board) - Number(before.board))
    return 350
  }
  if (game === 'signal') {
    if (changed('revealed')) return 600
    if (changed('turn')) return 600
    if (changed('clue')) return 900
    return 0
  }
  if (game === 'blank') {
    // A vote is announced on a placard (3.6s): the next word comes as it clears.
    if (changed('vote')) return 2900
    if (changed('phase')) return 800
    if (changed('clues')) return 500
    return 0
  }
  if (game === 'ultimate') return changed('marks') ? 400 : 0
  // A new question: nobody answers before they could have read it.
  if (game === 'trivia') return after.phase === 'ask' && (changed('question') || changed('phase')) ? 3200 : 0
  return 0
}
