/** What a project asks for, in a window, to read and check without leaving the desktop. It is handed in on its page. */
import ProjectBrief from '../../../components/ProjectBrief'
import type { Attempt } from '../../../lib/api'

export default function Brief({ attempt }: { attempt: Attempt }) {
  return (
    <div className="desk-paper" data-lenis-prevent>
      <p>{attempt.ticket}</p>
      <ProjectBrief attempt={attempt} checkable={attempt.status === 'active'} readOnly />
    </div>
  )
}
