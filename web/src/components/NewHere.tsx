import { Note } from './ui'
import { Link } from 'react-router'
import { useApi } from '../lib/api'
import type { LessonList } from '../lib/lessons'

/** Beside a first problem: the way to the lesson on using a terminal, until it has been passed. Linux only. */
export default function NewHere() {
  const lesson = useApi<LessonList>('/api/lessons').data?.lessons.find((l) => l.id === 'first-commands')
  if (!lesson || lesson.completed) return null
  return (
    <Note as="li" tone="accent" className="mb-5 text-sm">
      New to typing commands? The large box is a terminal: you type a command and press Enter.{' '}
      <Link to={`/learn/${lesson.id}`} className="link">{lesson.title}</Link> shows the ones to know. Your problem stays open.
    </Note>
  )
}
