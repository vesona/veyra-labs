/** "The scan report": the security room before anybody has got in. The rules are in scan.ts; this shows them. */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { createCaseScene } from '../cases/scene'
import type { Evidence, Place } from '../cases/types'
import { Button, NoRoom } from '../components/ui'
import { useFill } from '../lib/useFill'
import { usePrefs } from '../lib/prefs'
import { Aimed, useAim } from '../places/aim'
import Arrival from '../places/Arrival'
import Computer from '../places/Computer'
import { Ending, ShiftReport } from '../places/Ending'
import { keyName } from '../places/feel'
import { Help } from '../places/Help'
import { forgetHints } from '../places/hintsAsked'
import { reached } from '../places/progress'
import { useKept } from '../places/reports'
import { Told } from '../places/Told'
import { Hud, PromptLine, Sheet, useRoomKeys, type Task } from '../places/ui'
import { Desktop } from '../screens/Desktop'
import { useScreen } from '../places/screen'
import { makeRoom } from './room'
import { shell } from './linuxHost'
import { begin, filesShell, findings, hints, judge, lessons, scanAgain, touched, type Scan } from './scan'
import { drawScan } from './scanWall'
import { CopierPanel, Findings } from './ScanTools'
import { consoles, run } from './sim'
import { scanSpots, type Spot } from './story'
import { SiteLog } from './Tools'

const KEY = 'veyralabs.secops.scan', TITLE = 'The scan report'
const brief = 'A scanner went through the firm’s machines this morning and found eight things. Nobody has got in yet. Decide what is real, fix what can be fixed, and keep everybody working. The auditors read the result tomorrow.'
type Saved = { scan: Scan; logs: Record<string, string[]>; found: string[] }
const fresh = (): Saved => ({ scan: begin(), logs: {}, found: [] })
const load = (): Saved => { try { return (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Saved | null) ?? fresh() } catch { return fresh() } }

