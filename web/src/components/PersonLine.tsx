import type { Request } from '../lib/requests'

/** Skin, hair and top of each person, and whether the hair is long. Drawn flat and small, like the rest of the app. */
const LOOKS: Record<string, [skin: string, hair: string, top: string, long?: boolean]> = {
  'Dana Whitfield': ['#d9a98a', '#4a2e22', '#3d5a80', true], 'Alex Reyes': ['#b9805c', '#1f1a17', '#4f6f52'],
  'Lena Ortiz': ['#c8916e', '#2a1c16', '#c9772f', true], 'Noor Haddad': ['#c59a76', '#241a14', '#6d4c7d', true],
  'Tomas Berg': ['#e3b899', '#8a6a3d', '#566573'], 'Imre Kovac': ['#d8ac8c', '#7b7b7b', '#2f4858'],
  Elena: ['#a9744f', '#1d1512', '#8c2f45', true],
}

const Face = ({ name }: { name: string }) => {
  const [skin, hair, top, long] = LOOKS[name] ?? LOOKS['Alex Reyes']
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" className="shrink-0 rounded-full">
      <rect width="44" height="44" fill="var(--sunk)" />
      {long && <path d="M11 20a11 12 0 0 1 22 0v14H11z" fill={hair} />}
      <path d="M7 44c1-9 7-12 15-12s14 3 15 12z" fill={top} />
      <path d="M18 27h8v7h-8z" fill={skin} />
      <circle cx="22" cy="20" r="9.5" fill={skin} />
      <path d={long ? 'M12 20c0-8 4-12 10-12s10 4 10 12c-5-1-8-3-10-7-2 4-5 6-10 7z' : 'M12.5 18c0-7 4-10 9.5-10s9.5 3 9.5 10c-3-3-5-4-9.5-4s-6.5 1-9.5 4z'} fill={hair} />
      <circle cx="18.5" cy="21" r="1.2" fill="#2b1d16" /><circle cx="25.5" cy="21" r="1.2" fill="#2b1d16" />
    </svg>
  )
}

/** What a person of the place says about the next step. */
export default function PersonLine({ from }: { from: Request }) {
  return (
    <figure className="mt-4 flex items-start gap-3">
      <Face name={from.from} />
      <div>
        <blockquote className="reading-face leading-snug">“{from.says}”</blockquote>
        <figcaption className="mt-1 text-sm text-muted"><b className="text-ink">{from.from}</b>, {from.role}</figcaption>
      </div>
    </figure>
  )
}
