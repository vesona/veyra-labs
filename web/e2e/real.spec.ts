import { expect, test } from '@playwright/test'

test('a real machine that is off says so, starts from there, and is asked again until it answers', async ({ page }) => {
  // The app's own answer, as it is once the app has made the machine. No machine is needed.
  await page.route('**/api/real/docker-podman', async (route) => {
    const view = await (await route.fetch()).json()
    await route.fulfill({ json: { ...view, setup: 'ready', made: true, machines: ['C:\\VMs\\containers\\containers.vmx'] } })
  })
  let state: 'off' | 'starting' | 'on' = 'off'
  await page.route('**/api/real/docker-podman/power', async (route) => {
    state = 'starting'
    await route.fulfill({ json: {} })
  })
  await page.route('**/api/real/docker-podman/software', (route) => {
    if (state === 'off') return route.fulfill({ json: { lines: [], installing: false, problem: '', signIn: '', off: true } })
    if (state === 'on') return route.fulfill({ json: { lines: [], installing: false, problem: '', signIn: 'ssh student@192.168.40.128', off: false } })
    state = 'on' // it answers the next time
    return route.fulfill({ status: 409, json: { error: 'No address yet.' } })
  })

  await page.goto('/real/docker-podman')
  const software = page.locator('section', { has: page.getByRole('heading', { name: /^Software on/ }) })
  await expect(software.getByText(/ is off\. Start it to see its software\./)).toBeVisible()
  await expect(page.getByText('Or sign in from a terminal')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Restart / })).toHaveCount(0)

  await software.getByRole('button', { name: 'Start the machine' }).click()
  await expect(software.getByText(/ is starting\.$/)).toBeVisible()
  await expect(page.getByText('ssh student@192.168.40.128')).toBeVisible({ timeout: 15_000 })
  await expect(software.getByText(/is starting|is off|No address/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Restart / })).toBeVisible()
})
