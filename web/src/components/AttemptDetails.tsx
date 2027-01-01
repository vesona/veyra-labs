import { Link } from 'react-router'
import { Check, X } from 'lucide-react'
import { OtherWays, Part, RootCause, WhatYouDid } from './AfterJob'
import { Fold } from './disclosure'
import { skillName, when, type Attempt } from '../lib/api'

/** One sentence on why the attempt stands where it does, from what was recorded and nothing else. */
function why(a: Attempt) {
  const card = a.debrief?.card
  if (a.status === 'walked') return 'Walked through: the app played the solution, so this counts as practice and earns nothing.'
  if (card) {
    const missed = card.checks.filter((c) => !c.passed && !c.collateral).map((c) => c.label)
    if (a.investigation) return missed.length === 0 ? 'Every answer matched the record.' : `These did not match the record: ${missed.join('; ')}`
    return card.resolved ? 'Resolved: every required condition passed when the machine was checked.'
      : `Not resolved, because these did not pass: ${missed.join('; ')}.`
  }
  if (a.status === 'failed') return 'Veyra Labs could not set this up. It is not counted against you.'
  if (a.status === 'abandoned') return a.events.at(-1)?.result ?? 'This attempt ended without being checked. Why was not recorded.'
  if (a.status === 'paused') return 'Saved and waiting to be resumed. Nothing is scored until it is checked.'
  return 'Still open. Nothing is scored until it is checked.'
}

export default function AttemptDetails({ attempt: a }: { attempt: Attempt }) {
  const card = a.debrief?.card
  return (
    <details className="text-sm sm:col-span-2 sm:col-start-2">
      <summary className="link w-fit cursor-pointer">What happened</summary>
      <div className="mt-3 space-y-4">
        <p>{why(a)}</p>

        {card && (
          <>
            <Part small title={a.investigation ? 'Your answers' : 'Checked on the machine'}>
              <ul>
                {card.checks.map((c) => (
                  <li key={c.id} className="flex gap-2 py-0.5">
                    {c.passed ? <Check size={15} strokeWidth={3} aria-label="Passed" className="mt-0.5 shrink-0 text-good" /> : <X size={15} strokeWidth={3} aria-label="Failed" className="mt-0.5 shrink-0 text-bad" />}
                    <span>{c.label}{(c.collateral || c.metAtStart) && <span className="text-muted"> · checks you did not break anything else</span>}</span>
                  </li>
                ))}
              </ul>
            </Part>
            {a.status !== 'walked' && <Part small title={`Score ${card.score} and ${card.xp} XP`}>
              <dl>
                {card.breakdown.map((b) => (
                  <div key={b.label} className="flex justify-between gap-3"><dt>{b.label}</dt><dd className="tabular-nums">{b.label.startsWith('Hints used') && !b.points ? '' : `${b.points > 0 ? '+' : ''}${b.points}`}</dd></div>
                ))}
              </dl>
            </Part>}
            {a.skillChanges.length > 0 && (
              <Part small title="Effect on your skills">
                <ul>
                  {a.skillChanges.map((s) => (
                    <li key={s.skill} className="flex justify-between gap-3">
                      <span>{skillName(s.skill)}</span>
                      <span className="tabular-nums">{s.before === s.after ? `no change (${s.after})` : `${s.before} to ${s.after}`}</span>
                    </li>
                  ))}
                </ul>
              </Part>
            )}
            <Part small title={a.investigation ? 'What happened' : a.job ? 'What the job was' : 'What was wrong'}>{a.debrief!.asking
              ? <Link to={`/attempts/${a.id}`} className="link">Answer the last question to see this.</Link>
              : <RootCause text={a.debrief!.rootCause} />}</Part>
            <WhatYouDid attempt={a} small />
            <OtherWays attempt={a} small />
            {a.explanation && <Part small title="Your explanation"><p className="whitespace-pre-wrap">{a.explanation}</p></Part>}
          </>
        )}

        {a.hypothesis && <Part small title="Your hypothesis"><p className="whitespace-pre-wrap">{a.hypothesis}</p></Part>}
        {a.hints.length > 0 && (
          <Part small title="Hints you took">
            <ol className="space-y-1">{a.hints.map((h) => <li key={h.level}><b>{h.level}.</b> {h.text}</li>)}</ol>
          </Part>
        )}

        <Fold id="details.actions" title="Actions and results" titleClassName="label" note={`${a.events.length} recorded`} className="border-b border-line">
          {a.events[0]?.action !== 'Started' && a.events[0]?.action !== 'Setup failed' && (
            <p className="text-muted">{a.events.length ? 'Earlier actions on this attempt were not recorded.' : 'Actions were not recorded for this attempt.'}</p>
          )}
          <ol className="divide-y divide-line">
            {a.events.map((e, i) => (
              <li key={i} className="pairs py-1">
                <span className="paired">
                  <b className={e.failed ? 'text-bad' : undefined}>{e.action}</b>
                  <time dateTime={e.at} className="text-muted">{when(e.at)}</time>
                </span>
                <p>{e.result}</p>
              </li>
            ))}
          </ol>
          {!a.investigation && <p className="mt-1 text-muted">This list leaves out terminal commands.</p>}
        </Fold>
      </div>
    </details>
  )
}
