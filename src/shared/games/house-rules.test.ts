import { settleDrops } from './president-test-kit'
import { describe, expect, it } from 'vitest'
import { cardKey, cardLabel, mulberry32 } from '../cards'
import { addBot, applyMessage, createRoom, joinRoom, present } from '../../server/room'
import { applyBlank, createBlank, type BlankState } from './blank'
import { applyPoker, BLINDS, createPoker, LEVEL_MS, pokerClock, viewPoker, type PokerState } from './poker'
import { createSolitaire, stuck as solitaireStuck, viewSolitaire } from './solitaire'
import { applyPresident, createPresident, viewPresident } from './president'

/** The house rules picked for this table, each pinned so a later change has to mean it. */

const rng = mulberry32(11)
const seats = (names: string[]) => names.map((name) => ({ id: name.toLowerCase(), name }))

describe('President: the swap is private', () => {
  it('shows which cards changed hands only to the two players in each trade', () => {
    const done = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(6))
    done.players[0].title = 'President'
    done.players[1].title = 'Vice President'
    done.players[2].title = 'Vice Asshole'
    done.players[3].title = 'Asshole'
    done.finished = ['ava', 'ben', 'cho', 'dee']
    done.phase = 'between'
    const dealt = applyPresident(done, 'ava', { type: 'continue' }, mulberry32(8))
    if (!dealt.ok) throw new Error(dealt.error)

    // Dee's two best went to Ava. Ava and Dee read which, about themselves; Ben and Cho only hear
    // that it happened.
    const given = dealt.state.swaps![0].cards!.map((card) => cardLabel(card))
    expect(dealt.state.swaps![0].secret).toMatch(/^Dee gives .+ to Ava\.$/)
    expect(viewPresident(dealt.state, 'ava').note).toContain(`Dee gives you ${given.join(' and ')}.`)
    expect(viewPresident(dealt.state, 'dee').note).toContain(`You give Ava your ${given.join(' and ')}.`)
    expect(viewPresident(dealt.state, 'ava').swaps[0].cards).toHaveLength(2)
    for (const id of ['ben', 'cho']) {
      for (const label of given) expect(viewPresident(dealt.state, id).note).not.toContain(label)
      expect(viewPresident(dealt.state, id).swaps[0].cards).toBeNull()
      expect(viewPresident(dealt.state, id).note).toMatch(/^Dee and Ava swap\. (Cho gives you|You give Ben) /)
    }

    // Ava gives two back: the log says how many, not which, and only Ava and Dee see the cards.
    const back = viewPresident(dealt.state, 'ava').yourHand.slice(0, 2)
    const returned = applyPresident(dealt.state, 'ava', { type: 'play', cards: back.map(cardKey) }, rng)
    if (!returned.ok) throw new Error(returned.error)
    expect(returned.state.log.at(-1)).toBe('Ava gives 2 cards back to Dee.')
    expect(viewPresident(returned.state, 'dee').note).toContain(`Ava gives you ${back.map(cardLabel).join(' and ')} back.`)
    expect(viewPresident(returned.state, 'ava').note).toContain(`You give Dee ${back.map(cardLabel).join(' and ')} back.`)
    expect(viewPresident(returned.state, 'cho').swaps.at(-1)!.cards).toBeNull()
    for (const card of back) expect(viewPresident(returned.state, 'cho').note).not.toContain(cardLabel(card))
  })
})

