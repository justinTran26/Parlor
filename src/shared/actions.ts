import type { Suit } from './cards'

export type GameId = 'council' | 'president' | 'signal' | 'cascade' | 'rummy' | 'poker' | 'blank' | 'ultimate' | 'solitaire' | 'trivia'

export type CascadeColor = 'crimson' | 'amber' | 'green' | 'cobalt'

export type GameAction =
  | { type: 'play'; cards: string[] }
  | { type: 'pass' }
  | { type: 'suit'; suit: Suit }
  | { type: 'draw'; from: 'stock' | 'discard' }
  | { type: 'meld'; cards: string[] }
  | { type: 'layoff'; meldId: string; cards: string[] }
  | { type: 'discard'; card: string }
  | { type: 'drop'; cards: string[] }
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'raise'; to: number }
  | { type: 'continue' }
  | { type: 'clue'; word: string; count: number }
  | { type: 'hint'; word: string }
  | { type: 'guess'; word: string }
  | { type: 'end-turn' }
  | { type: 'nominate'; target: string }
  | { type: 'ballot'; vote: 'aye' | 'nay' }
  | { type: 'policy'; index: number }
  | { type: 'veto' }
  | { type: 'consent'; agree: boolean }
  | { type: 'pick'; target: string }
  | { type: 'color'; color: CascadeColor }
  | { type: 'last' }
  | { type: 'accept' }
  | { type: 'challenge' }
  | { type: 'place'; board: number; cell: number }
  /**
   * `number` names the question, so an answer held up on the way can't land on the next one.
   * `after`: a bot's thinking time in ms. It can only ever make an answer count as later, never earlier.
   */
  | { type: 'answer'; choice: number; number?: number; after?: number }
  /** Read the answer to this question. Names the question, so a second tap can't skip the next thing. */
  | { type: 'next'; number: number }
  /** The clock ran out. The server says so; anyone else saying it early is refused. */
  | { type: 'time' }
  | { type: 'undo' }
  | { type: 'finish' }
  | {
      type: 'shift'
      from: { pile: 'waste' } | { pile: 'tableau'; column: number; index: number }
      to: { pile: 'foundation'; suit: Suit } | { pile: 'tableau'; column: number }
    }

export type Step<T> = { ok: true; state: T } | { ok: false; error: string }

export interface SeatInfo {
  id: string
  name: string
  team?: 'a' | 'b'
  lead?: boolean
}

export function fail(error: string): { ok: false; error: string } {
  return { ok: false, error }
}
