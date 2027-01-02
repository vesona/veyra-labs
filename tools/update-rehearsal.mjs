// "Update now" from start to finish without publishing anything: builds two throwaway versions of the download, signs
// the newer one with a throwaway key, runs the older one and updates it, well and badly. Uses its own folder, data and
// port. Run it on each system a release is for. The web app must be built first (npm run build in web).
//   node tools/update-rehearsal.mjs [--keep] [--port 5197]
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const windows = process.platform === 'win32'
const argument = (name, usual) => { const at = process.argv.indexOf(name); return at < 0 ? usual : process.argv[at + 1] }
const port = Number(argument('--port', 5197))
const address = `http://localhost:${port}`
const [older, newer] = ['0.9.1', '0.9.2']
const program = windows ? 'VeyraLabs.Api.exe' : 'VeyraLabs.Api'
const work = mkdtempSync(join(tmpdir(), 'veyralabs-rehearsal-'))
const [release, installed, data] = ['release', 'installed', 'data'].map((name) => join(work, name))
for (const folder of [release, installed, data]) mkdirSync(folder, { recursive: true })

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: 'inherit', cwd: root, ...options })
  if (done.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${done.status})`)
}

function publish(version) {
  const out = join(work, version)
  console.log(`Building ${version}...`)
  run('dotnet', ['publish', 'src/VeyraLabs.Api', '-c', 'Release', '-v', 'q', '-nologo', '-p:SingleFile=true', '-p:DebugType=none',
    '-p:UpdateRehearsal=true', `-p:Version=${version}`, '-o', out])
  return join(out, program)
}

const environment = { ...process.env, VEYRALABS_REHEARSAL: release, VEYRALABS_DATA: data, VEYRALABS_KEY_PASSPHRASE: randomBytes(24).toString('hex') }
const oldProgram = publish(older)
const newProgram = publish(newer)

// The newer download, packed as a release packs it.
const name = `VeyraLabs-${newer}-${windows ? 'win-x64.zip' : 'linux-x64.tar.gz'}`
const staged = join(work, 'staged', `VeyraLabs-${newer}`)
mkdirSync(staged, { recursive: true })
for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) copyFileSync(join(root, file), join(staged, file))
cpSync(newProgram, join(staged, program))
// Windows has a tar that writes zips; -a picks the kind from the name.
run(windows ? join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', [windows ? '-acf' : '-czf', join(release, name), `VeyraLabs-${newer}`], { cwd: dirname(staged) })
writeFileSync(join(release, 'version.txt'), newer)

const key = join(work, 'throwaway.key')
const tool = (args) => spawnSync('dotnet', ['run', 'tools/release-key.cs', '--', ...args], { cwd: root, env: environment, encoding: 'utf8' })
const made = tool(['make', key])
if (made.status !== 0) throw new Error(made.stdout + made.stderr)
writeFileSync(join(release, 'public-key.txt'), made.stdout.trim().split(/\r?\n/).at(-1))
// 2 says the app does not trust this key, which is right for a throwaway one.
const signed = tool(['sign', key, join(release, name)])
if (signed.status !== 2) throw new Error(signed.stdout + signed.stderr)

copyFileSync(oldProgram, join(installed, program))
const hash = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
const [oldHash, newHash] = [hash(oldProgram), hash(newProgram)]
const archive = join(release, name)
const good = readFileSync(archive)

let app
let said = ''
let cookie = ''
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
async function call(path, method = 'GET', body) {
  const response = await fetch(address + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body && JSON.stringify(body) })
  const text = await response.text()
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`)
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  return text ? JSON.parse(text) : null
}
async function until(what, test, seconds = 150) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(500)) {
    try { const value = await test(); if (value) return value } catch { /* between two programs */ }
  }
  throw new Error(`Timed out waiting: ${what}`)
}
async function start(extra = {}) {
  said = ''
  app = spawn(join(installed, program), [`--urls=${address}`, '--OpenBrowser=false'], { env: { ...environment, ...extra }, stdio: ['inherit', 'pipe', 'inherit'] })
  app.stdout.on('data', (chunk) => { said += chunk; process.stdout.write(chunk) })
  await until('the app to answer', () => call('/api/running'), 60)
  await call('/api/signin', 'POST', { code: readFileSync(join(data, 'sign-in-code.txt'), 'utf8').trim() })
}
async function stop() {
  if (!app || app.exitCode !== null) return
  const gone = new Promise((done) => app.once('exit', done))
  // The waiting old program and the new one it started, and nothing else.
  if (windows) spawnSync('taskkill', ['/pid', String(app.pid), '/t', '/f'])
  else app.kill('SIGTERM')
  await gone
  await until('nothing to be left on the port', () => call('/api/running').then(() => false, () => true), 30)
}
const update = () => call('/api/updates/install', 'POST', { version: newer, confirmed: true })
const failed = () => until('the update to be refused', async () => { const s = await call('/api/updates/install'); return s.stage === 'failed' && s })
function check(condition, what) {
  if (!condition) throw new Error(`FAILED: ${what}`)
  console.log(`ok: ${what}`)
}

