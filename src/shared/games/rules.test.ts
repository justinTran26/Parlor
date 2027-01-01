import { settleDrops } from './president-test-kit'
import { describe, expect, it, vi } from 'vitest'
import type { GameId } from '../actions'
import { cardKey, mulberry32, shuffle, standardDeck, type Card } from '../cards'
import { chooseAction } from '../../server/bots'
import { applyMessage, createRoom, fillBots, getRoom, joinRoom, openTable, present, type Room } from '../../server/room'
import { PARKED, gameById, listedGames } from './catalog'
import { applyCascade, cascadePlayable, createCascade, viewCascade, type CascadeState } from './cascade'
import { applyCouncil, councilPowers, createCouncil, viewCouncil } from './council'
import { applyPoker, createPoker, viewPoker } from './poker'
import { bestOf } from './pokerScore'
import { applyPresident, createPresident, viewPresident, type PresidentState } from './president'
import { applyRummy, createRummy, meldKind } from './rummy'
import { applySignal, createSignal, viewSignal } from './signal'
import { applyBlank, createBlank, viewBlank } from './blank'
import { triviaDue, type TriviaState } from './trivia'
import { applyUltimate, createUltimate, viewUltimate, type UltimateState } from './ultimate'
import { applySolitaire, createSolitaire, viewSolitaire } from './solitaire'
import { SIGNAL_WORDS } from './words'
import { IMPOSTER_CATEGORIES, imposterCategory } from './imposter-words'

const rng = mulberry32(7)
const seats = (names: string[]) => names.map((name) => ({ id: name.toLowerCase(), name }))

function card(rank: number, suit: Card['suit']): Card {
  return { rank, suit }
}

function hand(names: string[], hands: Card[][]): PresidentState {
  const state = createPresident(seats(names), mulberry32(1))
  state.players.forEach((player, index) => {
    player.hand = hands[index] ?? []
  })
  state.current = 0
  state.needClubThree = false
  state.trick = null
  state.passed = []
  state.finished = []
  state.phase = 'play'
  state.round = 1
  state.leadId = null
  state.giveQueue = []
  return state
}

function deckOrder(state: PresidentState): string[] {
  const hands = state.players.map((player) => player.hand.map(cardKey))
  const deck: string[] = []
  const longest = Math.max(...hands.map((cards) => cards.length))
  for (let index = 0; index < longest; index++) {
    for (const cards of hands) if (cards[index]) deck.push(cards[index])
  }
  return deck
}

function presidentAction(state: PresidentState, random: () => number) {
  const player = state.players[state.current]
  if (state.phase === 'give') {
    const count = state.giveQueue[0]?.count ?? 1
    return { type: 'play' as const, cards: [...player.hand].sort((a, b) => a.rank - b.rank).slice(0, count).map(cardKey) }
  }
  const groups = new Map<number, Card[]>()
  for (const item of player.hand) {
    const list = groups.get(item.rank) ?? []
    list.push(item)
    groups.set(item.rank, list)
  }
  const plays: Card[][] = []
  for (const group of groups.values()) {
    for (let count = 1; count <= Math.min(4, group.length); count++) {
      const cards = group.slice(0, count)
      const value = cards[0].rank === 16 ? 16 : cards[0].rank === 2 ? 15 : cards[0].rank
      // A joker goes alone and beats any pile.
      if (value === 16 && count > 1) continue
      if (state.trick && value !== 16 && (count !== state.trick.count || value <= state.trick.rank)) continue
      if (state.needClubThree && !cards.some((item) => item.rank === 3 && item.suit === 'clubs')) continue
      plays.push(cards)
    }
  }
  if (state.trick && (plays.length === 0 || random() < 0.45)) return { type: 'pass' as const }
  const choice = plays[Math.floor(random() * plays.length)] ?? plays[0]
  return { type: 'play' as const, cards: choice.map(cardKey) }
}

describe('poker hands', () => {
  it('ranks a royal flush above a wheel and a full house', () => {
    const royal = bestOf(['spades', 'spades', 'spades', 'spades', 'spades'].map((suit, index) => card([14, 13, 12, 11, 10][index], suit as Card['suit'])))
    const wheel = bestOf([14, 2, 3, 4, 5].map((rank, index) => card(rank, (['spades', 'hearts', 'clubs', 'diamonds', 'spades'] as const)[index])))
    const boat = bestOf([
      card(9, 'clubs'), card(9, 'diamonds'), card(9, 'hearts'), card(4, 'spades'), card(4, 'clubs'),
    ])
    expect(royal[0]).toBe(8)
    expect(royal[1]).toBe(14)
    expect(wheel).toEqual([4, 5])
    expect(boat[0]).toBe(6)
    expect(royal[0]).toBeGreaterThan(boat[0])
  })

  it('plays a hold’em hand and hides the other hole cards', () => {
    const people = seats(['Ava', 'Ben'])
    const deck = [
      card(2, 'clubs'), card(14, 'hearts'),
      card(7, 'diamonds'), card(13, 'hearts'),
      card(4, 'clubs'),
      card(14, 'diamonds'), card(13, 'diamonds'), card(3, 'clubs'),
      card(5, 'hearts'),
      card(7, 'spades'),
      card(6, 'diamonds'),
      card(9, 'clubs'),
    ]
    let state = createPoker(people, rng, deck)
    const hidden = viewPoker(state, 'ben')
    expect(JSON.stringify(hidden)).not.toContain('hearts')
    expect(hidden.yourHole.map(cardKey)).toEqual(['2c', '7d'])
    const steps: Array<['ava' | 'ben', 'call' | 'check']> = [
      ['ava', 'call'], ['ben', 'check'],
      ['ben', 'check'], ['ava', 'check'],
      ['ben', 'check'], ['ava', 'check'],
      ['ben', 'check'], ['ava', 'check'],
    ]
    for (const [id, type] of steps) {
      const next = applyPoker(state, id, { type }, rng)
      expect(next.ok).toBe(true)
      if (next.ok) state = next.state
    }
    expect(state.phase === 'complete' || state.phase === 'match-over').toBe(true)
    expect(state.result?.pots[0]?.winners).toEqual(['ava'])
    expect(state.players.find((player) => player.id === 'ava')!.chips).toBeGreaterThan(1000)
  })
})

describe('council', () => {
  it('shows insiders the patron and keeps citizens in the dark', () => {
    const state = createCouncil(seats(['Ava', 'Ben', 'Cho', 'Dee', 'Eli']), mulberry32(3))
    const insider = state.players.find((player) => player.role === 'insider')!
    const citizen = state.players.find((player) => player.role === 'citizen')!
    const patron = state.players.find((player) => player.role === 'patron')!
    expect(viewCouncil(state, insider.id).allies.map((ally) => ally.id)).toContain(patron.id)
    expect(viewCouncil(state, patron.id).allies).toEqual([])
    expect(JSON.stringify(viewCouncil(state, citizen.id))).not.toContain('patron')
    expect(state.deck.filter((card) => card === 'warrant')).toHaveLength(11)
    expect(state.deck.filter((card) => card === 'charter')).toHaveLength(6)
  })

  it('ends when the patron is seated as clerk after three warrants', () => {
    let state = createCouncil(seats(['Ava', 'Ben', 'Cho', 'Dee', 'Eli']), mulberry32(4))
    state.warrants = 3
    const patron = state.players.find((player) => player.role === 'patron')!
    const speaker = state.players[state.speaker]
    if (speaker.id === patron.id) state.speaker = (state.speaker + 1) % state.players.length
    const nominee = applyCouncil(state, state.players[state.speaker].id, { type: 'nominate', target: patron.id }, rng)
    expect(nominee.ok).toBe(true)
    if (!nominee.ok) return
    state = nominee.state
    for (const player of state.players) {
      const voted = applyCouncil(state, player.id, { type: 'ballot', vote: 'aye' }, rng)
      expect(voted.ok).toBe(true)
      if (voted.ok) state = voted.state
    }
    expect(state.winner).toBe('inner')
    expect(state.phase).toBe('over')
  })
})

