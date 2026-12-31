import { expect, test } from '@playwright/test'

test('the bench: cable two servers, watch them talk, pull the cable and go back', async ({ page }) => {
  await page.goto('/bench')
  await page.getByRole('button', { name: /^Switch/ }).click()
  await page.getByRole('button', { name: 'Add or open' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Ubuntu server/ }).click()
  await page.getByRole('button', { name: 'Plug in' }).click()
  await expect(page.getByText('Cable to switch1, port 1')).toBeVisible()
  await page.getByRole('button', { name: 'Add or open' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Ubuntu server/ }).click()
  await page.getByRole('button', { name: 'Plug in' }).click()
  await page.getByRole('textbox', { name: 'Name of the mark' }).fill('cabled')
  await page.getByRole('button', { name: 'Mark this moment' }).click()

  // The second server's terminal asks the first.
  const terminal = page.locator('.bench-terminal:not(.hidden)')
  await expect(terminal.getByText(/^Connected/)).toBeVisible()
  // In a low window the terminal gives way, and does not lie over the lines about the machine.
  await page.setViewportSize({ width: 1464, height: 832 })
  const about = (await page.getByText('To sign in with ssh').boundingBox())!, below = (await terminal.boundingBox())!
  expect(about.y + about.height).toBeLessThan(below.y)
  await terminal.locator('.xterm-screen').click()
  await page.keyboard.type('ping -c 1 10.0.0.20\n')
  await expect(page.getByRole('cell', { name: 'answered' })).toBeVisible()

  await page.getByRole('button', { name: 'Unplug', exact: true }).click()
  await expect(page.getByText('Cable to switch1, port 2')).toBeHidden()
  await page.getByRole('button', { name: /^cabled/ }).click()
  await expect(page.locator('.bench-unit', { hasText: 'web02' })).toBeVisible()

  await page.getByRole('button', { name: 'Look inside' }).click()
  await expect(page.getByRole('region', { name: /^Inside / })).toBeVisible()
  await page.getByRole('button', { name: 'Back to the rack' }).click()

  await page.getByRole('button', { name: 'Clear the rack' }).click()
  await page.getByRole('button', { name: 'Clear it' }).click()
  await expect(page.getByText('The rack is empty.')).toBeVisible()
})
