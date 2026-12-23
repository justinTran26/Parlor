import { describe, expect, it } from 'vitest'
import { applyMessage, createRoom, joinRoom, shareTable } from './room'
import { botPace } from './sockets'

describe('Bot speed', () => {
  it('scales every bot move: relaxed is half as long again, quick half, never under a glance (400ms)', () => {
    const real = Math.random
    Math.random = () => 0.5
    try {
      const play = { type: 'play' as const, cards: ['5c'] }
      const normal = botPace(play, 'president')
      expect(Math.abs(botPace(play, 'president', 'relaxed') - normal * 1.5)).toBeLessThanOrEqual(1)
      expect(Math.abs(botPace(play, 'president', 'quick') - normal * 0.5)).toBeLessThanOrEqual(1)
      expect(botPace({ type: 'check' }, 'poker', 'quick')).toBeGreaterThanOrEqual(400)
    } finally {
      Math.random = real
    }
  })

  it('is set when the table opens, shown to every seat, and refuses nonsense', async () => {
    const quick = await shareTable('president', 'Ava', 3, true, undefined, undefined, 'quick')
    if ('error' in quick) throw new Error(quick.error)
    expect(quick.room.pace).toBe('quick')
    const odd = await shareTable('president', 'Ben', 3, true, undefined, undefined, 'warp' as never)
    if ('error' in odd) throw new Error(odd.error)
    expect(odd.room.pace).toBe('normal')
  })

  it('the host can change it at the table; nobody else can', async () => {
    const opened = createRoom('president', 'Ava', 3)
    if ('error' in opened) throw new Error(opened.error)
    const ben = joinRoom(opened.room.code, 'Ben')
    if ('error' in ben) throw new Error(ben.error)
    expect(applyMessage(opened.room, ben.seat.id, { type: 'pace', pace: 'quick' })).toBe('Only the person who opened the table sets the bot speed.')
    expect(applyMessage(opened.room, opened.seat.id, { type: 'pace', pace: 'warp' as never })).toBe('Bad message.')
    expect(applyMessage(opened.room, opened.seat.id, { type: 'pace', pace: 'relaxed' })).toBeNull()
    expect(opened.room.pace).toBe('relaxed')
  })
})