describe('signal', () => {
  it('hides the map from guessers and loses on the snare', () => {
    expect(SIGNAL_WORDS.length).toBeGreaterThanOrEqual(25)
    expect(new Set(SIGNAL_WORDS).size).toBe(SIGNAL_WORDS.length)
    expect(SIGNAL_WORDS).toContain('ice cream')
    expect(SIGNAL_WORDS).toContain('yard')
    const people = [
      { id: 'a1', name: 'Ava', team: 'a' as const, lead: true },
      { id: 'a2', name: 'Ben', team: 'a' as const },
      { id: 'b1', name: 'Cho', team: 'b' as const, lead: true },
      { id: 'b2', name: 'Dee', team: 'b' as const },
    ]
    let state = createSignal(people, mulberry32(5))
    const guesserView = viewSignal(state, 'a2')
    expect(guesserView.tiles.every((tile) => tile.owner === null)).toBe(true)
    expect(viewSignal(state, 'a1').tiles.some((tile) => tile.owner === 'snare')).toBe(true)
    expect(new Set(state.tiles.map((tile) => tile.text)).size).toBe(25)
    const tally = (owner: string) => state.tiles.filter((tile) => tile.owner === owner).length
    const opener = state.start
    expect(tally(opener)).toBe(9)
    expect(tally(opener === 'a' ? 'b' : 'a')).toBe(8)
    expect(tally('neutral')).toBe(7)
    expect(tally('snare')).toBe(1)
    state.phase = 'guess'
    state.turn = 'a'
    state.guessesLeft = 2
    state.clue = { word: 'north', count: 1 }
    const snare = state.tiles.find((tile) => tile.owner === 'snare')!
    const next = applySignal(state, 'a2', { type: 'guess', word: snare.id }, rng)
    expect(next.ok).toBe(true)
    if (next.ok) expect(next.state.winner).toBe('b')
  })
})

describe('cascade', () => {
  it('lets a matching card go out and catches an illegal +4', () => {
    const base: CascadeState = {
      players: [
        { id: 'ava', name: 'Ava', hand: [{ id: 'five', kind: 'number', color: 'crimson', n: 5 }], score: 0 },
        { id: 'ben', name: 'Ben', hand: [{ id: 'nine', kind: 'number', color: 'cobalt', n: 9 }], score: 0 },
      ],
      draw: [],
      discard: [{ id: 'pile', kind: 'number', color: 'crimson', n: 3 }],
      color: 'crimson',
      direction: 1,
      current: 0,
      dealer: 0,
      phase: 'play',
      pendingColor: null,
      wildIllegal: false,
      openerNamesColor: false,
      challenge: null,
      drawn: null,
      lastCall: null,
      winnerId: null,
      roundPoints: 0,
      log: [],
      banner: '',
    }
    const won = applyCascade(base, 'ava', { type: 'play', cards: ['five'] }, rng)
    expect(won.ok).toBe(true)
    if (won.ok) expect(won.state.winnerId).toBe('ava')

    const wild: CascadeState = {
      ...base,
      current: 1,
      players: [
        { id: 'ava', name: 'Ava', hand: [{ id: 'x', kind: 'number', color: 'green', n: 1 }], score: 0 },
        {
          id: 'ben',
          name: 'Ben',
          hand: [
            { id: 'held', kind: 'number', color: 'crimson', n: 8 },
            { id: 'wild', kind: 'prism4' },
          ],
          score: 0,
        },
      ],
      draw: [1, 2, 3, 4, 5, 6].map((n) => ({ id: `d${n}`, kind: 'number' as const, color: 'amber' as const, n })),
    }
    const played = applyCascade(wild, 'ben', { type: 'play', cards: ['wild'] }, rng)
    expect(played.ok).toBe(true)
    if (!played.ok) return
    const colored = applyCascade(played.state, 'ben', { type: 'color', color: 'cobalt' }, rng)
    expect(colored.ok).toBe(true)
    if (!colored.ok) return
    expect(colored.state.challenge?.illegal).toBe(true)
    const caught = applyCascade(colored.state, 'ava', { type: 'challenge' }, rng)
    expect(caught.ok).toBe(true)
    if (caught.ok) expect(caught.state.players.find((player) => player.id === 'ben')!.hand.length).toBeGreaterThan(2)
  })

  it('makes the next player draw before a last +2 is scored', () => {
    const state: CascadeState = {
      players: [
        { id: 'ava', name: 'Ava', hand: [{ id: 'plus', kind: 'draw2', color: 'crimson' }], score: 0 },
        { id: 'ben', name: 'Ben', hand: [{ id: 'nine', kind: 'number', color: 'cobalt', n: 9 }], score: 0 },
      ],
      draw: [1, 2, 3, 4].map((n) => ({ id: `d${n}`, kind: 'number' as const, color: 'amber' as const, n })),
      discard: [{ id: 'pile', kind: 'number', color: 'crimson', n: 3 }],
      color: 'crimson',
      direction: 1,
      current: 0,
      dealer: 0,
      phase: 'play',
      pendingColor: null,
      wildIllegal: false,
      openerNamesColor: false,
      challenge: null,
      drawn: null,
      lastCall: null,
      winnerId: null,
      roundPoints: 0,
      log: [],
      banner: '',
    }
    const next = applyCascade(state, 'ava', { type: 'play', cards: ['plus'] }, rng)
    expect(next.ok).toBe(true)
    if (!next.ok) return
    expect(next.state.phase).toBe('done')
    expect(next.state.players[1].hand).toHaveLength(3)
    expect(next.state.roundPoints).toBe(9 + 4 + 3)
  })

  it('deals a full cascade deck without throwing', () => {
    const state = createCascade(seats(['Ava', 'Ben']), mulberry32(9))
    expect(viewCascade(state, 'ava').yourHand.length).toBeGreaterThan(0)
    expect(viewCascade(state, 'ben').yourHand).not.toEqual(viewCascade(state, 'ava').yourHand)
  })
})

