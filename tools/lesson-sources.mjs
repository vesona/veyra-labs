// Opens every page named in Learning/lesson-sources.json, reports the ones that fail and writes the page's own title
// for any address that has none yet. Needs a computer that can reach the sites.
//   node tools/lesson-sources.mjs [file]
// A page without a title of its own (a PDF, a text file) is reported: give it one in the file.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const file = process.argv[2] ?? fileURLToPath(new URL('../src/VeyraLabs.Api/Learning/lesson-sources.json', import.meta.url))
const data = JSON.parse(readFileSync(file, 'utf8'))
const urls = [...new Set(Object.values(data.lessons).flat())].sort()

// What a site adds to every title. The page shows the site's name beside the title, so it is left out here.
const suffix = / *(\| (Microsoft Learn|Red Hat Documentation|Microsoft Support)| - (Linux manual page|Microsoft Support|Apple Support.*)|\| CISA| \| NIST)\s*$/
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' }
const decode = (text) => text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, name) => name[0] === '#'
  ? String.fromCodePoint(Number(name[1].toLowerCase() === 'x' ? `0${name.slice(1)}` : name.slice(1))) : entities[name] ?? all)

async function open(url) {
  try {
    const reply = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'Mozilla/5.0 (link check)', 'accept-language': 'en-US,en' } })
    const html = (reply.headers.get('content-type') ?? '').includes('html') ? await reply.text() : ''
    const title = decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim().replace(suffix, '')
    return { url, status: reply.status, title }
  } catch (error) {
    return { url, status: 0, title: '', why: String(error.cause?.code ?? error.name) }
  }
}

const results = []
for (let i = 0; i < urls.length; i += 6) results.push(...await Promise.all(urls.slice(i, i + 6).map(open)))

// A "not found" page has a title too, so only a page that answered is believed.
// A title already in the file is kept, since many are shortened by hand. A new address gets its page's own.
for (const { url, status, title } of results) if (status === 200 && title) data.titles[url] ??= title
const sorted = Object.fromEntries(Object.entries(data.titles).filter(([url]) => urls.includes(url)).sort())
const lines = (entries) => entries.map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n')
writeFileSync(file, `{\n  "lessons": {\n${lines(Object.entries(data.lessons))}\n  },\n  "titles": {\n${lines(Object.entries(sorted))}\n  }\n}\n`)

const failed = results.filter((r) => r.status !== 200)
console.log(`${results.length} pages, ${results.length - failed.length} opened, ${results.filter((r) => r.status === 200 && r.title).length} with a title.`)
for (const r of failed) console.log(`FAILED ${r.status || r.why} ${r.url}`)
for (const r of results) if (r.status === 200 && !data.titles[r.url]) console.log(`NO TITLE ${r.url}`)
