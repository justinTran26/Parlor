import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameAction } from '../shared/actions'
import { mulberry32 } from '../shared/cards'
import { allIn, applyTrivia, ASK_MS, createTrivia, hurryTrivia, REVEAL_MS, triviaClock, triviaDue, viewTrivia, worth, type TriviaState } from '../shared/games/trivia'
import { TRIVIA_TOPICS, triviaCount, triviaLevel, triviaTopics } from '../shared/games/trivia-topics'
import { chooseAction, triviaBot } from './bots'
import { applyMessage, joinRoom, openTable, present } from './room'
import { TRIVIA_QUESTIONS } from './trivia-questions'

let now = 1_000_000
triviaClock.now = () => now
const seats = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }))
const rng = mulberry32(7)
const act = (state: TriviaState, id: string, action: GameAction) => {
  const step = applyTrivia(state, id, action, rng)
  if (!step.ok) throw new Error(step.error)
  return step.state
}
const tick = (state: TriviaState) => {
  now = triviaDue(state)!
  return act(state, 'a', { type: 'time' })
}
const asking = (setting?: string) => tick(createTrivia(seats, rng, { category: setting }))
const right = (state: TriviaState) => state.questions[state.index].right
const wrong = (state: TriviaState) => (right(state) + 1) % 4

afterEach(() => vi.restoreAllMocks())

/** What a game has when nobody asks for more. */
const QUESTIONS = 10
/** Questions in each topic at each level. */
const EACH = 50

describe('trivia questions', () => {
  it('has as many of each level in every topic, each with four different answers and a source', () => {
    for (const topic of TRIVIA_TOPICS) {
      for (const level of ['hard', 'expert']) expect(TRIVIA_QUESTIONS.filter((item) => item.topic === topic.id && item.level === level)).toHaveLength(EACH)
    }
    expect(new Set(TRIVIA_QUESTIONS.map((item) => item.ask)).size).toBe(TRIVIA_QUESTIONS.length)
    for (const item of TRIVIA_QUESTIONS) {
      expect(new Set([item.answer, ...item.wrong].map((text) => text.toLowerCase())).size, item.id).toBe(4)
      expect(item.ask.endsWith('?') || item.ask.endsWith('?”'), item.ask).toBe(true)
      expect(item.source, item.id).toBeTruthy()
      expect([item.answer, ...item.wrong].every((text) => text.length <= 40), item.id).toBe(true)
      // The answer must not be sitting in the question.
      expect(item.ask.toLowerCase().includes(item.answer.toLowerCase()) && item.answer.length > 3, item.ask).toBe(false)
    }
  })
})

