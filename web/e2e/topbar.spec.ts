import { expect, test, type Page } from '@playwright/test'

const bar = (page: Page) => page.getByRole('banner')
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

test('the top bar leaves while scrolling down and comes back where the page is', async ({ page }) => {
  await scroll(page, 900)
  await expect(bar(page)).not.toBeInViewport()
  // Not for a wheel that is turned back a little.
  await scroll(page, -20)
  await expect(bar(page)).not.toBeInViewport()
  await scroll(page, -100)
  await expect(bar(page)).toBeInViewport()

  await bar(page).getByRole('button', { name: /^AI model:/ }).click()
  await expect(page.getByRole('dialog', { name: 'AI models' })).toBeVisible()
  // An open list stays, and the bar with it.
  await page.mouse.move(600, 400)
  await scroll(page, 200)
  await expect(bar(page)).toBeInViewport()
})

test('the mouse at the top edge brings the top bar back until it leaves', async ({ page }) => {
  await scroll(page, 900)
  const here = await place(page)
  // Passing by on the way out of the window is not enough.
  await page.mouse.move(600, 1)
  await page.mouse.move(600, 200)
  await page.waitForTimeout(400)
  await expect(bar(page)).not.toBeInViewport()
  await page.mouse.move(600, 1)
  await expect(bar(page)).toBeInViewport()
  await page.mouse.move(600, 30)
  await page.waitForTimeout(400)
  await expect(bar(page)).toBeInViewport()
  await page.mouse.move(600, 300)
  await expect(bar(page)).not.toBeInViewport()
  expect(await place(page)).toBe(here)
})

test('the keyboard reaches the top bar', async ({ page }) => {
  await scroll(page, 900)
  const here = await place(page)
  await settings(page).focus()
  await expect(settings(page)).toBeInViewport()
  expect(await place(page)).toBe(here)
})

test('the lab partner takes the room of the top bar, and its Close stays free', async ({ page }) => {
  await page.setViewportSize({ width: 1900, height: 900 })
  await page.getByRole('button', { name: 'Open the practice terminal' }).click()
  await page.locator('.partner-tab').click()
  await page.waitForTimeout(1200)
  await page.mouse.move(600, 400)
  const boxes = () => page.evaluate(() => ['.lesson-parts', '.drawer', '.partner', '.pc-foot'].map((s) => { const b = document.querySelector(s)!.getBoundingClientRect(); return [b.x, b.y, b.width, b.bottom].map(Math.round) }))
  await scroll(page, 900)
  await expect(bar(page)).not.toBeInViewport()
  const [parts, drawer, partner, foot] = await boxes()
  expect(partner[1]).toBe(0)

  // Reaching for Close and going too far up does not bring the bar over it.
  const close = page.getByRole('button', { name: 'Close', exact: true })
  const at = (await close.boundingBox())!
  await page.mouse.move(at.x + at.width / 2, 1)
  await page.waitForTimeout(400)
  await expect(bar(page)).not.toBeInViewport()

  await page.mouse.move(600, 400)
  await scroll(page, -100)
  await expect(bar(page)).toBeInViewport()
  await page.waitForTimeout(400)
  const back = await boxes()
  expect(back[0]).toEqual(parts)
  expect(back[1]).toEqual(drawer)
  expect(back[2][1]).toBe(Math.round((await page.locator('#masthead').boundingBox())!.height))
  expect(back[3]).toEqual(foot)
  await close.click()
  await expect(page.locator('.partner-tab')).toBeVisible()
})
