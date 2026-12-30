import { usePrefs } from './prefs'
import { usePractice } from './practice'

/** How far one has come with a topic, counting everything to do for the chosen system and nothing to read. */
export type TopicProgress = { id: string; name: string; done: number; begun: number; total: number }

export function useTopics(): TopicProgress[] | undefined {
  const { prefs } = usePrefs()
  const { data } = usePractice()
  return data?.topics.map(({ id, name }) => {
    const items = data.items.filter((i) => i.kind !== 'read' && i.areas.includes(id) && (!i.os || i.os === prefs.system))
    return { id, name, total: items.length, done: items.filter((i) => i.state === 'done').length, begun: items.filter((i) => i.state === 'begun').length }
  }).filter((t) => t.total)
}

/** How many of a few lights are on. The first thing done always lights one, and the last light waits for everything. */
export const lights = ({ done, total }: TopicProgress, of: number) =>
  !done ? 0 : done >= total ? of : Math.min(of - 1, Math.max(1, Math.round((done / total) * of)))
