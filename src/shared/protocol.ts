import type { GameAction, GameId } from './actions'

export interface PublicSeat {
  id: string
  name: string
  connected: boolean
  team: 'a' | 'b'
  lead: boolean
  bot: boolean
  /** A person who lost the connection; a bot plays for them until they are back. */
  away: boolean
}

export interface ChatLine {
  id: number
  name: string
  text: string
  system?: boolean
}

/** What an invite shows before you sit down: the game, who opened the table, and how full it is. */
export interface TablePeek {
  game: GameId
  host: string
  seated: number
  wanted: number
}

/** How quickly the bots at a table play. The person who opens the table picks it. */
export type Pace = 'relaxed' | 'normal' | 'quick'
export const PACES: Pace[] = ['relaxed', 'normal', 'quick']

export interface RoomView {
  code: string
  game: GameId
  gameName: string
  playersLabel: string
  blurb: string
  rules: string[]
  teams: boolean
  status: 'lobby' | 'playing'
  youId: string
  players: PublicSeat[]
  chat: ChatLine[]
  canStart: boolean
  startHint: string
  chatOpen: boolean
  /** Why the chat is closed for this player, when it is. */
  chatNote: string
  wanted: number
  /** Only the person who opened the table can deal it again from the top. */
  canRestart: boolean
  /** Goes up with every deal from the top: the start, and each restart. */
  deal: number
  pace: Pace
  table: ({ kind: string } & Record<string, unknown>) | null
}

export type ClientMessage =
  | { type: 'create'; name: string; game: GameId; seats?: number; bots?: boolean; category?: string; role?: 'lead' | 'guess'; pace?: Pace; chips?: number }
  | { type: 'join'; code: string; name: string }
  /** Asks whether a code has a free seat, without sitting down. */
  | { type: 'peek'; code: string }
  | { type: 'resume'; token: string }
  | { type: 'start' }
  | { type: 'restart' }
  | { type: 'pace'; pace: Pace }
  | { type: 'team'; team: 'a' | 'b' }
  | { type: 'lead' }
  | { type: 'chat'; text: string }
  | { type: 'action'; action: GameAction }
  | { type: 'bot' }
  | { type: 'unbot'; target: string }
  | { type: 'fill' }
  | { type: 'leave' }
  /** A sign of life, answered with a pong. `hidden` when the page is in the background and slows down. */
  | { type: 'ping'; hidden?: boolean }

export type ServerMessage =
  | { type: 'hello'; playerId: string; token: string }
  | { type: 'view'; view: RoomView }
  | { type: 'left' }
  | { type: 'pong' }
  | { type: 'peeked'; code: string; error: string | null; table?: TablePeek }
  | { type: 'error'; message: string }
