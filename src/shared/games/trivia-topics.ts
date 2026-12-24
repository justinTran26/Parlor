/** What a table can be asked about. The questions themselves stay on the server. */
export const TRIVIA_TOPICS = [
  { id: 'general', name: 'General' },
  { id: 'science', name: 'Science' },
  { id: 'geography', name: 'Geography' },
  { id: 'history', name: 'History' },
  { id: 'movies', name: 'Movies' },
  { id: 'music', name: 'Music' },
  { id: 'sports', name: 'Sports' },
  { id: 'food', name: 'Food' },
  { id: 'books', name: 'Books' },
] as const

export type TopicId = (typeof TRIVIA_TOPICS)[number]['id']

/** How tough the whole game is: the table picks one. */
export const TRIVIA_LEVELS = [
  { id: 'hard', name: 'Hard', points: 100 },
  { id: 'expert', name: 'Expert', points: 200 },
] as const

export type Level = (typeof TRIVIA_LEVELS)[number]['id']

/** How long a game is, in questions. The table picks one. */
export const TRIVIA_COUNTS = [
  { id: 10, note: 'About 3 minutes' },
  { id: 20, note: 'About 6 minutes' },
] as const

export type Count = (typeof TRIVIA_COUNTS)[number]['id']

/** The number of questions in a table's setting. Ten unless it says twenty. */
export function triviaCount(setting?: string): Count {
  return typeof setting === 'string' && setting.slice(0, 200).split(',').includes('20') ? 20 : 10
}

/** The level in a table's setting, "expert,20,science,music". Hard unless it says Expert. */
export function triviaLevel(setting?: string): Level {
  return typeof setting === 'string' && setting.slice(0, 200).split(',').includes('expert') ? 'expert' : 'hard'
}

/** The topics in a table's setting. Nothing it knows means every topic. */
export function triviaTopics(setting?: string): TopicId[] {
  const asked = typeof setting === 'string' ? setting.slice(0, 200).split(',') : []
  const known = TRIVIA_TOPICS.map((topic) => topic.id).filter((id) => asked.includes(id))
  return known.length > 0 ? known : TRIVIA_TOPICS.map((topic) => topic.id)
}

export const topicName = (id: TopicId) => TRIVIA_TOPICS.find((topic) => topic.id === id)!.name
