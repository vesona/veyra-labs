import DrillRunner from '../components/DrillRunner'
import SectionTabs from '../components/SectionTabs'
import { Page } from '../components/ui'

export default function DrillsPage() {
  return (
    <Page wide title="Network" subtitle="Read network output and work with IPv4. New numbers every time.">
      <SectionTabs set="Network" />
      <DrillRunner skill="networking" />
    </Page>
  )
}