describe('president and rummy', () => {
  it('leaves the first hand unlabeled', () => {
    const state = createPresident(seats(['Ava', 'Ben', 'Cho']), mulberry32(2))
    expect(state.players.every((player) => player.title === '')).toBe(true)
    expect(viewPresident(state, 'ava').seats.every((seat) => seat.title === '')).toBe(true)
  })

  it('starts the first hand with the 3 of clubs holder, who can lead anything', () => {
    const state = createPresident(seats(['Ava', 'Ben', 'Cho']), mulberry32(11))
    const opener = state.players[state.current]
    const three = opener.hand.find((item) => item.rank === 3 && item.suit === 'clubs')
    expect(three).toBeTruthy()
    expect(viewPresident(state, opener.id).needClub).toBe(true)
    const other = opener.hand.find((item) => cardKey(item) !== cardKey(three!) && item.rank !== 3)!
    expect(applyPresident(state, opener.id, { type: 'play', cards: [cardKey(other)] }, rng).ok).toBe(true)
    expect(applyPresident(state, opener.id, { type: 'play', cards: [cardKey(three!)] }, rng).ok).toBe(true)
  })

  it('gives each player one turn per pile, then the last player to play leads', () => {
    // Ava plays a 3, Ben a 4, Cho a 6 (not a series). Nobody plays twice: the pile clears and Cho leads.
    const state = hand(['Ava', 'Ben', 'Cho'], [[card(3, 'hearts'), card(9, 'clubs')], [card(4, 'hearts'), card(10, 'spades')], [card(6, 'diamonds'), card(5, 'clubs')]])
    let next = applyPresident(state, 'ava', { type: 'play', cards: [cardKey(card(3, 'hearts'))] }, rng)
    if (!next.ok) throw new Error(next.error)
    next = applyPresident(next.state, 'ben', { type: 'play', cards: [cardKey(card(4, 'hearts'))] }, rng)
    if (!next.ok) throw new Error(next.error)
    next = applyPresident(next.state, 'cho', { type: 'play', cards: [cardKey(card(6, 'diamonds'))] }, rng)
    if (!next.ok) throw new Error(next.error)
    expect(next.state.trick).toBeNull()
    expect(next.state.players[next.state.current].id).toBe('cho')
    expect(applyPresident(next.state, 'ava', { type: 'play', cards: [cardKey(card(9, 'clubs'))] }, rng).ok).toBe(false)
  })

  it('lets a lone joker take the pile, and its player lead the next one', () => {
    const joker = { rank: 16, suit: 'hearts' as const }
    const state = hand(['Ava', 'Ben', 'Cho'], [[card(9, 'clubs'), card(9, 'hearts')], [joker, card(4, 'hearts')], [card(5, 'diamonds'), card(6, 'clubs')]])
    let next = applyPresident(state, 'ava', { type: 'play', cards: [cardKey(card(9, 'clubs')), cardKey(card(9, 'hearts'))] }, rng)
    if (!next.ok) throw new Error(next.error)
    // A joker beats a pair on its own, clears the pile, and Ben leads again straight away.
    next = applyPresident(next.state, 'ben', { type: 'play', cards: [cardKey(joker)] }, rng)
    if (!next.ok) throw new Error(next.error)
    expect(next.state.trick).toBeNull()
    expect(next.state.players[next.state.current].id).toBe('ben')
  })

  it('keeps a joker on its own', () => {
    const red = { rank: 16, suit: 'hearts' as const }
    const black = { rank: 16, suit: 'spades' as const }
    const state = hand(['Ava', 'Ben', 'Cho'], [[red, black, card(3, 'clubs')], [card(4, 'hearts')], [card(5, 'diamonds')]])
    expect(applyPresident(state, 'ava', { type: 'play', cards: [cardKey(red), cardKey(black)] }, rng).ok).toBe(false)
  })

  it('lets one fewer 2s beat a bigger set', () => {
    const state = hand(['Ava', 'Ben', 'Cho'], [[card(9, 'clubs'), card(9, 'hearts'), card(9, 'spades')], [card(2, 'hearts'), card(2, 'clubs'), card(4, 'hearts')], [card(2, 'diamonds'), card(6, 'clubs')]])
    let next = applyPresident(state, 'ava', { type: 'play', cards: ['9c', '9h', '9s'] }, rng)
    if (!next.ok) throw new Error(next.error)
    // One 2 is not enough against three 9s; two 2s are.
    expect(applyPresident(next.state, 'ben', { type: 'play', cards: ['2h'] }, rng).ok).toBe(false)
    next = applyPresident(next.state, 'ben', { type: 'play', cards: ['2h', '2c'] }, rng)
    if (!next.ok) throw new Error(next.error)
    // A single 2 cannot beat a pair of 2s.
    expect(applyPresident(next.state, 'cho', { type: 'play', cards: ['2d'] }, rng).ok).toBe(false)

    const pair = hand(['Ava', 'Ben', 'Cho'], [[card(8, 'clubs'), card(8, 'hearts')], [card(2, 'hearts'), card(4, 'hearts')], [card(5, 'diamonds')]])
    const led = applyPresident(pair, 'ava', { type: 'play', cards: ['8c', '8h'] }, rng)
    if (!led.ok) throw new Error(led.error)
    expect(applyPresident(led.state, 'ben', { type: 'play', cards: ['2h'] }, rng).ok).toBe(true)
  })

  it('counts a pass as your turn on the pile', () => {
    // Ava leads, Ben passes, Cho plays higher. Ava has had her turn, so the pile clears for Cho.
    const state = hand(['Ava', 'Ben', 'Cho'], [[card(4, 'clubs'), card(3, 'hearts')], [card(7, 'hearts'), card(10, 'spades')], [card(8, 'diamonds'), card(6, 'clubs')]])
    let next = applyPresident(state, 'ava', { type: 'play', cards: [cardKey(card(4, 'clubs'))] }, rng)
    if (!next.ok) throw new Error(next.error)
    next = applyPresident(next.state, 'ben', { type: 'pass' }, rng)
    if (!next.ok) throw new Error(next.error)
    expect(viewPresident(next.state, 'ava').seats.find((seat) => seat.id === 'ben')?.passed).toBe(true)
    next = applyPresident(next.state, 'cho', { type: 'play', cards: [cardKey(card(8, 'diamonds'))] }, rng)
    if (!next.ok) throw new Error(next.error)
    expect(next.state.trick).toBeNull()
    expect(next.state.players[next.state.current].id).toBe('cho')
    expect(viewPresident(next.state, 'ava').seats.some((seat) => seat.passed)).toBe(false)
  })

  it('ends the hand when only one player still has cards', () => {
    const state = hand(['Ava', 'Ben', 'Cho'], [[card(9, 'clubs')], [card(10, 'hearts')], [card(2, 'spades'), card(3, 'diamonds')]])
    const first = applyPresident(state, 'ava', { type: 'play', cards: [cardKey(card(9, 'clubs'))] }, rng)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = applyPresident(first.state, 'ben', { type: 'play', cards: [cardKey(card(10, 'hearts'))] }, rng)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    expect(second.state.phase).toBe('between')
    expect(second.state.players.find((player) => player.id === 'cho')?.title).toBe('Asshole')
    expect(second.state.players.find((player) => player.id === 'cho')?.hand).toHaveLength(2)
    expect(viewPresident(second.state, 'ava').between).toBe(true)
    expect(viewPresident(second.state, 'ava').places.map((place) => place.title)).toEqual(['President', 'Vice President', 'Asshole'])
    expect(viewPresident(second.state, 'ava').seats.map((seat) => seat.title)).toEqual(['President', 'Vice President', 'Asshole'])
  })

  it('gives the lead to the next player with cards when the trick winner is already out', () => {
    const state = hand(['Ava', 'Ben', 'Cho'], [[card(9, 'clubs')], [card(4, 'hearts')], [card(5, 'diamonds'), card(6, 'spades')]])
    const played = applyPresident(state, 'ava', { type: 'play', cards: [cardKey(card(9, 'clubs'))] }, rng)
    expect(played.ok).toBe(true)
    if (!played.ok) return
    const ben = applyPresident(played.state, 'ben', { type: 'pass' }, rng)
    expect(ben.ok).toBe(true)
    if (!ben.ok) return
    const cho = applyPresident(ben.state, 'cho', { type: 'pass' }, rng)
    expect(cho.ok).toBe(true)
    if (!cho.ok) return
    expect(cho.state.phase).toBe('play')
    expect(cho.state.trick).toBeNull()
    expect(cho.state.players[cho.state.current].id).toBe('ben')
    expect(cho.state.players[cho.state.current].hand.length).toBeGreaterThan(0)
  })

  it('deals a shuffled deck and lets the President choose the cards to give back', () => {
    const first = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(4))
    const second = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(5))
    expect(deckOrder(first)).not.toEqual(deckOrder(second))
    expect(deckOrder(first)).not.toEqual(standardDeck().map(cardKey))
    expect(new Set(first.players.flatMap((player) => player.hand.map(cardKey))).size).toBe(54)
    expect(shuffle(standardDeck(), Math.random).map(cardKey)).not.toEqual(standardDeck().map(cardKey))

    const done = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(6))
    done.players[0].title = 'President'
    done.players[1].title = 'Vice President'
    done.players[2].title = 'Vice Asshole'
    done.players[3].title = 'Asshole'
    done.finished = ['ava', 'ben', 'cho', 'dee']
    done.phase = 'between'
    const dealt = applyPresident(done, 'ava', { type: 'continue' }, mulberry32(8))
    expect(dealt.ok).toBe(true)
    if (!dealt.ok) return
    expect(dealt.state.note).toContain('Dee gives')
    expect(dealt.state.note).toContain('Cho gives')
    expect(dealt.state.phase).toBe('give')
    const ava = viewPresident(dealt.state, 'ava')
    expect(ava.giving).toBe(true)
    expect(ava.giveCount).toBe(2)
    expect(ava.giveTo).toBe('Dee')
    const returned = applyPresident(dealt.state, 'ava', { type: 'play', cards: ava.yourHand.slice(0, 2).map(cardKey) }, rng)
    expect(returned.ok).toBe(true)
    if (!returned.ok) return
    const ben = viewPresident(returned.state, 'ben')
    expect(ben.giving).toBe(true)
    expect(ben.giveCount).toBe(1)
    const playing = applyPresident(returned.state, 'ben', { type: 'play', cards: [cardKey(ben.yourHand[0])] }, rng)
    expect(playing.ok).toBe(true)
    if (!playing.ok) return
    expect(playing.state.phase).toBe('play')
    expect(playing.state.needClubThree).toBe(false)
    expect(playing.state.players[playing.state.current].id).toBe('ava')
    expect(new Set(playing.state.players.flatMap((player) => player.hand.map(cardKey))).size).toBe(54)
  })

  it('finishes random hands instead of circling after the last cards are played', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = mulberry32(seed)
      const count = 3 + (seed % 4)
      let state = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee', 'Eli', 'Fay'].slice(0, count)), random)
      let guard = 0
      while (state.phase !== 'between' && guard < 800) {
        guard += 1
        const player = state.players[state.current]
        expect(player.hand.length).toBeGreaterThan(0)
        const result = applyPresident(state, player.id, presidentAction(state, random), random)
        expect(result.ok).toBe(true)
        if (!result.ok) return
        state = settleDrops(result.state)
      }
      expect(state.phase).toBe('between')
      expect(state.finished).toHaveLength(count)
      expect(new Set(state.finished).size).toBe(count)
    }
  })

  it('accepts a set and a low ace run, and rejects a wrap', () => {
    expect(meldKind([card(7, 'clubs'), card(7, 'hearts'), card(7, 'spades')])).toBe('set')
    expect(meldKind([card(14, 'hearts'), card(2, 'hearts'), card(3, 'hearts')])).toBe('run')
    expect(meldKind([card(13, 'hearts'), card(14, 'hearts'), card(2, 'hearts')])).toBe(null)
  })

  it('does not let rummy throw back the card just taken', () => {
    let state = createRummy(seats(['Ava', 'Ben']), mulberry32(12))
    const top = state.discard[state.discard.length - 1]
    const drawn = applyRummy(state, 'ava', { type: 'draw', from: 'discard' }, rng)
    expect(drawn.ok).toBe(true)
    if (!drawn.ok) return
    state = drawn.state
    expect(applyRummy(state, 'ava', { type: 'discard', card: cardKey(top) }, rng).ok).toBe(false)
  })
})

