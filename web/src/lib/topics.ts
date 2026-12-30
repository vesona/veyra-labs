import { usePrefs } from './prefs'
import type { Practice } from './practice'
import { useSide } from './side'

/** How far one has come with a topic, counting everything to do on this side of the app and nothing to read. */
export type TopicProgress = { id: string; name: string; done: number; begun: number; total: number }

export function useTopics(data: Practice | undefined): TopicProgress[] | undefined {
  const { prefs } = usePrefs()
  const os = useSide() === 'operations' ? null : prefs.system
  return data?.topics.map(({ id, name }) => {
    const items = data.items.filter((i) => i.kind !== 'read' && i.areas.includes(id) && i.os === os)
    return { id, name, total: items.length, done: items.filter((i) => i.state === 'done').length, begun: items.filter((i) => i.state === 'begun').length }
  }).filter((t) => t.total)
}

/** How many of a few lights are on. The first thing done always lights one, and the last light waits for everything. */
export const lights = ({ done, total }: TopicProgress, of: number) =>
  !done ? 0 : done >= total ? of : Math.min(of - 1, Math.max(1, Math.round((done / total) * of)))
