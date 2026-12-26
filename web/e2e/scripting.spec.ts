import { expect, test } from '@playwright/test'

test('a script task: what is typed while the script runs is kept', async ({ page, request }) => {
  const attempt = await (await request.post('/api/attempts', { data: { exerciseId: 'script-keep-backups' } })).json()
  // The command's answer is held back until more has been typed.
  let release = () => {}
  const held = new Promise<void>((done) => { release = done })
  await page.route('**/script', async (route) => {
    if (route.request().method() === 'POST' && route.request().postDataJSON().command) await held
    await route.continue()
  })
  await page.goto(`/attempts/${attempt.id}`)
  const editor = page.locator('#script')
  await expect(editor).toBeEnabled()
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/script'))
  await page.getByRole('button', { name: 'Run' }).click()
  await sent
  await editor.pressSequentially('# typed during the run')
  release()
  await expect(page.getByRole('log', { name: 'Output of the last run' })).toContainText('Exit code')
  await expect(editor).toHaveValue(/# typed during the run/)
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  const saved = await (await request.get(`/api/attempts/${attempt.id}/script`)).json()
  expect(saved.text).toContain('# typed during the run')
})
