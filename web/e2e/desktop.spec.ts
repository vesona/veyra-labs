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

// The page comes from the simulated server, where anyone may write anything. It is drawn and nothing more.
test('a page in the browser runs nothing and cannot lead out of the simulation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }) // the window is at its place at once, for the clicks below
  const { window: web, run } = await desktop(page, 'Web browser')
  await web.getByRole('button', { name: 'Maximize' }).click()
  const outside: string[] = []
  // Only what the page's own rules let through comes here.
  await page.context().route(/outside\.example/, (route) => { outside.push(route.request().url()); return route.abort() })
  const hostile = `<!doctype html><title>x</title><base href="http://outside.example/">
    <meta http-equiv="refresh" content="0;url=http://outside.example/refresh">
    <script>parent.document.title = 'taken'; top.location = 'http://outside.example/script'</script>
    <link rel="stylesheet" href="http://outside.example/style.css"><h1>Hostile</h1>
    <p><a href="javascript:parent.document.title='taken'">code</a> <a href="http://outside.example/new" target="_blank">window</a>
      <a href="http://outside.example/top" target="_top">whole</a></p>
    <svg width="200" height="20"><a xlink:href="http://outside.example/svg" target="_top"><text y="15">drawing</text></a></svg>
    <form action="/found.html" method="get" target="_top"><input name="method" value="post"><input name="submit" value="1"><button>Send</button></form>
    <img src="x" onerror="parent.document.title = 'taken'"><img src="http://outside.example/picture.png">
    <iframe src="http://outside.example/frame"></iframe><iframe srcdoc="<script>top.document.title = 'taken'</script>"></iframe>`
  await run(`mkdir -p /tmp/site && cat > /tmp/site/index.html <<'EOF'\n${hostile}\nEOF`)
  await run(`echo '<!doctype html><h1>Found</h1>' > /tmp/site/found.html`)
  await run(String.raw`printf '[Service]\nExecStart=/usr/bin/python3 -m http.server --directory /tmp/site 8077\n' | sudo tee /etc/systemd/system/site.service && sudo systemctl start site`)
  const title = await page.title(), at = page.url()
  const address = web.getByLabel('Address')
  const inside = web.frameLocator('iframe')
  const back = async () => {
    await address.fill('localhost:8077/index.html')
    await address.press('Enter')
    await expect(inside.getByRole('heading', { name: 'Hostile' })).toBeVisible()
    await expect.poll(() => inside.locator('body').evaluate((body) => body.ownerDocument.readyState)).toBe('complete')
  }
  // By the mouse itself: a click of Playwright's own waits for the refresh that never comes, and the desktop is drawn
  // a little smaller, which it does not reckon with inside a frame.
  const click = async (text: string, button: 'left' | 'middle' = 'left') => {
    const frame = (await web.locator('iframe').boundingBox())!
    const at = await inside.getByText(text, { exact: true }).evaluate((e) => {
      const box = e.getBoundingClientRect(), view = e.ownerDocument.defaultView!
      return { x: (box.x + box.width / 2) / view.innerWidth, y: (box.y + box.height / 2) / view.innerHeight }
    })
    await page.mouse.click(frame.x + at.x * frame.width, frame.y + at.y * frame.height, { button })
  }
  await back()
  await click('code')
  await expect(inside.getByRole('heading', { name: 'Hostile' })).toBeVisible()
  for (const [link, to] of [['window', 'new'], ['whole', 'top'], ['drawing', 'svg']]) {
    await click(link, 'middle')
    await click(link)
    // The simulated server is asked, and it has no way to the outside either.
    await expect(web.getByText('This site can’t be reached')).toBeVisible()
    await expect(address).toHaveValue(`http://outside.example/${to}`)
    await back()
  }
  // Even a link followed before the app hears its click stays here.
  await web.locator('iframe').evaluate((frame: HTMLIFrameElement) => { frame.contentWindow!.location.href = 'http://outside.example/early' })
  await page.waitForTimeout(500)
  await back()
  await click('Send')
  await expect(inside.getByRole('heading')).toHaveText('Found')
  expect([outside, page.context().pages().length, await page.title(), page.url()]).toEqual([[], 1, title, at])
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

test('a window stays in view when the screen gets smaller', async ({ page }) => {
  const { window } = await desktop(page, 'Firewall')
  const wide = page.viewportSize()!.width
  const right = async () => { const box = (await window.boundingBox())!; return box.x + box.width }
  await page.waitForTimeout(600) // it grows into place
  const bar = (await window.locator('.os-bar').boundingBox())!
  // Most of the way off the right edge, as far as dragging allows.
  await page.mouse.move(bar.x + 60, bar.y + 10)
  await page.mouse.down()
  await page.mouse.move(wide - 20, bar.y + 10, { steps: 5 })
  await page.mouse.up()
  expect(await right()).toBeGreaterThan(wide)
  await page.setViewportSize({ width: 900, height: 600 })
  await expect.poll(async () => {
    const box = (await window.boundingBox())!
    return box.x >= 0 && box.x + box.width <= 900 && box.y + box.height <= 600
  }).toBe(true)
})
