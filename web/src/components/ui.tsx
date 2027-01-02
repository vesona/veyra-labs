import { withLessons } from './LessonLink'
import Without3d from './Without3d'
import { Link } from 'react-router'
import { useOverlayHost } from '../lib/overlayHost'
// Small shadcn-style building blocks: Radix for behaviour, Tailwind for looks.
import * as Dialog from '@radix-ui/react-dialog'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { clsx, type ClassValue } from 'clsx'
import { Search, X } from 'lucide-react'
import { Fragment, useRef, type ComponentProps, type ComponentPropsWithRef, type ElementType, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { twMerge } from 'tailwind-merge'
import { difficultyName } from '../lib/api'
import { Chevron, useRemembered } from './disclosure'
import { placesNamed } from '../lib/fix'

export const cn = (...classes: ClassValue[]) => twMerge(clsx(classes))

const button = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[3px] border text-[0.9375rem] font-semibold transition-[color,background-color,border-color,opacity,translate] duration-150 active:translate-y-px disabled:cursor-default disabled:not-has-[.working-star]:opacity-45 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        primary: 'border-accent bg-accent text-on-accent hover:bg-[color-mix(in_srgb,var(--accent)_86%,var(--ink))]',
        secondary: 'border-rule text-ink hover:border-ink hover:bg-sunk',
        // For what is seldom needed. Its edge is fainter than the others', but it has one: words alone read as text.
        ghost: 'border-(--edge) text-muted hover:border-rule hover:bg-sunk hover:text-ink',
        danger: 'border-bad/60 text-bad hover:bg-bad/10',
        // On a terminal, whose colors are its own.
        bare: 'border-current/30 text-inherit hover:bg-transparent hover:text-inherit',
      },
      size: { sm: 'h-8 px-3 text-sm', md: 'h-10 px-4', lg: 'h-11 px-5 text-base' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
)

/** The same faint edge for a setting that stands beside buttons, such as a box to tick. */
export const boxed = 'flex min-h-8 items-center gap-2 rounded-[3px] border border-(--edge) px-3 text-sm font-semibold'

export function Button({ className, variant, size, asChild, ...props }:
  ComponentProps<'button'> & VariantProps<typeof button> & { asChild?: boolean }) {
  const Component = asChild ? Slot : 'button'
  return <Component className={cn(button({ variant, size }), className)} {...props} />
}

/** An action in the middle of words. It reads and looks like a link, and does something here. */
export function TextButton({ className, ...props }: ComponentProps<'button'>) {
  return <button type="button" className={cn('link cursor-pointer', className)} {...props} />
}

/** An action shown as a small drawing only. `label` says what it does. */
export function IconButton({ label, className, ...props }: ComponentProps<'button'> & { label: string }) {
  return <button type="button" aria-label={label} className={cn('cursor-pointer p-1 text-muted hover:text-ink', className)} {...props} />
}

const titleSizes = { sm: 'text-lg leading-snug', md: 'text-xl leading-snug', lg: 'text-2xl leading-snug' }

/** The name of something on a page, in the serif face. The page's own name is in `Page`. */
export function Title<T extends ElementType = 'h2'>({ as, size = 'md', className, ...props }:
  { as?: T; size?: keyof typeof titleSizes } & Omit<ComponentPropsWithRef<T>, 'as' | 'size'>) {
  const Tag: ElementType = as ?? 'h2'
  return <Tag className={cn('font-serif font-semibold', titleSizes[size], className)} {...props} />
}

/** The small name of a list, over a line as wide as the list. */
export function RuledLabel<T extends ElementType = 'p'>({ as, className, ...props }: { as?: T } & Omit<ComponentPropsWithRef<T>, 'as'>) {
  const Tag: ElementType = as ?? 'p'
  return <Tag className={cn('label border-b border-line pb-1', className)} {...props} />
}

/** Stands where something is still loading. It appears only when that is slow. */
export function Waiting({ className, children = 'Loading…' }: { className?: string; children?: ReactNode }) {
  return <p className={cn('delayed font-serif text-muted italic', className)}>{children}</p>
}

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span className={cn('inline-flex items-center gap-1 rounded-[2px] border border-line px-1.5 text-xs leading-5 font-semibold whitespace-nowrap text-muted', className)} {...props} />
}