describe('Imposter: no plurals of the word', () => {
  function speaker(state: BlankState) {
    for (const player of state.players) {
      if (applyBlank(state, player.id, { type: 'hint', word: 'zzzq' }, rng).ok) return player.id
    }
    throw new Error('nobody can speak')
  }

  it('refuses the word and its plural, either way round, and keeps related words', () => {
    for (const [secret, clues] of [
      ['cat', ['cat', 'cats', 'CATS']],
      ['berry', ['berries']],
      ['box', ['boxes']],
      ['bus', ['buses']],
      ['shoes', ['shoe']],
    ] as const) {
      let state = createBlank(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(3), { category: 'animals' })
      state.word = secret
      let id = speaker(state)
      if (id === state.blankId) {
        const step = applyBlank(state, id, { type: 'hint', word: 'purr' }, rng)
        if (!step.ok) throw new Error(step.error)
        state = step.state
        id = speaker(state)
      }
      for (const clue of clues) {
        const step = applyBlank(state, id, { type: 'hint', word: clue }, rng)
        expect(step.ok, `${clue} for ${secret}`).toBe(false)
        if (!step.ok) expect(step.error).toBe('That’s the word itself. Say something near it.')
      }
      expect(applyBlank(state, id, { type: 'hint', word: 'whiskers' }, rng).ok).toBe(true)
    }
  })
})

describe('Poker: short all-ins that add up to a full raise reopen the betting', () => {
  const four = () => seats(['Ava', 'Ben', 'Cho', 'Dee'])
  const act = (state: PokerState, id: string, action: Parameters<typeof applyPoker>[2]) => {
    const step = applyPoker(state, id, action, rng)
    if (!step.ok) throw new Error(`${id}: ${step.error}`)
    return step.state
  }

  it('lets the first raiser raise again once two short shoves make a full raise', () => {
    // Dee raises to 100 (a raise of 80). Ava shoves 150 (+50, short), Ben shoves 190: +90 over
    // Dee's full raise, which is a full raise between them, so Dee may raise again.
    let state = createPoker(four(), rng)
    state.players[0].chips = 150
    state.players[1].chips = 180
    state = act(state, 'dee', { type: 'raise', to: 100 })
    state = act(state, 'ava', { type: 'raise', to: 150 })
    state = act(state, 'ben', { type: 'raise', to: 190 })
    state = act(state, 'cho', { type: 'fold' })
    const dee = viewPoker(state, 'dee')
    expect(dee.legal.call).toBe(90)
    expect(dee.legal.raise).not.toBeNull()
  })

  it('keeps it closed when the shoves fall short of a full raise together', () => {
    let state = createPoker(four(), rng)
    state.players[0].chips = 150
    state.players[1].chips = 160
    state = act(state, 'dee', { type: 'raise', to: 100 })
    state = act(state, 'ava', { type: 'raise', to: 150 })
    state = act(state, 'ben', { type: 'raise', to: 170 })
    state = act(state, 'cho', { type: 'fold' })
    expect(viewPoker(state, 'dee').legal.raise).toBeNull()
  })
})

describe('Tables: one name per seat', () => {
  it('numbers a second person, or a person after a bot, with the same name', () => {
    const made = createRoom('president', 'Nell', 5)
    if ('error' in made) throw new Error(made.error)
    expect(addBot(made.room)).toBeNull()
    const twin = joinRoom(made.room.code, 'nell')
    if ('error' in twin) throw new Error(twin.error)
    const third = joinRoom(made.room.code, 'Nell')
    if ('error' in third) throw new Error(third.error)
    const bot = made.room.seats[1].name
    expect(bot).not.toBe('Nell')
    expect(made.room.seats.map((seat) => seat.name)).toEqual(['Nell', bot, 'nell 2', 'Nell 3'])
    const long = joinRoom(made.room.code, 'Abcdefghijklmnop')
    if ('error' in long) throw new Error(long.error)
    const longTwin = joinRoom(made.room.code, 'Abcdefghijklmnop')
    // The table was set for five: the bot gives its seat to the sixth person.
    if ('error' in longTwin) throw new Error(longTwin.error)
    expect(longTwin.seat.name).toBe('Abcdefghijklmn 2')
    expect(made.room.seats.map((seat) => seat.name)).not.toContain(bot)
    expect(made.room.seats).toHaveLength(5)
  })
})

