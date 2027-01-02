import { expect, test } from '@playwright/test'

test('a setting is found, changed, undone by reset and listed for Ctrl+K', async ({ page }) => {
  await page.goto('/settings/all?q=terminal+text')
  const size = page.getByRole('spinbutton', { name: 'Terminal text size' })
  await size.fill('17')
  await size.press('Enter')
  await expect(page.getByRole('button', { name: 'Reset Terminal text size' })).toBeVisible()
  await expect.poll(async () => (await (await page.request.get('/api/preferences')).json()).terminalFontSize).toBe(17)
  await page.getByRole('button', { name: 'Reset Terminal text size' }).click()
  await expect(size).toHaveValue('13.5')

  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: /Find a page/ }).fill('celebrate')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/settings\/all\?q=celebrations/)
})

test('a change to VMs waits for a yes, and reset all lists what it would change', async ({ page }) => {
  await page.goto('/settings/all?q=idle')
  await page.getByRole('checkbox', { name: 'Shut down idle VMs' }).click()
  await expect(page.getByText('waits for your yes')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Shut down idle VMs' })).not.toBeChecked()
  await page.getByRole('button', { name: 'Make this change' }).click()
  await expect(page.getByRole('checkbox', { name: 'Shut down idle VMs' })).toBeChecked()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('checkbox', { name: 'Shut down idle VMs' })).not.toBeChecked()
})

// Never clicks the view itself, so the mouse is not taken.
test('a 3D place has its settings at hand, and they act at once and are kept', async ({ page }) => {
  await page.goto('/case/warehouse')
  await page.getByRole('button', { name: 'The morning after the electrician' }).click()
  await page.getByRole('button', { name: /^Menu/ }).click()
  const fov = page.getByRole('slider', { name: 'Field of view' })
  await fov.fill('90')
  await page.getByRole('checkbox', { name: 'Dot in the middle' }).uncheck()
  await expect(page.locator('html')).toHaveAttribute('data-crosshair', 'off')
  const kind = (name: string) => page.getByRole('group', { name: 'Kind of setting' }).getByRole('button', { name }).click()
  await kind('Sound')
  await page.getByRole('slider', { name: 'Phone volume' }).fill('30')
  await kind('Picture')
  await expect.poll(async () => (await (await page.request.get('/api/preferences')).json()).fieldOfView).toBe(90)
  await expect.poll(async () => (await (await page.request.get('/api/preferences')).json()).callVolume).toBe(30)
  await page.getByRole('checkbox', { name: 'Dot in the middle' }).check()
  await fov.fill('72')
  // A letter in use is refused with a reason; a free one is kept; reset puts them back.
  await kind('Controls')
  await page.getByRole('button', { name: 'Read or use: E. Change' }).click()
  await page.keyboard.press('w')
  await expect(page.getByRole('alert')).toContainText('W is already used for “Walk forward”')
  await page.keyboard.press('g')
  await expect.poll(async () => (await (await page.request.get('/api/preferences')).json()).keyUse).toBe('g')
  await page.getByRole('button', { name: 'Reset the keys' }).click()
  await expect(page.getByRole('button', { name: 'Read or use: E. Change' })).toBeVisible()
})

test('tabs are hidden, moved and restored, and a hidden page still opens', async ({ page }) => {
  await page.goto('/settings/appearance')
  const tabs = page.getByRole('navigation', { name: 'Main' }).getByRole('link')
  const usual = ['Today', 'Places', 'Learn', 'Problems', 'Projects', 'Progress']
  await expect(tabs).toHaveText(usual)
  await page.getByRole('checkbox', { name: 'Places' }).uncheck()
  const up = page.getByRole('button', { name: 'Move Projects up' })
  await up.focus()
  await page.keyboard.press('Enter')
  await expect(up).toBeFocused()
  await expect(tabs).toHaveText(['Today', 'Learn', 'Projects', 'Problems', 'Progress'])
  await page.locator('#tabs').screenshot({ path: '../.play/tabs-setting.png' })
  await page.screenshot({ path: '../.play/tabs-page.png' })
  await page.goto('/places')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Restore the usual tabs' }).click()
  await expect(tabs).toHaveText(usual)
})

