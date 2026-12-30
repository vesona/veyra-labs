/** The security jobs, done by typing: ways that work, and half-right ones that must not pass. This file holds the answers. */
import { expect, test } from '@playwright/test'
import { catalog } from '../src/security/catalog'
import { jobs, verdict } from '../src/security/jobs'
import { findings } from '../src/security/patching'
import { spf, spfCost } from '../src/security/mail'
import { nginxSays } from '../src/security/nginx'
import { publicOf } from '../src/security/senders'
import { newSession, prompt, type as line, type Session } from '../src/security/shell'
import { DOMAIN, readZone } from '../src/security/zone'

const job = (id: string) => jobs.find((j) => j.id === id)!
/** Lines that begin with ! are done with the mouse: the job's own step, a finding's group, or an answer. */
function typed(id: string, text: string, round = 0, from?: Session) {
  let session = from ?? newSession(job(id).start(round))
  const out: string[] = []
  for (const one of text.trim().split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (one === '!step') { session = structuredClone(session); job(id).step.does(session.world); continue }
    const sorted = /^!(\S+) (\S+)$/.exec(one)
    if (sorted) { session = structuredClone(session); session.world.sorted[sorted[1]] = sorted[2]; continue }
    const next = line(session, one)
    session = next.session
    out.push(`${one}`, ...next.out)
  }
  const failed = job(id).tasks.filter((t) => !t.ok(session.world)).map((t) => t.name)
  return { session, out: out.join('\n'), failed, how: verdict(job(id), session.world) }
}
function solves(id: string, text: string, round = 0) {
  const result = typed(id, text, round)
  expect(result.out).not.toMatch(/not simulated|command not found|No such file|Permission denied|ERROR|syntax error|not loaded|failed because/)
  expect(result.failed).toEqual([])
  return result
}
/** Passes everything but these. */
const falls = (id: string, text: string, names: RegExp[], round = 0) => {
  const { failed, out } = typed(id, text, round)
  for (const name of names) expect(failed.some((f) => name.test(f)), `${name} should fail, failed: ${failed.join(' | ') || 'nothing'}\n${out}`).toBe(true)
  expect(failed.length, `failed: ${failed.join(' | ')}`).toBe(names.length)
}
/** Changes a file of the server as somebody in the editor would. */
const edit = (s: Session, path: string, change: (text: string) => string) => { const next = structuredClone(s); const m = next.world.machines[next.at ?? 'desk']; m.files[path].text = change(m.files[path].text); return next }

test('every job starts unfinished, and is listed', () => {
  expect(jobs.map((j) => j.id).sort()).toEqual(catalog.map((c) => c.id).sort())
  for (const j of jobs) for (let round = 0; round < 3; round++) expect(verdict(j, j.start(round)), `${j.id} ${round}`).toBe('broken')
})

/* One evening for updates. */

const sorted = findings.map((f) => `!${f.id} ${f.group}`).join('\n')
const web = 'ssh web-1\nsudo apt update\nsudo apt install apache2\nexit'
const shellServer = 'ssh shell-1\nsudo apt update\nsudo apt full-upgrade -y\nsudo systemctl enable photo-sorter\nsudo reboot'
const rule = 'ssh cache-1\nsudo apt update\nsudo apt install -y redis-server\nsudo ufw allow OpenSSH\nsudo ufw allow from 10.8.0.10 to any port 6379 proto tcp\nsudo ufw enable\ny\nexit'
const word = 'kX93vQ0bTz7Lw2MfR5yHs8Nd'
const password = `ssh cache-1\nsudo apt update\nsudo apt upgrade -y\necho "requirepass ${word}" | sudo tee -a /etc/redis/redis.conf\nsudo systemctl restart redis-server\nexit
ssh web-1\nsudo sed -i 's|redis://|redis://:${word}@|' /etc/marlow/shop.conf\nsudo systemctl restart apache2\nexit`
const patched = (...parts: string[]) => `${sorted}\n${parts.join('\n')}\n!step`

