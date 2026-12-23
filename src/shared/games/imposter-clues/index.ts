import { CLUES as animals } from './animals'
import { CLUES as food } from './food'
import { CLUES as jobs } from './jobs'
import { CLUES as places } from './places'
import { CLUES as sports } from './sports'

const BY_CATEGORY: Record<string, Record<string, string>> = { animals, food, jobs, places, sports }

/** Words a player might say for `word`, from the clue list for its category. */
export function cluesFor(category: string, word: string): string[] {
  return (BY_CATEGORY[category]?.[word] ?? '').split(' ').filter(Boolean)
}
