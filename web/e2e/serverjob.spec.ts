// A job on the practice Windows Server leads on to the next one.
import { expect, test } from '@playwright/test'

test('a passed server job offers the next one', async ({ page }) => {
  await page.goto('/winserver/time')
  const line = page.getByLabel('Command', { exact: true })
  for (const command of ['Set-Service W32Time -StartupType Automatic', 'Start-Service W32Time']) {
    await line.fill(command)
    await line.press('Enter')
  }
  await page.getByRole('button', { name: 'Check my work' }).click()
  const next = page.getByRole('region', { name: 'Next step' })
  await expect(next).toBeInViewport()
  await next.getByRole('link', { name: 'Take this job' }).click()
  await expect(page).not.toHaveURL(/winserver\/time$/)
  await expect(page).toHaveURL(/winserver\//)
})
