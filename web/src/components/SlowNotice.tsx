import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { post, request } from '../lib/api'
import { cardNearlyFull, type Gpu } from '../lib/gpu'
import { inUse } from '../places/inUse'
import { Button } from './ui'

/** Set once a lower quality has been suggested, which happens one time only. */
const suggested = 'veyralabs.places.suggested'
/** Models not to be spoken of again (dismissed), and those already pointed out since the app was opened. */
const dismissed = 'veyralabs.places.dismissed', told = 'veyralabs.places.told'

const listed = (store: Storage, key: string) => JSON.parse(store.getItem(key) ?? '[]') as string[]
const add = (store: Storage, key: string, model: string) => store.setItem(key, JSON.stringify([...new Set([...listed(store, key), model])]))

type Model = { key: string; name: string; sizeMb: number; instances: string[] }
/** The largest model loaded on this computer, and whether the app can unload it. */
type Held = { model: Model; unloads: boolean }
type Notice = (Held & { slow: boolean }) | 'quality'

const held = () => request<{ local: boolean; managed: boolean; models: Model[] }>('/api/ai/models').then((list): Held | undefined => {
  const model = list.local ? list.models.filter((m) => m.instances.length).sort((a, b) => b.sizeMb - a.sizeMb)[0] : undefined
  return model && { model, unloads: list.managed }
}, () => undefined)

/**
 * The one quiet line about speed in a 3D place. On the way in: that a loaded AI model has nearly filled the graphics
 * memory. Later, if the place draws slowly: that a model shares the graphics card, or else, once ever, that a lower
 * quality would help. Nothing is changed or unloaded unless the player presses the button.
 */
export default function SlowNotice() {
  const { pathname } = useLocation()
  const [notice, setNotice] = useState<Notice>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  // Dismissing the quality advice silences it until the app is opened again.
  const put = useRef(false)

  useEffect(() => {
    setNotice(undefined)
    setFailure('')
    let gone = false, entered = false, asked = performance.now(), showing: Notice | undefined
    const show = (next?: Notice) => { if (!gone) setNotice((showing = next)) }
    const wanted = (found: Held | undefined) => (found && !listed(localStorage, dismissed).includes(found.model.key) ? found : undefined)

    // Asked only once the room is on screen, so that opening it waits for nothing.
    const arrive = async () => {
      const found = wanted(await held())
      if (!found || listed(sessionStorage, told).includes(found.model.key)) return
      // Where the graphics memory cannot be read, there are no cards, and only a slow place speaks.
      const full = await request<{ gpus: Gpu[] }>('/api/machine').then((m) => cardNearlyFull(m.gpus), () => false)
      if (!full || gone) return
      add(sessionStorage, told, found.model.key)
      show({ ...found, slow: false })
    }

    const watch = async () => {
      const slow = performance.now() - inUse.slowAt <= 10_000
      const about = showing && showing !== 'quality' ? showing : undefined
      // A line that is only about slowness goes when the slowness does.
      if (!slow && (showing === 'quality' || about?.slow)) return show()
      if (!slow && !about) return
      const found = await held()
      if (found) return show(wanted(found) && { ...found, slow: about ? about.slow : true })
      // Unloaded since, here or in the server's own app.
      if (about) return show()
      if (!inUse.slow || put.current || localStorage.getItem(suggested)) return
      localStorage.setItem(suggested, 'yes')
      show('quality')
    }

    const look = window.setInterval(() => {
      if (!entered && inUse.drawn) {
        entered = true
        void arrive()
      } else if (performance.now() - asked >= 5000) {
        asked = performance.now()
        void watch()
      }
    }, 1000)
    return () => {
      gone = true
      window.clearInterval(look)
    }
  }, [pathname])

  if (!notice) return null
  const model = notice === 'quality' ? undefined : notice

  const unload = async () => {
    setBusy(true)
    setFailure('')
    try {
      await post('/api/ai/models/unload', { instanceId: model!.model.instances[0] })
      setNotice(undefined)
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const dismiss = () => {
    if (model) add(localStorage, dismissed, model.model.key)
    else put.current = true
    setNotice(undefined)
  }

  return (
    // Along the bottom edge and one line high, out of the way of the room.
    <div role="status" className="fixed right-2 bottom-2 z-40 flex max-w-[calc(100vw-1rem)] flex-wrap items-center gap-x-3 gap-y-1 border border-line bg-surface py-1 pr-1 pl-3 text-sm shadow-lg">
      <p>{!model ? 'This place is running slowly. A lower 3D quality, under Settings in the menu, would help.'
        : failure || (model.slow
          ? `This place is running slowly. The AI model ${model.model.name} may be using the graphics card.`
          : `The AI model ${model.model.name} has nearly filled the graphics memory.`)}</p>
      {model?.unloads && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void unload()}>{busy ? 'Unloading…' : 'Unload'}</Button>}
      <button type="button" aria-label="Dismiss" title={model ? 'Do not say this again for this model' : 'Dismiss'} onClick={dismiss}
        className="flex size-6 cursor-pointer items-center justify-center text-muted hover:text-ink"><X size={16} aria-hidden /></button>
    </div>
  )
}