try {
  await start()
  await call('/api/preferences', 'PATCH', { rehearsal: 'kept' })
  check((await call('/api/updates/install')).available, 'the published download offers the button')

  const refuses = async (what, damage) => {
    damage()
    await update()
    const state = await failed()
    check(hash(join(installed, program)) === oldHash && !existsSync(join(installed, program.replace(/(\.exe)?$/, '.new$1'))), `${what} is refused, the program unchanged (${state.message})`)
    writeFileSync(archive, good)
  }
  await refuses('a tampered download', () => appendFileSync(archive, 'x'))
  await refuses('a half-finished download', () => truncateSync(archive, Math.floor(statSync(archive).size / 2)))
  const signature = join(release, 'SHA256SUMS.txt.sig')
  const real = readFileSync(signature)
  await refuses('a wrong signature', () => writeFileSync(signature, randomBytes(64).toString('base64')))
  writeFileSync(signature, real)
  await stop()

  await start({ VEYRALABS_REHEARSAL_BROKEN: newer })
  await update()
  const back = await until('the old version to be back', async () => {
    await call('/api/running')
    const state = await call('/api/updates/install')
    return state.stage === 'failed' && state.current === older && state
  })
  check(hash(join(installed, program)) === oldHash, `a new version that does not start is taken out again (${back.message})`)
  await stop()

  await start()
  await update()
  await until('the new version to answer', async () => (await call('/api/running')).current === newer)
  check(hash(join(installed, program)) === newHash, 'the new program is in place')
  check(hash(join(installed, program.replace(/(\.exe)?$/, '.previous$1'))) === oldHash, 'the old one is kept beside it')
  check((await call('/api/preferences')).rehearsal === 'kept', 'progress and the signed-in browser are kept')
  check(existsSync(join(data, 'before-update.db')), 'a copy of the database was made first')
  await until('the old program to see that the new one is well', () => said.includes(`was updated to ${newer}`), 30)
  check(app.exitCode === null, 'the window that started it is still open')
  await stop()
  check(true, 'closing it closes the new program too')

  const previous = join(installed, program.replace(/(\.exe)?$/, '.previous$1'))
  const startsAs = async (file) => { copyFileSync(file, join(installed, program)); await start() }
  await startsAs(newProgram)
  check(hash(previous) === oldHash, 'with the setting on, a later start keeps the previous version')
  await stop()

  // Off, with an update that fails: the way back must still be there.
  rmSync(previous, { force: true })
  await startsAs(oldProgram)
  const keep = (value) => call('/api/settings/apply', 'POST', { changes: { keepPreviousVersion: value } })
  await keep(false)
  await stop()
  await start({ VEYRALABS_REHEARSAL_BROKEN: newer })
  await update()
  await until('the old version to be back again', async () => {
    const state = await call('/api/updates/install')
    return state.stage === 'failed' && state.current === older
  })
  check(hash(join(installed, program)) === oldHash, 'with the setting off, a failed update still goes back')
  await stop()

  await start()
  await update()
  await until('the new version to answer', async () => (await call('/api/running')).current === newer)
  await until('the old program to see that the new one is well', () => said.includes(`was updated to ${newer}`), 30)
  check(hash(previous) === oldHash, 'with the setting off, the previous version is still there during the update')
  await stop()
  await start()
  await until('the previous version to be removed', () => !existsSync(previous), 30)
  check(hash(join(installed, program)) === newHash, 'with the setting off, the next start removes the previous version only')
  check(existsSync(join(data, 'before-update.db')), 'the copy of the database is kept')
  await stop()
  console.log('\nThe rehearsal passed.')
} finally {
  await stop()
  if (process.argv.includes('--keep')) console.log(`Files are in ${work}`)
  else rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 })
}