export default function ScanJob() {
  const host = useRef<HTMLDivElement>(null), main = useFill(), navigate = useNavigate()
  const [{ scan, logs, found }, setSaved] = useState(load)
  const now = useRef(scan)
  const [room] = useState(() => makeRoom(false, (g, w, h) => drawScan(g, w, h, now.current)))
  const scene = useRef<ReturnType<typeof createCaseScene>>(undefined)
  const aim = useAim<Spot>()
  const [locked, setLocked] = useState(false)
  const [open, setOpen] = useState<Spot | 'brief' | 'notebook' | 'night' | undefined>('brief')
  const [failed, setFailed] = useState(false)
  const [full, setFull] = useState(false)
  const { prefs } = usePrefs()
  useScreen(!!open)

  const change = (next: (s: Scan) => Scan) => setSaved((had) => ({ ...had, scan: next(had.scan) }))
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify({ scan, logs, found } satisfies Saved)) }, [scan, logs, found])
  useEffect(() => {
    try {
      scene.current = createCaseScene(host.current!, room.place as unknown as Place, scanSpots as unknown as Evidence[], {
        aim: (item) => aim.set(item as unknown as Spot | undefined), use: (item) => setOpen(item as unknown as Spot), locked: setLocked,
      })
    } catch { setFailed(true) }
    return () => { scene.current?.dispose(); scene.current = undefined }
  }, [room])

  const night = open === 'night'
  const results = judge(scan), held = results.filter((r) => r.ok).length, done = held === results.length
  const left = findings.filter((f) => f.severity !== 'Low' && scan.report[f.id] && !scan.marks[f.id]).length
  // The wall, the firewall's screen and the monitor beside it all show the machines as they are.
  useEffect(() => {
    now.current = scan
    room.setSite(scan.site)
    room.repaint()
    room.setLive({ night, rows: night ? judge(scan).map((r) => [`${r.ok ? '+' : '-'} ${r.name}`, r.ok]) : [
      [`open findings: ${left}`, !left],
      [`client portal: ${scan.web.programs.nginx.running ? 'answers' : 'DOWN'}`, scan.web.programs.nginx.running],
      [`scans to folder: ${scan.copier.sent ? scan.copier.smb === 1 && !scan.files.smb1 ? 'FAILED' : 'arrived' : 'not tried'}`, !(scan.copier.sent && scan.copier.smb === 1 && !scan.files.smb1)],
    ] })
  }, [scan, room, night, left])

  const spot = open && typeof open !== 'string' ? open : undefined, tool = spot?.tool
  useEffect(() => {
    scene.current?.pause(!!open)
    if (spot && !tool) setSaved((had) => had.found.includes(spot.id) ? had : { ...had, found: [...had.found, spot.id] })
  }, [open, spot, tool])
  useRoomKeys(!!open, !!spot && !tool, () => setOpen(undefined), () => setOpen('notebook'))
  const started = touched(scan) || found.length > 0
  useEffect(() => { if (started) reached('secops-scan', night && done ? 'done' : 'started') }, [started, night, done])

  /** One line at a console: what it prints is kept, and what it changes is kept with it. */
  const type = (at: string, prompt: string, line: string, does: (s: Scan) => { out: string[]; next: Scan }) => setSaved((had) => {
    const { out, next } = does(had.scan)
    return { ...had, scan: next, logs: { ...had.logs, [at]: [...(had.logs[at] ?? []), `${prompt} ${line}`, ...out].slice(-300) } }
  })
  const terminal = (at: string, prompt: string, does: (s: Scan, line: string) => { out: string[]; next: Scan }, book?: string) =>
    <Computer key={at} prompt={prompt} book={book} lines={logs[at] ?? ['Type help for the commands. Simulated.']} send={(line) => type(at, prompt, line, (s) => does(s, line))} />
  const linux = (at: 'web' | 'db') => terminal(at, `[root@${scan[at].name} ~]#`, (s, line) => { const said = shell(s[at], line); return { out: said.out, next: { ...s, [at]: said.host } } }, 'linux-host')

  const task: Task = {
    goal: 'Work through the eight findings, so that strangers find nothing and everybody can still work.',
    next: !started ? 'Read the scan report at the right analyst desk.' : left ? `${left} finding${left > 1 ? 's are' : ' is'} still open. Scan again to see what your changes did.` : 'No finding is open. Check that everybody can still work, then let the night pass.',
    careful: 'Before you close something, find out who uses it. The database server restarts at 04:00.',
  }
  const shift = night ? {
    title: done ? 'A quiet night' : 'Not everything held', job: TITLE, results,
    summary: ['Graded on how you left the machines and on what you wrote down.'],
    timeline: [], stopped: results.filter((r) => !r.ok).map((r) => lessons[r.name]),
    ways: ['The administrator page can be shut at the edge firewall, or on web01 itself with a rule for the office.', 'The database can be limited with a rich rule, or with a zone that has only the web server as its source.', 'nginx gets the new library from a restart of the service or of the whole server.'],
    commands: Object.values(logs).flat().filter((l) => /^(\[root@\w+ ~\]#|PS STO-FS01>|firewall>) \S/.test(l)), techniques: [],
  } : undefined
  const keptId = useKept(shift)
  const after = <>
    <Button size="sm" variant="secondary" onClick={() => { setFull(false); setOpen(undefined) }}>{done ? 'Keep looking around' : 'Change something'}</Button>
    <Button size="sm" variant="secondary" onClick={() => { forgetHints(); setFull(false); setSaved(fresh()); setOpen('brief') }}>Start over</Button>
    <Button size="sm" variant="secondary" onClick={() => navigate('/places')}>All places</Button>
  </>
  const log = <SiteLog events={scan.site.events} />
  const desktop = { covered: (yes: boolean) => scene.current?.cover(yes), clock: '15:00', note: 'Simulated', close: () => setOpen(undefined) }
  return (
    <main ref={main} id="main" data-lenis-prevent className="relative overflow-hidden bg-[#0d121b]">
      <div ref={host} data-room className="room-host absolute inset-0" />
      <Arrival id="security" />
      {failed && <NoRoom />}
      <Hud task={open === 'brief' || night ? undefined : task} title={TITLE} locked={locked} open={!!open}
        prompt={<Aimed at={aim}>{(aim) => <PromptLine>{aim && `${aim.tool ? 'Use' : 'Read'}: ${aim.name}`}</PromptLine>}</Aimed>}
        notebook={() => setOpen('notebook')} book={{ shown: open === 'notebook', close: () => setOpen(undefined), page: (
          <section aria-label="Notebook" className="flex max-w-xl flex-col gap-3">
            <h2 className="font-serif text-2xl font-semibold">Notebook</h2>
            <Help hints={hints} text={brief} />
            {found.length === 0 && <p className="text-muted">Nothing yet. What can be read is outlined when you look at it.</p>}
            <ul className="list-disc pl-5">{scanSpots.filter((x) => found.includes(x.id)).map((x) => <li key={x.id}>{x.clue}</li>)}</ul>
          </section>
        ) }} sound={(next) => scene.current?.sound(next)}
        sub={<>{left} finding{left === 1 ? '' : 's'} open</>}
        actions={<Button size="sm" onClick={() => { setFull(false); setOpen('night') }}>Let the night pass</Button>} />
      {open === 'brief' && (
        <Sheet label="The job" close={() => setOpen(undefined)} title={TITLE}>
          <p>{brief}</p>
          <p className="text-sm">The report is on the right analyst desk and the Linux servers are on the left one. The firewall and the file server are in the rack room. The copier stands under the cork board.</p>
          <p className="text-sm text-muted">When you are done, let the night pass. Everything here is simulated.</p>
          <Button onClick={() => setOpen(undefined)}>Go in</Button>
        </Sheet>
      )}
      {spot && !tool && (
        <Sheet label={spot.title} close={() => setOpen(undefined)} title={spot.title}>
          {spot.lines.length > 0 && <div className="border border-line bg-[#f4f1e8] px-4 py-3 font-mono text-base leading-relaxed whitespace-pre-wrap text-[#1c211f]">{spot.lines.join('\n')}</div>}
          {spot.text.map((line) => <p key={line}>{line}</p>)}
          <Button onClick={() => setOpen(undefined)}>{spot.id === 'elena' ? 'Thank you' : 'Put it back'} <kbd>{keyName('e')}</kbd></Button>
        </Sheet>
      )}
      {tool === 'console' && (
        <Desktop {...desktop} name="Analyst console" programs={[
          { id: 'log', title: 'Live log', closed: true, size: [900, 560], body: log },
          { id: 'scan', title: 'Scan report', wide: true, size: [980, 640], body: <Findings scan={scan} change={change} again={() => change(scanAgain)} /> },
        ]} />
      )}
      {tool === 'rule' && (
        <Desktop {...desktop} name="Linux servers" programs={[
          { id: 'db', title: 'db01, the portal’s database', dark: true, size: [760, 520], body: linux('db') },
          { id: 'web', title: 'web01, the client portal', dark: true, size: [760, 520], body: linux('web') },
        ]} />
      )}
      {tool === 'rds' && <Desktop {...desktop} name="File server" programs={[{ id: 'files', title: 'STO-FS01, shared folders', dark: true, wide: true, size: [820, 560], body: terminal('files', 'PS STO-FS01>', filesShell, 'file-server') }]} />}
      {tool === 'fw' && (
        <Desktop {...desktop} name="Firewall" programs={[{ id: 'log', title: 'Live log', closed: true, body: log }, { id: 'fw', title: consoles.fw.title, dark: true, wide: true, size: [780, 560],
          body: terminal('fw', consoles.fw.prompt, (s, line) => { const said = run('fw', line, s.site); return { out: said.out, next: { ...s, site: said.site } } }) }]} />
      )}
      {tool === 'hand' && <Sheet label="Copier" title="The copier’s settings" close={() => setOpen(undefined)}><CopierPanel scan={scan} change={change} /></Sheet>}
      {night && shift && !full && (
        <Ending wait={prefs.reduceMotion ? 1500 : 4000} bad={!done} stamp="The night has passed" title={shift.title}
          sentence={results.find((r) => !r.ok)?.detail ?? 'Strangers found nothing, and everybody could work in the morning.'}
          points={[...results].sort((x, y) => Number(x.ok) - Number(y.ok)).slice(0, 3)}
          actions={<><Button size="sm" onClick={() => setFull(true)}>Read the report</Button>{after}</>} />
      )}
      {night && shift && full && <ShiftReport {...shift} ai={<Told id={keptId} />} close={() => setFull(false)} actions={after} />}
    </main>
  )
}
