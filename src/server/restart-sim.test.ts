/**
 * QA for "restart the game": bots keep playing after a restart in every game, nobody's turn
 * stalls, and a bot move scheduled against the old deal never lands on the new one.
 * Drives rooms the way the router does (shareTable, commit, takeBotTurn), seeded.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameAction, GameId } from '../shared/actions'
import { mulberry32 } from '../shared/cards'
import { gameById } from '../shared/games/catalog'
import { chooseAction } from './bots'
import { commit, joinShared, shareTable, takeBotTurn, type Room } from './room'
import { botTurn } from './sockets'
import { readRoom } from './store'

let rng = mulberry32(1)
function seed(value: number) {
  rng = mulberry32(value)
  vi.spyOn(Math, 'random').mockImplementation(() => rng())
}
afterEach(() => vi.restoreAllMocks())

const FINISHED = ['complete', 'match-over', 'over', 'between']

function view(room: Room, id: string) {
  return gameById(room.gameId).view(room.state, id) as Record<string, unknown> & { kind: string; phase?: string }
}
function finished(room: Room) {
  const seen = view(room, room.seats[0].id) as { phase?: string; between?: boolean }
  return Boolean(seen.between) || FINISHED.includes(seen.phase ?? '')
}

async function pump(code: string) {
  let moves = 0
  for (let step = 0; step < 3000; step++) {
    const room = (await readRoom(code))!
    const next = botTurn(room)
    if (!next) return moves
    const result = await takeBotTurn(code, room.version, botTurn)
    expect(result.error, `bot refused in ${room.gameId}: ${result.error}`).toBeNull()
    expect(result.room!.version).toBe(room.version + 1)
    moves += 1
  }
  throw new Error('bots never stopped')
}

/** A person's move: the bot brain stands in for them; solitaire draws. */
function personMove(room: Room, id: string): GameAction | null {
  if (room.gameId === 'solitaire') return { type: 'draw', from: 'stock' }
  const action = chooseAction(view(room, id))
  return action && action.type !== 'continue' ? action : null
}

/** After the bots settle, either the game is over or some person can move: nothing stalls. */
function assertNotStalled(room: Room, people: string[]) {
  if (finished(room)) return
  expect(botTurn(room), 'a bot still has a move after pump').toBeNull()
  const movers = people.filter((id) => personMove(room, id))
  expect(movers.length, `${room.gameId} stalled: no bot and no person can move (${JSON.stringify(view(room, people[0])).slice(0, 300)})`).toBeGreaterThan(0)
}

async function playOut(code: string, people: string[], budget: number) {
  for (let step = 0; step < budget; step++) {
    await pump(code)
    const room = (await readRoom(code))!
    assertNotStalled(room, people)
    if (finished(room)) return true
    const who = people.find((id) => personMove(room, id))!
    const result = await commit(code, who, { type: 'action', action: personMove(room, who)! })
    if (room.gameId !== 'solitaire') expect(result.error).toBeNull()
  }
  // Solitaire is only ever drawn through here, so it is never solved; reaching the budget unstalled is the check.
  return (await readRoom(code))!.gameId === 'solitaire'
}

const SETUPS: { game: GameId; seats: number; people: number; budget: number }[] = [
  { game: 'president', seats: 4, people: 2, budget: 400 },
  { game: 'signal', seats: 6, people: 2, budget: 400 },
  { game: 'poker', seats: 4, people: 2, budget: 400 },
  { game: 'blank', seats: 5, people: 2, budget: 400 },
  { game: 'ultimate', seats: 2, people: 1, budget: 200 },
  { game: 'solitaire', seats: 1, people: 1, budget: 30 },
]

describe('restart: bots keep playing', () => {
  for (const setup of SETUPS) {
    for (const value of [1, 2, 3]) {
      it(`${setup.game} seed ${value}: restart mid-game, after the end, and twice; bots resume and nobody stalls`, async () => {
        seed(value * 97 + setup.seats)
        const made = await shareTable(setup.game, 'Host', setup.seats, false)
        if ('error' in made) throw new Error(made.error)
        const code = made.room.code
        const people = [made.seat.id]
        for (let i = 1; i < setup.people; i++) {
          const joined = await joinShared(code, `P${i}`)
          if ('error' in joined) throw new Error(joined.error)
          people.push(joined.seat.id)
        }
        await commit(code, made.seat.id, { type: 'fill' })
        expect((await commit(code, made.seat.id, { type: 'start' })).error).toBeNull()
        const host = made.seat.id

        // Mid-game: a few moves in, then restart.
        for (let i = 0; i < 3; i++) {
          await pump(code)
          const room = (await readRoom(code))!
          const who = people.find((id) => personMove(room, id))
          if (!who || finished(room)) break
          await commit(code, who, { type: 'action', action: personMove(room, who)! })
        }
        // A bot move picked against the old deal: expected = the version before the restart.
        const old = (await readRoom(code))!
        expect((await commit(code, host, { type: 'restart' })).error).toBeNull()
        const stale = await takeBotTurn(code, old.version, botTurn)
        expect(stale.error).toBeNull()
        expect(stale.room!.version, 'a stale bot move landed on the new deal').toBe(old.version + 1)
        
        // Bots move on the fresh deal and nobody stalls.
        expect(await playOut(code, people, setup.budget), `${setup.game} never finished after restart`).toBe(true)

        // Restart from the finished state, twice quickly, then play again.
        expect((await commit(code, host, { type: 'restart' })).error).toBeNull()
        expect((await commit(code, host, { type: 'restart' })).error).toBeNull()
        const fresh = (await readRoom(code))!
        expect(finished(fresh)).toBe(false)
        expect(await playOut(code, people, setup.budget), `${setup.game} never finished after double restart`).toBe(true)
      })
    }
  }
})