export function Meter({ value, className, label }: { value: number; className?: string; label?: string }) {
  return (
    <div className={cn('h-1 bg-line', className)} role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className="grow h-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  )
}

const bands = ['Early', 'Developing', 'Capable', 'Strong']
export const band = (p: number) => bands[Math.min(3, Math.floor(p / 25))]

/** Proficiency on a ruler with the four named bands, so a number reads as a stage of learning. */
export function Mastery({ value, label, names }: { value: number; label: string; names?: boolean }) {
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-valuetext={`${value} of 100, ${band(value)}`}>
      <div className="grid grid-cols-4 gap-0.5">
        {bands.map((name, i) => (
          <span key={name} className="h-2 bg-line">
            <span className="grow block h-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, (value - i * 25) * 4))}%`, animationDelay: `${i * 50}ms` }} />
          </span>
        ))}
      </div>
      {names && (
        <div className="mt-1 grid grid-cols-4 gap-0.5 text-xs text-muted" aria-hidden>
          {bands.map((name) => <span key={name} className={cn(name === band(value) && value > 0 && 'font-bold text-ink')}>{name}</span>)}
        </div>
      )}
    </div>
  )
}

/** The one way to shut a panel, window or notice: the last thing at its top right. */
export function CloseX({ close, label = 'Close', title = label, className }: { close: () => void; label?: string; title?: string; className?: string }) {
  return (
    <IconButton label={label} title={title} onClick={close} className={cn('shrink-0', className)}><X size={18} aria-hidden /></IconButton>
  )
}

export function Modal({ open, onClose, title, description, wide, children }:
  { open: boolean; onClose: () => void; title: string; description?: string; wide?: boolean; children: ReactNode }) {
  // What the dialog said stays as it was while it closes, even after the caller has cleared it.
  const last = useRef({ title, description, children })
  if (open) last.current = { title, description, children }
  const shown = last.current
  const host = useOverlayHost()
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal container={host}>
        <Dialog.Overlay className="dialog-overlay fixed inset-0 z-40 bg-black/55" />
        <Dialog.Content asChild {...(shown.description ? {} : { 'aria-describedby': undefined })}>
          <div className="dialog-panel fixed inset-0 z-50 grid place-items-center p-4">
            <div className={cn('max-h-[90vh] w-full overflow-y-auto border border-rule border-t-4 border-t-accent bg-surface p-6', wide ? 'max-w-3xl' : 'max-w-lg')}>
              <div className="flex items-start justify-between gap-4">
                <Dialog.Title asChild><Title>{shown.title}</Title></Dialog.Title>
                <Dialog.Close asChild><IconButton label="Close"><X size={18} /></IconButton></Dialog.Close>
              </div>
              {shown.description && <Dialog.Description className="mt-1 text-muted">{shown.description}</Dialog.Description>}
              {shown.description && <FixLinks text={shown.description} onClick={onClose} />}
              <div className="mt-5">{shown.children}</div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function Page({ title, subtitle, actions, back, wide, children }:
  { title: string; subtitle?: string; actions?: ReactNode; back?: ReactNode; /** For lists and work beside a terminal. */ wide?: boolean; children: ReactNode }) {
  return (
    <main id="main" data-wide={wide || undefined} className={cn('appear mx-auto w-full px-5 pt-10 pb-20 sm:px-8', wide ? 'max-w-7xl 2xl:max-w-[100rem]' : 'max-w-5xl 2xl:max-w-6xl')}>
      {back}
      {/* Air sets the title apart; a row of tabs under it sits closer, as part of the same heading. */}
      <header className="mb-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 has-[+div>nav:first-child]:mb-6">
        <div>
          <h1 className="font-serif text-[2rem] leading-tight font-semibold">{title}</h1>
          {subtitle && <p className="mt-1.5 text-muted">{subtitle}</p>}
        </div>
        {actions}
      </header>
      <div>{children}</div>
    </main>
  )
}

/** What is asked for, with its box, list or text under it. */
export function Field({ className, ...props }: ComponentProps<'label'>) {
  return <label className={cn('field block font-semibold', className)} {...props} />
}

/** A box to tick with what it does. `help` adds a line under it for a choice that needs explaining. */
export function Toggle({ label, help, checked, disabled, className, onChange }:
  { label: string; help?: ReactNode; checked: boolean; disabled?: boolean; className?: string; onChange: (checked: boolean) => void }) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-3', className)}>
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block font-semibold">{label}</span>
        {help && <span className="block text-sm text-muted">{help}</span>}
      </span>
    </label>
  )
}

/** One of several things to tick, in plain words. */
export function Tick({ className, children, ...props }: ComponentProps<'input'>) {
  return <label className={cn('flex items-center gap-2', className)}><input type="checkbox" {...props} /> <span>{children}</span></label>
}

/** Work that fills the window under the top bar: what is asked at the left, the machine or the logs at the right. */
export const Bench = ({ children }: { children: ReactNode }) => (
  <main id="main" className="flex flex-col lg:h-[calc(100vh-var(--masthead)-1px)] lg:min-h-[600px] lg:flex-row">{children}</main>
)