describe('Poker: blinds go up', () => {
  const three = () => [{ id: 'ava', name: 'Ava' }, { id: 'ben', name: 'Ben' }, { id: 'cho', name: 'Cho' }]
  const next = (state: PokerState) => {
    state.phase = 'complete'
    state.toAct = null
    const step = applyPoker(state, 'ava', { type: 'continue' }, rng)
    if (!step.ok) throw new Error(step.error)
    return step.state
  }

  it('after someone is knocked out, from the next hand', () => {
    let state = createPoker(three(), rng)
    expect([state.sb, state.bb]).toEqual([10, 20])
    state = next(state)
    expect([state.sb, state.bb]).toEqual([10, 20])
    state.players[2].chips = 0
    state = next(state)
    expect([state.sb, state.bb]).toEqual(BLINDS[1])
    expect(viewPoker(state, 'ava').blindsUp).toBe(true)
    expect(state.log).toContain('Blinds go up to 15/30.')
    // The same knockout doesn't count twice.
    state = next(state)
    expect([state.sb, state.bb]).toEqual(BLINDS[1])
    expect(viewPoker(state, 'ava').blindsUp).toBe(false)
  })

  it('every 15 minutes, and never in the middle of a hand', () => {
    const real = pokerClock.now
    let now = 1_000_000
    pokerClock.now = () => now
    try {
      let state = createPoker(three(), rng)
      now += LEVEL_MS - 1
      state = next(state)
      expect(state.bb).toBe(20)
      now += 2
      // Mid-hand nothing changes, however long it has been.
      const acted = applyPoker(state, state.players[state.toAct!].id, { type: 'call' }, rng)
      if (!acted.ok) throw new Error(acted.error)
      expect(acted.state.bb).toBe(20)
      state = next(acted.state)
      expect(state.bb).toBe(30)
      now += LEVEL_MS
      state = next(state)
      expect(state.bb).toBe(50)
    } finally {
      pokerClock.now = real
    }
  })

  it('start over at 10/20 for a new match, and stop at the top level', () => {
    let state = createPoker(three(), rng)
    for (let level = 0; level < BLINDS.length + 3; level++) {
      state.players[2].chips = 0
      state.outAtLevel = 0
      state = next(state)
    }
    expect([state.sb, state.bb]).toEqual(BLINDS[BLINDS.length - 1])
    state.phase = 'match-over'
    state.toAct = null
    const fresh = applyPoker(state, 'ava', { type: 'continue' }, rng)
    if (!fresh.ok) throw new Error(fresh.error)
    expect([fresh.state.sb, fresh.state.bb]).toEqual([10, 20])
  })
})

describe('Tables: restarting', () => {
  it('lets only the person who opened the table deal it again from the top', () => {
    const made = createRoom('poker', 'Nell', 3)
    if ('error' in made) throw new Error(made.error)
    const room = made.room
    const friend = joinRoom(room.code, 'Ava')
    if ('error' in friend) throw new Error(friend.error)
    expect(addBot(room)).toBeNull()
    expect(applyMessage(room, made.seat.id, { type: 'restart' })).toBe('Deal the game first.')
    expect(applyMessage(room, made.seat.id, { type: 'start' })).toBeNull()
    const state = room.state as PokerState
    state.players[0].chips = 400
    state.handNo = 7

    expect(present(room, friend.seat.id).canRestart).toBe(false)
    expect(applyMessage(room, friend.seat.id, { type: 'restart' })).toBe('Only the person who opened the table can restart it.')
    expect(present(room, made.seat.id).canRestart).toBe(true)
    expect(applyMessage(room, made.seat.id, { type: 'restart' })).toBeNull()

    const fresh = room.state as PokerState
    expect(fresh).not.toBe(state)
    expect(fresh.players.map((player) => player.chips + player.committed)).toEqual([1000, 1000, 1000])
    expect(room.chat.at(-1)?.text).toBe('Nell restarted the game.')
  })
})