test('updates: a firewall rule or a password, and the database left alone', () => {
  solves('patch', patched(web, shellServer, rule))
  solves('patch', patched(password, web, shellServer))
  // OpenSSH on db-1 alone, with the database held back, is fine too.
  solves('patch', patched(web, shellServer, rule, 'ssh db-1\nsudo apt update\nsudo apt-mark hold postgresql-16\nsudo apt upgrade -y'))
})
test('updates: half-right answers', () => {
  falls('patch', `${web}\n${shellServer}\n${rule}\n!step`, [/right group/])
  falls('patch', patched(web, shellServer, rule).replace('!wget later', '!wget now'), [/right group/])
  falls('patch', patched(web, shellServer.replace('\nsudo reboot', ''), rule), [/really gone/, /after a restart/])
  falls('patch', patched(web, shellServer.replace('full-upgrade', 'install sudo'), rule), [/really gone/, /after a restart/])
  falls('patch', patched(web, shellServer.replace('sudo systemctl enable photo-sorter\n', ''), rule), [/Uploads/])
  falls('patch', patched(web, `${shellServer.replace('enable', 'start')}\nssh shell-1\nsudo systemctl start photo-sorter\nexit`, rule), [/Uploads/])
  falls('patch', patched(web, shellServer, rule, 'ssh db-1\nsudo apt update\nsudo apt upgrade -y'), [/print run/])
  falls('patch', patched(web, shellServer, rule.replace('sudo ufw allow OpenSSH\n', '')), [/office can sign in/])
  falls('patch', patched(web, shellServer, rule.replace('from 10.8.0.10 to any port 6379 proto tcp', '6379/tcp')), [/really gone/, /after a restart/])
  falls('patch', patched(web, shellServer, rule.replace('10.8.0.10', '10.8.0.99')), [/use the shop/])
  falls('patch', patched(web, shellServer, password.replaceAll(word, 'marlow123')), [/really gone/, /after a restart/])
  falls('patch', patched(web, shellServer, password.replace(/\nssh web-1[\s\S]*/, '')), [/use the shop/])
  // A password set in the running program only.
  const running = `ssh cache-1\nsudo apt update\nsudo apt install -y redis-server\nredis-cli config set requirepass ${word}\nexit\n${password.slice(password.indexOf('ssh web-1'))}`
  falls('patch', patched(web, shellServer, running), [/after a restart/, /use the shop/])
  falls('patch', `${patched(web, shellServer)}\n${rule}`, [/saw the result/])
})

/* No update until Thursday. */

