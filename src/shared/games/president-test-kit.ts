import { mulberry32 } from '../cards'
import { applyPresident, lowestDrop, type PresidentState } from './president'

/** Tests and sims: everyone a series is waiting on drops their lowest cards, as a bot would. */
export function settleDrops(state: PresidentState): PresidentState {
  let next = state
  while (next.dropping?.length) {
    const { playerId, count } = next.dropping[0]
    const hand = next.players.find((player) => player.id === playerId)!.hand
    const step = applyPresident(next, playerId, { type: 'drop', cards: lowestDrop(hand, count) }, mulberry32(1))
    if (!step.ok) throw new Error(`drop for ${playerId}: ${step.error}`)
    next = step.state
  }
  return next
}
