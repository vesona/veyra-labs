import { CheckCircle2, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { post } from '../lib/api'
import { refreshModels, useModels } from '../lib/models'
import { Alert, Button } from './ui'

export type Found = { name: string; endpoint: string; needsKey: boolean; models: number }
export type Connection = { report: { ok: boolean; problem: string; message: string; models: string[] }; settings: unknown }
type Current = { endpoint: string; temperature: number; maxTokens: number; timeoutSeconds: number; keysEncrypted: boolean }

const origin = (address: string) => { try { return new URL(address).origin } catch { return address } }
const CHOICE: Record<string, string> = { 'LM Studio': 'lmstudio', Unsloth: 'unsloth', Basalt: 'basalt' }

/** Where each server hands out its key. */
const KEY_STEPS: Record<string, string> = {
  Unsloth: 'In Unsloth, click your picture at the bottom left, then Settings, API & Deploy. Under Access tokens, type any name and press Create token. Copy the key straight away, as it is shown only once.',
  Basalt: 'Paste the key Basalt was started with (--api-key).',
  'LM Studio': 'LM Studio asks for a token when authentication is on. Make one in the server settings on its Developer page.',
}

/** Said wherever a key is typed. Only Windows has something built in to encrypt it with. */
export function KeyStorage({ encrypted }: { encrypted: boolean }) {
  return <p className="max-w-[68ch] text-sm text-muted sm:col-span-3">{encrypted
    ? 'Your key is saved on this computer, encrypted for your Windows account.'
    : 'Your key is saved on this computer as plain text. Other accounts cannot open the app’s data folder, but a backup of it will hold the key.'}</p>
}

/**
 * Connects to a server that is already running: no address to type and no model to choose. While nothing works yet it
 * looks for servers on this computer. Children are the settings by hand: folded away, unless there is nothing to offer.
 */
export default function QuickConnect({ current, onConnected, children }:
  { current: Current; onConnected: (settings: unknown) => void; children: ReactNode }) {
  const models = useModels()
  const ready = !!models?.ready
  const waiting = !!models && !ready
  const [found, setFound] = useState<Found[]>()
  const [keys, setKeys] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [opened, setOpened] = useState<boolean>()
  // A server that does not say which model is loaded gets a list to choose from.
  const [choice, setChoice] = useState<{ endpoint: string; models: string[]; model: string }>()

  const look = useCallback(() => { void post<Found[]>('/api/ai/find').then(setFound, () => {}) }, [])
  // Looks again every few seconds, so a server started now simply appears.
  useEffect(() => {
    if (!waiting) return
    look()
    const timer = window.setInterval(() => { if (!document.hidden) look() }, 5000)
    return () => window.clearInterval(timer)
  }, [waiting, look])

  const connect = async (server: Found, event: FormEvent) => {
    event.preventDefault()
    setBusy(server.endpoint)
    setFailure('')
    try {
      // No model named: the one chosen before for this server, or the loaded one. No key typed: a saved one is used.
      const settings = {
        endpoint: server.endpoint, server: CHOICE[server.name] ?? 'other', model: choice?.endpoint === server.endpoint ? choice.model : '', apiKey: keys[server.endpoint]?.trim() || null,
        temperature: current.temperature, maxTokens: current.maxTokens, timeoutSeconds: current.timeoutSeconds,
      }
      const { report, settings: saved } = await post<Connection>('/api/ai/connect', settings)
      if (report.problem === 'choose') {
        setChoice({ endpoint: server.endpoint, models: report.models, model: report.models[0] })
        return setFailure(report.message)
      }
      // A server with no model loaded is still the right server, so it was saved.
      if (!saved) return setFailure(report.message)
      onConnected(saved)
      setChoice(undefined)
      setKeys({})
      await refreshModels()
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy('')
    }
  }

  // The saved server's own trouble is worth saying. That some other one is not running is not.
  const why = found?.some((s) => origin(s.endpoint) === origin(current.endpoint)) ? models?.reason : ''
  return (
    <>
      {ready && models.current && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-good"><CheckCircle2 size={16} /> Connected. Using {models.current}.</p>
      )}
      {waiting && found && (
        <div className="mt-4 space-y-3">
          {found.length === 0
            ? <p className="text-sm text-warn">No AI server is running on this computer. Start LM Studio’s local server, Unsloth or Basalt, and it will appear here.</p>
            : why && <p className="text-sm text-warn">{why}</p>}
          {found.map((server) => (
            <form key={server.endpoint} aria-label={`Connect to ${server.name}`} onSubmit={(e) => void connect(server, e)} className="border border-line p-3">
              <p className="font-semibold">{server.name} is running</p>
              {server.needsKey && (
                <label className="mt-2 block text-sm">
                  <span className="block max-w-[68ch] text-muted">{KEY_STEPS[server.name] ?? 'It asks for a key. Paste the one it gave you.'}</span>
                  <input type="password" autoComplete="off" className="mt-2" placeholder={server.name === 'Unsloth' ? 'sk-unsloth-…' : 'Paste the key'}
                    value={keys[server.endpoint] ?? ''} onChange={(e) => setKeys({ ...keys, [server.endpoint]: e.target.value })} />
                </label>
              )}
              {server.needsKey && <KeyStorage encrypted={current.keysEncrypted} />}
              {choice?.endpoint === server.endpoint && (
                <label className="mt-2 block text-sm">Model
                  <select className="mt-1" value={choice.model} onChange={(e) => setChoice({ ...choice, model: e.target.value })}>
                    {choice.models.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </label>
              )}
              <Button type="submit" className="mt-3" disabled={!!busy}>
                {busy === server.endpoint && <Loader2 size={16} className="animate-spin" />} Connect to {server.name}
              </Button>
            </form>
          ))}
          <Alert>{failure}</Alert>
        </div>
      )}
      <details className="mt-4" open={opened ?? (waiting && found?.length === 0)} onToggle={(e) => setOpened(e.currentTarget.open)}>
        <summary className="cursor-pointer text-sm font-semibold">Set up by hand, or use an online service</summary>
        {children}
      </details>
    </>
  )
}
