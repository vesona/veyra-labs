import { publisherOf } from '../lib/publisher'

/** A manual page or an RFC is named too, such as "chmod" or "RFC 5280". */
function sourceName(url: string) {
  const { pathname, hash } = new URL(url)
  const publisher = publisherOf(url)
  if (publisher === 'RFC Editor') return `RFC ${pathname.match(/rfc(\d+)/)?.[1] ?? ''}`
  // A NIST publication is long, so say which one and which page of the file.
  const nist = pathname.match(/(800-\d+)(?:r\d)?\.pdf$/)
  if (publisher === 'NIST' && nist) return `NIST SP ${nist[1]}${hash.replace('#page=', ', page ')}`
  const page = publisher.endsWith('manual') ? pathname.match(/\/([^/]+?)\.\d\w*(\.html)?$/)?.[1] : undefined
  return page ? `${publisher}, ${page}` : publisher
}

/** The page an explanation was checked against. It is extra reading: nothing here needs the internet. */
export default function SourceLink({ url }: { url: string }) {
  // Only a web page is ever made into a link, whatever a lesson or a question says its source is.
  if (!/^https?:\/\//i.test(url)) return null
  return <p className="mt-1 text-sm text-muted">Source: <a className="underline" href={url} target="_blank" rel="noreferrer">{sourceName(url)}</a></p>
}
