import type { GameId } from '../shared/actions'

interface Player { id: string; chips?: number; score?: number }

/**
 * Who won the game a table has just finished, as seat ids, or null while it is still going. An
 * empty list is a draw. President counts a round, Poker a whole match. Solitaire keeps no score.
 */
export function winnersOf(gameId: GameId, state: unknown): string[] | null {
  if (!state || typeof state !== 'object') return null
  const game = state as Record<string, unknown>
  const players = (game.players as Player[] | undefined) ?? []
  const ids = (list: Player[]) => list.map((player) => player.id)
  if (gameId === 'president') return game.phase === 'between' ? (game.finished as string[]).slice(0, 1) : null
  if (gameId === 'poker') return game.phase === 'match-over' ? ids(players.filter((player) => (player.chips ?? 0) > 0)) : null
  if (game.phase !== 'over') return null
  if (gameId === 'blank') return ids(players.filter((player) => (player.id === game.blankId) === (game.winner === 'blank')))
  if (gameId === 'signal') return (game.teams as Record<string, string[]>)[game.winner as string] ?? []
  // X is whoever is first at the table, O the other.
  if (gameId === 'ultimate') return ids(players.filter((_, index) => 'xo'[index] === game.winner))
  if (gameId === 'trivia') {
    const best = Math.max(...players.map((player) => player.score ?? 0))
    return ids(players.filter((player) => player.score === best))
  }
  return null
}
