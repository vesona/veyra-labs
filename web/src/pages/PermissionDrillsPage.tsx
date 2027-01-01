import DrillRunner from '../components/DrillRunner'
import { Page } from '../components/ui'

export default function PermissionDrillsPage() {
  return (
    <Page wide title="Permissions" subtitle="Read and set Linux file permissions. New numbers every time.">
      <DrillRunner skill="linux-permissions" />
    </Page>
  )
}
