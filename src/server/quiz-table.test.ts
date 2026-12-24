/** A quiz with real people at it: answers that arrive late, people who drop, and people who step out. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASK_MS, triviaDue, type TriviaState } from '../shared/games/trivia'
import type { GameAction } from '../shared/actions'
import { applyMessage, createRoom, disconnect, fillBots, joinRoom, joinShared, resume, shareTable, type Room } from './room'
import { readRoom, writeRoom } from './store'

const quiz = (room: Room) => room.state as TriviaState
const act = (room: Room, id: string, action: GameAction) => applyMessage(room, id, { type: 'action', action })
/** The clock runs out on whatever the table is showing. */
function runOut(room: Room) {
  vi.setSystemTime(triviaDue(quiz(room))! + 1)
  expect(act(room, room.seats[0].id, { type: 'time' })).toBeNull()
}

function table(...names: string[]) {
  const made = createRoom('trivia', 'Ava', Math.max(2, names.length + 1), 'hard,food')
  if ('error' in made) throw new Error(made.error)
  const seats = [made.seat]
  for (const name of names) {
    const joined = joinRoom(made.room.code, name)
    if ('error' in joined) throw new Error(joined.error)
    seats.push(joined.seat)
  }
  if (names.length === 0) expect(fillBots(made.room)).toBeNull()
  expect(applyMessage(made.room, made.seat.id, { type: 'start' })).toBeNull()
  runOut(made.room)
  expect(quiz(made.room).phase).toBe('ask')
  return { room: made.room, seats }
}

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }))
afterEach(() => vi.useRealTimers())

