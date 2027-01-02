import type { ReactNode } from 'react'
import { SharingSwitch } from '../components/AiSharing'
import { useApi } from '../lib/api'
import { Link } from 'react-router'
import { SettingsFrame } from '../components/settings'
import { Section } from '../components/ui'
import online from '../lib/online.json'

// Every statement here is about what the code does. Change the page in the same commit as the behavior.

const source = (path: string) => `https://github.com/vesona/veyra-labs/blob/main/${path}`

/** The code behind the statements above it, so that anyone can check them. */
const Code = ({ files }: { files: string[] }) => (
  <p className="mt-3 text-sm text-muted">
    Check it in the source code:{' '}
    {files.map((path, n) => <span key={path}>{n > 0 && ', '}<a className="link" href={source(path)} target="_blank" rel="noreferrer">{path.split('/').pop()}</a></span>)}
  </p>
)

const List = ({ children }: { children: ReactNode }) => <ul className="max-w-[72ch] list-disc space-y-2 pl-5">{children}</ul>

function Addresses({ group, title }: { group: string; title: string }) {
  return (
    <>
      <h3 className="mt-5 mb-2 font-serif font-semibold">{title}</h3>
      <ul className="divide-y divide-line border-y border-line">
        {online.filter((a) => a.group === group).map((a) => (
          <li key={a.host} className="grid gap-x-4 py-2 sm:grid-cols-[19rem_minmax(0,1fr)]">
            <code className="text-sm break-all">{a.host}</code>
            <span>{a.when} <span className="text-muted">{a.what}</span></span>
          </li>
        ))}
      </ul>
    </>
  )
}