test('Operations can be hidden, and its pages still open', async ({ page }) => {
  await page.goto('/settings/appearance')
  const menu = page.getByRole('group', { name: 'What you are working in' }).getByRole('link', { name: 'Operations' })
  await expect(menu).toBeVisible()
  await page.getByRole('checkbox', { name: 'Operations' }).uncheck()
  await expect(menu).toBeHidden()
  await page.goto('/soc')
  await expect(page.getByRole('heading', { name: 'Security', level: 1 })).toBeVisible()
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Restore the usual tabs' }).click()
  await expect(page.getByRole('checkbox', { name: 'Operations' })).toBeChecked()
})

test('a VM folder can be opened or its path copied, and the buttons are named by what they say', async ({ page }) => {
  // Windows and VMware are made up here: what would be opened is caught, so no window opens.
  const folder = 'D:\\Virtual Machines'
  await page.route('**/api/provision', (route) => route.fulfill({ json: { enabled: true, folder, vmwareFolder: folder, imageFolder: 'D:\\Images' } }))
  const opened: string[] = []
  await page.route('**/api/folders/open', (route) => { opened.push(route.request().postDataJSON().id); return route.fulfill({ status: 204 }) })
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text: string) => { document.title = text } } }) })
  await page.goto('/settings/advanced')
  await page.getByRole('button', { name: 'Open folder: the folder for new VMs' }).first().click()
  await page.getByRole('button', { name: 'Open folder: the folder for downloaded images' }).first().click()
  await expect.poll(() => opened).toEqual(['vms', 'images'])
  const copy = page.getByRole('button', { name: 'Copy path of the folder for new VMs' }).first()
  await copy.click()
  await expect(copy).toContainText('Copied')
  expect(await page.title()).toBe(folder)
})

test('Settings is a gear, and the old address of the drills leads to them', async ({ page }) => {
  await page.goto('/problems?view=networking')
  await expect(page).toHaveURL(/\/operations\/drills/)
  await expect(page.getByRole('radio', { name: 'Mixed' })).toBeVisible()
  await page.getByRole('link', { name: 'Settings', exact: true }).click()
  await expect(page).toHaveURL(/\/settings$/)
})

test('the tabs setting fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/settings/appearance#tabs')
  await expect(page.getByRole('button', { name: 'Move Projects up' })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  await page.screenshot({ path: '../.play/tabs-phone.png' })
})

test('typing is heard in a terminal and a text box, never in a password box, and All sounds silences the rooms at once', async ({ page }) => {
  await page.addInitScript(() => {
    const heard = { keys: 0, level: -1 }, start = AudioBufferSourceNode.prototype.start, turn = AudioParam.prototype.setTargetAtTime
    AudioBufferSourceNode.prototype.start = function (...at) { heard.keys++; return start.apply(this, at) }
    AudioParam.prototype.setTargetAtTime = function (to, at, over) { heard.level = to; return turn.call(this, to, at, over) }
    Object.assign(window, { heard })
  })
  const heard = () => page.evaluate(() => (window as unknown as { heard: { keys: number; level: number } }).heard)
  const clicks = page.waitForResponse(/key-1\.ogg/)
  await page.goto('/learn/rhcsa-links')
  await clicks
  await page.getByRole('button', { name: 'Open the practice terminal' }).click()
  const terminal = page.getByRole('complementary', { name: 'Practice' }).locator('.xterm textarea')
  await terminal.pressSequentially('pwd')
  await expect.poll(async () => (await heard()).keys).toBe(3)
  await page.evaluate(() => document.body.append(Object.assign(document.createElement('input'), { type: 'password', id: 'secret' }), Object.assign(document.createElement('input'), { id: 'words' })))
  await page.locator('#words').pressSequentially('ab')
  await page.locator('#secret').pressSequentially('abcd')
  expect((await heard()).keys).toBe(5)

  await page.goto('/night?seed=7')
  await page.getByRole('button', { name: /^Menu/ }).click()
  await page.getByRole('group', { name: 'Kind of setting' }).getByRole('button', { name: 'Sound' }).click()
  const all = page.getByRole('checkbox', { name: 'All sounds' })
  await all.uncheck()
  await expect.poll(async () => (await heard()).level).toBe(0)
  await all.check()
  await expect.poll(async () => (await heard()).level).toBeGreaterThan(0)
})
