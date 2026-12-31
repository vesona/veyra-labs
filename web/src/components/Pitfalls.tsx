import { Link } from 'react-router'
import type { LessonView, Pitfall } from '../lib/lessons'
import { formatted } from './Debrief'
import './pitfalls.css'

/** Mistakes that are easy to make: what goes wrong, how it shows and how to avoid it. */
export default function Pitfalls({ pitfalls, practice }: { pitfalls: Pitfall[]; /** Where the tasks they name are looked up. */ practice: LessonView['practice'] }) {
  return (
    <ul className="pitfalls">
      {pitfalls.map((pitfall) => {
        const task = practice.find((p) => p.id === pitfall.task)
        return (
          <li key={pitfall.wrong}>
            <h3>{formatted(pitfall.wrong)}</h3>
            <dl className="reading-face">
              <dt>You notice</dt><dd>{formatted(pitfall.notice)}</dd>
              <dt>Avoid it</dt><dd>{formatted(pitfall.avoid)}</dd>
            </dl>
            {task && <p className="text-sm">Try it in a task: <Link to={`/problems?start=${task.id}`} className="link">{task.title}</Link></p>}
          </li>
        )
      })}
    </ul>
  )
}