/** A message at the foot of the window that waits to be answered or put away. */
export function CornerNote({ className, ...props }: ComponentProps<'div'>) {
  return <div role="status" className={cn('fixed bottom-20 left-4 z-40 flex max-w-xs flex-col items-start gap-2 border border-line bg-surface p-3 text-sm shadow-lg', className)} {...props} />
}

/** The one search box of the app. `className` sizes the box; everything else goes to the input. */
export function SearchField({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={cn('relative', className)}>
      <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
      <input type="search" {...props} className="w-full !pl-9" />
    </div>
  )
}

/** A named group of rows. The name and the space around it hold it together, with no rules or box. */
export function Block({ id, title, label = title, aside, flush, children }: { id?: string; title: ReactNode; label?: ReactNode; aside?: ReactNode; /** For rows that reach from edge to edge. */ flush?: boolean; children: ReactNode }) {
  return (
    <section aria-label={typeof label === 'string' ? label : undefined} id={id} className="panel scroll-mt-4">
      <div className="panel-head">
        <Title size="sm">{title}</Title>
        {aside}
      </div>
      <div className={cn('min-w-0', !flush && 'panel-body')}>{children}</div>
    </section>
  )
}

/** One answer of several, as a row to press. Once marked, `state` says how it went and `mark` says it in words. */
export function Choice({ name, many, checked, onChoose, locked, state, mark, children }: {
  name: string; /** More than one may be chosen. */ many?: boolean; checked: boolean; onChoose: () => void; locked?: boolean; state?: 'right' | 'wrong'; mark?: ReactNode; children: ReactNode
}) {
  return (
    <label data-picked={checked || undefined}
      className={cn('choice mb-2 flex items-start gap-3 rounded-[3px] border border-(--edge) px-3 py-2 last:mb-0', !locked && 'cursor-pointer hover:border-rule hover:bg-sunk', state === 'right' && 'text-good', state === 'wrong' && 'text-bad')}>
      <input type={many ? 'checkbox' : 'radio'} name={name} className="mt-1" checked={checked} disabled={locked} onChange={onChoose} />
      <span className="flex min-w-0 flex-1 items-baseline gap-3">
        <span className="min-w-0 flex-1 break-words">{children}</span>
        {mark && <span className="text-sm font-semibold">{mark}</span>}
      </span>
    </label>
  )
}

/**
 * A part of a page: its name sits in the margin and the content reads beside it. With `fold` the content can be
 * closed; `fold.summary` then says what is inside, and `fold.keep` (warnings) stays on screen either way.
 */
export function Section({ id, title, aside, children, className, fold }: {
  id?: string; title: string; aside?: ReactNode; children: ReactNode; className?: string
  fold?: { id: string; defaultOpen?: boolean; summary?: ReactNode; keep?: ReactNode }
}) {
  const heading = (
    <>
      <Title size="sm">{title}</Title>
      {aside && <div className="text-sm text-muted">{aside}</div>}
    </>
  )
  if (!fold) {
    return (
      <section id={id} className={cn('panel mb-8', className)}>
        <div className="panel-head">{heading}</div>
        <div className="panel-body min-w-0">{children}</div>
      </section>
    )
  }
  return <Folding id={id} className={className} heading={heading} fold={fold}>{children}</Folding>
}

function Folding({ id, className, heading, fold, children }: {
  id?: string; className?: string; heading: ReactNode; children: ReactNode
  fold: { id: string; defaultOpen?: boolean; summary?: ReactNode; keep?: ReactNode }
}) {
  const [open, setOpen] = useRemembered(fold.id, fold.defaultOpen ?? false)
  return (
    <section id={id} className={cn('panel mb-8', className)}>
      <details className="group/fold" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="panel-head cursor-pointer list-none hover:text-accent [&::-webkit-details-marker]:hidden">
          {heading}
          <span className="ml-auto flex items-center gap-2 text-sm font-semibold text-muted"><span className="group-open/fold:hidden">Show</span><span className="hidden group-open/fold:inline">Hide</span><Chevron /></span>
          {fold.summary && <span className="w-full text-sm text-muted group-open/fold:hidden">{fold.summary}</span>}
        </summary>
        <div className="panel-body">{children}</div>
      </details>
      {fold.keep && <div className="panel-body empty:hidden">{fold.keep}</div>}
    </section>
  )
}

/** A command breaks between its words. Only a word too long for a narrow column, such as a path, may break inside, after a slash first. */
export const Unbroken = ({ text }: { text: string }) => <>{text.split(BETWEEN_WORDS).map((word, i) => (
  <Fragment key={i}>{i > 0 && ' '}<span className={word.length < 24 ? 'whitespace-nowrap' : 'wrap-anywhere'}>{
    word.split(PLACEHOLDER).map((piece, n) => (n % 2 ? <span key={n} className="placeholder">{piece}</span>
      : word.length < 24 ? piece : piece.split(/(?<=\/)/).map((bit, k) => <Fragment key={k}>{k > 0 && <wbr />}{bit}</Fragment>)))}</span></Fragment>
))}</>

