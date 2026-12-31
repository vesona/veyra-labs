// The two menus: the operating system, and Operations for the work that belongs to none.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

const system = (page: Page) => page.getByRole('button', { name: /^Operating system/ })
const operations = (page: Page) => page.getByRole('group', { name: 'What you are working in' }).getByRole('link', { name: 'Operations' })
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link')
const choose = async (page: Page, name: string) => {
  const list = page.getByRole('list', { name: 'Operating systems' })
  // On a busy computer a page still arriving can take the first press.
  await expect(async () => {
    if (!await list.isVisible()) await system(page).click()
    await expect(list).toBeVisible({ timeout: 500 })
  }).toPass()
  await list.getByRole('button', { name: new RegExp(`^${name}`) }).click()
}
/** Survives as long as the page is not loaded again. */
const mark = (page: Page) => page.evaluate(() => { document.documentElement.dataset.mark = 'kept' })
const kept = (page: Page) => expect(page.locator('html')).toHaveAttribute('data-mark', 'kept')

// The files share one database, and the others expect Linux.
const linux = ({ request }: { request: APIRequestContext }) => request.patch('/api/preferences', { data: { system: 'linux' } })
test.beforeEach(linux)
test.afterEach(linux)

test('each menu has its own tabs, and going back returns to the page that was left', async ({ page }) => {
  await page.goto('/problems')
  await mark(page)
  await operations(page).click()
  await expect(tabs(page)).toHaveText(['Today', 'Places', 'Learn', 'Security', 'Network', 'Bench', 'Cloud', 'Progress'])
  await tabs(page).filter({ hasText: 'Cloud' }).click()
  await page.getByRole('link', { name: 'Back to Linux' }).click()
  await expect(page).toHaveURL(/\/problems$/)
  await expect(tabs(page)).toHaveText(['Today', 'Places', 'Learn', 'Problems', 'Projects', 'Progress'])
  await operations(page).click()
  await expect(page).toHaveURL(/\/operations\/cloud$/)
  await kept(page)
})

test('another system shows only its own work, on the same page and without loading the app again', async ({ page }) => {
  await page.goto('/places')
  const rooms = page.getByRole('heading', { level: 2 })
  await expect(rooms).not.toHaveCount(0)
  await mark(page)
  const linux = await rooms.allInnerTexts()
  await choose(page, 'Windows Server')
  await expect(page.locator('html')).toHaveAttribute('data-area', 'windows')
  await expect(rooms.first()).toHaveText('The clinic')
  expect(linux.filter((name) => name === 'The clinic')).toEqual([])
  await expect(page).toHaveURL(/\/places$/)
  await kept(page)
})

test('from work of one system, choosing another leads to its Today', async ({ page }) => {
  await page.goto('/winserver/starters')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await choose(page, 'Rocky Linux')
  await expect(page).toHaveURL(/localhost:\d+\/$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible()
  await expect(system(page)).toContainText('Rocky Linux')
})

test('Learn and Today put the same lesson forward, and the tab of the work stays lit', async ({ page }) => {
  await page.goto('/learn')
  // The same words head its group in the list once a lesson has been completed, so they are looked for on its sheet.
  const sheet = page.getByRole('article', { name: 'Your first commands' })
  await expect(sheet.getByText('Your next lesson')).toBeVisible()
  await sheet.getByRole('link', { name: 'Read the lesson' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Your first commands' })).toBeVisible()
  await expect(tabs(page).filter({ hasText: 'Learn' })).toHaveAttribute('aria-current')
  await page.goto('/')
  await expect(page.getByRole('main').getByRole('link', { name: 'Your first commands' }).or(page.getByRole('heading', { name: 'Your first commands' })).first()).toBeVisible()
})

test('a number key chooses an answer without a press on the question first', async ({ page }) => {
  await page.goto('/problems?view=questions')
  const choices = page.locator('.choice')
  await expect(choices.first()).toBeVisible()
  await page.keyboard.press('2')
  await expect(choices.nth(1).getByRole('radio')).toBeChecked()
})

/** Work of Rocky Linux by its address: a lesson, a ticket, a project and a question. */
for (const [what, address] of [['a lesson', '/learn/rhcsa-archives'], ['a ticket', '/problems?start=rhcsa-deploy-at'], ['a project', '/projects?start=project-rocky-web-server'],
  ['a question', '/problems?view=questions&id=bank.rocky-mode']]) {
  test(`${what} opened by its address shows the tabs of its own system, also after Operations`, async ({ page }) => {
    await page.goto('/operations/security')
    await expect(tabs(page).filter({ hasText: 'Cloud' })).toBeVisible()
    await page.goto(address)
    await expect(system(page)).toContainText('Rocky Linux')
    await expect(tabs(page)).toHaveText(['Today', 'Places', 'Learn', 'Problems', 'Projects', 'Progress'])
    if (what === 'a ticket' || what === 'a project') await expect(page.getByRole('dialog')).toBeVisible()
  })
}