describe('full games finish', () => {
  it('deals Cascade from a reverse opener to the dealer and finishes a hand', () => {
    let reversed = false
    for (let seed = 1; seed <= 80 && !reversed; seed++) {
      const state = createCascade(seats(['Ava', 'Ben', 'Cho']), mulberry32(seed))
      if (state.discard[0]?.kind !== 'turn') continue
      reversed = true
      expect(state.direction).toBe(-1)
      expect(state.current).toBe(state.dealer)
    }
    expect(reversed).toBe(true)

    const random = mulberry32(21)
    let state = createCascade(seats(['Ava', 'Ben', 'Cho']), random)
    for (let guard = 0; guard < 1500 && state.phase !== 'done' && state.phase !== 'match-over'; guard++) {
      const actor = state.players[state.current]
      let result
      if (actor.hand.length === 1 && !state.lastCall?.called) {
        result = applyCascade(state, actor.id, { type: 'last' }, random)
      } else if (state.phase === 'color') result = applyCascade(state, actor.id, { type: 'color', color: 'crimson' }, random)
      else if (state.phase === 'challenge' && state.challenge) {
        result = applyCascade(state, state.players[state.challenge.victim].id, { type: 'accept' }, random)
      } else {
        const playable = actor.hand
          .filter((card) => cascadePlayable(card, state.color, state.discard.at(-1) ?? null))
          .sort((a, b) => Number(a.kind !== 'number') - Number(b.kind !== 'number'))
        if (state.drawn) result = applyCascade(state, actor.id, { type: 'play', cards: [state.drawn] }, random)
        else if (playable.length === 0) result = applyCascade(state, actor.id, { type: 'draw', from: 'stock' }, random)
        else result = applyCascade(state, actor.id, { type: 'play', cards: [playable[0].id] }, random)
      }
      expect(result.ok, !result.ok ? result.error : '').toBe(true)
      if (!result.ok) return
      state = result.state
    }
    expect(state.phase === 'done' || state.phase === 'match-over').toBe(true)
  })

  it('lets rummy go out on a meld and passes the deal', () => {
    let state = createRummy(seats(['Ava', 'Ben']), mulberry32(2))
    state.phase = 'play'
    state.current = 0
    state.players[0].hand = [card(5, 'clubs'), card(5, 'hearts'), card(5, 'spades')]
    const out = applyRummy(state, 'ava', { type: 'meld', cards: ['5c', '5h', '5s'] }, rng)
    expect(out.ok).toBe(true)
    if (!out.ok) return
    expect(out.state.phase === 'done' || out.state.phase === 'match-over').toBe(true)
    expect(out.state.winnerId).toBe('ava')
    const again = applyRummy(out.state, 'ava', { type: 'continue' }, rng)
    expect(again.ok).toBe(true)
    if (again.ok) expect(again.state.players[again.state.current].id).toBe('ben')
  })

  it('marks the dealer, the small blind, and the big blind', () => {
    const three = createPoker(seats(['Ava', 'Ben', 'Cho']), mulberry32(8))
    const marks = viewPoker(three, 'ava').seats
    expect(marks.filter((seat) => seat.dealer).map((seat) => seat.name)).toEqual(['Ava'])
    expect(marks.filter((seat) => seat.smallBlind).map((seat) => seat.name)).toEqual(['Ben'])
    expect(marks.filter((seat) => seat.bigBlind).map((seat) => seat.name)).toEqual(['Cho'])
    const actor = three.players[three.toAct ?? 0]
    expect(viewPoker(three, actor.id).legal.allIn).toBe(actor.streetBet + actor.chips)
    const pair = viewPoker(createPoker(seats(['Ava', 'Ben']), mulberry32(3)), 'ava').seats
    const button = pair.find((seat) => seat.dealer)
    expect(button?.smallBlind).toBe(true)
    expect(pair.filter((seat) => seat.bigBlind)).toHaveLength(1)
    expect(pair.find((seat) => seat.bigBlind)?.id).not.toBe(button?.id)
  })

  it('deals the first hole card to the seat left of the button', () => {
    const deck = standardDeck()
    const heads = createPoker(seats(['Ava', 'Ben']), mulberry32(3), deck)
    expect(heads.dealer).toBe(0)
    expect(heads.players[1].hole.map(cardKey)).toEqual([cardKey(deck[0]), cardKey(deck[2])])
    expect(heads.players[0].hole.map(cardKey)).toEqual([cardKey(deck[1]), cardKey(deck[3])])
    const three = createPoker(seats(['Ava', 'Ben', 'Cho']), mulberry32(8), standardDeck())
    const pack = standardDeck()
    expect(three.dealer).toBe(0)
    expect(three.players[1].hole[0]).toEqual(pack[0])
    expect(three.players[2].hole[0]).toEqual(pack[1])
    expect(three.players[0].hole[0]).toEqual(pack[2])
  })

  it('gives an odd chip to the seat left of the button', () => {
    const state = createPoker(seats(['Ava', 'Ben', 'Cho']), mulberry32(8))
    state.dealer = 0
    state.phase = 'river'
    state.currentBet = 0
    state.board = [card(2, 'hearts'), card(7, 'clubs'), card(9, 'diamonds'), card(4, 'spades'), card(6, 'hearts')]
    state.toAct = 0
    state.players[0].hole = [card(14, 'spades'), card(14, 'hearts')]
    state.players[1].hole = [card(14, 'diamonds'), card(14, 'clubs')]
    state.players[2].hole = [card(2, 'clubs'), card(3, 'diamonds')]
    state.players[2].folded = true
    for (const player of state.players) {
      player.streetBet = 0
      player.acted = false
      player.allIn = false
      player.committed = 1
      player.chips = 999
    }
    const ava = applyPoker(state, 'ava', { type: 'check' }, rng)
    expect(ava.ok).toBe(true)
    if (!ava.ok) return
    expect(ava.state.toAct).toBe(1)
    const ben = applyPoker(ava.state, 'ben', { type: 'check' }, rng)
    expect(ben.ok).toBe(true)
    if (!ben.ok) return
    expect(ben.state.result?.pots[0]?.winners[0]).toBe('ben')
    expect(ben.state.players[1].chips).toBe(1001)
    expect(ben.state.players[0].chips).toBe(1000)
  })

  it('shuffles a deck into one of each card', () => {
    const deck = standardDeck()
    const shuffled = shuffle(deck, mulberry32(1))
    expect(shuffled).toHaveLength(52)
    expect(new Set(shuffled.map(cardKey)).size).toBe(52)
    expect(shuffled.map(cardKey)).not.toEqual(deck.map(cardKey))
    expect(shuffle(deck, mulberry32(1)).map(cardKey)).toEqual(shuffled.map(cardKey))
    const dealt = createPresident(seats(['Ava', 'Ben', 'Cho', 'Dee']), mulberry32(4))
    const keys = dealt.players.flatMap((player) => player.hand.map(cardKey))
    // President plays with the two jokers on top of the standard deck.
    expect(keys).toHaveLength(54)
    expect(new Set(keys).size).toBe(54)
  })

  it('checks a hold’em hand down to a showdown', () => {
    let state = createPoker(seats(['Ava', 'Ben', 'Cho']), mulberry32(8))
    for (let guard = 0; guard < 40 && state.phase !== 'complete' && state.phase !== 'match-over'; guard++) {
      const actor = state.toAct === null ? null : state.players[state.toAct]
      expect(actor).toBeTruthy()
      if (!actor) return
      const view = viewPoker(state, actor.id)
      const action = view.legal.check ? { type: 'check' as const } : view.legal.call !== null ? { type: 'call' as const } : { type: 'fold' as const }
      const next = applyPoker(state, actor.id, action, rng)
      expect(next.ok).toBe(true)
      if (!next.ok) return
      state = next.state
    }
    expect(state.board).toHaveLength(5)
    expect(state.phase === 'complete' || state.phase === 'match-over').toBe(true)
  })

  it('uses the shorter civic deck and still reaches a winner', () => {
    expect(councilPowers(5)).toEqual(['none', 'none', 'peek', 'dismiss', 'dismiss', 'none'])
    expect(councilPowers(8)).toEqual(['none', 'read', 'session', 'dismiss', 'dismiss', 'none'])
    expect(councilPowers(10)).toEqual(['read', 'read', 'session', 'dismiss', 'dismiss', 'none'])
    const random = mulberry32(15)
    let state = createCouncil(seats(['Ava', 'Ben', 'Cho', 'Dee', 'Eli']), random)
    for (let guard = 0; guard < 250 && state.phase !== 'over'; guard++) {
      const speaker = state.players[state.speaker]
      let result
      if (state.phase === 'nominate') {
        const choice = viewCouncil(state, speaker.id).players.find((player) => player.eligible)
        expect(choice).toBeTruthy()
        result = applyCouncil(state, speaker.id, { type: 'nominate', target: choice!.id }, random)
      } else if (state.phase === 'vote') {
        const voter = state.players.find((player) => player.alive && !state.votes[player.id])!
        result = applyCouncil(state, voter.id, { type: 'ballot', vote: 'aye' }, random)
      } else if (state.phase === 'speaker' || state.phase === 'clerk') {
        const actor = state.phase === 'speaker' ? speaker.id : state.clerkId!
        result = applyCouncil(state, actor, { type: 'policy', index: 0 }, random)
      } else if (state.phase === 'consent') {
        result = applyCouncil(state, speaker.id, { type: 'consent', agree: false }, random)
      } else {
        const target = state.players.find((player) => player.alive && player.id !== speaker.id)!
        result = applyCouncil(state, speaker.id, { type: 'pick', target: target.id }, random)
      }
      expect(result.ok, !result.ok ? result.error : state.phase).toBe(true)
      if (!result.ok) return
      state = result.state
    }
    expect(state.phase).toBe('over')
    expect(state.winner).toBeTruthy()
  })

  it('requires one Signal guess before the turn can end', () => {
    const people = [
      { id: 'a1', name: 'Ava', team: 'a' as const, lead: true },
      { id: 'a2', name: 'Ben', team: 'a' as const },
      { id: 'b1', name: 'Cho', team: 'b' as const, lead: true },
      { id: 'b2', name: 'Dee', team: 'b' as const },
    ]
    let state = createSignal(people, mulberry32(6))
    const lead = state.leads[state.turn]
    const guesser = state.teams[state.turn].find((id) => id !== lead)!
    const clued = applySignal(state, lead, { type: 'clue', word: 'north', count: 1 }, rng)
    expect(clued.ok).toBe(true)
    if (!clued.ok) return
    state = clued.state
    expect(applySignal(state, guesser, { type: 'end-turn' }, rng).ok).toBe(false)
    const tile = state.tiles.find((item) => !item.revealed && item.owner === state.turn)!
    const guessed = applySignal(state, guesser, { type: 'guess', word: tile.id }, rng)
    expect(guessed.ok).toBe(true)
    if (!guessed.ok) return
    if (guessed.state.phase === 'guess') {
      expect(viewSignal(guessed.state, guesser).canEnd).toBe(true)
    }
  })
})