/** What the reader replaces, written in angle brackets, such as <path> or <new file>. */
const PLACEHOLDER = /(<[a-z][a-z-]*(?: [a-z-]+)*>)/
/** A space that is not inside such brackets. */
const BETWEEN_WORDS = / (?<!<[a-z][a-z -]* )/
const PATTERN = /^<[a-z][a-z -]*>( <[a-z][a-z -]*>)+$/

/** Code within a sentence. A shape of a command, all placeholders, shows each as a piece of its own. */
export function InlineCode({ text, className }: { text: string; className?: string }) {
  const pieces = PATTERN.test(text) ? text.split(BETWEEN_WORDS) : [text]
  return <>{pieces.map((piece, i) => <Fragment key={i}>{i > 0 && ' \u2002'}<code className={cn('bg-[var(--code,var(--sunk))] px-1', className)}><Unbroken text={piece} /></code></Fragment>)}</>
}

/** Prose that names commands: an option such as --now is never broken across two lines. */
export function KeepOptions({ text }: { text: string }) {
  return <>{withLessons(text, (part) => <Kept text={part} />)}</>
}

function Kept({ text }: { text: string }) {
  // Odd pieces are the commands between backticks and the options.
  return <>{text.split(/(`[^`]+`|(?<=\s)--?[A-Za-z][\w-]*)/).map((piece, i) => (
    i % 2 === 0 ? piece : piece.startsWith('`') ? <InlineCode key={i} text={piece.slice(1, -1)} className="font-mono text-[0.9em]" />
      : <span key={i} className="whitespace-nowrap">{piece}</span>
  ))}</>
}

/** Under a long list that draws only its first entries. */
export function ShowMore({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (shown >= total) return null
  return (
    <p className="py-3 text-sm text-muted">
      {shown} of {total} shown. <Button variant="ghost" size="sm" onClick={onMore}>Show more</Button>
    </p>
  )
}

const tones = { accent: '[--note:var(--accent)]', good: '[--note:var(--good)]', warn: '[--note:var(--warn)]', bad: '[--note:var(--bad)]', line: '[--note:var(--line)]' }

/** Words set apart by a rule in the margin. `tone` is what they are: advice (accent), right (good), mind this (warn), wrong (bad). */
export function Note<T extends ElementType = 'p'>({ as, tone, className, ...props }:
  { as?: T; tone?: keyof typeof tones } & Omit<ComponentPropsWithRef<T>, 'as' | 'tone'>) {
  const Tag: ElementType = as ?? 'p'
  return <Tag className={cn('note', tone && tones[tone], className)} {...props} />
}

/** A link for each place in Settings that a message names. */
export function FixLinks({ text, onClick }: { text: string; onClick?: () => void }) {
  return placesNamed(text).map((place) => <Link key={place.to} to={place.to} onClick={onClick} className="link mt-1 block w-fit">{place.label}</Link>)
}

/** Something failed. */
export function Alert({ children }: { children: ReactNode }) {
  return children ? <Note role="alert" tone="bad" className="appear text-bad">{children}{typeof children === 'string' && <FixLinks text={children} />}</Note> : null
}

/** Something was saved or finished. */
export function Done({ children }: { children: ReactNode }) {
  return children ? <Note role="status" tone="good" className="appear text-good">{children}</Note> : null
}

/** Shown over a 3D place that cannot be drawn. */
export function NoRoom({ what = '3D room' }: { what?: string }) {
  return (
    <p role="alert" data-noroom className="absolute inset-x-5 top-5 border border-warn bg-surface p-4">
      This computer could not start 3D graphics, so the {what} cannot be drawn. Your saved work is safe. Turning on hardware acceleration in your browser and reloading may help. <Without3d />
    </p>
  )
}

export function Loading({ error }: { error?: string }) {
  return <main id="main" className="mx-auto max-w-5xl p-8">{error ? <><Alert>{error}</Alert><p className="mt-3"><Link to="/" className="link">Go to Today</Link></p></> : <Waiting />}</main>
}

export function Difficulty({ level }: { level: number }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-muted" title={`Difficulty ${level} of 4`}>
      <span className="inline-flex gap-0.5" aria-hidden>
        {[1, 2, 3, 4].map((i) => <span key={i} className={cn('h-2 w-2 border border-rule', i <= level && 'border-ink bg-ink')} />)}
      </span>
      {difficultyName(level)}
      <span className="sr-only">, difficulty {level} of 4</span>
    </span>
  )
}
