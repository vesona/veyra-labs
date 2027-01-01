// How the text of lessons and tickets is cut into rows and steps. Nothing may be lost on the way.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { atPrompt, listsOf, rowsOf, taskOf, withList, wordsOf } from '../src/lib/prose'

const content = join(import.meta.dirname, '../../src/VeyraLabs.Api')
const files = (folder: string, end: string) => readdirSync(join(content, folder)).filter((f) => f.endsWith(end))
  .map((f) => ({ name: f, data: JSON.parse(readFileSync(join(content, folder, f), 'utf8')) }))

test('every word of every lesson is still there, in order', () => {
  for (const { name, data } of files('Learning/Content', '.lesson.json')) for (const part of data.parts as { title: string; text: string[] }[])
    expect(rowsOf(part.text).flatMap((r) => r.pieces).join(' '), `${name}: ${part.title}`).toBe(part.text.join(' '))
})

test('a list is a list also where it comes first, and a term that opens a point is a key word', () => {
  expect(withList('- **hard link**: a second name\n- a **plain** point')).toEqual(['', '**hard link**: a second name', 'a **plain** point'])
  expect(withList('Two kinds:\n- one\n- two')).toEqual(['Two kinds:', 'one', 'two'])
  expect(wordsOf(['- **hard link**: a second name\n- a **plain** point'])).toEqual(['hard link'])
})

test('the lines of a here document are not commands', () => {
  expect(atPrompt(['cat > a <<EOF', 'dog', 'EOF', 'cat a'])).toEqual([true, false, false, true])
  expect(atPrompt(["cat <<'END'", 'x', 'END'])).toEqual([true, false, false])
  expect(atPrompt(['crontab - <<< "a line"', 'ls'])).toEqual([true, true])
})

test('a recap takes only the lists of a text', () => {
  expect(listsOf(['Two signs:', '- `>`: write\n- `>>`: add', 'One more:\n- `2>`: errors'])).toEqual(['- `>`: write\n- `>>`: add', '- `2>`: errors'])
})

test('every word of every ticket is still there, in order', () => {
  // Step numbers and the capital at the start of a step are drawn, so only the words count.
  const words = (text: string) => text.toLowerCase().replace(/\bstep \d+:|(^|\s)\d+:/g, ' ').match(/[a-z0-9/_.-]*[a-z0-9]/g)!.filter((w) => w !== 'and')
  for (const { name, data } of files('Exercises/Content', '.exercise.json')) {
    const { intro, steps, after } = taskOf(data.ticket)
    expect(words([...intro, ...steps, ...after].join(' ')), name).toEqual(words(data.ticket))
  }
})

test('numbered requests become steps', () => {
  expect(taskOf('servera needs two things. 1: create the file /etc/a. 2: start it.')).toMatchObject({ intro: ['servera needs two things.'], steps: ['Create the file /etc/a.', 'Start it.'], numbered: true })
  expect(taskOf('1: make the folder. 2: look. This practices folders.')).toMatchObject({ steps: ['Make the folder.', 'Look.'], after: ['This practices folders.'] })
})

test('a hint in a lesson links to the part it names, and the answers chosen so far stay', async ({ page }) => {
  await page.goto('/learn/rhcsa-ssh-keys')
  const first = page.locator('#check').getByRole('radio').first()
  await first.check()
  await page.getByRole('button', { name: 'Show a hint' }).first().click()
  const link = page.locator('#check').getByRole('link', { name: /^part \d$/ }).first()
  const part = (await link.textContent())!.replace(' ', '-')
  await link.click()
  await expect(page).toHaveURL(new RegExp(`#${part}$`))
  await expect(page.locator(`#${part}`)).toBeInViewport()
  await expect(first).toBeChecked()
})
