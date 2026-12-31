/**
 * The drawings in lessons, for the few ideas a picture explains better than a paragraph.
 *
 * To add one: write a component that returns a <Drawing>, list it in `figures` at the end, and add its name to
 * `LessonPart['figure']` and to the test that reads every lesson. The lesson then says "figure": "<name>".
 *
 * They are built from page elements, not pictures, so they follow the theme, the text size and the width of a phone.
 * What sits side by side depends on the room the lesson has (@xl), not on the window: the lab partner may be docked beside it.
 * The drawing itself is hidden from screen readers, which read `says` instead: the same content as sentences.
 * Every name, size and number in a drawing is one the lesson uses.
 */
import { Fragment, type ReactNode } from 'react'
import type { LessonPart } from '../lib/lessons'
import { formatted } from './Debrief'
import { LessonBlock } from './LessonBlocks'
import { cn } from './ui'

function Drawing({ title, says, children }: { title: string; says: string[]; children: ReactNode }) {
  return (
    <LessonBlock as="figure">
      <figcaption className="mb-4 font-semibold">{title}</figcaption>
      <div aria-hidden className="@container text-sm">{children}</div>
      <ul className="sr-only">{says.map((line) => <li key={line}>{formatted(line)}</li>)}</ul>
    </LessonBlock>
  )
}

/** Points down, or to the right. `turns` points down on a phone, where the parts are stacked, and right when there is room. */
function Arrow({ to, className }: { to: 'down' | 'right' | 'turns' | 'up'; className?: string }) {
  const turn = { down: 'rotate-90', up: '-rotate-90', right: '', turns: '@max-xl:rotate-90' }[to]
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} fill="none" stroke="currentColor" strokeWidth={1.5} className={cn('shrink-0 text-rule', turn, className)}>
      <path d="M2 12H21M16 7l5 5-5 5" />
    </svg>
  )
}

const box = 'border border-rule bg-surface px-3 py-2'
/** The one part of a drawing to look at. It is bold and underlined as well, so colour is never the only sign. */
const marked = 'font-bold text-accent underline decoration-2 underline-offset-4'

/** A command or path. A long one breaks after a space or a slash, never at a hyphen, where it would read as another option. */
function Mono({ children, className }: { children: string; className?: string }) {
  const pieces = children.split(/(?<= |[^ /]\/)/)
  return (
    <span className={cn('font-mono text-[0.8125rem] whitespace-nowrap', className)}>
      {pieces.map((piece, i) => <Fragment key={i}>{i > 0 && <wbr />}{piece}</Fragment>)}
    </span>
  )
}

/** One line from a terminal, with each piece of it named. */
function Named({ title, says, line, after }: { title: string; says: string[]; line: { text: string; name?: ReactNode; does?: ReactNode }[]; after?: ReactNode }) {
  const named = line.filter((part) => part.name)
  return (
    <Drawing title={title} says={says}>
      <p className="flex flex-wrap items-stretch bg-[#0c1210] px-4 py-3 font-mono text-lg text-[#d5e4d9] @xl:text-xl">
        {line.map((part, i) => <span key={i} className={cn('whitespace-pre', part.name && 'border-b-3 border-[#8fe0b0] pb-1')}>{part.text}</span>)}
      </p>
      <div className="mt-3 grid gap-x-3 gap-y-2 @xl:grid-flow-col @xl:auto-cols-fr">
        {named.map((part) => (
          <div key={part.text} className={cn(box, 'flex items-baseline gap-3 @xl:block')}>
            <Mono className="font-bold text-accent">{part.text.trim()}</Mono>
            <p><b className="block">{part.name}</b><span className="text-muted">{part.does}</span></p>
          </div>
        ))}
      </div>
      {after}
    </Drawing>
  )
}