describe('a quiz with people at it', () => {
  it('never puts an answer on a question it was not for', () => {
    const { room, seats: [ava, ben] } = table('Ben')
    runOut(room)
    runOut(room)
    expect([quiz(room).phase, quiz(room).index]).toEqual(['ask', 1])
    // Sent on question 1, held up on the way.
    expect(act(room, ava.id, { type: 'answer', choice: 2, number: 1 })).toBeNull()
    expect(quiz(room).players[0].choice).toBeNull()
    expect(act(room, ava.id, { type: 'answer', choice: 2, number: 2 })).toBeNull()
    expect(quiz(room).players[0].choice).toBe(2)
    // The same answer again is no trouble. A different one is refused.
    expect(act(room, ava.id, { type: 'answer', choice: 2, number: 2 })).toBeNull()
    expect(act(room, ava.id, { type: 'answer', choice: 1, number: 2 })).toMatch(/already/)
    expect(quiz(room).players[0].choice).toBe(2)
    // A page from before this rule sends no number, and still plays.
    expect(act(room, ben.id, { type: 'answer', choice: 0 })).toBeNull()
    expect(quiz(room).phase).toBe('reveal')
  })

  it('moves on when the last one still answering steps out, leaves or drops', async () => {
    for (const how of ['out', 'leave', 'drop'] as const) {
      const { room, seats: [ava, ben] } = table('Ben')
      act(room, ava.id, { type: 'answer', choice: 0, number: 1 })
      expect(quiz(room).phase).toBe('ask')
      let after = room
      if (how === 'out') applyMessage(room, ben.id, { type: 'out', out: true })
      else if (how === 'leave') applyMessage(room, ben.id, { type: 'leave' })
      else {
        await writeRoom(room, [])
        after = (await disconnect(ben.token, ben.epoch))!
      }
      expect([how, quiz(after).phase]).toEqual([how, 'reveal'])
    }
  })

  it('counts the win when stepping out is what ends the game', () => {
    const { room, seats: [ava, ben] } = table('Ben')
    while (quiz(room).index < 9 || quiz(room).phase !== 'reveal') runOut(room)
    act(room, ava.id, { type: 'next', number: 10 })
    expect(quiz(room).phase).toBe('reveal')
    applyMessage(room, ben.id, { type: 'out', out: true })
    expect(quiz(room).phase).toBe('over')
    expect(room.played).toBe(1)
  })

  it('gives you the question back when you return to a table that held for you', async () => {
    const { room, seats: [ava] } = table()
    applyMessage(room, ava.id, { type: 'out', out: true })
    vi.setSystemTime(Date.now() + 50_000)
    applyMessage(room, ava.id, { type: 'out', out: false })
    expect([quiz(room).phase, quiz(room).index]).toEqual(['ask', 0])
    expect(quiz(room).endsAt - Date.now()).toBe(ASK_MS)
    // The same after a lost connection.
    await writeRoom(room, [])
    await disconnect(ava.token, ava.epoch)
    vi.setSystemTime(Date.now() + 30_000)
    const back = await resume(ava.token)
    if ('error' in back) throw new Error(back.error)
    expect(quiz(back.room).endsAt - Date.now()).toBe(ASK_MS)
  })

  it('gives nobody extra time while a friend is still playing, or while the clock still runs', () => {
    const { room, seats: [ava] } = table('Ben')
    const ends = quiz(room).endsAt
    applyMessage(room, ava.id, { type: 'out', out: true })
    vi.setSystemTime(ends + 5000)
    applyMessage(room, ava.id, { type: 'out', out: false })
    expect(quiz(room).endsAt).toBe(ends)
    const solo = table()
    const until = quiz(solo.room).endsAt
    applyMessage(solo.room, solo.seats[0].id, { type: 'out', out: true })
    vi.setSystemTime(until - 4000)
    applyMessage(solo.room, solo.seats[0].id, { type: 'out', out: false })
    expect(quiz(solo.room).endsAt).toBe(until)
  })

  it('asks ten new questions when a latecomer is dealt in', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ toFake: ['Date'] })
    const made = await shareTable('trivia', 'Ava', 3, false, 'hard,food')
    if ('error' in made) throw new Error(made.error)
    await joinShared(made.room.code, 'Ben')
    const room = (await readRoom(made.room.code))!
    expect(applyMessage(room, made.seat.id, { type: 'start', short: true })).toBeNull()
    const first = quiz(room).questions.map((item) => item.id)
    await writeRoom(room, [])
    const late = await joinShared(room.code, 'Cleo')
    if ('error' in late) throw new Error(late.error)
    const now = (await readRoom(room.code))!
    expect(now.seats.some((seat) => seat.waiting)).toBe(true)
    while (quiz(now).phase !== 'over') runOut(now)
    expect(act(now, made.seat.id, { type: 'continue' })).toBeNull()
    expect(quiz(now).players).toHaveLength(3)
    expect(quiz(now).questions.filter((item) => first.includes(item.id))).toEqual([])
  })

  it('lets several bots answer in one go at a full table', () => {
    const made = createRoom('trivia', 'Ava', 8)
    if ('error' in made) throw new Error(made.error)
    expect(fillBots(made.room)).toBeNull()
    applyMessage(made.room, made.seat.id, { type: 'start' })
    runOut(made.room)
    let saves = 0
    for (; quiz(made.room).players.filter((player) => player.choice !== null).length < 7; saves++) {
      const bot = quiz(made.room).players.find((player) => player.id !== made.seat.id && player.choice === null)!
      act(made.room, bot.id, { type: 'answer', choice: 0 })
    }
    expect(saves).toBeLessThanOrEqual(3)
    expect(quiz(made.room).phase).toBe('ask')
  })

  it('does not call a newcomer named Bot 1 someone who is back', async () => {
    const made = await shareTable('trivia', 'Ava', 2, true)
    if ('error' in made) throw new Error(made.error)
    const joined = await joinShared(made.room.code, 'Bot 1')
    if ('error' in joined) throw new Error(joined.error)
    expect(joined.seat.name).toBe('Bot 1')
    expect(joined.room.chat.at(-1)!.text).toBe('Bot 1 sat down in Bot 1’s place.')
  })
})
