/** Incidents: one right way, another right way and a wrong way for each. The score reads what was done, not the order. */
import { expect, test } from '@playwright/test'
import { act, end, report, start, wait, type Incident, type Run } from '../src/noc/incidents/engine'
import { INCIDENTS } from '../src/noc/incidents/index'

const incident = (id: string) => INCIDENTS.find((i) => i.id === id)!
/** Each step is an action, what was picked for it, or `wait:12` to wait until that minute. */
function play(id: string, ...steps: (string | [string, ...string[]])[]) {
  const it: Incident = incident(id)
  let run: Run = start(it)
  for (const step of steps) {
    const [name, ...picked] = typeof step === 'string' ? [step] : step
    if (name.startsWith('wait:')) { while (run.minute < Number(name.slice(5))) run = wait(it, run); continue }
    const before = run.acted
    run = act(it, run, name, picked)
    expect(run.acted, `${id}: ${name} was not offered at minute ${run.minute}`).toBe(before + 1)
  }
  return { run, ...report(it, run) }
}

test('every incident is out of 100, and one only watched scores nothing', () => {
  for (const it of INCIDENTS) {
    let run = start(it)
    while (run.minute < it.length) run = wait(it, run)
    const { results, score } = report(it, run)
    expect(results.reduce((a, r) => a + r.of, 0), it.id).toBe(100)
    expect(score, it.id).toBe(0)
    expect(act(it, run, it.acts[0].id)).toBe(run)
  }
})

test('finishing early does not hide what happens next', () => {
  const it = incident('flapping')
  const { run } = play('flapping', ['dana', 'honest'])
  const done = end(it, run)
  expect(done.minute).toBe(it.length)
  expect(done.lost).toBeGreaterThan(150)
  expect(report(it, done).results[0].points).toBe(0)
})

test.describe('flapping line', () => {
  const ticket: [string, ...string[]] = ['provider', 'circuit', 'times']
  const note: [string, ...string[]] = ['handover', 'times', 'line', 'ref', 'next']

  test('move early, give the provider evidence', () => {
    expect(play('flapping', 'history', 'backup', ticket, ['dana', 'honest'], note).score).toBe(100)
  })
  test('stay on the main line with a check, and move at the long drop', () => {
    expect(play('flapping', 'history', ticket, ['dana', 'honest'], 'watch', note, 'wait:38', 'backup').score).toBe(100)
  })
  test('call it a blip, restart and turn the shut port on', () => {
    const wrong = play('flapping', 'reboot', 'port', ['provider', 'broken'], ['dana', 'fine'], 'wait:60')
    expect(wrong.score).toBeLessThan(20)
    expect(wrong.run.lost).toBeGreaterThan(150)
  })
})

test.describe('large transfers stall', () => {
  const proof: [string, ...string[]] = ['provider', 'change', 'ping', 'sizes']

  test('clamp the segment size and give the provider proof', () => {
    expect(play('blackhole', 'ping', 'try', ['size', '1472'], ['clamp', '1360'], proof, ['tell', 'honest'], ['tell', 'works'], 'record').score).toBe(100)
  })
  test('carry the work on the backup line, or a smaller packet on the server', () => {
    expect(play('blackhole', 'backup', ['tell', 'honest'], 'main', ['mtu', '1400'], ['size', '1472'], proof, ['tell', 'works'], 'record').score).toBe(100)
    expect(play('blackhole', 'backup', ['tell', 'honest'], 'main', ['size', '1472'], proof, 'backup', ['tell', 'works'], 'record').score).toBe(100)
  })
  test('ping, restart and blame the server', () => {
    const wrong = play('blackhole', 'ping', 'server', 'firewall', ['clamp', '1460'], ['provider', 'ping'], ['tell', 'network'], 'wait:90')
    expect(wrong.score).toBeLessThan(15)
  })
})

test.describe('the new name', () => {
  test('clear the resolver, then the PCs', () => {
    expect(play('newname', 'soa', 'resolver', 'pcs', ['tell', 'fixed'], ['note', 'order']).score).toBe(100)
  })
  test('send people to the old page and wait it out', () => {
    expect(play('newname', 'soa', ['tell', 'old'], ['note', 'order'], 'wait:30').score).toBe(100)
  })
  test('saying it is fixed before it is earns nothing for the message', () => {
    const early = play('newname', 'soa', 'pcs', 'resolver', ['tell', 'fixed'], 'wait:30')
    expect(early.results[2].points).toBe(0)
  })
  test('PCs first does nothing, and adding the record again makes it longer', () => {
    const wrong = play('newname', 'pcs', 'readd', 'web', ['tell', 'soon'], ['note', 'blame'], 'wait:20')
    expect(wrong.score).toBeLessThan(15)
    expect(wrong.run.lost).toBeGreaterThan(48)
  })
})