describe('President: a series drops a card', () => {
  const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const
  const c = (key: string) => {
    const rank = Number(key.slice(0, -1))
    const suit = suits.find((item) => item[0] === key.at(-1))!
    return { rank, suit } as const
  }
  /** Ava, Ben, Cho, Dee, with Ava to lead an empty pile. */
  const table = (hands: string[][]) => {
    const state = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(1))
    state.players.forEach((player, index) => {
      player.hand = hands[index].map(c)
    })
    state.current = 0
    state.trick = null
    state.pile = []
    state.passed = []
    state.acted = []
    state.needClubThree = false
    state.phase = 'play'
    return state
  }
  const go = (state: ReturnType<typeof table>, id: string, ...cards: string[]) => {
    const step = applyPresident(state, id, cards.length ? { type: 'play', cards } : { type: 'pass' }, rng)
    if (!step.ok) throw new Error(`${id}: ${step.error}`)
    return settleDrops(step.state)
  }
  const hand = (state: ReturnType<typeof table>, id: string) => state.players.find((player) => player.id === id)!.hand.map((card) => `${card.rank}${card.suit[0]}`)

  it('3-4-5 in singles: all three players drop their lowest card', () => {
    let state = table([['3c', '9c', '11c'], ['4c', '8d', '13d'], ['5c', '6h', '12h'], ['7s', '10s', '14s']])
    state = go(state, 'ava', '3c')
    state = go(state, 'ben', '4c')
    expect(state.series ?? null).toBeNull()
    state = go(state, 'cho', '5c')
    expect(state.series?.ranks).toEqual([3, 4, 5])
    expect(hand(state, 'ava')).toEqual(['11c'])
    expect(hand(state, 'ben')).toEqual(['13d'])
    expect(hand(state, 'cho')).toEqual(['12h'])
    expect(hand(state, 'dee')).toEqual(['7s', '10s', '14s'])
    expect(viewPresident(state, 'ben').series?.line).toBe('Series 3-4-5: Ava, you and Cho each drop a card.')
    expect(viewPresident(state, 'ben').series?.mine).toEqual([c('8d')])
  })

  it('2-4-6 style steps count, and the player who carries it on drops one more', () => {
    let state = table([['4c', '13c', '14c'], ['6c', '9d', '12d'], ['8c', '9h', '11h'], ['10s', '5s', '14s']])
    state = go(state, 'ava', '4c')
    state = go(state, 'ben', '6c')
    state = go(state, 'cho', '8c')
    expect(state.series?.ranks).toEqual([4, 6, 8])
    const dee = hand(state, 'dee')
    state = go(state, 'dee', '10s')
    expect(state.series?.ranks).toEqual([4, 6, 8, 10])
    expect(state.series?.drops.map((drop) => drop.name)).toEqual(['Dee'])
    expect(hand(state, 'dee')).toEqual(dee.filter((card) => card !== '10s' && card !== '5s'))
  })

  it('works for pairs, and needs the same size and the same step', () => {
    let state = table([['5c', '5d', '13c'], ['7c', '7d', '13d'], ['9c', '9d', '4h'], ['11s', '11h', '12s']])
    state = go(state, 'ava', '5c', '5d')
    state = go(state, 'ben', '7c', '7d')
    state = go(state, 'cho', '9c', '9d')
    expect(state.series?.ranks).toEqual([5, 7, 9])
    expect(hand(state, 'cho')).toEqual([])

    let uneven = table([['3c', '9c', '13c'], ['4c', '8d', '13d'], ['6c', '6h', '12h'], ['7s', '10s', '14s']])
    uneven = go(uneven, 'ava', '3c')
    uneven = go(uneven, 'ben', '4c')
    uneven = go(uneven, 'cho', '6c')
    expect(uneven.series ?? null).toBeNull()
  })

  it('a drop can take a player out, and the round goes on', () => {
    let state = table([['3c', '9c'], ['4c', '8d'], ['5c', '12h', '13h'], ['7s', '10s', '14s']])
    state = go(state, 'ava', '3c')
    state = go(state, 'ben', '4c')
    state = go(state, 'cho', '5c')
    expect(hand(state, 'ava')).toEqual([])
    expect(hand(state, 'ben')).toEqual([])
    expect(state.finished).toEqual(['ava', 'ben'])
    expect(state.phase).toBe('play')
  })
})

