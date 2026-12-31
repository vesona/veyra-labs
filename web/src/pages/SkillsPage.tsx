import { Link } from 'react-router'
import { Hint } from '../components/disclosure'
import { YourRecord } from '../components/TodayFrame'
import { MockExams, RhcsaTopics } from '../components/RhcsaTrack'
import SectionTabs from '../components/SectionTabs'
import { AiSummary, QuestionCounts } from '../components/SkillSummaries'
import { Loading, Mastery, Page, Section, band } from '../components/ui'
import { skillName, useApi, when, type Dashboard, type Skill } from '../lib/api'
import { practiceLink } from '../lib/practice'
import { usePrefs } from '../lib/prefs'

function SkillList({ skills }: { skills: Skill[] }) {
  return (
    <ul>
      {skills.map((s) => (
        <li key={s.skill} className="py-3.5 first:pt-0">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="font-serif text-lg font-semibold">{skillName(s.skill)}</h3>
            <span className="text-muted"><b className="text-ink tabular-nums">{s.proficiency}</b> of a possible {s.ceiling}</span>
          </div>
          <Mastery value={s.proficiency} label={skillName(s.skill)} />
          <p className="mt-2 text-sm text-muted">
            {[
              s.lessons > 0 && `${s.read} of ${s.lessons} lessons completed`,
              s.bank > 0 && `${s.known} of ${s.bank} questions known`,
              s.hints > 0 && `${s.hints} ${s.hints === 1 ? 'hint' : 'hints'} used`,
              s.lastPracticed && `last ${when(s.lastPracticed)}`,
            ].filter(Boolean).join(' · ')}
          </p>
          {s.work > 0 && (
              <p className="flex flex-wrap gap-x-4 text-sm text-muted"><span>{s.solved} of {s.work} problems, projects and investigations solved</span><Link to={practiceLink(s.skill)} className="link">Practice this</Link></p>
          )}
        </li>
      ))}
    </ul>
  )
}

export default function SkillsPage() {
  const { data, error } = useApi<Dashboard>('/api/dashboard')
  const { prefs } = usePrefs()
  if (!data) return <Loading error={error} />
  return (
    <Page wide title="Skills" subtitle="Each score is how much of that area you have done, from 0 to 100.">
      <SectionTabs set="Progress" />
      {/* The scores and what is behind them on the left, each skill with its next step on the right. */}
      <div className="grid items-start gap-x-8 lg:grid-cols-2">
      <div>
      <Section title="Your scores" aside={<>Four stages<Hint about="the four stages">Early is 0 to 24, Developing 25 to 49, Capable 50 to 74, and Strong 75 and up.</Hint></>}>
        {data.skills.length === 0 && <p className="mb-6 text-muted">Nothing yet. <Link to="/learn" className="link">Pass a lesson check</Link> or <Link to="/problems" className="link">solve a problem</Link> to start your profile.</p>}
        <div className="mb-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="font-serif text-lg font-semibold">Overall</h3>
            <span className="text-muted">Level <b className="text-ink tabular-nums">{data.level}</b> · <span className="tabular-nums">{data.xp}</span> XP</span>
          </div>
          <p className="mt-1 text-sm text-muted">You earn XP for the work you hand in, in every area. New content never lowers it.</p>
        </div>
        <ul>
          {data.areas.map((a) => (
            <li key={a.id} className="mb-4">
              <div className="mb-2 flex items-baseline justify-between gap-x-4">
                <h3 className="font-serif text-lg font-semibold">{a.name}</h3>
                <span className="text-muted"><span className="sr-only">{band(a.score)}, </span><b className="text-ink tabular-nums">{a.score}</b> / 100</span>
              </div>
              <Mastery value={a.score} label={a.name} names />
            </li>
          ))}
        </ul>
      </Section>
      <div className="mb-8 space-y-8">
        <YourRecord data={data} numbers={[['Problems solved', data.resolved], ['Days practiced', data.daysPracticed], ['Minutes practiced', data.minutesPracticed]]} />
      </div>
      <AiSummary />
      </div>
      <div>
      {data.skills.length > 0 && (
        <Section title={`${data.areas.find((a) => a.id === prefs.system)?.name ?? 'Your'} skills`} aside={<>{data.skills.length} practiced so far</>}>
          <SkillList skills={data.skills} />
        </Section>
      )}
      {data.rhcsaSkills.length > 0 && (
        <Section title="RHCSA skills">
          <SkillList skills={data.rhcsaSkills} />
        </Section>
      )}
      {prefs.system === 'rocky' && <RhcsaTopics />}
      {prefs.system === 'rocky' && <MockExams />}
      <QuestionCounts />
      </div>
      </div>
      <Section id="scoring" title="How this is scored" fold={{ id: 'skills.scoring' }}>
        <p className="reading mb-3">
          For the system you chose there are {data.totals.lessons} lessons, {data.totals.problems} problems, {data.totals.projects} projects, {data.totals.investigations} investigations, the SOC alert queue
          and {data.totals.questions} questions, worth {data.totals.points} points. It fills slowly. The RHCSA exam practice is scored apart, so it does not change your Rocky Linux score.
        </p>
        <p className="reading">
          Every score is out of all the points in its area, so a skill can only reach its own share of them. A problem, project or investigation is worth
          five points per difficulty level, scaled by your best score. A lesson is two points for passing its check first time, or one on a
          later go. A question is one point, or half with a hint. Getting a
          question wrong takes its point back, and failing something you had solved halves its points until you solve it again.
          Items you delete stop counting. New problems and projects you publish raise the total, so a score can dip. AI-reworded
          questions count as their originals.
        </p>
      </Section>
    </Page>
  )
}
