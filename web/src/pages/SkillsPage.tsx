import { Link } from 'react-router'
import { Hint } from '../components/disclosure'
import { RhcsaTopics } from '../components/RhcsaTrack'
import SectionTabs from '../components/SectionTabs'
import { AiSummary, QuestionCounts } from '../components/SkillSummaries'
import { Loading, Mastery, Page, Section, Title, band } from '../components/ui'
import { skillName, useApi, when, type Dashboard, type Skill } from '../lib/api'
import { practiceLink } from '../lib/practice'
import { usePrefs } from '../lib/prefs'

/** What was solved in each skill, counted. The bar shows how much of its work that is, and how much of it took hints. */
function SkillList({ skills }: { skills: Skill[] }) {
  return (
    <ul className="space-y-6">
      {skills.map((s) => (
        <li key={s.skill}>
          <div className="flex items-baseline justify-between gap-x-4">
            <Title as="h3" size="sm">{skillName(s.skill)}</Title>
            {s.work > 0 && <Link to={practiceLink(s.skill)} aria-label={`Practice this: ${skillName(s.skill)}`} className="link shrink-0 text-sm">Practice this</Link>}
          </div>
          {s.work > 0 && <>
            <div aria-hidden className="mt-2 flex h-2 bg-line">
              <span className="bg-accent" style={{ width: `${100 * (s.solved - s.withHints) / s.work}%` }} />
              <span className="with-hints" style={{ width: `${100 * s.withHints / s.work}%` }} />
            </div>
            <p className="mt-2 flex flex-wrap gap-x-5">
              <span><b className="tabular-nums">{s.solved}</b> of {s.work} solved</span>
              {s.alone > 0 && <span><b className="tabular-nums">{s.alone}</b> on your own</span>}
              {s.solved > s.alone + s.withHints && <span><b className="tabular-nums">{s.solved - s.alone - s.withHints}</b> in the places</span>}
              {s.withHints > 0 && <span><b className="tabular-nums">{s.withHints}</b> with hints</span>}
            </p>
          </>}
          <p className="mt-0.5 text-sm text-muted">
            {[
              s.lessons > 0 && `${s.read} of ${s.lessons} lessons completed`,
              s.examTasks > 0 && `${s.examTasksPassed} of ${s.examTasks} mock exam tasks passed`,
              s.bank > 0 && `${s.known} of ${s.bank} questions known`,
              s.lastPracticed && `last practiced ${when(s.lastPracticed)}`,
            ].filter(Boolean).join(' · ')}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** What the two parts of each bar mean. */
const Key = () => (
  <span className="flex flex-wrap items-center gap-x-4">
    <span className="flex items-center gap-2"><span aria-hidden className="h-2 w-5 bg-accent" />Solved</span>
    <span className="flex items-center gap-2"><span aria-hidden className="with-hints h-2 w-5" />With hints<Hint about="solved with hints">Solve it again without a hint and it counts as on your own. Hints you ask for in the places are not kept, so jobs there are counted apart.</Hint></span>
  </span>
)

export default function SkillsPage() {
  const { data, error } = useApi<Dashboard>('/api/dashboard')
  const { prefs } = usePrefs()
  if (!data) return <Loading error={error} />
  return (
    <Page wide title="Progress" subtitle="How much of each area you have done, and what you solved in each skill.">
      <SectionTabs set="Progress" />
      {/* The scores and what is behind them on the left, each skill with its next step on the right. */}
      <div className="grid grid-cols-1 items-start gap-x-8 lg:grid-cols-2">
      <div>
      <Section title="Your scores" aside={<>Four stages<Hint about="the four stages">Early is 0 to 24, Developing 25 to 49, Capable 50 to 74, and Strong 75 and up.</Hint></>}>
        {data.skills.length === 0 && <p className="mb-6 text-muted">Nothing yet. <Link to="/learn" className="link">Pass a lesson check</Link> or <Link to="/problems" className="link">solve a problem</Link> to start your profile.</p>}
        <div className="mb-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <Title as="h3" size="sm">Overall</Title>
            <span className="text-muted">Level <b className="text-ink tabular-nums">{data.level}</b> · <span className="tabular-nums">{data.xp}</span> XP</span>
          </div>
          <p className="mt-1 text-sm text-muted">You earn XP for the work you hand in, in every area. New content never lowers it.</p>
        </div>
        <ul>
          {data.areas.map((a) => (
            <li key={a.id} className="mb-4">
              <div className="mb-2 flex items-baseline justify-between gap-x-4">
                <Title as="h3" size="sm">{a.name}</Title>
                <span className="text-muted"><span className="sr-only">{band(a.score)}, </span><b className="text-ink tabular-nums">{a.score}</b> / 100</span>
              </div>
              <Mastery value={a.score} label={a.name} names />
            </li>
          ))}
        </ul>
      </Section>
      <AiSummary />
      </div>
      <div>
      {data.skills.length > 0 && (
        <Section title={`${data.areas.find((a) => a.id === prefs.system)?.name ?? 'Your'} skills`} aside={<Key />}>
          <SkillList skills={data.skills} />
        </Section>
      )}
      {data.rhcsaSkills.length > 0 && (
        <Section title="RHCSA skills" aside={<Key />}>
          <SkillList skills={data.rhcsaSkills} />
        </Section>
      )}
      {prefs.system === 'rocky' && <RhcsaTopics />}
      <QuestionCounts />
      </div>
      </div>
      <Section id="scoring" title="How this is scored" fold={{ id: 'skills.scoring' }}>
        <p className="reading mb-3">
          For the system you chose there are {data.totals.lessons} lessons, {data.totals.problems} problems, {data.totals.projects} projects, {data.totals.investigations} investigations, the SOC alert queue
          and {data.totals.questions} questions, worth {data.totals.points} points. It fills slowly. The RHCSA exam practice is scored apart, so it does not change your Rocky Linux score.
        </p>
        <p className="reading">
          Every score is out of all the points in its area. After a problem you also see what it added to the score of each skill, which
          can only reach that skill's share of the points. A problem, project or investigation is worth
          five points per difficulty level, scaled by your best score. A mock exam's points are split over its tasks, and each task you pass counts for its own skills,
          even if you missed others. A lesson is two points for passing its check first time, or one on a
          later go. A question is one point, or half with a hint. A hint takes nothing off a
          score, but a solve with hints adds a little less to skills and XP. Getting a
          question wrong takes its point back, and failing something you had solved halves its points until you solve it again.
          Items you delete stop counting. New problems and projects you publish raise the total, so a score can dip. AI-reworded
          questions count as their originals.
        </p>
      </Section>
    </Page>
  )
}