describe('President: players choose what a series drops', () => {
  const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const
  const c = (key: string) => ({ rank: Number(key.slice(0, -1)), suit: suits.find((item) => item[0] === key.at(-1))! }) as const
  const table = (hands: string[][]) => {
    const state = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(1))
    state.players.forEach((player, index) => {
      player.hand = hands[index].map(c)
    })
    Object.assign(state, { current: 0, trick: null, pile: [], passed: [], acted: [], needClubThree: false, phase: 'play' })
    return state
  }
  const act = (state: ReturnType<typeof table>, id: string, action: Parameters<typeof applyPresident>[2]) => {
    const step = applyPresident(state, id, action, rng)
    if (!step.ok) throw new Error(`${id}: ${step.error}`)
    return step.state
  }
  const hand = (state: ReturnType<typeof table>, id: string) => state.players.find((player) => player.id === id)!.hand.map((card) => `${card.rank}${card.suit[0]}`)

  it('waits for every player in the series to choose, any cards they like, then play goes on', () => {
    let state = table([['5c', '5d', '14c', '13c', '9h'], ['6c', '6d', '13d', '12c', '9d'], ['7c', '7d', '12d', '11c', '9c'], ['10s', '10d', '8s']])
    state = act(state, 'ava', { type: 'play', cards: ['5c', '5d'] })
    state = act(state, 'ben', { type: 'play', cards: ['6c', '6d'] })
    state = act(state, 'cho', { type: 'play', cards: ['7c', '7d'] })
    expect(state.dropping).toEqual([{ playerId: 'ava', count: 2 }, { playerId: 'ben', count: 2 }, { playerId: 'cho', count: 2 }])
    expect(viewPresident(state, 'ava').dropCount).toBe(2)
    expect(viewPresident(state, 'dee').dropCount).toBe(0)
    expect(viewPresident(state, 'dee').dropWaiting).toEqual(['Ava', 'Ben', 'Cho'])
    expect(viewPresident(state, 'dee').canPlay).toBe(false)
    expect(viewPresident(state, 'dee').series?.line).toBe('Series 5-6-7 in pairs: Ava, Ben and Cho each drop 2 cards.')

    // Nobody plays while drops are pending; the wrong count or someone else's cards are refused.
    expect(applyPresident(state, 'dee', { type: 'play', cards: ['10s', '10d'] }, rng).ok).toBe(false)
    expect(applyPresident(state, 'ava', { type: 'drop', cards: ['9h'] }, rng).ok).toBe(false)
    expect(applyPresident(state, 'ava', { type: 'drop', cards: ['9h', '9d'] }, rng).ok).toBe(false)
    expect(applyPresident(state, 'dee', { type: 'drop', cards: ['8s'] }, rng).ok).toBe(false)

    // Ava keeps her low 9 and drops the king and ace: her choice.
    state = act(state, 'ava', { type: 'drop', cards: ['14c', '13c'] })
    expect(hand(state, 'ava')).toEqual(['9h'])
    expect(viewPresident(state, 'ava').series?.mine).toEqual([c('14c'), c('13c')])
    expect(viewPresident(state, 'ben').series?.mine ?? null).toBeNull()
    state = act(state, 'cho', { type: 'drop', cards: ['9c', '11c'] })
    expect(state.dropping).toEqual([{ playerId: 'ben', count: 2 }])
    state = act(state, 'ben', { type: 'drop', cards: ['9d', '12c'] })
    expect(state.dropping).toEqual([])
    // The turn moves on from Cho's play, to Dee.
    expect(state.players[state.current].id).toBe('dee')
    expect(viewPresident(state, 'dee').canPlay).toBe(true)
  })

  it('never drops more than a player holds, and the last holder keeps a card', () => {
    let state = table([['5c', '5d', '9h'], ['6c', '6d', '12c'], ['7c', '7d', '11c', '9c', '8c'], ['10s', '10d', '8s']])
    state = act(state, 'ava', { type: 'play', cards: ['5c', '5d'] })
    state = act(state, 'ben', { type: 'play', cards: ['6c', '6d'] })
    state = act(state, 'cho', { type: 'play', cards: ['7c', '7d'] })
    expect(state.dropping).toEqual([{ playerId: 'ava', count: 1 }, { playerId: 'ben', count: 1 }, { playerId: 'cho', count: 2 }])
  })
})

