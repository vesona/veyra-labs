// How the text of lessons and tickets is cut into rows and steps. Nothing may be lost on the way.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { rowsOf, taskOf } from '../src/lib/prose'

const content = join(import.meta.dirname, '../../src/VeyraLabs.Api')
const files = (folder: string, end: string) => readdirSync(join(content, folder)).filter((f) => f.endsWith(end))
  .map((f) => ({ name: f, data: JSON.parse(readFileSync(join(content, folder, f), 'utf8')) }))

test('every word of every lesson is still there, in order', () => {
  for (const { name, data } of files('Learning/Content', '.lesson.json')) for (const part of data.parts as { title: string; text: string[] }[])
    expect(rowsOf(part.text).flatMap((r) => r.pieces).join(' '), `${name}: ${part.title}`).toBe(part.text.join(' '))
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
})
