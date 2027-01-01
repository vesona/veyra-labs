import { expect, test } from '@playwright/test'

test('the lab partner: a failed "Answer again" keeps the earlier answer', async ({ page }) => {
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed: false, local: true, models: [], problem: '', selected: '', current: 'test', ready: true, reason: '', loading: '' } }))
  let asked = 0
  await page.route('**/api/helper/chat', (route) => asked++
    ? route.fulfill({ status: 500, json: { error: 'The model stopped.' } })
    : route.fulfill({ contentType: 'text/plain', body: 'The first answer.' }))
  await page.goto('/')
  await page.getByRole('button', { name: /lab partner/i }).first().click()
  const box = page.getByRole('textbox', { name: 'Ask your lab partner' })
  await box.fill('What is a service?')
  await box.press('Enter')
  await expect(page.getByText('The first answer.')).toBeVisible()
  await page.getByRole('button', { name: 'Answer again' }).click()
  await expect(page.getByText('The model stopped.')).toBeVisible()
  await expect(page.getByText('The first answer.')).toBeVisible()
  await expect(box).toHaveValue('')
})

test('a star turns while the model prepares its answer, and leaves with the first words', async ({ page }) => {
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed: false, local: true, models: [], problem: '', selected: '', current: 'test', ready: true, reason: '', loading: '' } }))
  let answer = () => {}
  const ready = new Promise<void>((go) => { answer = go })
  await page.route('**/api/helper/chat', async (route) => { await ready; await route.fulfill({ contentType: 'text/plain', body: 'The answer.' }) })
  await page.goto('/')
  await page.getByRole('button', { name: /lab partner/i }).first().click()
  const box = page.getByRole('textbox', { name: 'Ask your lab partner' })
  await box.fill('What is a service?')
  await box.press('Enter')
  await expect(page.locator('.working-star')).toBeVisible()
  await expect(page.locator('#ai-waiting')).toHaveText('Thinking…')
  answer()
  await expect(page.getByText('The answer.')).toBeVisible()
  await expect(page.locator('.working-star')).toHaveCount(0)
  await expect(page.locator('#ai-waiting')).toBeEmpty()
})

test('the model menu offers Unload only for a server that can unload', async ({ page }) => {
  let managed = false
  const model = (key: string, loaded: boolean) => ({ key, name: key, sizeMb: 0, embedding: false, instances: loaded ? [key] : [], loadedContext: 0 })
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed, local: true, models: [model('qwen', true), model('gemma', false)], problem: '', selected: '', current: 'qwen', ready: true, reason: '', loading: '' } }))
  const menu = page.getByRole('dialog', { name: 'AI models' })
  for (managed of [false, true]) {
    await page.goto('/')
    await page.getByRole('banner').getByRole('button', { name: /^AI model:/ }).click()
    await expect(menu.getByText('loaded · in use')).toBeVisible()
    await expect(menu.getByText('not loaded')).toBeVisible()
    await expect(menu.getByRole('button', { name: /^(Load|Unload)$/ })).toHaveCount(managed ? 2 : 0)
  }
})

test('"What’s on my screen?" from the phone in a place sends the room and the job, not the phone', async ({ page }) => {
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed: false, local: true, models: [], problem: '', selected: '', current: 'test', ready: true, reason: '', loading: '' } }))
  // As Unsloth answers: it does not say what the model can do.
  await page.route('**/api/ai/capabilities**', (route) => route.fulfill({ json: { model: 'test', known: false, vision: false, thinking: false, contextLength: 0, choices: [], note: '' } }))
  let sent: { screen?: string; picture?: string } = {}
  await page.route('**/api/helper/chat', (route) => { sent = route.request().postDataJSON(); return route.fulfill({ contentType: 'text/plain', body: 'A clinic.' }) })
  await page.goto('/case/win-account-blocked')
  const anyway = page.getByRole('button', { name: 'Try anyway' })
  await expect(anyway.or(page.getByRole('button', { name: 'Go in' }))).toBeVisible()
  if (await anyway.isVisible()) await anyway.click()
  await page.getByRole('button', { name: 'Go in' }).click()
  await page.getByRole('button', { name: /Raise the phone/ }).click()
  const phone = page.getByRole('dialog', { name: 'Work phone' })
  await phone.getByRole('button', { name: 'Partner', exact: true }).click()
  await phone.getByRole('button', { name: 'What’s on my screen?' }).click()
  await expect(phone.getByText('A clinic.')).toBeVisible()
  expect(sent.picture).toMatch(/^data:image\/jpeg;base64,/)
  // Only the place, the job's name and what was last looked at: more words would drown out the picture.
  expect(sent.screen).toMatch(/^A 3D place: .+\nThe job \(the name of their ticket\): Back from leave, locked out(\nLast looked at: .+)?$/)
})

test('the "+" menu holds the extras, and Escape closes it without closing the lab partner', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /lab partner/i }).first().click()
  const partner = page.locator('.partner')
  const short = page.getByRole('button', { name: /^Short answers/ })
  await page.getByRole('button', { name: 'More menu' }).click()
  await expect(short).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(short).toBeHidden()
  await expect(page.getByRole('textbox', { name: 'Ask your lab partner' })).toBeVisible()
  await expect(partner).not.toHaveAttribute('data-mode', 'closed')
})

