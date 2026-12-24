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
  /** Looking at the lobby rather than the table. After a minute a bot plays for them too. */
  out: boolean
  /** Sat down mid-game with no bot to take over from: in from the next deal. */
  waiting: boolean
  /** Games won at this table, whichever games they were. */
  wins: number
}

/** What you can throw onto the table without typing. */
export const REACTIONS = ['laugh', 'clap', 'wow', 'cry', 'fire', 'think', 'nice', 'close', 'hurry', 'gg'] as const
export type Reaction = (typeof REACTIONS)[number]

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
  /** Where you would sit: a free seat, the one you had, a bot's mid-game, or in from the next deal. */
  place: 'open' | 'yours' | 'bot' | 'next'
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
  /** Whether this player can react now. Not while it could give something away. */
  canReact: boolean
  /** Reactions from the last few seconds, oldest first. */
  reacts: { id: number; seat: string; mark: Reaction }[]
  /** Games finished at this table. */
  played: number
  wanted: number
  /** Whether you run the table: you opened it, or whoever did is gone for now. */
  isHost: boolean
  hostName: string
  /** Only the host can deal it again from the top. */
  canRestart: boolean
  /** Goes up with every deal from the top: the start, and each restart. */
  deal: number
  pace: Pace
  table: ({ kind: string } & Record<string, unknown>) | null
}

export type ClientMessage =
  | { type: 'create'; name: string; game: GameId; seats?: number; bots?: boolean; category?: string; role?: 'lead' | 'guess'; pace?: Pace; chips?: number }
  | { type: 'join'; code: string; name: string }
  /** Asks whether a code has a seat for you, without sitting down. */
  | { type: 'peek'; code: string; name?: string }
  | { type: 'resume'; token: string }
  /** `short`: play with the people here now, rather than wait for the empty seats. */
  | { type: 'start'; short?: boolean }
  | { type: 'restart' }
  | { type: 'pace'; pace: Pace }
  | { type: 'team'; team: 'a' | 'b' }
  | { type: 'lead' }
  | { type: 'chat'; text: string }
  | { type: 'react'; mark: Reaction }
  | { type: 'action'; action: GameAction }
  | { type: 'bot' }
  | { type: 'unbot'; target: string }
  | { type: 'fill' }
  /** Another game, or other settings, at the same table with the same people. Only the host. */
  | { type: 'setup'; game: GameId; seats?: number; category?: string; chips?: number }
  /** You went to the lobby with your seat kept, or came back from it. */
  | { type: 'out'; out: boolean }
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
