import { Link } from 'react-router'
import { useApi } from '../lib/api'
import type { LessonList } from '../lib/lessons'

/** After a problem is checked: the lessons that teach what it was about. */
export default function RelatedLessons({ exerciseId, also = [] }: { exerciseId: string; also?: string[] }) {
  const { data } = useApi<LessonList>('/api/lessons')
  const lessons = data?.lessons.filter((l) => l.practice.includes(exerciseId) || also.includes(l.id)) ?? []
  if (lessons.length === 0) return null
  return (
    <p className="mt-2 text-sm">
      <span className="font-semibold">Read about it:</span>{' '}
      {lessons.map((l, i) => <span key={l.id}>{i > 0 && ', '}<Link to={`/learn/${l.id}`} className="link">{l.title}</Link></span>)}
    </p>
  )
}