describe('Imposter: no word twice', () => {
  it('goes through the whole category before any word comes round again', async () => {
    const { imposterCategory } = await import('./imposter-words')
    const total = imposterCategory('jobs').words.length
    let state = createBlank(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(3), { category: 'jobs' })
    const seen = [state.word]
    for (let game = 1; game < total + 5; game++) {
      state.phase = 'over'
      const next = applyBlank(state, 'ava', { type: 'continue' }, mulberry32(game))
      if (!next.ok) throw new Error(next.error)
      state = next.state
      seen.push(state.word)
    }
    expect(new Set(seen.slice(0, total)).size).toBe(total)
    for (let index = 1; index < seen.length; index++) expect(seen[index]).not.toBe(seen[index - 1])
  })
})

describe('Solitaire: out of moves', () => {
  const card = (rank: number, suit: 'clubs' | 'diamonds' | 'hearts' | 'spades') => ({ rank, suit })
  const base = () => {
    const state = createSolitaire([{ id: 'ava', name: 'Ava' }], mulberry32(1))
    state.foundations = { clubs: [], diamonds: [], hearts: [], spades: [] }
    state.tableau = [
      [{ card: card(5, 'clubs'), up: false }, { card: card(9, 'spades'), up: true }],
      [{ card: card(6, 'clubs'), up: false }, { card: card(9, 'clubs'), up: true }],
    ]
    state.stock = [card(3, 'diamonds')]
    state.waste = []
    return state
  }

  it('sees a dead layout, and only a dead one', () => {
    expect(solitaireStuck(base())).toBe(true)
    expect(viewSolitaire(base(), 'ava').stuck).toBe(true)

    const red8 = base()
    red8.waste = [card(8, 'hearts')]
    expect(solitaireStuck(red8)).toBe(false)

    const ace = base()
    ace.stock = [card(14, 'diamonds')]
    expect(solitaireStuck(ace)).toBe(false)

    const freesColumn = base()
    freesColumn.tableau.push([{ card: card(8, 'hearts'), up: true }])
    expect(solitaireStuck(freesColumn)).toBe(false)

    const loneKing = base()
    loneKing.tableau.push([{ card: card(13, 'hearts'), up: true }], [])
    expect(solitaireStuck(loneKing)).toBe(true)

    const buildsUp = base()
    buildsUp.foundations.spades = [card(14, 'spades'), card(2, 'spades'), card(3, 'spades'), card(4, 'spades'), card(5, 'spades'), card(6, 'spades'), card(7, 'spades'), card(8, 'spades')]
    expect(solitaireStuck(buildsUp)).toBe(false)
  })

  it('a fresh deal is rarely dead, and a solved one never is', () => {
    let dead = 0
    for (let seed = 1; seed <= 200; seed++) if (solitaireStuck(createSolitaire([{ id: 'ava', name: 'Ava' }], mulberry32(seed)))) dead++
    expect(dead).toBeLessThan(10)
    const solved = base()
    solved.phase = 'over'
    expect(solitaireStuck(solved)).toBe(false)
  })
})
