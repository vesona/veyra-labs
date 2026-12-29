// The network builder in a real browser: the first job from an empty office to done, and the mouse's own ways.
import { expect, test } from '@playwright/test'

test('the first network job can be watched, tested and finished, and a right click takes a cable out', async ({ page }) => {
  await page.goto('/operations')
  await page.getByRole('link', { name: 'Open the builder' }).click()
  const cables = page.locator('svg.plan [data-link]')
  for (const step of [1, 2, 3]) {
    await expect(page.getByRole('heading', { name: `Step ${step} of 3` })).toBeVisible()
    await page.getByRole('button', { name: 'Show me how' }).click()
    const next = page.getByRole('button', { name: 'Show the next move' })
    while (await next.count()) await next.click()
    await page.getByRole('button', { name: 'Test the network' }).click()
  }
  await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible()

  const before = await cables.count()
  const port = await page.locator('svg.plan .plan-port[data-node="pc1"] rect').boundingBox()
  await page.mouse.click(port!.x + port!.width / 2, port!.y + port!.height / 2, { button: 'right' })
  await expect(cables).toHaveCount(before - 1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(cables).toHaveCount(before)
  await page.getByRole('navigation', { name: 'Back' }).getByRole('link', { name: 'SOC and NOC' }).click()
  await expect(page.getByRole('heading', { name: 'SOC and NOC', level: 1 })).toBeVisible()
})

test('the VLAN job and the routing job can be watched through to done', async ({ page }) => {
  await page.goto('/builder')
  for (const [title, name] of [['A practice with visitors', 'visitors'], ['A second office', 'offices']]) {
    await page.getByRole('navigation', { name: 'Jobs' }).getByRole('link', { name: title }).click()
    await expect(page).toHaveURL(new RegExp(`/builder/network-${name}$`))
    // The job is drawn a moment after the address changes, and the loop below does not wait.
    await expect(page.getByRole('heading', { name: /^Step / })).toBeVisible()
    // "Show me how" goes as far as the step in hand, and testing moves on to the next.
    while (await page.getByRole('heading', { name: /^Step / }).count()) {
      await page.getByRole('button', { name: 'Show me how' }).click()
      const next = page.getByRole('button', { name: 'Show the next move' })
      while (await next.count()) await next.click()
      await page.getByRole('button', { name: 'Test the network' }).click()
    }
    await expect(page.getByRole('heading', { name: 'Done' })).toBeVisible()
  }
})
