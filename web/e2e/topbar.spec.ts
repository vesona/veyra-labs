import { expect, test, type Page } from '@playwright/test'

const tab = (page: Page) => page.getByRole('button', { name: /^Show the top bar/ })
const settings = (page: Page) => page.getByRole('banner').getByRole('link', { name: 'Settings' })
// The page glides to a stop.
const scroll = async (page: Page, by: number) => { await page.mouse.wheel(0, by); await page.waitForTimeout(1200) }
const place = (page: Page) => page.evaluate(() => scrollY)

test.beforeEach(async ({ page }) => {
  await page.goto('/learn/routes')
  await expect(page.locator('.lesson-part').first()).toBeVisible()
  await page.waitForTimeout(400)
  await page.mouse.move(600, 400)
})

test('the top bar folds while scrolling down and comes back where the page is', async ({ page }) => {
  await expect(tab(page)).toBeHidden()
  await scroll(page, 900)
  await expect(tab(page)).toBeVisible()
  await expect(tab(page)).toContainText('AI model:')

  const here = await place(page)
  await tab(page).click()
  await expect(tab(page)).toBeHidden()
  expect(await place(page)).toBe(here)
  await page.getByRole('banner').getByRole('button', { name: /^AI model:/ }).click()
  await expect(page.getByRole('dialog', { name: 'AI models' })).toBeVisible()
  // An open list stays, and the bar with it.
  await scroll(page, 200)
  await expect(tab(page)).toBeHidden()
  await page.keyboard.press('Escape')
  await page.mouse.click(600, 400)

  await scroll(page, 200)
  await expect(tab(page)).toBeVisible()
  await scroll(page, -20)
  await expect(tab(page)).toBeVisible()
  await scroll(page, -100)
  await expect(tab(page)).toBeHidden()
})

test('the keyboard reaches the folded top bar', async ({ page }) => {
  await scroll(page, 900)
  const here = await place(page)
  await tab(page).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(tab(page)).toBeHidden()
  await expect(settings(page)).toBeFocused()
  await expect(settings(page)).toBeInViewport()
  expect(await place(page)).toBe(here)
})

test('nothing beside a lesson moves or is covered when the top bar folds', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 900 })
  await page.getByRole('button', { name: 'Open the practice terminal' }).click()
  await page.locator('.partner-tab').click()
  await page.waitForTimeout(1200)
  await page.mouse.move(600, 400)
  await scroll(page, 900)
  await expect(tab(page)).toBeVisible()
  const boxes = () => page.evaluate(() => ['.lesson-parts', '.drawer', '.partner'].map((s) => { const b = document.querySelector(s)!.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round) }))
  const folded = await boxes()
  await tab(page).click()
  await page.waitForTimeout(400)
  expect(await boxes()).toEqual(folded)
  const bar = await page.locator('#masthead').boundingBox()
  for (const [, y] of folded) expect(y).toBeGreaterThanOrEqual(Math.floor(bar!.height))
})