export default function PrivacyPage() {
  const current = useApi<{ server: string; local: boolean }>('/api/helper/context')
  return (
    <SettingsFrame subtitle="What Veyra Labs stores, what it sends, and what it does on your computer.">
      <Section id="short" title="In short">
        <List>
          <li>Veyra Labs runs on your own computer. There is no account, no advertising and no tracking, and the maker receives nothing about you.</li>
          <li>Your work is saved on this computer. It is <b>not encrypted</b>, apart from an AI key on Windows.</li>
          <li>It goes online only for things you switch on or start: update checks, downloads, and an online AI.</li>
          <li>Most practice is simulated. A real virtual machine (VM, a computer running inside yours) is optional, and should hold nothing you care about.</li>
          <li>Scripting tasks for PowerShell and Python run your script on your real computer, once you allow it.</li>
        </List>
      </Section>

      <Section id="storage" title="What is stored, and where">
        <List>
          <li><b>The data folder</b> holds your history, scores, what you wrote, AI chats, settings, registered VMs and the lab SSH key (the file the app signs in to VMs with). On Windows it is <code>%LOCALAPPDATA%\VeyraLabs</code>, on Linux <code>~/.local/share/VeyraLabs</code>. <Link className="link" to="/settings/storage#data">See the exact path</Link>.</li>
          <li><b>Your browser</b> keeps a sign-in cookie, your progress in the 3D places and other practice pages, and some display choices. A job ad you paste stays in its tab until you close the tab.</li>
          <li><b>Encryption:</b> the saved work is not encrypted, so anyone who can read your files, or a backup of them, can read it. An AI key is encrypted for your Windows account; on other systems it is plain text. The lab SSH key has no passphrase.</li>
          <li><b>Other accounts on this computer</b> cannot open the app in their browser without a code from a file only your account can read.</li>
        </List>
        <Code files={['src/VeyraLabs.Api/Program.cs', 'src/VeyraLabs.Api/Data/Store.cs', 'src/VeyraLabs.Api/Ai/KeyVault.cs', 'src/VeyraLabs.Api/SignIn.cs']} />
      </Section>

      <Section id="online" title="When it goes online">
        <p className="max-w-[72ch]">These are the addresses named in the app. An AI server address that you type yourself is also contacted.</p>
        <Addresses group="app" title="Veyra Labs itself" />
        <Addresses group="ai" title="Online AI services" />
        <Addresses group="vm" title="From inside a virtual machine" />
        <Addresses group="link" title="Links that open in your browser" />
        <Code files={['src/VeyraLabs.Api/Services/Updates.cs', 'src/VeyraLabs.Api/Services/Updating/Download.cs', 'src/VeyraLabs.Api/Labs/Provisioning/Host.cs', 'src/VeyraLabs.Api/RealTools/RockyKit.cs', 'src/VeyraLabs.Api/Ai/CloudProviders.cs']} />
      </Section>

      <Section id="ai" title="What an AI receives">
        <p className="mb-3 max-w-[72ch]">AI is optional. The app works without it.</p>
        <List>
          <li><b>An AI on this computer</b> (LM Studio, Unsloth and others): what you send stays on the computer. To find one, the app looks at the usual local ports (1234, 8888, 8000, 8080 and 11434).</li>
          <li><b>An online service</b> is off until you choose it and agree. It then receives what you use with AI: your questions and writing, the problem's ticket, your hints and notes, a job ad you have it read, and facts from the app.</li>
          <li><b>A server on another computer</b> receives the same. Over plain <code>http</code> it travels unencrypted.</li>
          <li><b>Terminal text, app records, pictures you add and your screen</b> go to a server that is not on this computer only if you allow it. The app asks once for each server address. You can change the answer here, in Settings or in the lab partner.</li>
          <li>Whoever runs an online service handles what it receives under their own terms. Never type real passwords or private details.</li>
        </List>
        {current.data && !current.data.local && <SharingSwitch server={current.data.server} className="mt-3" />}
        <Code files={['src/VeyraLabs.Api/Ai/Helper.cs', 'src/VeyraLabs.Api/Ai/AiApi.cs', 'src/VeyraLabs.Api/Ai/ServerCheck.cs']} />
      </Section>

      <Section id="vms" title="What it does with virtual machines">
        <p className="mb-3 max-w-[72ch]">The app uses VMware on your computer. Use only VMs made for practice.</p>
        <List>
          <li><b>Sign-in:</b> it signs in over SSH with its own key, as the user set up for it. That user has <b>full administrator rights</b> (root), and exercises break things on purpose.</li>
          <li><b>Before it connects</b> to a lab VM it checks that the VM is host-only (it cannot reach the internet or your home network), has no shared folders, and is the machine you registered.</li>
          <li><b>Host-only is not total isolation:</b> the VM can still reach services on your computer that listen on that network.</li>
          <li><b>Snapshots</b> (saved states of a VM): it makes one clean baseline to go back to. A problem you save half done gets one too, which is removed when you finish it or give up. The app never deletes the baseline or a snapshot of yours.</li>
          <li><b>VMs the app makes for you</b> start from Ubuntu's official image, use NAT (internet through your computer) while they install, then move to host-only.</li>
          <li><b>Practice machines with Rocky Linux</b> (for the RHCSA tasks, for real routers, and for Docker and Podman) are different: they stay on NAT, so they can reach the internet, and their passwords are publicly known (<code>student</code>, and <code>redhat</code> for root on the RHCSA machines).</li>
          <li><b>Extra software</b> that an exercise needs, such as Docker, is installed inside that machine when you press Install, not on your computer. It comes from its makers, at the addresses above.</li>
          <li>It does not delete your VMs. Forgetting one only removes it from the app.</li>
        </List>
        <Code files={['src/VeyraLabs.Api/Labs/Vmware/VmwareLabs.cs', 'src/VeyraLabs.Api/Labs/Provisioning/Provisioner.cs', 'deploy/lab-vm-setup.sh', 'src/VeyraLabs.Api/RealTools/RealLabs.cs', 'src/VeyraLabs.Api/RealTools/Software.cs']} />
      </Section>

      <Section id="scripts" title="Scripts on this computer">
        <List>
          <li>A PowerShell or Python task runs <b>your script on your computer, as you</b>. It can change anything you can, so read it first.</li>
          <li>It is off until you allow it for that task, with a code from a file only your account can read. The code changes each time the app starts.</li>
          <li>Tasks about a web API start a small one that only this computer can reach, for the length of one run.</li>
          <li>Other commands you type in practice terminals run on the simulated server or on your VM, not on your computer.</li>
        </List>
        <Code files={['src/VeyraLabs.Api/Services/ScriptTasks.cs', 'src/VeyraLabs.Api/Services/OwnComputer/ScriptRunner.cs']} />
      </Section>

      <Section id="delete" title="Export or delete your data">
        <List>
          <li><b>Export progress</b> saves your finished work as one file. It holds no keys. <Link className="link" to="/settings/storage#data">Open Your data</Link>.</li>
          <li><b>Delete data</b>, in the same place, removes the parts you tick. "Everything" leaves the lab SSH key unless you tick it too.</li>
          <li><b>To remove all of it:</b> close the app, delete the data folder and clear your browser's data for <code>localhost</code>. Delete VMs in VMware, and downloaded images in the folders shown under <Link className="link" to="/settings/storage">Storage</Link>.</li>
        </List>
        <Code files={['src/VeyraLabs.Api/Data/ClearData.cs', 'src/VeyraLabs.Api/Data/ProgressFile.cs']} />
      </Section>

      <Section id="limits" title="What it cannot protect against">
        <List>
          <li>Programs already running under your account. They can read your saved work and keys.</li>
          <li>Someone who gets your disk or a backup, as the saved work is not encrypted.</li>
          <li>While the app is closed, another account on this computer could put its own page at the same address. Close old tabs, and let the app open its page.</li>
          <li>A script you allow, and anyone who holds the lab SSH key.</li>
          <li>The first download: the program has no code-signing certificate, so Windows does not know who made it. Later updates are checked against the maker's signature.</li>
        </List>
        <p className="mt-3"><a className="link" href={source('docs/security.md')} target="_blank" rel="noreferrer">The full security notes</a></p>
      </Section>
    </SettingsFrame>
  )
}
