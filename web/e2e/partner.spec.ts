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
