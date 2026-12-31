import { expect, test } from '@playwright/test'
import { contrast, deriveTheme, mix, readTheme, startingFrom, writeTheme, type CustomTheme } from '../src/lib/customTheme'
import { themeIds } from '../src/lib/themes'

// The same numbers every run.
let seed = 7
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
const color = () => `#${Math.floor(random() * 0xffffff).toString(16).padStart(6, '0')}`
const any = (): CustomTheme => ({
  name: 'Random', background: color(), panel: color(), text: color(), linux: color(), windows: color(), rocky: color(),
  operations: color(), strength: Math.floor(random() * 101), bar: random() < 0.5 ? 'filled' : 'plain',
})

/** Every pair of words and ground that the page puts together. */
function tooFaint(theme: CustomTheme, highContrast: boolean) {
  const { vars, terminal } = deriveTheme(theme, highContrast)
  const bad: string[] = []
  const check = (text: string, ground: string, need: number, what: string) => { if (contrast(text, ground) < need) bad.push(`${what} ${text} on ${ground}`) }
  const tint = /(\d+)%/.exec(vars['--head'])
  for (const area of ['linux', 'windows', 'rocky', 'operations']) {
    const accent = vars[`--accent-${area}`]
    const head = tint ? mix(accent, Number(tint[1]) / 100, vars['--surface']) : vars['--sunk']
    for (const ground of [vars['--bg'], vars['--surface'], vars['--sunk'], head]) {
      for (const name of ['--ink', '--muted', '--good', '--warn', '--bad']) check(vars[name], ground, 4.5, name)
      check(accent, ground, 4.5, area)
    }
    check(vars['--on-accent'], accent, 4.5, `on ${area}`)
    // The quieter words of a filled bar (themes.css).
    check(mix(vars['--on-accent'], 0.84, accent), accent, 4.5, `quiet on ${area}`)
  }
  for (const [name, c] of Object.entries(terminal)) if (name !== 'background') check(c, terminal.background, name === 'black' ? 3 : 4.5, `terminal ${name}`)
  for (const name of ['--night-ink', '--night-muted']) check(vars[name], vars['--night-sky'], 4.5, name)
  return bad
}

test('whatever colors are chosen, words stay readable', () => {
  for (let i = 0; i < 3000; i++) {
    const theme = any()
    expect(tooFaint(theme, i % 5 === 0), writeTheme(theme)).toEqual([])
  }
})

test('starting from a built-in theme changes none of its grounds or system colors', () => {
  for (const id of themeIds) {
    const start = startingFrom(id), { vars } = deriveTheme(start)
    expect([vars['--bg'], vars['--surface'], vars['--accent-linux'], vars['--accent-rocky']], id).toEqual([start.background, start.panel, start.linux, start.rocky])
  }
})

test('a shared theme is read as data and nothing else', () => {
  const line = writeTheme(startingFrom('patch'))
  expect(readTheme(line)).toEqual(startingFrom('patch'))
  for (const wrong of [
    '', 'name=x', `${line}; color=#000000`, `${line}; bar=plain`, line.replace('strength=70', 'strength=200'),
    line.replace(/background=#[0-9a-f]{6}/, 'background=red'), line.replace(/panel=#[0-9a-f]{6}/, 'panel=url(https://example.com)'),
    line.replace('bar=filled', 'bar=filled}body{display:none'), 'x'.repeat(500),
  ]) expect(readTheme(wrong), wrong).toBeNull()
})
