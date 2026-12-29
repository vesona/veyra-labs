/** A web browser on the server: it fetches a page the way curl does, so it sees what the server itself sees. */
import { useState } from 'react'
import { Icon } from '../../../screens/os/kit'
import type { Machine } from './machine'
import { OnMachine } from './parts'
import { useOutput } from './program'
import { pageOf, unreached, urlOf } from './page'

export default function Web({ attempt }: { attempt: string }) {
  const [trail, setTrail] = useState<{ pages: string[]; at: number }>({ pages: ['http://localhost/'], at: 0 })
  const [typed, setTyped] = useState<string>()
  const [again, setAgain] = useState(0)
  const [source, setSource] = useState(false)
  const url = trail.pages[trail.at]
  const show = (to: string) => { setTyped(undefined); if (to !== url) setTrail({ pages: [...trail.pages.slice(0, trail.at + 1), to], at: trail.at + 1 }) }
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
                if (e.key === 'Enter' && typed !== undefined) { const to = urlOf(typed); if (to) show(to) }
                if (e.key === 'Escape') { e.stopPropagation(); setTyped(undefined); e.currentTarget.blur() }
              }} />
            <button type="button" className="os-btn" aria-pressed={source} onClick={() => setSource(!source)}>Headers</button>
          </div>
          <Page attempt={attempt} machine={machine} url={url} again={again} source={source} />
        </>
      )}
    </OnMachine>
  )
}

// The simulated server has no internet, so its page must not fetch a picture or a style from the real one.
const nothingFromOutside = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">`

function Page({ attempt, machine, url, again, source }: { attempt: string; machine: Machine; url: string; again: number; source: boolean }) {
  const ran = useOutput(attempt, `curl -sS -i --max-time 5 '${url}'`, machine, again)
  if (!ran) return <p className="lx-scroll" role="status">Loading…</p>
  if (ran.code) {
    const { why, code } = unreached(url, ran.code, ran.error)
    return <div className="lx-scroll"><h3>This site can’t be reached</h3><p>{why}</p><p><code>{code}</code></p></div>
  }
  const { status, headers, body, html } = pageOf(ran.output)
  return (
    <>
      {source ? <pre className="lx-text lx-fill" tabIndex={0}>{`${headers}\n\n${body}`}</pre>
        // No scripts and no way out: the page is only drawn.
        : html ? <iframe className="lx-page" title="Page" sandbox="" srcDoc={nothingFromOutside + body} />
          : <pre className="lx-text lx-fill" tabIndex={0} aria-label="Page">{body}</pre>}
      <p className="os-status" role="status">{status}</p>
    </>
  )
}
