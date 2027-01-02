import { CheckCircle2, Loader2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { post, request, useApi } from '../lib/api'
import { refreshModels } from '../lib/models'
import { usePrefs } from '../lib/prefs'
import { tokenLine, type Tokens } from '../lib/tokens'
import ThinkingSelect from './partner/ThinkingSelect'
import { Hint } from './disclosure'
import ModelAbilities from './ModelAbilities'
import QuickConnect, { KeyStorage, type Connection, type Found } from './QuickConnect'
import { Alert, Button, Note, Section } from './ui'
import { SharingSwitch } from './AiSharing'
import PrivacyLink from './PrivacyLink'

type Server = 'lmstudio' | 'unsloth' | 'basalt' | 'cloud' | 'other'
type Provider = { name: string; endpoint: string; note: string; uses: string }
type Settings = { endpoint: string; model: string; temperature: number; maxTokens: number; timeoutSeconds: number; hasApiKey: boolean
  server: Server; servers: { server: Server; endpoint: string; hasApiKey: boolean }[]; providers: Provider[]; keysEncrypted: boolean
  thinking: string }
type Report = { ok: boolean; problem: string; message: string; models: string[] }

function TokensUsed() {
  const usage = useApi<{ total: Tokens & { requests: number } }>('/api/ai/usage')
  const total = usage.data?.total
  if (!total) return null
  return (
    <p className="mt-3 text-sm text-muted">
      {total.requests === 0 ? 'No AI requests since Veyra Labs started.'
        : tokenLine(`Since Veyra Labs started (${total.requests} AI request${total.requests === 1 ? '' : 's'})`, total, total.requests)}
    </p>
  )
}

/** Connection settings by default; `advanced` shows the generation limits instead. Saving either keeps the other. */
export default function AiSettingsCard({ advanced }: { advanced?: boolean }) {
  const saved = useApi<Settings>('/api/ai/settings')
  const [form, setForm] = useState<Settings>()
  const [apiKey, setApiKey] = useState('')
  const [models, setModels] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')
  const [found, setFound] = useState<Found[]>()
  const [agreed, setAgreed] = useState(false)
  const { prefs, set: setPref } = usePrefs()
  useEffect(() => setForm(saved.data), [saved.data])
  const title = advanced ? 'AI generation' : 'AI server'
  if (!form) return <Section title={title}><Alert>{saved.error}</Alert></Section>

  // A saved key, and a yes to an online service, belong to an address.
  const authority = (address: string) => { try { return new URL(address).origin } catch { return address } }
  const savedFor = (server?: Server) => (form.servers ?? []).find((s) => (!server || s.server === server) && authority(s.endpoint) === authority(form.endpoint))
  const cloud = form.server === 'cloud'
  const provider = cloud ? form.providers.find((p) => authority(p.endpoint) === authority(form.endpoint)) : undefined
  const confirmed = cloud && (agreed || !!savedFor('cloud'))
  // A blank key field means "keep the saved key".
  const body = () => ({ ...form, apiKey: apiKey || null, confirmed })
  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name)
    setFailure('')
    setNotice('')
    setFound(undefined)
    try {
      await action()
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    void run('save', async () => {
      saved.setData(await request<Settings>('/api/ai/settings', 'PUT', body()))
      setApiKey('')
      await refreshModels()
      setNotice('Saved.')
    })
  }
  // The key field says whether there is a key for the address shown.
  const keyed = (form.servers ?? []).some((s) => s.hasApiKey && authority(s.endpoint) === authority(form.endpoint))
  /** Fills in the address last used for this choice, or the one that server usually has. */
  const choose = async (server: Server) => {
    let endpoint = form.servers?.find((s) => s.server === server)?.endpoint
    setApiKey('')
    setModels([])
    setFound(undefined)
    setFailure('')
    setNotice('')
    setAgreed(false)
    if (!endpoint && server === 'lmstudio') endpoint = 'http://localhost:1234/v1'
    if (!endpoint && server === 'basalt') endpoint = 'http://localhost:8080/v1'
    if (!endpoint && server === 'cloud') endpoint = form.providers[0].endpoint
    // An online address must not follow to "Other".
    if (!endpoint && form.server === 'cloud') endpoint = ''
    if (!endpoint && server === 'unsloth') {
      setForm({ ...form, server, endpoint: 'http://localhost:8888/v1', model: '' })
      // Unsloth starts on one of two ports: use the one that answers.
      const answered = await post<Found[]>('/api/ai/find').catch(() => [])
      endpoint = answered.find((s) => s.name === 'Unsloth')?.endpoint ?? 'http://localhost:8888/v1'
    }
    const next = { ...form, server, endpoint: endpoint ?? form.endpoint, model: '' }
    setForm(next)
    // An online service connects by itself only where it was agreed to before, and "Other" only to its own address.
    const known = form.servers?.some((s) => s.server === server)
    if (prefs.aiAutoConnect && (known || (server !== 'cloud' && server !== 'other'))) await connect(next)
  }
  /** Saves the choice and uses the loaded model, without loading one. Says why where it cannot. */
  const connect = async (next: Settings) => {
    // The list just used is switched off meanwhile and loses the keyboard, which goes back to it afterwards.
    const list = document.activeElement as HTMLElement | null
    await run('connect', () => connectTo(next))
    requestAnimationFrame(() => { if (document.activeElement === document.body) list?.focus() })
  }
  const connectTo = async (next: Settings) => {
    const { report, settings } = await post<Connection>('/api/ai/connect', { ...next, apiKey: null })
    setModels(report.models)
    // A local server that works is already said above, by the connected line.
    if (report.ok) setNotice(next.server === 'cloud' ? report.message : '')
    else setFailure(report.message)
    if (!settings) return
    saved.setData(settings as Settings)
    await refreshModels()
  }
  const chooseProvider = (endpoint: string) => {
    const next = { ...form, endpoint, model: '' }
    setForm(next)
    setAgreed(false)
    setApiKey('')
    setModels([])
    setFailure('')
    setNotice('')
    if (prefs.aiAutoConnect && form.servers?.some((s) => s.server === 'cloud' && authority(s.endpoint) === authority(endpoint))) void connect(next)
  }
  const test = () => run('test', async () => {
    const result = await post<Report>('/api/ai/test', body())
    setModels(result.models)
    if (result.ok) setNotice(result.message)
    else setFailure(result.message)
    if (result.problem === 'unreachable' && !cloud) setFound(await post<Found[]>('/api/ai/find'))
  })
  const number = (key: 'temperature' | 'maxTokens' | 'timeoutSeconds', label: string, help: string, min: number, max: number, step = 1) => (
    <div>
      {/* The "?" stays outside the label: a button inside it would take the label's name from the box. */}
      <label htmlFor={`ai-${key}`}>{label}</label><Hint about={label.toLowerCase()}>{help}</Hint>
      <input id={`ai-${key}`} type="number" required className="mt-1" min={min} max={max} step={step} value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })} />
    </div>
  )

  const remote = !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(form.endpoint.trim())

  const byHand = (
    <>
      <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-3">
        {!advanced && <>
        <label className="sm:col-span-3">Server
          <select className="mt-1" value={form.server} disabled={!!busy} onChange={(e) => void choose(e.target.value as Server)}>
            <option value="lmstudio">LM Studio</option>
            <option value="unsloth">Unsloth</option>
            <option value="basalt">Basalt</option>
            <option value="other">Other</option>
            <option value="cloud">Online service (cloud)</option>
          </select>
        </label>
        <label className="flex items-start gap-2 text-sm sm:col-span-3">
          <input type="checkbox" className="mt-0.5" checked={prefs.aiAutoConnect} onChange={(e) => setPref({ aiAutoConnect: e.target.checked })} />
          <span>Connect to the loaded model as soon as I choose a server. The app never loads a model by itself.</span>
        </label>
        {cloud && <>
        <label className="sm:col-span-3">Service
          <select className="mt-1" value={provider?.endpoint ?? ''} disabled={!!busy} onChange={(e) => chooseProvider(e.target.value)}>
            {form.providers.map((p) => <option key={p.endpoint} value={p.endpoint}>{p.name}</option>)}
          </select>
        </label>
        <Note as="div" tone="warn" className="space-y-2 text-sm sm:col-span-3">
          <p>What you use with AI leaves this computer and goes to {provider?.name}. That includes your questions and writing, the problem’s ticket, your hints and notes, and facts from the app. The lab partner asks once before it also sends terminal text, app records, pictures or your screen.</p>
          <p>{provider?.name} may charge for each request. Never type real passwords or private details.</p>
          {provider?.note && <p>{provider.note}</p>}
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5" required checked={confirmed} disabled={!!savedFor('cloud')} onChange={(e) => setAgreed(e.target.checked)} />
            <span>Allow Veyra Labs to use {provider?.uses}</span>
          </label>
        </Note>
        </>}
        {!cloud && <div className="sm:col-span-3">
          <label htmlFor="ai-endpoint">Server address</label><Hint about="the server address">LM Studio shows it on its Developer tab and usually uses port 1234. Unsloth usually uses 8888 or 8000, Basalt and its forks 8080, and Ollama 11434.</Hint>
          <input id="ai-endpoint" required type="url" placeholder="http://localhost:1234/v1" className="mt-1" value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} />
        </div>}
        {remote && !cloud && (
          <Note tone="warn" className="text-sm sm:col-span-3">
            This server is not on this computer. Your explanations and your questions to the lab partner will be sent to it, so leave out anything private.
            {form.endpoint.trim().toLowerCase().startsWith('http:') && ' It also uses plain http, so they and any API key travel unencrypted.'}
          </Note>
        )}
        <label className="sm:col-span-2">Model
          <select className="mt-1" value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })}>
            <option value="">{cloud ? 'Test the connection, then choose' : 'Automatic (the loaded one)'}</option>
            {[...new Set([form.model, ...models])].filter(Boolean).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <Button type="button" variant="secondary" className="self-end" disabled={!!busy || (cloud && !confirmed)}
          onClick={() => void test()}>
          {busy === 'test' && <Loader2 size={16} className="animate-spin" />} Test connection
        </Button>
        </>}
        {advanced && <>
        {number('temperature', 'Temperature', 'How varied the replies are. Low values are steadier, which suits grading.', 0, 2, 0.1)}
        {number('maxTokens', 'Longest reply (tokens)', 'The longest reply allowed. A token is about three quarters of a word.', 200, 32000, 100)}
        {number('timeoutSeconds', 'Model timeout (seconds)', 'How long to wait for a reply before giving up.', 10, 900, 10)}
        {/* What can be chosen depends on the model that is saved, not on what is typed in the other card. */}
        <div className="sm:col-span-3">
          <ThinkingSelect id="ai-thinking" key={`${saved.data?.endpoint}|${saved.data?.model}`} model={saved.data?.model ?? ''} value={form.thinking} onChange={(thinking) => setForm({ ...form, thinking })} />
        </div>
        </>}
        {!advanced && <>
        <label className="sm:col-span-3">{cloud ? `Your ${provider?.name} key` : 'Key, if the server asks for one'} {keyed && <span className="text-muted">(one is saved; leave blank to keep it)</span>}
          <input type="password" autoComplete="off" className="mt-1" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={form.server === 'unsloth' ? 'sk-unsloth-…' : cloud ? 'Paste the key' : form.server === 'lmstudio' ? 'Not needed for LM Studio' : ''} />
        </label>
        <KeyStorage encrypted={form.keysEncrypted} />
        {form.server === 'unsloth' && (
          <p className="flex flex-wrap items-center gap-3 text-sm text-muted sm:col-span-3">Unsloth gives you a key that starts with sk-unsloth-.
            <Button type="button" size="sm" variant="secondary" disabled={!!busy} onClick={() => void test()}>Test this key</Button></p>
        )}
        </>}
        <div className="flex flex-wrap gap-2 sm:col-span-3">
          <Button type="submit" disabled={!!busy}>Save</Button>
          {!advanced && !cloud && <Button type="button" variant="ghost" disabled={!!busy}
            onClick={() => run('find', async () => setFound(await post<Found[]>('/api/ai/find')))}>
            {busy === 'find' && <Loader2 size={16} className="animate-spin" />} Find servers on this computer
          </Button>}
          {!advanced && keyed && <Button type="button" variant="ghost" disabled={!!busy}
            onClick={() => run('forget', async () => {
              saved.setData(await request<Settings>('/api/ai/settings', 'PUT', { ...form, apiKey: '', confirmed }))
              setApiKey('')
              setNotice('The saved key was removed.')
            })}>Forget saved key</Button>}
        </div>
      </form>
      <div className="mt-3 space-y-2">
        {!advanced && !cloud && saved.data && saved.data.server !== 'cloud' && <ModelAbilities key={`${saved.data.endpoint}|${saved.data.model}`} model={saved.data.model} />}
        <Alert>{failure}</Alert>
        {notice && <p role="status" className="flex items-center gap-2 text-sm text-good"><CheckCircle2 size={16} /> {notice}</p>}
      </div>
      {found && (
        <ul className="mt-3 space-y-1" aria-label="Servers found on this computer">
          {found.length === 0 && <li className="text-sm text-muted">No server answered on the usual ports (1234, 8888, 8000, 8080 and 11434).</li>}
          {found.map((server) => (
            <li key={server.endpoint} className="flex flex-wrap items-center gap-2 text-sm">
              <span>On {server.name}’s usual port: {server.endpoint}, {server.needsKey ? 'asks for a key' : `${server.models} chat model${server.models === 1 ? '' : 's'}`}</span>
              <Button size="sm" variant="secondary" onClick={() => { setForm({ ...form, endpoint: server.endpoint, model: '' }); setModels([]); setFound(undefined); setFailure(''); setNotice('Address filled in. Test it, then save.') }}>Use this address</Button>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  return (
    <Section id="model" title={title}>
      <p className="max-w-[68ch]">
        {advanced
          ? 'Limits sent with each request to the model. The defaults suit most local models.'
          : 'Optional. Start LM Studio’s local server, Unsloth or Basalt and it is found by itself. An online service is off unless you choose it.'}
      </p>
      {!advanced && saved.data && !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(saved.data.endpoint) && URL.canParse(saved.data.endpoint)
        && <SharingSwitch server={new URL(saved.data.endpoint).origin} className="mt-3" />}
      {!advanced && <PrivacyLink about="ai" className="mt-2">An AI on this computer keeps what you send here. An online service receives it.</PrivacyLink>}
      {advanced || saved.data?.server === 'cloud' ? byHand
        : <QuickConnect current={saved.data ?? form} onConnected={(next) => saved.setData(next as Settings)}>{byHand}</QuickConnect>}
      {advanced && <TokensUsed />}
    </Section>
  )
}
