/**
 * A web browser on the server: it fetches a page the way curl does, so it sees what the server itself sees. Links and
 * forms work the same way, each as one more curl.
 */
import { useState } from 'react'
import { Icon } from '../../../screens/os/kit'
import { run, type Machine, type Ran } from './machine'
import { OnMachine } from './parts'
import { useOutput } from './program'
import { followed, pageOf, sending, unreached, urlOf } from './page'

export default function Web({ attempt }: { attempt: string }) {
  const [trail, setTrail] = useState<{ pages: string[]; at: number }>({ pages: ['http://localhost/'], at: 0 })
  const [typed, setTyped] = useState<string>()
  const [again, setAgain] = useState(0)
  const [source, setSource] = useState(false)
  const url = trail.pages[trail.at]
  const show = (to: string) => { setTyped(undefined); if (to !== url) setTrail({ pages: [...trail.pages.slice(0, trail.at + 1), to], at: trail.at + 1 }) }
  // Also the same address once more, which loads it again.
  const open = (to: string) => { show(to); setAgain(again + 1) }
  return (
    <OnMachine attempt={attempt}>
      {(machine) => (
        <>
          <div className="os-toolbar">
            <button type="button" className="os-tool" aria-label="Back" title="Back" disabled={!trail.at} onClick={() => setTrail({ ...trail, at: trail.at - 1 })}><Icon name="back" /></button>
            <button type="button" className="os-tool" aria-label="Forward" title="Forward" disabled={trail.at === trail.pages.length - 1} onClick={() => setTrail({ ...trail, at: trail.at + 1 })}><Icon name="forward" /></button>
            <button type="button" className="os-btn" onClick={() => setAgain(again + 1)}>Reload</button>
            <input className="os-path" aria-label="Address" data-own-keys spellCheck={false} autoComplete="off" value={typed ?? url}
              onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && typed !== undefined) { const to = urlOf(typed); if (to) open(to) }
                if (e.key === 'Escape') { e.stopPropagation(); setTyped(undefined); e.currentTarget.blur() }
              }} />
            <button type="button" className="os-btn" aria-pressed={source} onClick={() => setSource(!source)}>Headers</button>
          </div>
          <Page attempt={attempt} machine={machine} url={url} again={again} source={source} open={open} />
        </>
      )}
    </OnMachine>
  )
}

// The simulated server has no internet, so its page must not fetch a picture or a style from the real one.
const nothingFromOutside = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; form-action 'none'; base-uri 'none'; style-src 'unsafe-inline'; img-src data:">`
const inDrawing = 'http://www.w3.org/1999/xlink'

function Page({ attempt, machine, url, again, source, open }: { attempt: string; machine: Machine; url: string; again: number; source: boolean; open: (url: string) => void }) {
  const got = useOutput(attempt, `curl -sS -i --max-time 5 '${url}'`, machine, again)
  // What a form was answered with, when that was not "now look at this page". It goes when another page is opened.
  const [reply, setReply] = useState<{ url: string; again: number; ran: Ran }>()
  const ran = reply?.url === url && reply.again === again ? reply.ran : got
  if (!ran) return <p className="lx-scroll" role="status">Loading…</p>
  if (ran.code) {
    const { why, code } = unreached(url, ran.code, ran.error)
    return <div className="lx-scroll"><h3>This site can’t be reached</h3><p>{why}</p><p><code>{code}</code></p></div>
  }
  const { status, headers, body, html } = pageOf(ran.output)

  const send = async (form: HTMLFormElement) => {
    if (!form.reportValidity()) return
    const { address, command } = sending(url, form.getAttribute('action'), form.getAttribute('method')?.toLowerCase() ?? 'get', [...new FormData(form)].map(([name, value]) => [name, String(value)]))
    if (!address) return
    if (!command) return open(address)
    const answer = await run(attempt, command)
    const next = followed(address, pageOf(answer.output).headers)
    if (next) open(next)
    else setReply({ url, again, ran: answer })
  }
  // The page itself runs nothing, so its links and forms are followed from out here.
  const listen = (page: Document | null) => {
    // Every kind of link is stopped here, or the frame itself would go there, out of the simulation.
    const hrefOf = (on: EventTarget | null) => {
      const link = (on as Element).closest('a, area')
      return link?.getAttribute('href') ?? link?.getAttributeNS(inDrawing, 'href')
    }
    page?.addEventListener('auxclick', (e) => { if (hrefOf(e.target)) e.preventDefault() })
    page?.addEventListener('click', (e) => {
      const href = hrefOf(e.target), button = (e.target as Element).closest<HTMLButtonElement | HTMLInputElement>('button, input[type=submit]')
      if (href?.startsWith('#')) return
      if (href) {
        e.preventDefault()
        const to = followed(url, `location: ${href}`)
        if (to) open(to)
      } else if (button?.type === 'submit' && button.form) { e.preventDefault(); void send(button.form) }
    })
    page?.addEventListener('keydown', (e) => {
      const box = e.target as HTMLInputElement
      if (e.key !== 'Enter' || box.tagName !== 'INPUT' || box.type === 'submit' || !box.form) return
      e.preventDefault()
      void send(box.form)
    })
  }
  return (
    <>
      {source ? <pre className="lx-text lx-fill" tabIndex={0}>{`${headers}\n\n${body}`}</pre>
        // No scripts and no way out: the page is only drawn, and "allow-same-origin" lets this window hear its clicks.
        : html ? <iframe key={again} className="lx-page" title="Page" sandbox="allow-same-origin" srcDoc={nothingFromOutside + body} onLoad={(e) => listen(e.currentTarget.contentDocument)} />
          : <pre className="lx-text lx-fill" tabIndex={0} aria-label="Page">{body}</pre>}
      <p className="os-status" role="status">{status}</p>
    </>
  )
}