const cleaned = (round: number) => ['support-kc|sup_9Lx4|adm_Zt81|customers', 'depot-east|dep_2Vm7|adm_Kq36|parcels'][round].split('|')
const clean = (round = 0) => { const [account, a, b, took] = cleaned(round); return `sudo parceline tokens revoke ${a}\nsudo parceline tokens revoke ${b}\nsudo parceline users remove ${account}\n!taken ${took}` }
const thursday = '!step\nsudo apt update\nsudo apt install -y parceline'
const local = "sudo sed -i 's/0.0.0.0/127.0.0.1/' /etc/parceline/parceline.conf\nsudo systemctl restart parceline"
const TRACKED = '/etc/nginx/sites-enabled/track'
const label = 'location = /admin/api/labels { allow 203.0.113.40; allow 198.51.100.77; deny all; proxy_pass http://127.0.0.1:8080; }'
const admin = 'location /admin { allow 203.0.113.40; deny all; proxy_pass http://127.0.0.1:8080; }'
const shield = (blocks: string, rest: string, round = 0) => {
  const session = edit(typed('unpatched', 'ssh track-1', round).session, TRACKED, (t) => t.replace('    location / {', `    ${blocks}\n    location / {`))
  return typed('unpatched', `sudo nginx -t\nsudo systemctl reload nginx\n${rest}`, round, session)
}
test('no update yet: nginx with the program on this server only, or with ufw', () => {
  for (const round of [0, 1]) expect(shield(`${label}\n${admin}`, `${local}\n${clean(round)}\n${thursday}`, round).failed).toEqual([])
  expect(shield(`${label}\n${admin}`, `sudo ufw allow 22/tcp\nsudo ufw allow 80/tcp\nsudo ufw allow 443/tcp\nsudo ufw --force enable\n${clean()}\n${thursday}`).failed).toEqual([])
})
test('no update yet: half-right answers', () => {
  const names = (blocks: string, rest: string) => shield(blocks, rest).failed.join(' | ')
  // The other port is still open. The update hides that afterwards, but somebody was there in between.
  expect(names(`${label}\n${admin}`, `${clean()}\n${thursday}`)).toMatch(/intruder made/)
  expect(names(`${label}\n${admin}`, clean())).toMatch(/Strangers.*update/)
  expect(names(admin, `${local}\n${clean()}\n${thursday}`)).toBe('Northgate can make labels')
  expect(names(admin.replace('deny', 'allow 198.51.100.77; deny'), `${local}\n${clean()}\n${thursday}`)).toBe('Northgate gets nothing else under /admin')
  expect(names(`${label}\n${admin.replace('allow 203.0.113.40; ', '')}`, `${local}\n${clean()}\n${thursday}`)).toMatch(/^The office/)
  expect(names(`${label}\n${admin}`, `${local}\n${clean().replace(/.*adm_Zt81\n/, '')}\n${thursday}`)).toMatch(/^Nothing the intruder/)
  expect(names(`${label}\n${admin}`, `${local}\n${clean()}\nsudo parceline tokens revoke lbl_7Hq2\n${thursday}`)).toMatch(/own accounts and keys/)
  expect(names(`${label}\n${admin}`, `${local}\n${clean()}\n${thursday}\nsudo rm /var/log/nginx/access.log`)).toMatch(/log is still there/)
  expect(names(`${label}\n${admin}`, `${local}\n${clean().replace('customers', 'nothing')}\n${thursday}`)).toMatch(/what was taken/)
  expect(names('', `${clean()}\n${thursday}`)).toMatch(/intruder made/)
})
/** Asked of a real nginx 1.24 on Ubuntu 24.04, with the program behind it on 127.0.0.1. */
test('nginx chooses a location as the real one does', () => {
  const says = (blocks: string, path: string, from = '192.0.2.55') => nginxSays(`server { listen 80; server_name x; ${blocks} location / { proxy_pass http://127.0.0.1:8080; } }`, from, path, () => true)
  const code = (x: ReturnType<typeof says>) => (typeof x === 'number' ? x : 200)
  for (const path of ['/admin', '/admin/', '/admin/api/users', '//admin/x', '/track/../admin/x']) expect(code(says('location /admin { deny all; }', path)), path).toBe(403)
  expect(code(says('location /admin { deny all; }', '/Admin/x'))).toBe(200)
  expect(code(says('location /admin/ { deny all; }', '/admin'))).toBe(200)
  expect(code(says('location /admin { allow all; }', '/admin/x'))).toBe(404)
  expect(code(says('location ~ ^/admin { return 403; }', '/admin/x'))).toBe(403)
  expect(code(says('deny all; location /admin { allow all; proxy_pass http://127.0.0.1:8080; }', '/admin/x'))).toBe(200)
  expect(code(says('location ^~ /admin/api/labels { proxy_pass http://127.0.0.1:8080; } location ~* ^/admin { deny all; }', '/admin/api/labels'))).toBe(200)
  expect(code(says('location ^~ /admin/api/labels { proxy_pass http://127.0.0.1:8080; } location ~* ^/admin { deny all; }', '/Admin'))).toBe(403)
})

/* Mail. */

const Z = '/etc/bind/db.fernside.example'
const zoneOf = (s: Session) => s.world.machines.mx1.files[Z].text
/** Changes the zone, raises its serial and loads it. */
function zoned(id: string, s: Session, change: (text: string) => string, serial = true) {
  const at = s.at ? s : line(s, 'ssh mx1').session, now = edit(at, Z, (t) => (serial ? change(t).replace(/20270\d{5}/, (n) => String(Number(n) + 1)) : change(t)))
  return typed(id, `sudo named-checkzone ${DOMAIN} ${Z}\nsudo rndc reload`, 0, now).session
}
const key = 'sudo opendkim-genkey -b 2048 -d fernside.example -s jan27 -D /etc/dkimkeys'
const lead = 'ledger._domainkey IN CNAME fernside.dkim.ledgerline.example.\n', bird = 'news IN CNAME return.postbird.example.\n', bird2 = 'bird._domainkey IN CNAME fernside.dkim.postbird.example.\n'
const dmarc = (p: string) => `_dmarc IN TXT "v=DMARC1; ${p}; rua=mailto:dmarc@fernside.example"\n`
const SPF = 'v=spf1 mx ip4:203.0.113.80 -all'