const Prompt = () => (
  <Named title="How to read the prompt" says={['`student` is the account.', '`servera` is the machine.', '`~` is the folder you are in, here your own.', '`$` at the end means an ordinary account, and `#` means root.']}
    line={[{ text: '[' }, { text: 'student', name: 'Account', does: 'who you are' }, { text: '@' }, { text: 'servera', name: 'Machine', does: 'where you are' },
      { text: ' ' }, { text: '~', name: 'Folder', does: 'your own folder' }, { text: ']' }, { text: '$', name: 'Kind of account', does: <>ordinary; <Mono>#</Mono> is root</> }]} />
)

const Command = () => (
  <Named title="The parts of a command" says={['`ls` is the name: which program to run.', '`-l` is an option: how it behaves.', '`Documents` is an argument: what to work on.']}
    line={[{ text: 'ls', name: 'Name', does: 'which program to run' }, { text: ' ' }, { text: '-l', name: 'Option', does: 'how it behaves' }, { text: ' ' },
      { text: 'Documents', name: 'Argument', does: 'what to work on' }]} />
)

/** Disk to mounted folder. The rows are read from the bottom, the way the layers are built. */
function Volumes() {
  const layers: { name: string; made: string; cells: { text: ReactNode; span?: boolean; empty?: boolean }[] }[] = [
    { name: 'Folder', made: 'mount', cells: [{ text: '', empty: true }, { text: <Mono>/srv/logs</Mono> }, { text: '', empty: true }] },
    { name: 'Filesystem', made: 'mkfs', cells: [{ text: 'none yet', empty: true }, { text: 'filesystem' }, { text: '', empty: true }] },
    { name: 'Logical volumes', made: 'lvcreate', cells: [{ text: <><Mono className="font-bold">media</Mono><br />1 GiB</> }, { text: <><Mono className="font-bold">logs</Mono><br />512 MiB</> }, { text: <>free<br />about 3.5 GiB</>, empty: true }] },
    { name: 'Volume group', made: 'vgcreate', cells: [{ text: <><Mono className="font-bold">lessonvg</Mono>, one pool cut into 4 MiB extents</>, span: true }] },
    { name: 'Physical volume', made: 'pvcreate', cells: [{ text: <><Mono className="font-bold">/dev/vdd</Mono>, marked for LVM</>, span: true }] },
    { name: 'Disk or partition', made: '', cells: [{ text: <><Mono className="font-bold">/dev/vdd</Mono>, 5 GiB</>, span: true }] },
  ]
  return (
    <Drawing title="From a disk to a folder you can use. Build upwards, remove downwards." says={[
      'From the bottom: the disk `/dev/vdd` is 5 GiB.',
      '`pvcreate` marks it for LVM, which makes it a physical volume.',
      '`vgcreate` puts it in the volume group `lessonvg`, one pool cut into 4 MiB extents.',
      '`lvcreate` cuts two logical volumes from the pool: `media`, 1 GiB, and `logs`, 512 MiB. About 3.5 GiB stays free.',
      '`mkfs` has put a filesystem on `logs`. `media` has none yet, so it cannot hold files.',
      '`mount` attaches the filesystem on `logs` to the folder `/srv/logs`.',
    ]}>
      <div className="grid gap-x-4 @xl:grid-cols-[9rem_minmax(0,1fr)]">
        {layers.map((layer) => (
          <Fragment key={layer.name}>
            <p className="flex items-baseline justify-between gap-2 @max-xl:mt-2 @xl:flex-col @xl:justify-center @xl:gap-0">
              <span className="font-semibold">{layer.name}</span>
              {layer.made && <Mono className="text-muted">{layer.made}</Mono>}
            </p>
            <div className="grid grid-cols-3">
              {layer.cells.map((cell, i) => (
                <div key={i} className={cn('-mt-px flex min-h-12 items-center justify-center border px-1.5 py-1.5 text-center [&:not(:first-child)]:-ml-px',
                  cell.span && 'col-span-3', cell.empty ? 'border-dashed border-line text-muted' : 'relative border-rule bg-surface',
                  cell.empty && !cell.text && 'border-transparent')}>
                  <span className="min-w-0">{cell.text}</span>
                </div>
              ))}
            </div>
          </Fragment>
        ))}
      </div>
      <p className="mt-3 text-muted">Not to scale.</p>
    </Drawing>
  )
}

/** Names on the left, what they lead to on the right. */
function Links() {
  const name = cn(box, 'px-1 text-center font-mono text-[0.8125rem] font-bold')
  return (
    <Drawing title="A hard link leads to the inode. A soft link leads to a name." says={[
      'The names `hard.txt` and `report.txt` both lead to inode 958931, which has a link count of 2 and leads to the data.',
      'The name `soft.txt` leads to its own inode, 959072, which holds only a path: `report.txt`.',
      'Opening `soft.txt` therefore looks up the name `report.txt`, and that name leads to inode 958931.',
    ]}>
      <div className="grid max-w-[34rem] grid-cols-[6rem_auto_minmax(0,1fr)] items-center gap-x-1.5 @xl:grid-cols-[10rem_auto_minmax(0,1fr)] @xl:gap-x-2">
        <p className="pb-1 text-muted">Name</p><span /><p className="pb-1 text-muted">Inode</p>
        <div className={name}>hard.txt</div>
        <Arrow to="right" />
        <div className={cn(box, 'row-span-2 self-stretch content-center')}>
          <p className="font-bold">958931</p>
          <p>link count 2, and where the data is</p>
        </div>
        <div className={cn(name, 'mt-2')}>report.txt</div>
        <Arrow to="right" className="mt-2" />
        <div className="flex items-center justify-center py-1"><Arrow to="up" className="text-accent" /></div>
        <p className="col-span-2 py-1">opening soft.txt looks up this name</p>
        <div className={name}>soft.txt</div>
        <Arrow to="right" />
        <div className={box}>
          <p className="font-bold">959072</p>
          <p>holds only a path: <Mono className={marked}>report.txt</Mono></p>
        </div>
      </div>
    </Drawing>
  )
}

/** Three letters for one of owner, group and others. `mark` picks out letters by their place. */
function Letters({ text, mark, look }: { text: string; mark: (place: number) => boolean; look: string }) {
  return (
    <span className="inline-flex font-mono text-base">
      {[...text].map((letter, i) => <span key={i} className={cn('w-4 text-center', mark(i) && look)}>{letter}</span>)}
    </span>
  )
}

function Umask() {
  const cases = [
    { kind: 'A new file', asked: ['rw-', 'rw-', 'rw-'], from: '666', left: ['rw-', 'r--', '---'], to: '640' },
    { kind: 'A new folder', asked: ['rwx', 'rwx', 'rwx'], from: '777', left: ['rwx', 'r-x', '---'], to: '750' },
  ]
  const mask = ['---', '-w-', 'rwx']
  const taken = (set: number, place: number) => mask[set][place] !== '-'
  return (
    <Drawing title="Mask 027 removes write from the group and everything from others." says={[
      'Mask 027 names no bits for the owner, write for the group, and read, write and execute for others.',
      'A new file asks for 666, `rw-rw-rw-`. The mask removes the group\'s write and both of others\' bits. 640 is left, `rw-r-----`.',
      'Others had no execute bit to remove, so taking it away changes nothing.',
      'A new folder asks for 777, `rwxrwxrwx`. The mask removes the group\'s write and all three of others\' bits. 750 is left, `rwxr-x---`.',
    ]}>
      <div className="grid gap-x-10 gap-y-5 @xl:grid-cols-2">
        {cases.map((one) => (
          <table key={one.kind} className="w-full max-w-xs">
            <thead>
              <tr className="border-b border-ink text-left">
                <th className="py-1 font-semibold">{one.kind}</th>
                {['Owner', 'Group', 'Others'].map((who) => <th key={who} className="py-1 text-center font-semibold">{who}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="py-1.5">asks for</td>
                {one.asked.map((text, set) => <td key={set} className="text-center"><Letters text={text} mark={(i) => taken(set, i) && text[i] !== '-'} look="text-bad line-through decoration-2" /></td>)}
                <td className="text-right font-mono">{one.from}</td>
              </tr>
              <tr className="bg-sunk">
                <td className="py-1.5">mask</td>
                {mask.map((text, set) => <td key={set} className="text-center"><Letters text={text} mark={(i) => taken(set, i)} look="font-bold" /></td>)}
                <td className="text-right font-mono">027</td>
              </tr>
              <tr className="border-b border-line font-semibold">
                <td className="py-1.5">gets</td>
                {one.left.map((text, set) => <td key={set} className="text-center"><Letters text={text} mark={() => false} look="" /></td>)}
                <td className="text-right font-mono">{one.to}</td>
              </tr>
            </tbody>
          </table>
        ))}
      </div>
    </Drawing>
  )
}

function SpecialBits() {
  const rows = [
    { path: '/usr/bin/passwd', bit: 'setuid', digits: '4755', type: '-', sets: ['rws', 'r-x', 'r-x'], at: 0 },
    { path: '/srv/team', bit: 'setgid', digits: '2770', type: 'd', sets: ['rwx', 'rws', '---'], at: 1 },
    { path: '/tmp', bit: 'sticky', digits: '1777', type: 'd', sets: ['rwx', 'rwx', 'rwt'], at: 2 },
  ]
  return (
    <Drawing title="The first digit shows up as a letter in one of the three execute places." says={[
      'setuid, first digit 4, is an `s` in the owner\'s execute place. `/usr/bin/passwd` is 4755, `-rwsr-xr-x`.',
      'setgid, first digit 2, is an `s` in the group\'s execute place. `/srv/team` is 2770, `drwxrws---`.',
      'The sticky bit, first digit 1, is a `t` in the last execute place, the one for others. `/tmp` is 1777, `drwxrwxrwt`.',
      'The other three digits are the ordinary ones, for owner, group and others.',
    ]}>
      <table className="w-full max-w-[34rem]">
        <thead>
          <tr className="border-b border-ink">
            {['Special', 'Type', 'Owner', 'Group', 'Others'].map((name) => <th key={name} className="py-1 font-semibold">{name}</th>)}
          </tr>
        </thead>
        {rows.map((row) => (
          <tbody key={row.path} className="border-b border-line">
            <tr><td colSpan={5} className="pt-2.5"><Mono className="font-bold">{row.path}</Mono> <span className="text-muted">{row.bit}</span></td></tr>
            <tr className="text-center">
              <td />
              <td className="font-mono text-base">{row.type}</td>
              {row.sets.map((text, set) => <td key={set}><Letters text={text} mark={(i) => set === row.at && i === 2} look={marked} /></td>)}
            </tr>
            <tr className="text-center font-mono">
              <td className="pb-2.5"><span className={marked}>{row.digits[0]}</span></td>
              <td />
              {[...row.digits.slice(1)].map((digit, i) => <td key={i} className="pb-2.5">{digit}</td>)}
            </tr>
          </tbody>
        ))}
      </table>
    </Drawing>
  )
}

/** The steps of a normal boot down the left, and what can stop or change it at that step on the right. */
function Boot() {
  const steps: { name: string; does: string; here?: { what: string; then: string } }[] = [
    { name: 'GRUB', does: 'shows the menu and loads the kernel', here: { what: 'press e', then: 'Edit the line that starts with linux, for this boot only. The options below are typed there.' } },
    { name: 'Kernel and initramfs', does: 'find the real root filesystem and mount it read-only', here: { what: 'rd.break', then: 'On the rescue entry: a shell just before the handover. Your real system is at /sysroot.' } },
    { name: 'systemd', does: 'starts from the real root filesystem', here: { what: 'init=/bin/bash', then: 'On any entry: a shell in place of systemd. Your real system is at /.' } },
    { name: 'Filesystems in /etc/fstab', does: 'are mounted', here: { what: 'a bad line', then: 'The boot stops in emergency mode and asks for the root password.' } },
    { name: 'Default target', does: 'is reached: sign in' },
  ]
  return (
    <Drawing title="A normal boot, and where each way in stops it." says={[
      '1. GRUB shows the menu and loads the kernel. Pressing `e` here edits the `linux` line for this boot only, and the options below are typed there.',
      '2. The kernel and the initramfs find the real root filesystem and mount it read-only. On the rescue entry, `rd.break` gives a shell just before the handover, with your real system at `/sysroot`.',
      '3. systemd starts from the real root filesystem. On any entry, `init=/bin/bash` starts a shell in place of systemd, with your real system at `/`.',
      '4. The filesystems in `/etc/fstab` are mounted. A bad line stops the boot here in emergency mode, which asks for the root password.',
      '5. The default target is reached, and you can sign in.',
    ]}>
      <div className="grid gap-x-3 @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1.15fr)]">
        <p className="pb-1 text-muted @max-xl:hidden">Normal boot</p><span className="@max-xl:hidden" /><p className="pb-1 text-muted @max-xl:hidden">Where it can be stopped</p>
        {steps.map((step, i) => (
          <Fragment key={step.name}>
            {i > 0 && <div className="flex justify-center py-0.5 @max-xl:justify-start @max-xl:pl-3 @xl:col-start-1"><Arrow to="down" /></div>}
            <div className={cn(box, 'content-center @xl:col-start-1')}><b>{step.name}</b> {step.does}</div>
            {step.here && <>
              <span className="w-6 self-center border-t border-dashed border-rule @max-xl:hidden" />
              <div className="self-center border-l-2 border-accent py-1 pl-3 @max-xl:mt-2 @max-xl:ml-6">
                <Mono className="font-bold text-accent">{step.here.what}</Mono>
                <p>{step.here.then}</p>
              </div>
            </>}
          </Fragment>
        ))}
      </div>
    </Drawing>
  )
}

type Store = { name: string; holds: ReactNode; by: string; note: string }

/** Two places that hold the same kind of thing and can disagree, what writes to each, and what copies one to the other. */
function Stores({ from, to, copy, back }: { from: Store; to: Store; copy: string; back?: string }) {
  const place = (store: Store, side: string) => <>
    <div className={cn(box, side, '@xl:row-start-1')}>
      <p className="font-bold">{store.name}</p>
      <div>{store.holds}</div>
    </div>
    <div className={cn('flex gap-1 pt-1', side, '@xl:row-start-2')}>
      <Arrow to="up" />
      <div className="min-w-0 pt-1">
        <Mono className="font-bold">{store.by}</Mono>
        <p>{store.note}</p>
      </div>
    </div>
  </>
  return (
    <div className="grid gap-x-3 @xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      {place(from, '@xl:col-start-1')}
      <div className="flex flex-col gap-1 py-3 @max-xl:pl-1 @xl:col-start-2 @xl:row-start-1 @xl:items-center @xl:justify-center @xl:py-0">
        <span className="flex items-center gap-2 @xl:flex-col @xl:gap-0"><Mono className="font-bold text-accent @xl:order-first">{copy}</Mono><Arrow to="turns" className="text-accent @max-xl:order-first" /></span>
        {back && <span className="flex items-center gap-2 @xl:flex-col-reverse @xl:gap-0"><Arrow to="turns" className="rotate-180 @max-xl:-rotate-90" /><Mono>{back}</Mono></span>}
      </div>
      {place(to, '@xl:col-start-3')}
    </div>
  )
}

function SelinuxLabels() {
  return (
    <Drawing title="The rule and the label are kept in two places." says={[
      'The policy\'s list of rules says which type each path should have. `semanage fcontext -a` adds a rule there and changes no file.',
      'The label on the file itself is what SELinux checks. `chcon` changes only that, and records no rule.',
      '`restorecon` goes from the first to the second: it reads the rule and puts that type on the file, replacing what `chcon` set.',
    ]}>
      <Stores copy="restorecon"
        from={{ name: 'The rules', holds: 'which type each path should have', by: 'semanage fcontext -a', note: 'Adds a rule. No file changes.' }}
        to={{ name: 'The label on the file', holds: 'the type SELinux checks', by: 'chcon', note: 'Changes the label only. The next restorecon normally replaces it.' }} />
    </Drawing>
  )
}

function FirewallRules() {
  return (
    <Drawing title="Two sets of rules. Only the running one decides about traffic." says={[
      'The saved rules are on disk and are loaded at every boot. Adding with `--permanent` writes there, and the running firewall does not change yet.',
      'The running rules decide about traffic now. Adding without `--permanent` writes there, and is lost at the next reload or reboot.',
      '`--reload` loads the saved rules into the running firewall. `--runtime-to-permanent` goes the other way and saves the running rules.',
    ]}>
      <Stores copy="--reload" back="--runtime-to-permanent"
        from={{ name: 'Saved', holds: 'on disk, loaded at every boot', by: '--permanent --add-port=7080/tcp', note: 'Saved, but not in use until a reload.' }}
        to={{ name: 'Running', holds: 'decides about traffic now', by: '--add-port=7080/tcp', note: 'In use at once. Lost at the next reload or reboot.' }} />
    </Drawing>
  )
}

function Autofs() {
  const parent = 'font-bold underline decoration-dotted decoration-2 underline-offset-4'
  const steps = [
    { when: 'Someone opens the path', text: <><Mono className={parent}>/srv/demo-remote</Mono><Mono>/</Mono><Mono className={marked}>projects</Mono></> },
    { when: 'autofs mounts the share there', text: <Mono>localhost:/srv/nfs-demo/projects</Mono> },
    { when: 'Nobody uses it for 60 seconds', text: 'autofs unmounts it, until the path is opened again' },
  ]
  return (
    <Drawing title="Two files make one path, and opening that path mounts it." says={[
      'The master map file `/etc/auto.master.d/lessondemo.autofs` names the parent folder `/srv/demo-remote` and the map file `/etc/auto.lessondemo`.',
      'The map file `/etc/auto.lessondemo` names the key `projects` and the share `localhost:/srv/nfs-demo/projects`.',
      'Parent and key together make the path `/srv/demo-remote/projects`.',
      'When someone opens that path, autofs mounts the share there. After 60 seconds without use it unmounts it, until the path is opened again.',
    ]}>
      <div className="grid gap-3 @xl:grid-cols-2">
        <div className={box}>
          <p className="text-muted">Master map <Mono>/etc/auto.master.d/lessondemo.autofs</Mono></p>
          <p className="mt-2"><Mono className={parent}>/srv/demo-remote</Mono> <Mono>/etc/auto.lessondemo --timeout=60 nobind</Mono></p>
          <p className="mt-1">the parent folder, then the map file</p>
        </div>
        <div className={box}>
          <p className="text-muted">Map <Mono>/etc/auto.lessondemo</Mono></p>
          <p className="mt-2"><Mono className={marked}>projects</Mono> <Mono>-rw localhost:/srv/nfs-demo/projects</Mono></p>
          <p className="mt-1">the key, options, then the share</p>
        </div>
      </div>
      {steps.map((step) => (
        <Fragment key={step.when}>
          <div className="flex pl-3"><Arrow to="down" /></div>
          <div className={cn(box, 'flex flex-wrap gap-x-4')}><span className="font-semibold @xl:w-56">{step.when}</span><span className="min-w-0">{step.text}</span></div>
        </Fragment>
      ))}
    </Drawing>
  )
}

const figures = {
  prompt: Prompt, command: Command, volumes: Volumes, links: Links, umask: Umask, 'special-bits': SpecialBits, boot: Boot,
  'selinux-labels': SelinuxLabels, 'firewall-rules': FirewallRules, autofs: Autofs,
}

export default function Figure({ name }: { name: NonNullable<LessonPart['figure']> }) {
  const Shown = figures[name]
  return Shown ? <Shown /> : null
}