describe('blank', () => {
  it('picks the secret from the chosen category', () => {
    expect(IMPOSTER_CATEGORIES).toHaveLength(5)
    for (const category of IMPOSTER_CATEGORIES) {
      expect(category.words.length).toBeGreaterThanOrEqual(100)
      expect(new Set(category.words).size).toBe(category.words.length)
    }
    const state = createBlank(seats(['Ava', 'Ben', 'Cho']), mulberry32(9), { category: 'sports' })
    expect(state.category).toBe('sports')
    expect(imposterCategory('sports').words).toContain(state.word)
    expect(viewBlank(state, state.players.find((player) => player.id !== state.blankId)!.id).category).toBe('Sports')
  })

  it('hides the word from Blank and lets a found Blank guess it', () => {
    let state = createBlank(seats(['Ava', 'Ben', 'Cho']), mulberry32(4))
    const blank = viewBlank(state, state.blankId)
    expect(blank.word).toBeNull()
    expect(blank.youAreBlank).toBe(true)
    expect(JSON.stringify(blank)).not.toContain(state.word)
    const other = state.players.find((player) => player.id !== state.blankId)!
    expect(viewBlank(state, other.id).word).toBe(state.word)

    const order = [...state.players]
    for (const player of order) {
      const said = applyBlank(state, player.id, { type: 'hint', word: player.id === state.blankId ? 'maybe' : 'clue' }, rng)
      expect(said.ok).toBe(true)
      if (said.ok) state = said.state
    }
    expect(state.phase).toBe('vote')
    expect(state.log.some((line) => line.startsWith('Ava:'))).toBe(true)
    expect(state.log.some((line) => line.startsWith('Ben:'))).toBe(true)
    expect(state.log.some((line) => line.startsWith('Cho:'))).toBe(true)
    for (const player of state.players) {
      const target = state.players.find((item) => item.id !== player.id && item.id === state.blankId) ?? state.players.find((item) => item.id !== player.id)!
      const voted = applyBlank(state, player.id, { type: 'pick', target: target.id }, rng)
      expect(voted.ok).toBe(true)
      if (voted.ok) state = voted.state
    }
    expect(state.phase).toBe('guess')
    const missed = applyBlank(state, state.blankId, { type: 'guess', word: 'nope' }, rng)
    expect(missed.ok).toBe(true)
    if (missed.ok) {
      expect(missed.state.winner).toBe('table')
      expect(viewBlank(missed.state, state.blankId).word).toBe(state.word)
    }
  })

  it('keeps what the caught Imposter guessed, and shows it once the game is over', () => {
    let state = createBlank(seats(['Ava', 'Ben', 'Cho']), mulberry32(4))
    for (const player of [...state.players]) {
      const said = applyBlank(state, state.players[(state.start + state.turn) % 3].id, { type: 'hint', word: player.id === state.blankId ? 'maybe' : 'clue' }, rng)
      if (said.ok) state = said.state
    }
    for (const player of state.players) {
      const target = player.id === state.blankId ? state.players.find((item) => item.id !== player.id)!.id : state.blankId
      const voted = applyBlank(state, player.id, { type: 'pick', target }, rng)
      if (voted.ok) state = voted.state
    }
    expect(state.phase).toBe('guess')
    expect(viewBlank(state, state.blankId).guessed).toBeNull()
    const wrong = applyBlank(state, state.blankId, { type: 'guess', word: '  Pizza  Pie ' }, rng)
    expect(wrong.ok).toBe(true)
    if (wrong.ok) {
      expect(wrong.state.winner).toBe('table')
      for (const player of state.players) expect(viewBlank(wrong.state, player.id).guessed).toBe('pizza pie')
    }
    const right = applyBlank(state, state.blankId, { type: 'guess', word: state.word.toUpperCase() }, rng)
    expect(right.ok && right.state.winner).toBe('blank')
    if (right.ok) expect(viewBlank(right.state, state.players[0].id).guessed).toBe(state.word)
    // Nothing is carried into the next word.
    if (right.ok) {
      const again = applyBlank(right.state, state.players[0].id, { type: 'continue' }, rng)
      expect(again.ok && viewBlank(again.state, state.players[0].id).guessed).toBeNull()
    }
  })

  it('hides vote counts until the vote closes, and keeps each player’s earlier words', () => {
    let state = createBlank(seats(['Ava', 'Ben', 'Cho']), mulberry32(4))
    const speakers: string[] = []
    for (const word of ['one', 'two', 'three']) {
      const speaker = state.players[(state.start + state.turn) % state.players.length]
      speakers.push(speaker.id)
      const said = applyBlank(state, speaker.id, { type: 'hint', word }, rng)
      if (said.ok) state = said.state
    }
    const innocents = state.players.filter((player) => player.id !== state.blankId)
    const first = applyBlank(state, state.players[0].id, { type: 'pick', target: state.players[0].id === innocents[0].id ? innocents[1].id : innocents[0].id }, rng)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    state = first.state
    for (const player of state.players) {
      const view = viewBlank(state, player.id)
      expect(view.players.every((item) => item.votes === null)).toBe(true)
      expect(view.players.find((item) => item.id === state.players[0].id)!.voted).toBe(true)
    }
    for (const player of state.players.slice(1)) {
      const voted = applyBlank(state, player.id, { type: 'pick', target: player.id === innocents[0].id ? innocents[1].id : innocents[0].id }, rng)
      if (voted.ok) state = voted.state
    }
    expect(state.round).toBe(2)
    const view = viewBlank(state, state.players[0].id)
    expect(speakers.map((id) => view.players.find((player) => player.id === id)!.past)).toEqual([['one'], ['two'], ['three']])
    expect(view.players.every((player) => player.clue === null)).toBe(true)
  })

  it('shuffles speaking order on a new word, a rematch, and a new round', () => {
    const people = seats(['Ava', 'Ben', 'Cho', 'Dee'])
    const ids = people.map((seat) => seat.id)
    const orders = new Set<string>()
    for (let seed = 1; seed <= 48; seed++) {
      const state = createBlank(people, mulberry32(seed))
      expect(state.start).toBe(0)
      expect([...state.players.map((player) => player.id)].sort()).toEqual([...ids].sort())
      const viewIds = viewBlank(state, 'ava').players.map((player) => `${player.id}:${player.order}`)
      for (const player of state.players) {
        expect(viewBlank(state, player.id).players.map((item) => `${item.id}:${item.order}`)).toEqual(viewIds)
      }
      orders.add(state.players.map((player) => player.id).join(','))
    }
    expect(orders.size).toBeGreaterThan(1)
    expect([...orders].some((order) => order !== ids.join(','))).toBe(true)

    let state = createBlank(people, mulberry32(4))
    const firstDeal = state.players.map((player) => player.id)
    const innocents = state.players.filter((player) => player.id !== state.blankId)
    for (let round = 1; round <= 3; round++) {
      const lineup = state.players.map((player) => player.id)
      for (let turn = 0; turn < people.length; turn++) {
        const speaker = state.players[(state.start + state.turn) % people.length]
        const said = applyBlank(state, speaker.id, { type: 'hint', word: ['able', 'bake', 'cold', 'dark'][turn]! }, rng)
        expect(said.ok).toBe(true)
        if (said.ok) state = said.state
      }
      for (const player of [...state.players]) {
        const voted = applyBlank(state, player.id, { type: 'pick', target: player.id === innocents[0].id ? innocents[1].id : innocents[0].id }, rng)
        expect(voted.ok).toBe(true)
        if (voted.ok) state = voted.state
      }
      if (state.phase === 'clue') {
        expect(state.start).toBe(0)
        expect([...state.players.map((player) => player.id)].sort()).toEqual([...lineup].sort())
      }
    }
    expect(state.phase).toBe('over')
    const deal = viewBlank(state, state.players[0].id).deal
    const again = applyBlank(state, state.players[0].id, { type: 'continue' }, mulberry32(11))
    expect(again.ok).toBe(true)
    if (again.ok) {
      expect(again.state.start).toBe(0)
      expect(again.state.round).toBe(1)
      expect([...again.state.players.map((player) => player.id)].sort()).toEqual([...firstDeal].sort())
      expect(viewBlank(again.state, state.players[0].id).deal).toBe(deal + 1)
    }
  })

  it('keeps the same word when the Imposter is not voted out', () => {
    let state = createBlank(seats(['Ava', 'Ben', 'Cho']), mulberry32(4))
    for (const player of state.players) {
      const said = applyBlank(state, player.id, { type: 'hint', word: player.id === state.blankId ? 'maybe' : 'clue' }, rng)
      expect(said.ok).toBe(true)
      if (said.ok) state = said.state
    }
    const word = state.word
    const before = state.players.map((player) => player.id)
    const innocents = state.players.filter((player) => player.id !== state.blankId)
    for (const player of state.players) {
      const target = player.id === innocents[0].id ? innocents[1].id : innocents[0].id
      const voted = applyBlank(state, player.id, { type: 'pick', target }, rng)
      expect(voted.ok).toBe(true)
      if (voted.ok) state = voted.state
    }
    expect(state.phase).toBe('clue')
    expect(state.winner).toBeNull()
    expect(state.word).toBe(word)
    expect(state.round).toBe(2)
    expect(state.turn).toBe(0)
    expect(state.start).toBe(0)
    expect([...state.players.map((player) => player.id)].sort()).toEqual([...before].sort())
    expect(state.players.every((player) => player.clue === null && player.vote === null)).toBe(true)
    expect(state.reason).toBe('')
    expect(state.log.some((line) => line.endsWith('Same word, round 2.'))).toBe(true)
    expect(state.banner).toMatch(/was not the Imposter\. Round 2 of 3/)
    expect(state.log.some((line) => line.toLowerCase().includes(word))).toBe(false)
    const speaker = state.players[state.start]
    const waiting = state.players.find((player) => player.id !== speaker.id)!
    expect(applyBlank(state, waiting.id, { type: 'hint', word: 'soft' }, rng).ok).toBe(false)
    const again = applyBlank(state, speaker.id, { type: 'hint', word: 'soft' }, rng)
    expect(again.ok).toBe(true)
  })

  it('posts every clue in the chat and leaves the word in place', () => {
    const opened = openTable('blank', 'Ava', 3, true, 'food')
    if ('error' in opened) throw new Error(opened.error)
    const room = opened.room
    const word = (room.state as { word: string }).word
    for (let step = 0; step < 6; step++) {
      const state = room.state as { phase: string; turn: number; players: { id: string; name: string }[]; blankId: string }
      if (state.phase !== 'clue') break
      const start = (state as { start?: number }).start ?? 0
      const speaker = state.players[(start + state.turn) % state.players.length]
      const said = speaker.id === state.blankId ? 'maybe' : word === 'bread' ? 'soup' : 'bread'
      expect(applyMessage(room, speaker.id, { type: 'action', action: { type: 'hint', word: said } })).toBeNull()
    }
    const texts = present(room, opened.seat.id).chat.map((line) => line.text)
    const words = texts.find((line) => line.startsWith('Words: '))
    const state = room.state as { phase: string; players: { id: string; name: string }[]; blankId: string }
    expect(state.phase).toBe('vote')
    for (const player of state.players) expect(words).toContain(`${player.name} "`)
    const innocents = state.players.filter((player) => player.id !== state.blankId)
    for (const player of state.players) {
      const target = player.id === innocents[0].id ? innocents[1].id : innocents[0].id
      expect(applyMessage(room, player.id, { type: 'action', action: { type: 'pick', target } })).toBeNull()
    }
    expect((room.state as { word: string; phase: string }).word).toBe(word)
    expect((room.state as { phase: string; round: number }).phase).toBe('clue')
    expect((room.state as { round: number }).round).toBe(2)
    const after = present(room, opened.seat.id).chat.map((line) => line.text)
    // Every vote is counted, the last one too.
    const votes = after.find((line) => line.startsWith('Votes: ')) ?? ''
    const total = [...votes.matchAll(/(\d+) for /g)].reduce((sum, match) => sum + Number(match[1]), 0)
    expect(total).toBe(state.players.length)
    expect(after.some((line) => line.includes('was not the Imposter'))).toBe(true)
    expect(after.some((line) => line.toLowerCase().includes(word))).toBe(false)
  })
})

