import type { GameAction, GameId, SeatInfo, Step } from '../actions'
import type { Rng } from '../cards'
import { menuItem, PARKED, type GameInfo } from './menu'
import { applyCascade, cascadeChat, createCascade, viewCascade } from './cascade'
import { applyCouncil, councilChat, createCouncil, viewCouncil } from './council'
import { applyPoker, createPoker, pokerChat, viewPoker } from './poker'
import { applyPresident, createPresident, presidentChat, viewPresident } from './president'
import { applyRummy, createRummy, rummyChat, viewRummy } from './rummy'
import { applySignal, createSignal, signalChat, viewSignal } from './signal'
import { applyBlank, blankChat, createBlank, viewBlank } from './blank'
import { applyUltimate, createUltimate, ultimateChat, viewUltimate } from './ultimate'
import { applyTrivia, createTrivia, triviaChat, viewTrivia } from './trivia'
import { applySolitaire, createSolitaire, solitaireChat, viewSolitaire } from './solitaire'

export { PARKED }

export interface GameModule extends GameInfo {
  create: (seats: SeatInfo[], rng: Rng, options?: { category?: string; used?: string[]; chips?: number }) => unknown
  apply: (state: unknown, playerId: string, action: GameAction, rng: Rng) => Step<unknown>
  view: (state: unknown, playerId: string) => { kind: string }
  chat: (state: unknown, playerId: string) => { public: boolean; note?: string }
}

export const GAMES: GameModule[] = [
  {
    ...menuItem('council'),
    create: createCouncil,
    apply: (state, playerId, action, rng) => applyCouncil(state as never, playerId, action, rng),
    view: (state, playerId) => viewCouncil(state as never, playerId),
    chat: (state, playerId) => councilChat(state as never, playerId),
  },
  {
    ...menuItem('president'),
    create: createPresident,
    apply: (state, playerId, action, rng) => applyPresident(state as never, playerId, action, rng),
    view: (state, playerId) => viewPresident(state as never, playerId),
    chat: () => presidentChat(),
  },
  {
    ...menuItem('signal'),
    create: createSignal,
    apply: (state, playerId, action, rng) => applySignal(state as never, playerId, action, rng),
    view: (state, playerId) => viewSignal(state as never, playerId),
    chat: (state, playerId) => signalChat(state as never, playerId),
  },
  {
    ...menuItem('cascade'),
    create: createCascade,
    apply: (state, playerId, action, rng) => applyCascade(state as never, playerId, action, rng),
    view: (state, playerId) => viewCascade(state as never, playerId),
    chat: () => cascadeChat(),
  },
  {
    ...menuItem('rummy'),
    create: createRummy,
    apply: (state, playerId, action, rng) => applyRummy(state as never, playerId, action, rng),
    view: (state, playerId) => viewRummy(state as never, playerId),
    chat: () => rummyChat(),
  },
  {
    ...menuItem('poker'),
    create: (seats, rng, options) => createPoker(seats, rng, undefined, options?.chips),
    apply: (state, playerId, action, rng) => applyPoker(state as never, playerId, action, rng),
    view: (state, playerId) => viewPoker(state as never, playerId),
    chat: () => pokerChat(),
  },
  {
    ...menuItem('blank'),
    create: createBlank,
    apply: (state, playerId, action, rng) => applyBlank(state as never, playerId, action, rng),
    view: (state, playerId) => viewBlank(state as never, playerId),
    chat: (state, playerId) => blankChat(state as never, playerId),
  },
  {
    ...menuItem('ultimate'),
    create: createUltimate,
    apply: (state, playerId, action, rng) => applyUltimate(state as never, playerId, action, rng),
    view: (state, playerId) => viewUltimate(state as never, playerId),
    chat: () => ultimateChat(),
  },
  {
    ...menuItem('trivia'),
    create: createTrivia,
    apply: (state, playerId, action, rng) => applyTrivia(state as never, playerId, action, rng),
    view: (state, playerId) => viewTrivia(state as never, playerId),
    chat: (state) => triviaChat(state as never),
  },
  {
    ...menuItem('solitaire'),
    create: createSolitaire,
    apply: (state, playerId, action, rng) => applySolitaire(state as never, playerId, action, rng),
    view: (state, playerId) => viewSolitaire(state as never, playerId),
    chat: () => solitaireChat(),
  },
]

export function listedGames(): GameModule[] {
  return GAMES.filter((game) => !PARKED.has(game.id))
}

export function gameById(id: GameId): GameModule {
  const game = GAMES.find((item) => item.id === id)
  if (!game) throw new Error(`Unknown game ${id}`)
  return game
}
