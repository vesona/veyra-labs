// The theme editor, used with the keyboard: make a theme, move a slider, save it, take it away and add it back.
import { expect, test } from '@playwright/test'

test('a theme of one’s own is made, saved and shared', async ({ page, request }) => {
  await request.patch('/api/preferences', { data: { theme: 'dark', customTheme: '', savedThemes: '', system: 'linux' } })
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: 'Make your own' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'custom')
  const background = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--bg'))

  // The page itself changes as a slider moves.
  const before = await background()
  await page.getByRole('slider', { name: 'Background brightness' }).focus()
  await page.keyboard.press('PageUp')
  await expect.poll(background).not.toBe(before)

  await page.getByRole('textbox', { name: 'Name' }).fill('Harbor')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Saved “Harbor”.')).toBeVisible()
  await expect.poll(async () => (await (await request.get('/api/preferences')).json() as { savedThemes: string }).savedThemes).toContain('name=Harbor; ')
  const line = (await (await request.get('/api/preferences')).json() as { savedThemes: string }).savedThemes

  // Kept after loading the page again, then deleted and added back from the shared line.
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'custom')
  await page.getByRole('button', { name: 'Delete Harbor' }).click()
  await page.getByRole('textbox', { name: 'Add a theme someone shared' }).fill('name=Bad; background=red')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(/^That is not a theme/)).toBeVisible()
  await page.getByRole('textbox', { name: 'Add a theme someone shared' }).fill(line)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText(/^Loaded “Harbor”/)).toBeVisible()

  // A built-in theme takes all of it off again.
  await page.getByRole('radio', { name: 'Night', exact: true }).press('Space')
  await expect.poll(background).toBe('')
  await request.patch('/api/preferences', { data: { theme: 'system', customTheme: '', savedThemes: '' } })
})