function mailed(o: { spf?: (t: string) => string; dkim?: boolean; bits?: string; more?: string; pay?: boolean; first?: string; last?: string; end?: string } = {}) {
  let s = typed('mail', 'ssh mx1').session
  if (o.dkim !== false) {
    s = typed('mail', `${key.replace('2048', o.bits ?? '2048')}\necho "Domain fernside.example" | sudo tee -a /etc/opendkim.conf\necho "Selector jan27" | sudo tee -a /etc/opendkim.conf\necho "KeyFile /etc/dkimkeys/jan27.private" | sudo tee -a /etc/opendkim.conf\nsudo systemctl restart opendkim`, 0, s).session
    const public_ = s.world.machines.mx1.files['/etc/dkimkeys/jan27.txt'].text
    s = edit(s, Z, (t) => t + public_)
  }
  s = zoned('mail', s, (t) => (o.spf ?? ((x: string) => x.replace('v=spf1 mx ?all', SPF)))(t) + (o.more ?? lead + bird) + dmarc(o.first ?? 'p=none'))
  s = typed('mail', '!step', 0, s).session
  if (o.pay !== false) {
    const record = /p=(\S+)/.exec(s.world.machines.desk.files['/home/you/guides/payloft.txt'].text)![1]
    s = zoned('mail', s, (t) => `${t}payloft._domainkey IN TXT ( "v=DKIM1; k=rsa; p=${record.slice(0, 200)}"\n "${record.slice(200)}" )\n`)
  }
  s = zoned('mail', s, (t) => t.replace(o.first ?? 'p=none', o.last ?? 'p=reject'))
  return typed('mail', o.end ?? '!step', 0, s)
}
test('mail protection: with quarantine or reject, and either way for the newsletter', () => {
  expect(mailed().failed).toEqual([])
  expect(mailed({ last: 'p=quarantine', more: lead + bird2 }).failed).toEqual([])
  expect(mailed({ spf: (t) => t.replace('v=spf1 mx ?all', 'v=spf1 a:mx1.fernside.example ip4:203.0.113.80/32 ~all') }).failed).toEqual([])
})
test('mail protection: half-right answers', () => {
  const names = (o: Parameters<typeof mailed>[0]) => mailed(o).failed.join(' | ')
  expect(names({ dkim: false })).toMatch(/also when it is forwarded.*signing key.*stricter rule/)
  expect(names({ bits: '1024' })).toBe('Your signing key is long enough and only the server can read it')
  expect(names({ spf: (t) => `${t}@ IN TXT "${SPF}"\n` })).toMatch(/website.*SPF record/)
  expect(names({ spf: (t) => t.replace('?all', 'ip4:203.0.113.80 +all') })).toMatch(/Your SPF record/)
  expect(names({ more: bird })).toMatch(/^Invoices/)
  expect(names({ more: lead.replace('example.\n', 'example\n') + bird })).toMatch(/^Invoices/)
  expect(names({ pay: false })).toMatch(/everything else that is yours/)
  expect(names({ last: 'p=none' })).toMatch(/^False mail/)
  expect(names({ last: 'p=reject; t=y' })).toBe('')
  expect(names({ last: 'p=quarantine; t=y' })).toMatch(/^False mail/)
  expect(names({ last: 'p=reject; sp=none' })).toMatch(/^False mail/)
  expect(names({ end: 'dig fernside.example TXT' })).toMatch(/^A week has passed/)
  expect(names({ first: 'p=reject' })).toBe('No real mail was lost on the way there')
})
test('mail protection: a zone whose number was not raised stays on the first server', () => {
  const s = zoned('mail', newSession(job('mail').start(0)), (t) => t + dmarc('p=none'), false)
  const seen = typed('mail', `dig @mx1 _dmarc.${DOMAIN} TXT +short\necho ---\ndig _dmarc.${DOMAIN} TXT +short`, 0, s)
  expect(seen.out.split('---')[0]).toContain('v=DMARC1')
  expect(seen.out.split('---')[2] ?? '').not.toContain('v=DMARC1;')
  expect(typed('mail', 'sudo journalctl -u named', 0, s).out).toContain('may fail to transfer')
})