test('the data hall phone, which stands for no one ticket, sends no job', async ({ page }) => {
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed: false, local: true, models: [], problem: '', selected: '', current: 'test', ready: true, reason: '', loading: '' } }))
  await page.route('**/api/ai/capabilities**', (route) => route.fulfill({ json: { model: 'test', known: false, vision: false, thinking: false, contextLength: 0, choices: [], note: '' } }))
  let sent: { screen?: string } = {}
  await page.route('**/api/helper/chat', (route) => { sent = route.request().postDataJSON(); return route.fulfill({ contentType: 'text/plain', body: 'A data hall.' }) })
  await page.goto('/datacenter')
  const anyway = page.getByRole('button', { name: 'Try anyway' })
  const raise = page.getByRole('button', { name: /Raise the phone/ })
  await expect(anyway.or(page.locator('[data-room]'))).toBeVisible({ timeout: 30_000 })
  if (await anyway.isVisible()) await anyway.click()
  // The briefing is in front first.
  await expect(page.locator('[data-room][data-drawn="true"]')).toBeVisible({ timeout: 60_000 })
  await page.keyboard.press('Escape')
  await raise.click()
  const phone = page.getByRole('dialog', { name: 'Work phone' })
  await phone.getByRole('button', { name: 'Partner', exact: true }).click()
  await phone.getByRole('button', { name: 'What’s on my screen?' }).click()
  await expect(phone.getByText('A data hall.')).toBeVisible()
  expect(sent.screen).toMatch(/^A 3D place: Tidewater Colocation(\nLast looked at: .+)?$/)
})

test('a picture is added, sent with the question and the ones after it, and gone after Clear chat', async ({ page }) => {
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed: false, local: true, models: [], problem: '', selected: '', current: 'test', ready: true, reason: '', loading: '' } }))
  let vision = false
  await page.route('**/api/ai/capabilities**', (route) => route.fulfill({ json: { model: 'test', known: true, vision, thinking: false, contextLength: 0, choices: [], note: '' } }))
  const sent: { picture?: string; added?: boolean }[] = []
  await page.route('**/api/helper/chat', (route) => { sent.push(route.request().postDataJSON()); return route.fulfill({ contentType: 'text/plain', body: `Answer ${sent.length}.` }) })
  await page.goto('/')
  await page.getByRole('button', { name: /lab partner/i }).first().click()
  const box = page.getByRole('textbox', { name: 'Ask your lab partner' })
  const dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGNQaHCAIwbiOABqQw4B6N2gWgAAAABJRU5ErkJggg==', 'base64')
  await page.getByLabel('Picture to add').setInputFiles({ name: 'error.png', mimeType: 'image/png', buffer: dot })
  await expect(page.getByText('The loaded model cannot read pictures.')).toBeVisible()
  await box.fill('What is this?')
  await box.press('Enter')
  await expect(box).toHaveValue('What is this?')
  expect(sent).toHaveLength(0)
  await expect(page.getByRole('button', { name: 'Remove the picture' })).toBeVisible()

  vision = true
  await box.press('Enter')
  await expect(page.getByText('Answer 1.')).toBeVisible()
  await box.fill('And the second line?')
  await box.press('Enter')
  await expect(page.getByText('Answer 2.')).toBeVisible()
  for (const request of sent) expect(request).toMatchObject({ added: true, picture: expect.stringMatching(/^data:image\/jpeg;base64,/) })

  await page.getByRole('button', { name: 'Clear chat' }).click()
  // Pasting does the same as choosing.
  await box.evaluate((element, bytes) => {
    const data = new DataTransfer()
    data.items.add(new File([new Uint8Array(bytes)], 'shot.png', { type: 'image/png' }))
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, [...dot])
  await page.getByRole('button', { name: 'Remove the picture' }).click()
  await box.fill('What is a service?')
  await box.press('Enter')
  await expect(page.getByText('Answer 3.')).toBeVisible()
  expect(sent[2].picture).toBeUndefined()
})

test('the lab partner is told which version of a goal "Try another" has put on the screen', async ({ page }) => {
  await page.route('**/api/ai/models', (route) => route.fulfill({ json: { managed: false, local: true, models: [], problem: '', selected: '', current: 'test', ready: true, reason: '', loading: '' } }))
  const sent: { versions?: string[] }[] = []
  await page.route('**/api/helper/chat', (route) => { sent.push(route.request().postDataJSON()); return route.fulfill({ contentType: 'text/plain', body: `Answer ${sent.length}.` }) })
  await page.goto('/learn/rhcsa-addresses')
  await page.getByRole('button', { name: 'Lab partner', exact: true }).click()
  const box = page.getByRole('textbox', { name: 'Ask your lab partner' })
  await box.fill('Help me with the first goal.')
  await box.press('Enter')
  await expect(page.getByText('Answer 1.')).toBeVisible()
  await page.getByRole('button', { name: 'Try another' }).first().click()
  await box.fill('And now?')
  await box.press('Enter')
  await expect(page.getByText('Answer 2.')).toBeVisible()
  expect(sent[0].versions).toEqual([])
  expect(sent[1].versions).toEqual([expect.stringMatching(/^rhcsa-addresses\.\d+\.\d+=1$/)])
})
