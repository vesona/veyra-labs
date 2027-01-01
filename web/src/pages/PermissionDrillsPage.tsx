import { Link } from 'react-router'
import DrillRunner from '../components/DrillRunner'
import { Page } from '../components/ui'

export default function PermissionDrillsPage() {
  return (
    <Page wide title="Permission drills" subtitle="Read and set Linux file permissions. New numbers every time."
      back={<p className="mb-2 text-sm"><Link to="/learn" className="link">All lessons</Link></p>}>
      <DrillRunner skill="linux-permissions" />
    </Page>
  )
}