describe('ultimate', () => {
  function play(state: UltimateState, player: string, board: number, cell: number) {
    const next = applyUltimate(state, player, { type: 'place', board, cell }, rng)
    expect(next.ok, !next.ok ? next.error : '').toBe(true)
    if (!next.ok) throw new Error(next.error)
    return next.state
  }

  it('sends the next player to the board matching the cell', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), rng)
    expect(viewUltimate(state, 'ava').canPlay).toBe(true)
    expect(viewUltimate(state, 'ben').canPlay).toBe(false)
    state = play(state, 'ava', 0, 4)
    expect(state.next).toBe(4)
    expect(state.banner).toBe('Ben plays in the center.')
    const stray = applyUltimate(state, 'ben', { type: 'place', board: 0, cell: 0 }, rng)
    expect(stray.ok).toBe(false)
    state = play(state, 'ben', 4, 0)
    expect(state.next).toBe(0)
    expect(state.boards[4].cells[0]).toBe('o')
  })

  it('remembers the last cell played, for both players to see', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), rng)
    expect(viewUltimate(state, 'ava').last).toBeNull()
    state = play(state, 'ava', 2, 7)
    expect(viewUltimate(state, 'ben').last).toEqual({ board: 2, cell: 7 })
    expect(applyUltimate(state, 'ben', { type: 'place', board: 0, cell: 0 }, rng).ok).toBe(false)
    state = play(state, 'ben', 7, 3)
    expect(viewUltimate(state, 'ava').last).toEqual({ board: 7, cell: 3 })
  })

  it('opens the whole grid when the sent board is already decided', () => {
    let state = createUltimate(seats(['Ava', 'Ben']), rng)
    state.boards[4].winner = 'x'
    state.boards[4].cells = ['x', 'x', 'x', 'o', 'o', null, null, null, null]
    state = play(state, 'ava', 0, 4)
    expect(state.next).toBeNull()
    expect(state.banner).toBe('Ben plays anywhere.')
    state = play(state, 'ben', 8, 8)
    expect(state.boards[8].cells[8]).toBe('o')
  })

  it('wins the large board with three claimed boards in a line', () => {
    const state = createUltimate(seats(['Ava', 'Ben']), rng)
    state.boards[0].winner = 'x'
    state.boards[0].cells = Array(9).fill('x')
    state.boards[1].winner = 'x'
    state.boards[1].cells = Array(9).fill('x')
    state.boards[2].cells = ['x', 'x', null, 'o', 'o', null, null, null, null]
    state.next = 2
    const won = play(state, 'ava', 2, 2)
    expect(won.boards[2].winner).toBe('x')
    expect(won.phase).toBe('over')
    expect(won.winner).toBe('x')
    expect(won.banner).toBe('Ava wins.')
    expect(applyUltimate(won, 'ben', { type: 'place', board: 3, cell: 3 }, rng).ok).toBe(false)
  })
})

