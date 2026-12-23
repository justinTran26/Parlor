import type { GameAction, GameId } from './actions'

export interface PublicSeat {
  id: string
  name: string
  connected: boolean
  team: 'a' | 'b'
  lead: boolean
  bot: boolean
}

export interface ChatLine {
  id: number
  name: string
  text: string
  system?: boolean
}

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
  wanted: number
  table: ({ kind: string } & Record<string, unknown>) | null
}

export type ClientMessage =
  | { type: 'create'; name: string; game: GameId; seats?: number; bots?: boolean; category?: string }
  | { type: 'join'; code: string; name: string }
  | { type: 'resume'; token: string }
  | { type: 'start' }
  | { type: 'team'; team: 'a' | 'b' }
  | { type: 'lead' }
  | { type: 'chat'; text: string }
  | { type: 'action'; action: GameAction }
  | { type: 'bot' }
  | { type: 'fill' }
  | { type: 'leave' }

export type ServerMessage =
  | { type: 'hello'; playerId: string; token: string }
  | { type: 'view'; view: RoomView }
  | { type: 'left' }
  | { type: 'error'; message: string }