/** The two halves of the key become two strings of one record. */
const joined = (t: string) => t.replace(/("v=DKIM1; h=sha256[^"]*")\n.*TXT (?=")/, '$1 ')
const repairs: ((t: string, s: Session) => string)[] = [
  (t, s) => t.replace(/^.*mailmango.*\n/m, '').replace(/s2027\._domainkey[\s\S]*?\)\n/, `s2027._domainkey IN TXT ( "v=DKIM1; k=rsa; p=" ${publicOf(s.world.machines.mx1.files['/etc/dkimkeys/s2027.private'].text).match(/.{1,200}/g)!.map((x) => `"${x}"`).join(' ')} )\n`),
  (t) => t.replace('include:spf.crmly.example ', '').replace('ledgerline.example\n', 'ledgerline.example.\n'),
  (t) => joined(t).replace(' aspf=s;', ''),
]
const others: typeof repairs = [
  // The server goes back to the key that DNS still has.
  (t) => t.replace(/^.*mailmango.*\n/m, ''),
  (t) => t.replace('mx include:spf.mailmango.example include:spf.crmly.example', 'ip4:198.51.100.25 ip4:203.0.113.80 include:spf.mailmango.example').replace('ledgerline.example\n', 'ledgerline.example.\n'),
  (t) => joined(t) + bird2,
]
test('bounces: every round has two ways', () => {
  for (const [round, repair] of repairs.entries()) {
    const s = newSession(job('bounces').start(round)), done = typed('bounces', '!step', round, zoned('bounces', s, (t) => repair(t, s)))
    expect(done.failed, `round ${round}`).toEqual([])
    const second = typed('bounces', round ? 'hostname' : "ssh mx1\nsudo sed -i 's/s2027.private/s2025.private/' /etc/opendkim.conf\nsudo systemctl restart opendkim", round)
    expect(typed('bounces', '!step', round, zoned('bounces', second.session, (t) => others[round](t, second.session))).failed, `other way ${round}`).toEqual([])
  }
})
test('bounces: one of two repairs, or a weaker rule, is not enough', () => {
  const after = (round: number, change: (t: string) => string) => typed('bounces', '!step', round, zoned('bounces', newSession(job('bounces').start(round)), change)).failed.join(' | ')
  expect(after(0, (t) => t.replace(/^.*mailmango.*\n/m, ''))).toMatch(/forwarded.*A week/)
  expect(after(1, (t) => t.replace('include:spf.crmly.example ', ''))).toMatch(/Every service/)
  expect(after(1, (t) => t.replace('include:spf.surveyfox.example ', '').replace('ledgerline.example\n', 'ledgerline.example.\n'))).toMatch(/still in use/)
  expect(after(1, (t) => t.replace(' ip4:203.0.113.80 -all', ' -all').replace('v=spf1 ', 'v=spf1 ip4:203.0.113.80 ').replace('ledgerline.example\n', 'ledgerline.example.\n'))).toMatch(/ten lookups/)
  expect(after(2, (t) => t.replace(' adkim=s; aspf=s;', ''))).toMatch(/forwarded/)
  for (const round of [0, 1, 2]) expect(after(round, (t) => t.replace('p=reject', 'p=none'))).toMatch(/strictest rule.*False mail/)
})
test('a zone is read as named-checkzone reads it, and lookups are counted', () => {
  const text = zoneOf(newSession(job('mail').start(0)))
  const wrong = (more: string) => { const z = readZone(text + more); return 'wrong' in z ? z.wrong : '' }
  expect(wrong('')).toBe('')
  expect(wrong(`a IN TXT "${'x'.repeat(256)}"\n`)).toBe('syntax error')
  expect(wrong('a IN TXT "open\n')).toBe('unbalanced quotes')
  expect(wrong('www IN CNAME x.example.\n')).toBe('CNAME and other data')
  expect(wrong('a BLAH x\n')).toBe('unknown class/type')
  expect(wrong('a IN A 10.0.0.300\n')).toBe('bad dotted quad')
  const w = job('bounces').start(1)
  expect(spfCost(w.mail!, DOMAIN)).toBe(11)
  expect(spf(w.mail!, '203.0.113.80', DOMAIN)).toBe('permerror')
  expect(spf(w.mail!, '198.51.100.25', DOMAIN)).toBe('pass')
  expect(prompt(newSession(w))).toBe('you@desk:~$')
})