describe('solitaire', () => {
  function dealt() {
    return createSolitaire(seats(['Ava']), mulberry32(3))
  }

  it('deals straight into a one-player game', () => {
    const opened = openTable('solitaire', 'Ava', 1, true)
    if ('error' in opened) throw new Error(opened.error)
    expect(opened.room.status).toBe('playing')
    expect(opened.room.seats).toHaveLength(1)
    expect(present(opened.room, opened.seat.id).table?.kind).toBe('solitaire')
  })

  it('deals a klondike layout and hides face-down cards', () => {
    const state = dealt()
    expect(state.tableau.map((pile) => pile.length)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(state.tableau.reduce((sum, pile) => sum + pile.length, 0)).toBe(28)
    expect(state.stock).toHaveLength(24)
    expect(state.tableau.every((pile) => pile[pile.length - 1].up)).toBe(true)
    const view = viewSolitaire(state, 'ava')
    const hidden = state.tableau.flat().filter((card) => !card.up).length
    expect(view.tableau.flat().filter((card) => card.card === null)).toHaveLength(hidden)
    expect(JSON.stringify(view)).not.toContain(cardKey(state.tableau[6][0].card))
  })

  it('turns one card and refuses a same-color build', () => {
    const state = dealt()
    const drawn = applySolitaire(state, 'ava', { type: 'draw', from: 'stock' }, rng)
    expect(drawn.ok).toBe(true)
    if (!drawn.ok) return
    expect(drawn.state.waste).toHaveLength(1)
    expect(drawn.state.stock).toHaveLength(23)
    const red: Card = { rank: 6, suit: 'hearts' }
    const other: Card = { rank: 5, suit: 'diamonds' }
    drawn.state.tableau[0] = [{ card: red, up: true }]
    drawn.state.waste = [other]
    const refused = applySolitaire(drawn.state, 'ava', { type: 'shift', from: { pile: 'waste' }, to: { pile: 'tableau', column: 0 } }, rng)
    expect(refused.ok).toBe(false)
  })

  it('builds down, fills an empty column with a king, and finishes on the last ace', () => {
    const state = dealt()
    state.tableau[0] = [{ card: { rank: 6, suit: 'hearts' }, up: true }]
    state.tableau[1] = [{ card: { rank: 5, suit: 'clubs' }, up: true }]
    const moved = applySolitaire(state, 'ava', {
      type: 'shift',
      from: { pile: 'tableau', column: 1, index: 0 },
      to: { pile: 'tableau', column: 0 },
    }, rng)
    expect(moved.ok).toBe(true)
    if (!moved.ok) return
    expect(moved.state.tableau[0].map((card) => card.card.rank)).toEqual([6, 5])
    expect(moved.state.tableau[1]).toHaveLength(0)
    const blocked = applySolitaire(moved.state, 'ava', {
      type: 'shift',
      from: { pile: 'tableau', column: 0, index: 1 },
      to: { pile: 'tableau', column: 1 },
    }, rng)
    expect(blocked.ok).toBe(false)
    moved.state.waste = [{ rank: 13, suit: 'spades' }]
    const king = applySolitaire(moved.state, 'ava', {
      type: 'shift',
      from: { pile: 'waste' },
      to: { pile: 'tableau', column: 1 },
    }, rng)
    expect(king.ok).toBe(true)

    const last = dealt()
    last.stock = []
    last.waste = [{ rank: 13, suit: 'spades' }]
    last.tableau = [[], [], [], [], [], [], []]
    for (const suit of ['clubs', 'diamonds', 'hearts', 'spades'] as const) {
      const ranks = suit === 'spades' ? [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] : [14, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]
      last.foundations[suit] = ranks.map((rank) => ({ rank, suit }))
    }
    const won = applySolitaire(last, 'ava', {
      type: 'shift',
      from: { pile: 'waste' },
      to: { pile: 'foundation', suit: 'spades' },
    }, rng)
    expect(won.ok).toBe(true)
    if (!won.ok) return
    expect(won.state.phase).toBe('over')
    expect(won.state.banner).toBe('Solved.')
  })

  it('takes back a turn of the stock and a move that turned a card over', () => {
    const state = dealt()
    expect(applySolitaire(state, 'ava', { type: 'undo' }, rng).ok).toBe(false)
    expect(viewSolitaire(state, 'ava').canUndo).toBe(false)
    const drawn = applySolitaire(state, 'ava', { type: 'draw', from: 'stock' }, rng)
    if (!drawn.ok) throw new Error(drawn.error)
    expect(viewSolitaire(drawn.state, 'ava')).toMatchObject({ canUndo: true, moves: 1 })
    const back = applySolitaire(drawn.state, 'ava', { type: 'undo' }, rng)
    if (!back.ok) throw new Error(back.error)
    expect(back.state.stock).toEqual(state.stock)
    expect(back.state.waste).toEqual([])
    expect(back.state.moves).toBe(0)

    // A 5 of clubs on a face-down card moves onto a 6 of hearts; the card under it turns over.
    const laid = dealt()
    laid.tableau[0] = [{ card: card(6, 'hearts'), up: true }]
    laid.tableau[1] = [{ card: card(9, 'spades'), up: false }, { card: card(5, 'clubs'), up: true }]
    const moved = applySolitaire(laid, 'ava', { type: 'shift', from: { pile: 'tableau', column: 1, index: 1 }, to: { pile: 'tableau', column: 0 } }, rng)
    if (!moved.ok) throw new Error(moved.error)
    expect(moved.state.tableau[1]).toEqual([{ card: card(9, 'spades'), up: true }])
    const undone = applySolitaire(moved.state, 'ava', { type: 'undo' }, rng)
    if (!undone.ok) throw new Error(undone.error)
    expect(undone.state.tableau).toEqual(laid.tableau)
    expect(undone.state.foundations).toEqual(laid.foundations)
    expect(undone.state.stock).toEqual(laid.stock)
    // Taking back a card sent home puts the foundation back as it was.
    laid.tableau[2] = [{ card: card(14, 'hearts'), up: true }]
    const home = applySolitaire(laid, 'ava', { type: 'shift', from: { pile: 'tableau', column: 2, index: 0 }, to: { pile: 'foundation', suit: 'hearts' } }, rng)
    if (!home.ok) throw new Error(home.error)
    expect(home.state.foundations.hearts).toHaveLength(1)
    const unhomed = applySolitaire(home.state, 'ava', { type: 'undo' }, rng)
    if (!unhomed.ok) throw new Error(unhomed.error)
    expect(unhomed.state.foundations.hearts).toEqual([])
    expect(unhomed.state.tableau[2]).toEqual([{ card: card(14, 'hearts'), up: true }])
  })

  it('keeps the undo history short and small', () => {
    let state = dealt()
    for (let turn = 0; turn < 300; turn++) {
      const step = applySolitaire(state, 'ava', { type: 'draw', from: 'stock' }, rng)
      if (!step.ok) throw new Error(step.error)
      state = step.state
    }
    expect(state.history).toHaveLength(100)
    expect(state.moves).toBe(300)
    expect(JSON.stringify(state.history).length).toBeLessThan(20_000)
    // A fresh deal starts with nothing to take back.
    const fresh = applySolitaire(state, 'ava', { type: 'continue' }, rng)
    if (!fresh.ok) throw new Error(fresh.error)
    expect(fresh.state.history).toEqual([])
  })

  it('plays out a deal with every card showing, lowest card first, from wherever it is', () => {
    const state = dealt()
    expect(viewSolitaire(state, 'ava').decided).toBe(false)
    expect(applySolitaire(state, 'ava', { type: 'finish' }, rng).ok).toBe(false)
    // Two columns of face-up runs; everything else still in the stock and the waste.
    const runs: Card[][] = [
      [card(13, 'spades'), card(12, 'hearts'), card(11, 'clubs'), card(10, 'diamonds')],
      [card(13, 'hearts'), card(12, 'clubs'), card(11, 'diamonds'), card(10, 'spades')],
    ]
    const laid = runs.flat().map(cardKey)
    const loose = shuffle(standardDeck(), mulberry32(9)).filter((item) => !laid.includes(cardKey(item)))
    state.tableau = [...runs.map((pile) => pile.map((item) => ({ card: item, up: true }))), [], [], [], [], []]
    state.stock = loose.slice(0, 30)
    state.waste = loose.slice(30)
    expect(viewSolitaire(state, 'ava').decided).toBe(true)
    let table = state
    for (let step = 0; step < 52; step++) {
      const next = applySolitaire(table, 'ava', { type: 'finish' }, rng)
      if (!next.ok) throw new Error(next.error)
      // Lowest first: all four aces, then the twos, and so on up.
      const home = Object.values(next.state.foundations)
      expect(Math.max(...home.map((pile) => pile.length)) - Math.min(...home.map((pile) => pile.length))).toBeLessThanOrEqual(1)
      table = next.state
    }
    expect(table.phase).toBe('over')
    expect(table.banner).toBe('Solved.')
    expect(applySolitaire(table, 'ava', { type: 'undo' }, rng).ok).toBe(false)
  })
})

describe('rooms', () => {
  it('lets a player go home after the cards are dealt', () => {
    const created = createRoom('blank', 'Ava')
    if ('error' in created) throw new Error(created.error)
    const ben = joinRoom(created.room.code, 'Ben')
    const cho = joinRoom(created.room.code, 'Cho')
    if ('error' in ben || 'error' in cho) throw new Error('join failed')
    expect(applyMessage(created.room, created.seat.id, { type: 'start' })).toBeNull()
    expect(applyMessage(created.room, created.seat.id, { type: 'leave' })).toBeNull()
    // The others play on with a bot in Ava's seat; the last person out closes the table.
    expect(getRoom(created.room.code)?.seats.find((seat) => seat.id === created.seat.id)?.bot).toBe(true)
    expect(applyMessage(created.room, ben.seat.id, { type: 'leave' })).toBeNull()
    expect(getRoom(created.room.code)).not.toBeNull()
    expect(applyMessage(created.room, cho.seat.id, { type: 'leave' })).toBeNull()
    expect(getRoom(created.room.code)).toBeNull()
  })

  it('keeps poker hole cards off the other player’s view', () => {
    const created = createRoom('poker', 'Ava')
    if ('error' in created) throw new Error(created.error)
    const joined = joinRoom(created.room.code, 'Ben')
    if ('error' in joined) throw new Error(joined.error)
    expect(applyMessage(created.room, created.seat.id, { type: 'start' })).toBeNull()
    const ava = present(created.room, created.seat.id).table as unknown as { yourHole: Card[]; seats: { hole: Card[] | null }[] }
    const ben = present(created.room, joined.seat.id).table as unknown as { yourHole: Card[] }
    expect(ava.yourHole).not.toEqual(ben.yourHole)
    expect(ava.seats.some((seat) => seat.hole && JSON.stringify(seat.hole) === JSON.stringify(ben.yourHole))).toBe(false)
  })

  it('deals a bot table at the chosen size', () => {
    const opened = openTable('poker', 'Ava', 2, true)
    if ('error' in opened) throw new Error(opened.error)
    expect(opened.room.status).toBe('playing')
    expect(opened.room.wanted).toBe(2)
    expect(opened.room.seats.filter((seat) => seat.bot)).toHaveLength(1)
    expect(present(opened.room, opened.seat.id).wanted).toBe(2)
  })

  it('makes room for a friend past the chosen table, up to what the game seats', () => {
    const created = createRoom('poker', 'Ava', 2)
    if ('error' in created) throw new Error(created.error)
    expect(created.room.wanted).toBe(2)
    for (const name of ['Ben', 'Cho', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']) expect('error' in joinRoom(created.room.code, name)).toBe(false)
    expect(created.room.wanted).toBe(8)
    expect(joinRoom(created.room.code, 'Ida')).toEqual({ error: 'That table’s full.' })
  })

  it('keeps Council, Cascade, and Rummy out of the menu', () => {
    const names = listedGames().map((game) => game.id)
    expect(names).not.toContain('council')
    expect(names).not.toContain('cascade')
    expect(names).not.toContain('rummy')
    expect(names).toContain('blank')
    expect(names).toContain('signal')
    expect(createRoom('cascade', 'Ava')).toEqual({ error: 'That game is not on the menu.' })
    expect(createRoom('council', 'Ava')).toEqual({ error: 'That game is not on the menu.' })
    expect(createRoom('rummy', 'Ava')).toEqual({ error: 'That game is not on the menu.' })
    expect(PARKED.has('cascade')).toBe(true)
    expect(PARKED.has('rummy')).toBe(true)
  })

  it('fills every game with bots and plays to a break', () => {
    const games: GameId[] = listedGames().map((game) => game.id).filter((id) => id !== 'solitaire')
    for (const id of games) {
      const created = createRoom(id, 'Ava')
      if ('error' in created) throw new Error(created.error)
      expect(fillBots(created.room)).toBeNull()
      expect(created.room.seats.some((seat) => seat.bot)).toBe(true)
      expect(present(created.room, created.seat.id).players.some((player) => player.bot)).toBe(true)
      expect(applyMessage(created.room, created.seat.id, { type: 'start' })).toBeNull()
      playWithBots(created.room, id === 'cascade' || id === 'rummy' || id === 'council' ? 600 : 250)
    }
  })
})

function playWithBots(room: Room, limit: number) {
  const game = gameById(room.gameId)
  const done = () => {
    const view = game.view(room.state, room.seats[0].id) as { phase?: string; between?: boolean }
    return Boolean(view.between) || view.phase === 'complete' || view.phase === 'match-over' || view.phase === 'over' || view.phase === 'done'
  }
  for (let step = 0; step < limit; step++) {
    if (done()) return
    let acted = false
    for (const seat of room.seats) {
      const action = chooseAction(game.view(room.state, seat.id))
      if (!action) continue
      const error = applyMessage(room, seat.id, { type: 'action', action })
      if (error) throw new Error(`${room.gameId} ${seat.name}: ${error} (${JSON.stringify(action)})`)
      acted = true
      break
    }
    if (!acted && room.gameId === 'trivia') {
      // Nobody has a move: it's waiting on the clock.
      const clock = vi.spyOn(Date, 'now').mockReturnValue(triviaDue(room.state as TriviaState)!)
      expect(applyMessage(room, room.seats[0].id, { type: 'action', action: { type: 'time' } })).toBeNull()
      clock.mockRestore()
      acted = true
    }
    if (!acted) {
      const view = game.view(room.state, room.seats[0].id) as { phase?: string; banner?: string }
      throw new Error(`${room.gameId} stuck in ${view.phase ?? 'unknown'}: ${view.banner ?? ''}`)
    }
  }
  if (!done()) throw new Error(`${room.gameId} did not reach a break in ${limit} moves`)
}
