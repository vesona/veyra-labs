import { useState } from 'react'
import AiSettingsCard from '../components/AiSettingsCard'
import { WELCOME_KEY } from '../components/GettingStarted'
import { Choice, SettingsFrame } from '../components/settings'
import { Button, Done, Section } from '../components/ui'
import VmFoldersSection from '../components/VmFoldersSection'
import VmIdleSection from '../components/VmIdleSection'
import VmLimitsSection from '../components/VmLimitsSection'
import { defaults, usePrefs } from '../lib/prefs'

declare const __VERSION__: string

export default function AdvancedSettingsPage() {
  const { prefs, set } = usePrefs()
  const [notice, setNotice] = useState('')

  return (
    <SettingsFrame subtitle="Things you will rarely need to change.">
      <AiSettingsCard advanced />

      <VmFoldersSection />

      <VmLimitsSection />

      <VmIdleSection />

      <Section title="Terminal history">
        <Choice legend="Lines kept for scrolling back" value={prefs.terminalScrollback} onChange={(terminalScrollback) => set({ terminalScrollback })}
          options={[1000, 5000, 20000, 50000].map((value) => ({ value, label: value.toLocaleString() }))} />
        <p className="mt-2 text-sm text-muted">Applies the next time a terminal opens. More lines use more memory.</p>
      </Section>

      <Section title="Reset">
        <div className="space-y-4">
          <div>
            <Button variant="secondary" onClick={() => { set(defaults); setNotice('Appearance and terminal settings are back to their defaults.') }}>Restore default appearance</Button>
            <p className="mt-1 text-sm text-muted">Theme, reading, exercise screen, terminal and motion. AI and lab settings are not touched.</p>
          </div>
          <div>
            <Button variant="secondary" onClick={() => { localStorage.removeItem(WELCOME_KEY); setNotice('The getting started list is on Today again, until its steps are done.') }}>Show getting started again</Button>
          </div>
          <Done>{notice}</Done>
        </div>
      </Section>

      <Section id="about" title="About">
        <p className="text-muted">
          Veyra Labs {__VERSION__} is part of the{' '}
          <a className="link" href="https://github.com/vesona" target="_blank" rel="noreferrer">V Suite by Vesona</a>.
        </p>
        <p className="mt-2 text-muted">The music was made with Stable Audio.</p>
      </Section>
    </SettingsFrame>
  )
}
