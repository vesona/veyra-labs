import { expect, test, type Page } from '@playwright/test'

// The desktop's programs work on the machine the terminal is on, so what is done in a window is read back from it.
async function desktop(page: Page, program: string) {
  const attempt = await (await page.request.post('/api/attempts', { data: { exerciseId: 'inventory-firewall-block' } })).json()
  await page.goto(`/attempts/${attempt.id}`)
  await page.getByRole('button', { name: 'Desktop', exact: true }).click()
  const open = async (name: string) => {
    await page.locator('.os-desktop button', { hasText: name }).dispatchEvent('dblclick')
    return page.locator('.os-window.os-front', { hasText: name })
  }
  const window = await open(program)
  const run = async (command: string) => (await (await page.request.post(`/api/attempts/${attempt.id}/desk/run`, { data: { command } })).json()).output as string
  return { window, run, open }
}

test('an account made in Users and groups is on the machine', async ({ page }) => {
  const { window, run } = await desktop(page, 'Users and groups')
  await window.getByLabel('New account').fill('amy')
  await window.getByRole('button', { name: 'Create' }).click()
  await expect(window.getByRole('button', { name: 'amy', exact: true })).toBeVisible()
  expect(await run('getent passwd amy')).toContain('/home/amy')
})

test('a rule added in Firewall is in force and can be saved', async ({ page }) => {
  const { window, run } = await desktop(page, 'Firewall')
  await window.getByLabel('port').fill('9999')
  await window.getByRole('button', { name: 'Add rule' }).click()
  await expect(window.getByRole('listitem').filter({ hasText: 'tcp dport 9999 accept' })).toBeVisible()
  await window.getByRole('button', { name: 'Save for startup' }).click()
  await page.getByRole('dialog', { name: 'Save the rules?' }).getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => run('cat /etc/nftables.conf')).toContain('tcp dport 9999 accept')
})

test('Disks, the browser and the network tools show what the server says', async ({ page }) => {
  const { window: disks, open } = await desktop(page, 'Disks')
  await disks.getByRole('button', { name: 'Folders' }).click()
  await expect(disks.getByRole('button', { name: 'etc/' })).toBeVisible()
  const web = await open('Web browser')
  await expect(web.getByText('This site can’t be reached')).toBeVisible()
  const tools = await open('Network tools')
  await tools.getByLabel('Name or address').fill('localhost')
  await tools.getByRole('button', { name: 'Run' }).click()
  await expect(tools.getByLabel('Result')).toContainText('4 received')
})

test('a form on a page in the browser is sent to the server', async ({ page }) => {
  const { window: web, run } = await desktop(page, 'Web browser')
  await run(`mkdir -p /tmp/site && echo '<!doctype html><h1>Ask</h1><form action="/found.html"><input name="q"><button>Send</button></form>' > /tmp/site/index.html && echo '<!doctype html><h1>Found</h1>' > /tmp/site/found.html`)
  await run(String.raw`printf '[Service]\nExecStart=/usr/bin/python3 -m http.server --directory /tmp/site 8077\n' | sudo tee /etc/systemd/system/site.service && sudo systemctl start site`)
  const address = web.getByLabel('Address')
  await address.fill('localhost:8077/index.html')
  await address.press('Enter')
  const inside = web.frameLocator('iframe')
  await inside.getByRole('textbox').fill('it\'s here')
  await inside.getByRole('textbox').press('Enter')
  await expect(inside.getByRole('heading')).toHaveText('Found')
  await expect(address).toHaveValue('http://localhost:8077/found.html?q=it%27s+here')
})

test('a file is found from Start, and dragged into a folder', async ({ page }) => {
  const { window: files, run } = await desktop(page, 'Files')
  await run('mkdir /home/student/kept && touch /home/student/found-me.txt')
  await files.getByRole('button', { name: 'found-me.txt' }).dragTo(files.getByRole('button', { name: 'kept' }))
  await expect.poll(() => run('ls /home/student/kept')).toContain('found-me.txt')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Search programs and files').fill('found-me')
  await page.getByRole('dialog', { name: 'Start' }).getByRole('button', { name: /found-me/ }).click()
  await expect(page.locator('.os-window.os-front', { hasText: 'Text editor' })).toContainText('found-me.txt')
})

test('a service has a menu of its own', async ({ page }) => {
  const { window: services } = await desktop(page, 'Services')
  await services.getByRole('button', { name: 'ssh.service' }).click({ button: 'right' })
  await expect(page.getByRole('menuitem', { name: 'Restart' })).toBeVisible()
})

test('a name added in Settings is found and replaced in the text editor', async ({ page }) => {
  const { window: settings, run } = await desktop(page, 'Settings')
  await settings.getByLabel('Address').fill('192.168.69.20')
  await settings.getByRole('textbox', { name: 'Name', exact: true }).fill('printer')
  await settings.getByRole('button', { name: 'Add' }).click()
  await expect(settings.getByRole('button', { name: 'Remove 192.168.69.20 printer' })).toBeVisible()
  expect(await run('cat /etc/hosts')).toContain('192.168.69.20 printer')
  await run('echo "one two one" > /home/student/words.txt')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByLabel('Search programs and files').fill('words.txt')
  await page.getByRole('dialog', { name: 'Start' }).getByRole('button', { name: /words/ }).click()
  const editor = page.locator('.os-window.os-front', { hasText: 'Text editor' })
  await editor.getByRole('button', { name: 'Find' }).click()
  await editor.getByRole('textbox', { name: 'Find' }).fill('one')
  await editor.getByRole('button', { name: 'Replace…' }).click()
  await editor.getByLabel('Replace with').fill('six')
  await editor.getByRole('button', { name: 'Replace all' }).click()
  await expect(editor.getByLabel('Contents of words.txt')).toHaveValue('six two six\n')
  await editor.getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => run('cat /home/student/words.txt')).toContain('six two six')
})

test('a project is checked without leaving its desktop, and Ctrl+K finds there', async ({ page }) => {
  const attempt = await (await page.request.post('/api/attempts', { data: { exerciseId: 'project-status-page' } })).json()
  await page.goto(`/attempts/${attempt.id}`)
  await page.getByRole('button', { name: 'Open the desktop' }).click()
  const brief = page.locator('[data-window=brief]')
  await brief.getByRole('button', { name: 'Check progress' }).click()
  await expect(brief.getByRole('status')).toContainText('met when last checked')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog', { name: 'Start' })).toBeVisible()
})