test.describe('the warehouse goes dark', () => {
  const all: [string, ...string[]] = ['handover', 'what', 'done', 'open', 'who', 'next']

  test('look, restore, declare and hand over', () => {
    expect(play('dark', ['declare', 'major'], ['tell', 'time'], 'look', 'wall', 'services', 'port', ['back', 'open'], all, 'ack').score).toBe(100)
  })
  test('paper first, then power', () => {
    expect(play('dark', 'look', ['declare', 'major'], ['tell', 'time'], 'paper', 'wall', 'services', 'port', ['back', 'open'], all, 'ack').score).toBe(100)
  })
  test('plug in blind, call it minor and leave a thin note', () => {
    const wrong = play('dark', ['tell', 'vague'], 'wall', ['declare', 'minor'], ['handover', 'what'], 'ack')
    expect(wrong.score).toBeLessThan(25)
    expect(wrong.run.facts.acked).toBe(false)
  })
})

test('dark: the cabinet cannot be checked for danger after it has been plugged in', () => {
  const late = play('dark', 'wall')
  expect(act(incident('dark'), late.run, 'look')).toBe(late.run)
  expect(late.results[1].points).toBe(0)
})

test('flapping: times and a reference count only once you have them', () => {
  const blind = play('flapping', ['provider', 'circuit', 'times'], ['handover', 'times', 'line', 'next'])
  expect(blind.results[1].points).toBe(10)
  expect(blind.run.facts.handover).toEqual(['line', 'next'])
  expect(play('flapping', 'history', ['handover', 'times', 'ref']).run.facts.handover).toEqual(['times'])
})

test('a restart counts the people it stops', () => {
  // Eight people for five minutes, the drop inside them not counted twice.
  expect(play('flapping', 'reboot').run.lost).toBe(5 * 8)
  const waited = play('blackhole', 'try', 'try', 'try').run.lost
  expect(play('blackhole', 'server').run.lost).toBe(waited + 6 * 4)
})

test('blackhole: the first row is scored on the time people lost', () => {
  const back = play('blackhole', 'backup', 'main', ['size', '1472'], ['provider', 'sizes'], 'wait:60')
  expect(back.run.lost).toBeGreaterThan(210)
  expect(back.results[0].points).toBe(15)
})

test.describe('what a blind play found', () => {
  const said = (run: Run) => run.log.map((l) => l.text).join('\n')

  test('blackhole: word that it works, before Theo chases, is enough', () => {
    const fixed: [string, ...string[]][] = [['size', '1472'], ['clamp', '1360']]
    expect(play('blackhole', ...fixed, ['tell', 'works']).results[4].ok).toBe(true)
    expect(play('blackhole', ...fixed, 'wait:21', ['tell', 'works']).results[4].ok).toBe(false)
    expect(play('blackhole', ['tell', 'restart'], ...fixed, ['tell', 'works']).results[4].ok).toBe(false)
  })
  test('blackhole: taking the limit off again says so', () => {
    const { run } = play('blackhole', ['clamp', '1360'], ['clamp', '1460'])
    expect(run.log.at(-1)!.text).toContain('is gone')
    expect(play('blackhole', ['clamp', '1360'], 'server').run.log.at(-1)!.text).toContain('works as before')
  })
  test('newname: nslookup does not read the hosts file', () => {
    expect(play('newname', 'hosts', 'lookup').run.log.at(-1)!.text).toContain('Non-existent domain')
    expect(play('newname', 'resolver', 'hosts', 'lookup').run.log.at(-1)!.text).toContain('nslookup answers')
  })
  test('dark: nobody says it is down once it is back', () => {
    const { run } = play('dark', 'wall', 'wait:20')
    expect(said(run)).not.toContain('cannot see the warehouse')
    expect(said(run)).not.toContain('standing about')
    expect(said(run)).toContain('no labels are coming out')
    expect(act(incident('dark'), run, 'tell', ['time'])).toBe(run)
  })
  test('dark: Sam does not take over a fault nobody has looked at', () => {
    const note: [string, ...string[]] = ['handover', 'what', 'done', 'open', 'who', 'next']
    expect(play('dark', note, 'ack').run.facts.acked).toBe(false)
    expect(play('dark', 'look', note, 'ack').run.facts.acked).toBe(true)
  })
})
