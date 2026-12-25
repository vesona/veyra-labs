/** What a project asks for, in a window, to read without leaving the desktop. Progress is checked on its page. */
import ProjectBrief from '../../../components/ProjectBrief'
import type { Attempt } from '../../../lib/api'

export default function Brief({ attempt }: { attempt: Attempt }) {
  return (
    <div className="lx-brief" data-lenis-prevent>
      <p>{attempt.ticket}</p>
      <ProjectBrief attempt={attempt} checkable={false} readOnly />
    </div>
  )
}
