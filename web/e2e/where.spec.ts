import { expect, test, type Page } from '@playwright/test'

// Where a problem or project is done. The VM is made up here: its list, whether it is on and whether it has containers.

const lab = { id: 'lab-1', name: 'practice-vm', vmxPath: 'D:\\VMs\\practice-vm.vmx', host: '192.168.20.131', port: 22, user: 'lab', fingerprint: '', os: 'linux' }
const PROJECT = '/projects?start=project-team-folder', PROBLEM = '/problems?start=disk-no-inodes'

async function withVm(page: Page, vm: { running?: boolean; found?: boolean; containers?: boolean }) {
  const { running = true, found = true, containers = true } = vm
  await page.route('**/api/labs', (route) => route.fulfill({ json: [lab] }))
  await page.route('**/api/vms', (route) => route.fulfill({ json: [{ id: lab.id, name: lab.name, running, found, openProblems: 0, problem: '', shutsDownAt: null, baseline: true, networks: ['hostonly'] }] }))
  await page.route('**/api/labs/*/boxes', (route) => route.fulfill({ json: containers }))
}
const chosen = (page: Page) => page.getByLabel('Where to work').locator('option:checked')
const start = (page: Page) => page.getByRole('dialog').getByRole('button', { name: /^Start (project|problem)$/ })

test('a project recommends a VM, and picking the simulator is remembered', async ({ page }) => {
  await withVm(page, {})
  await page.goto(PROJECT)
  await expect(chosen(page)).toContainText('practice-vm')
  await expect(chosen(page)).toContainText('Recommended')
  await expect(start(page)).toBeEnabled()
  await page.getByLabel('Where to work').selectOption('')
  await page.goto(PROBLEM)
  await expect(chosen(page)).toContainText('Simulated server')
})

test('a project does not recommend a VM without containers, or one that is gone', async ({ page }) => {
  await withVm(page, { containers: false })
  await page.goto(PROJECT)
  await expect(chosen(page)).toContainText('Simulated server')
  await withVm(page, { running: false, found: false })
  await page.goto(PROJECT)
  await expect(chosen(page)).toContainText('Simulated server')
})

test('a VM that is off is started first', async ({ page }) => {
  await withVm(page, { running: false })
  await page.goto(PROJECT)
  await expect(page.getByText('practice-vm is off. Start it to work on it.')).toBeVisible()
  await expect(start(page)).toBeDisabled()
})

test('a problem about the whole VM asks first, also with containers', async ({ page }) => {
  await withVm(page, {})
  await page.goto(PROBLEM)
  await expect(start(page)).toBeDisabled()
  await page.getByRole('checkbox', { name: /I approve changing practice-vm/ }).check()
  await expect(start(page)).toBeEnabled()
})