describe('trivia', () => {
  it('asks only the level and the topics the table picked', () => {
    for (const setting of ['', 'music', 'hard,science,food', 'expert', 'expert,music', 'science,expert,food']) {
      const game = createTrivia(seats, rng, { category: setting })
      expect(game.questions).toHaveLength(QUESTIONS)
      const level = setting.includes('expert') ? 'expert' : 'hard'
      expect(triviaLevel(setting)).toBe(level)
      expect(game.questions.every((item) => item.level === level)).toBe(true)
      // The next game keeps both.
      const again = act({ ...game, phase: 'over' }, 'a', { type: 'continue' })
      expect(again.setting).toBe(game.setting)
      expect(again.questions.every((item) => item.level === level && triviaTopics(setting).includes(item.topic))).toBe(true)
      expect(new Set(game.questions.map((item) => item.id)).size).toBe(QUESTIONS)
      for (const item of game.questions) expect(triviaTopics(setting)).toContain(item.topic)
    }
    expect(new Set(createTrivia(seats, rng).questions.map((item) => item.topic)).size).toBeGreaterThan(4)
    expect(triviaTopics('nonsense')).toHaveLength(9)
    expect(triviaLevel('nonsense')).toBe('hard')
    expect(triviaLevel(undefined)).toBe('hard')
  })

  it('asks ten or twenty, as the table picked, and keeps to it', () => {
    expect([undefined, '', 'hard,science', 'nonsense', 'hard,10', 'hard,30'].map(triviaCount)).toEqual([10, 10, 10, 10, 10, 10])
    for (const setting of ['hard,20', 'expert,20,music', '20,science,food']) {
      let game = createTrivia(seats, rng, { category: setting })
      for (let round = 1; round <= 3; round++) {
        expect(game.questions).toHaveLength(20)
        expect(new Set(game.questions.map((item) => item.id)).size).toBe(20)
        expect(game.questions.every((item) => triviaTopics(setting).includes(item.topic) && item.level === triviaLevel(setting))).toBe(true)
        expect(viewTrivia(game, 'a')).toMatchObject({ total: 20, double: false })
        expect(viewTrivia({ ...game, index: 19 }, 'a').double).toBe(true)
        game = act({ ...game, phase: 'over' }, 'a', { type: 'continue' })
      }
    }
  })

  it('uses up the questions a table has not had before it goes back to old ones', () => {
    // Four games of ten leave ten Hard book questions unseen. A game of twenty has all of those,
    // and fills up with ones from the first two games, not the last two.
    let game = createTrivia(seats, rng, { category: 'hard,10,books' })
    const games = [game.questions.map((item) => item.id)]
    for (let round = 2; round <= 4; round++) {
      game = act({ ...game, phase: 'over' }, 'a', { type: 'continue' })
      games.push(game.questions.map((item) => item.id))
    }
    expect(new Set(games.flat()).size).toBe(EACH - 10)
    const next = createTrivia(seats, rng, { category: 'hard,20,books', used: game.used }).questions.map((item) => item.id)
    expect(new Set(next).size).toBe(20)
    expect(next.filter((id) => !games.flat().includes(id))).toHaveLength(10)
    expect(next.filter((id) => games.flat().includes(id)).every((id) => [...games[0], ...games[1]].includes(id))).toBe(true)
  })

  it('does not repeat a question until the topic runs out', () => {
    let game = createTrivia(seats, rng, { category: 'books' })
    const seen = new Set(game.questions.map((item) => item.id))
    const games = EACH / QUESTIONS
    for (let round = 2; round <= games; round++) {
      game = act({ ...game, phase: 'over' }, 'a', { type: 'continue' })
      expect(game.round).toBe(round)
      for (const item of game.questions) seen.add(item.id)
    }
    expect(seen.size).toBe(EACH)
    // From here they come round again, but never the ones from the game just played.
    for (let round = games + 1; round <= games + 6; round++) {
      const before = new Set(game.questions.map((item) => item.id))
      game = act({ ...game, phase: 'over' }, 'a', { type: 'continue' })
      expect(new Set(game.questions.map((item) => item.id)).size).toBe(QUESTIONS)
      expect(game.questions.some((item) => before.has(item.id))).toBe(false)
    }
    // Every topic at one level is forty-five games without a repeat.
    game = createTrivia(seats, rng, { category: 'expert' })
    const all = new Set(game.questions.map((item) => item.id))
    for (let round = 2; round <= 45; round++) {
      game = act({ ...game, phase: 'over' }, 'a', { type: 'continue' })
      for (const item of game.questions) all.add(item.id)
    }
    expect(all.size).toBe(EACH * TRIVIA_TOPICS.length)
  })

  it('is worth more the faster you are, twice as much for Expert, and double on the last question', () => {
    expect([ASK_MS, ASK_MS / 2, 0, -500].map((left) => worth('hard', left, false))).toEqual([100, 80, 50, 50])
    expect([ASK_MS, 0].map((left) => worth('expert', left, false))).toEqual([200, 100])
    expect(worth('expert', ASK_MS, true)).toBe(400)
    let game = asking()
    const full = game.questions[0].level === 'hard' ? 100 : 200
    game = act(game, 'c', { type: 'answer', choice: wrong(game) })
    game = act(game, 'b', { type: 'answer', choice: right(game) })
    expect(game.phase).toBe('ask')
    now += ASK_MS
    game = act(game, 'a', { type: 'answer', choice: right(game) })
    // Everyone is in, so it doesn't wait for the clock.
    expect(game.phase).toBe('reveal')
    expect(game.players.map((player) => player.score)).toEqual([full / 2, full, 0])
    // Saying you took longer can only cost you: nobody can claim to have been quicker.
    now = game.endsAt
    game = tick(game)
    now += 6000
    const honest = act(game, 'a', { type: 'answer', choice: right(game) }).players[0].took
    expect(honest).toBe(6000)
    for (const after of [-9999, 0, NaN, Infinity]) expect(act(game, 'a', { type: 'answer', choice: right(game), after }).players[0].took).toBe(6000)
    expect(act(game, 'a', { type: 'answer', choice: right(game), after: 9000 }).players[0].took).toBe(9000)
  })

  it('counts a run of right answers, and starts again after a miss', () => {
    let game = asking()
    const run: number[] = []
    for (const good of [true, true, false, true]) {
      for (const id of ['a', 'b', 'c']) game = act(game, id, { type: 'answer', choice: good ? right(game) : wrong(game) })
      run.push(viewTrivia(game, 'a').players[0].streak)
      now = triviaDue(game)!
      game = tick(game)
    }
    expect(run).toEqual([1, 2, 0, 1])
    expect(viewTrivia(game, 'a').yourResults).toEqual([true, true, false, true])
  })

  it('goes on once everyone here has read the answer, and a second tap skips nothing', () => {
    let game = asking()
    for (const id of ['a', 'b', 'c']) game = act(game, id, { type: 'answer', choice: 0 })
    expect(allIn(game, ['a', 'b'])).toBe(false)
    game = act(game, 'a', { type: 'next', number: 1 })
    expect(allIn(game, ['a', 'b'])).toBe(false)
    expect(allIn(game, ['a'])).toBe(true)
    // With nobody here at all, the clock decides.
    expect(allIn(game, [])).toBe(false)
    game = hurryTrivia(game)
    expect(viewTrivia(game, 'a')).toMatchObject({ phase: 'ask', number: 2 })
    const late = act(game, 'a', { type: 'next', number: 1 })
    expect(late).toEqual(game)
  })

  it('never makes a person wait for a bot', () => {
    const made = openTable('trivia', 'Ava', 8, true)
    if ('error' in made) throw new Error(made.error)
    const { room, seat } = made
    const state = () => room.state as TriviaState
    now = triviaDue(state())!
    expect(applyMessage(room, seat.id, { type: 'action', action: { type: 'time' } })).toBeNull()
    for (let number = 1; number <= QUESTIONS; number++) {
      expect(state()).toMatchObject({ phase: 'ask', index: number - 1 })
      now += 2000
      expect(applyMessage(room, seat.id, { type: 'action', action: { type: 'answer', choice: right(state()) } })).toBeNull()
      // All seven bots answered with it, and none of them quicker than you.
      expect(state().phase).toBe('reveal')
      expect(state().players.every((player) => player.choice !== null)).toBe(true)
      expect(state().players.filter((player) => player.id !== seat.id).every((player) => player.took >= 3500)).toBe(true)
      expect(applyMessage(room, seat.id, { type: 'action', action: { type: 'next', number } })).toBeNull()
    }
    expect(state().phase).toBe('over')
    expect(viewTrivia(state(), seat.id).winners).toEqual([seat.id])
  })

  it('never shows the answer, or what others picked, while the question is open', () => {
    const ready = createTrivia(seats, rng)
    expect(viewTrivia(ready, 'a')).toMatchObject({ ask: '', choices: [], right: null })
    let game = asking()
    game = act(game, 'b', { type: 'answer', choice: right(game) })
    const view = viewTrivia(game, 'a')
    expect(view.right).toBeNull()
    expect(view.players.find((player) => player.id === 'b')).toMatchObject({ answered: true, choice: null, gained: 0, streak: 0 })
    // Nothing about later questions either.
    for (const later of game.questions.slice(1)) expect(JSON.stringify(view)).not.toContain(later.ask)
    expect(viewTrivia(tick(game), 'a').right).toBe(right(game))
  })

  it('takes one answer each, in time, and nobody can hurry the clock', () => {
    let game = asking()
    expect(applyTrivia(game, 'a', { type: 'time' }, rng).ok).toBe(false)
    for (const choice of [4, -1, 1.5, '0', null]) expect(applyTrivia(game, 'a', { type: 'answer', choice } as GameAction, rng).ok).toBe(false)
    game = act(game, 'a', { type: 'answer', choice: 0 })
    expect(applyTrivia(game, 'a', { type: 'answer', choice: 1 }, rng)).toMatchObject({ ok: false, error: 'You’ve already answered.' })
    now += ASK_MS + 5000
    expect(applyTrivia(game, 'b', { type: 'answer', choice: 0 }, rng)).toMatchObject({ ok: false, error: 'Time’s up.' })
    expect(applyTrivia(game, 'stranger', { type: 'answer', choice: 0 }, rng).ok).toBe(false)
  })

  it('plays all ten and names the winner, or a tie', () => {
    let game = asking()
    for (let turn = 0; turn < QUESTIONS; turn++) {
      expect(viewTrivia(game, 'a').number).toBe(turn + 1)
      game = act(game, 'a', { type: 'answer', choice: right(game) })
      game = tick(game)
      expect(triviaDue(game)! - now).toBe(REVEAL_MS)
      game = tick(game)
    }
    expect(game.phase).toBe('over')
    expect(triviaDue(game)).toBeNull()
    expect(viewTrivia(game, 'b')).toMatchObject({ winners: ['a'] })
    // Ten Hard at 100, and the last one counts twice.
    expect(viewTrivia(game, 'a').players[0]).toMatchObject({ score: 1100, correct: 10, streak: 10 })
    const tie = { ...game, players: game.players.map((player) => ({ ...player, score: 3 })) }
    expect(viewTrivia(tie, 'a').winners).toEqual(['a', 'b', 'c'])
  })

  it('has bots that know some answers, more of the Hard ones, and never cheat from their view', () => {
    const hits = { hard: 0, expert: 0 }
    const asked = { hard: 0, expert: 0 }
    for (let turn = 0; turn < 3000; turn++) {
      const game = tick(createTrivia(seats, rng, { category: turn % 2 ? 'expert' : 'hard' }))
      const { level } = game.questions[0]
      asked[level] += 1
      const move = triviaBot(game, ['b'])!
      expect(move.id).toBe('b')
      if (move.action.type === 'answer' && move.action.choice === right(game)) hits[level] += 1
    }
    expect(hits.hard / asked.hard).toBeGreaterThan(0.45)
    expect(hits.hard / asked.hard).toBeLessThan(0.65)
    expect(hits.expert / asked.expert).toBeGreaterThan(0.25)
    expect(hits.expert / asked.expert).toBeLessThan(0.45)
    expect(chooseAction(viewTrivia(asking(), 'a'))).toMatchObject({ type: 'answer' })
  })

  it('runs at a table: a restart brings new questions, and chat closes while one is open', () => {
    const made = openTable('trivia', 'Ava', 3, true, 'expert,10,history,music')
    if ('error' in made) throw new Error(made.error)
    const { room, seat } = made
    const first = room.state as TriviaState
    expect(first.setting).toBe('expert,10,history,music')
    expect(applyMessage(room, seat.id, { type: 'restart' })).toBeNull()
    const second = room.state as TriviaState
    for (const item of second.questions) {
      expect(first.questions.map((old) => old.id)).not.toContain(item.id)
      expect(item.level).toBe('expert')
    }
    now = triviaDue(second)!
    expect(applyMessage(room, seat.id, { type: 'action', action: { type: 'time' } })).toBeNull()
    expect(present(room, seat.id).chatOpen).toBe(false)
    expect(applyMessage(room, seat.id, { type: 'chat', text: 'it is B' })).toBe('Chat opens between questions.')
    // A friend who comes late takes over from a bot, score and all.
    const late = joinRoom(room.code, 'Ben')
    expect('error' in late).toBe(false)
    if (!('error' in late)) expect((room.state as TriviaState).players.some((player) => player.id === late.seat.id)).toBe(true)
  })
})
