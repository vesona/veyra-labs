import { Check, X } from 'lucide-react'
import { Link } from 'react-router'
import { useApi, when } from '../lib/api'
import { KeepOptions, Section } from './ui'

type Answered = { questionId: string; prompt: string; chosen: string; answer: string; correct: boolean; at: string; source: string; hinted: boolean }

/** Answers to questions, under the attempts on the History page. */
export default function AnsweredQuestions({ after }: { after: number }) {
  const { data } = useApi<Answered[]>('/api/questions/answers')
  const shown = data?.filter((a) => new Date(a.at).getTime() >= after) ?? []
  if (!shown.length) return null
  const right = shown.filter((a) => a.correct).length
  return (
    <Section id="answered" title="Questions" fold={{ id: 'history.questions', summary: `${right} of ${shown.length} answered right` }}>
      <ul>
        {shown.slice(0, 50).map((a) => (
          <li key={`${a.questionId} ${a.at}`} className="py-3 first:pt-0">
            <p className="font-serif"><KeepOptions text={a.prompt} /></p>
            <p className={a.correct ? 'flex items-center gap-1.5 text-sm text-good' : 'flex items-center gap-1.5 text-sm text-warn'}>
              {a.correct ? <Check size={14} strokeWidth={3} aria-hidden /> : <X size={14} strokeWidth={3} aria-hidden />}
              <span>{a.correct ? 'Right' : 'Wrong'}: <KeepOptions text={a.chosen} /></span>
            </p>
            {!a.correct && <p className="text-sm text-muted">Answer: <KeepOptions text={a.answer} /></p>}
            <p className="text-sm text-muted">{when(a.at)}{a.hinted && ' · with a hint'}{a.source === 'model' && ' · situation written by your model'}</p>
          </li>
        ))}
      </ul>
      {shown.length > 50 && <p className="mt-2 text-sm text-muted">The latest 50 are shown. <Link to="/problems?view=questions" className="link">Answer more</Link>.</p>}
    </Section>
  )
}
