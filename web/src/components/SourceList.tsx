import { ExternalLink } from 'lucide-react'
import type { SourcePage } from '../lib/lessons'
import { publisherOf } from '../lib/publisher'

/** A list of pages that something was checked against, each under its title and its site. They open in a new tab,
 * and nothing here needs the internet. A source that is not a web address is never made into a link. */
export default function SourceList({ pages }: { pages: SourcePage[] }) {
  return (
    <ul className="space-y-2.5">
      {pages.filter((page) => /^https:\/\//i.test(page.url)).map(({ url, title }) => (
        <li key={url}>
          <a className="link inline-flex items-baseline gap-1.5" href={url} target="_blank" rel="noreferrer">{title}<ExternalLink size={13} className="self-center" aria-hidden /></a>
          <span className="block text-sm text-muted">{publisherOf(url)}</span>
        </li>
      ))}
    </ul>
  )
}
