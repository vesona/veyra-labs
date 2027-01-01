// A mock exam from its start box to its result, and what it leaves on Progress. ExamTests.cs covers the grading.
import { expect, test } from '@playwright/test'

test.afterEach(({ request }) => request.patch('/api/preferences', { data: { system: 'linux' } }))

test('a mock exam: the rules, the task list, a mark kept after a reload, and the result', async ({ page, request }) => {
  test.setTimeout(90_000)
  await request.patch('/api/preferences', { data: { system: 'rocky' } })
  await page.goto('/problems?start=rhcsa-exam-1')
  const box = page.getByRole('dialog')
  await expect(box.getByText(/You have 180 minutes\. The clock starts at once/)).toBeVisible()
  await expect(box.getByText('Walk me through it')).toHaveCount(0)
  await box.getByRole('button', { name: 'Start the exam' }).click()
  await page.waitForURL(/\/attempts\//)
  await expect(page.getByText(/^Connected/)).toBeVisible()

  // Nothing that helps is on the page while it runs.
  await expect(page.getByText(/Time left/)).toBeVisible()
  await expect(page.getByText('One way to do it')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Get a hint' })).toHaveCount(0)

  // The list goes to a task and leaves the keyboard on it, below the clock that stays in view.
  const list = page.getByRole('list', { name: 'Go to a task' })
  await page.getByRole('button', { name: 'Tasks', exact: true }).click()
  await list.getByRole('button', { name: 'Come back to task 20' }).click()
  await list.getByRole('button', { name: /^20/ }).click()
  await expect(list).toHaveCount(0)
  const twentieth = page.getByRole('checkbox', { name: 'Task 20 is done' })
  await expect(twentieth).toBeFocused()
  await expect(twentieth).toBeInViewport()
  const clock = (await page.locator('.exam-clock').boundingBox())!
  await expect.poll(async () => (await twentieth.boundingBox())!.y).toBeGreaterThanOrEqual(clock.y + clock.height)
  await page.getByRole('checkbox', { name: 'Task 1 is done', exact: true }).check()

  await page.reload()
  await expect(page.getByText(/^1 of \d+ ticked, 1 marked$/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Come back to task 20' })).toHaveAttribute('aria-pressed', 'true')

  await page.getByRole('button', { name: 'Hand in' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Hand in' }).click()
  // A tick is the learner's own note. Nothing was done, so nothing passed.
  await expect(page.getByRole('heading', { name: /^0 of \d+ tasks passed$/ })).toBeVisible({ timeout: 40_000 })
  await expect(page.getByText(/^Time used: \d+ of 180 minutes\.$/)).toBeVisible()
  await expect(page.getByText('Read again:').first()).toBeVisible()
  await expect(page.getByText('One way to do it').first()).toBeVisible()

  // Each task counts for its own skill, not all of them for storage.
  await page.goto('/skills')
  const skills = page.locator('section', { has: page.getByRole('heading', { name: 'RHCSA skills' }) })
  for (const skill of ['SELinux', 'Users and groups', 'LVM', 'Scheduled jobs'])
    await expect(skills.getByRole('listitem').filter({ has: page.getByRole('heading', { name: skill, exact: true }) })).toContainText(/0 of \d+ mock exam tasks passed/)
})
