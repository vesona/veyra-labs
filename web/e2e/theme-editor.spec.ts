// The theme editor, used with the keyboard: make a theme, move a slider, save it, take it away and add it back.
import { expect, test } from '@playwright/test'
import { contrast } from '../src/lib/customTheme'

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

const own = 'name=Hard; background=#808080; panel=#7a7a7a; text=#777777; linux=#808080; windows=#888888; rocky=#707070; operations=#999999; strength=50; bar=plain'
for (const [theme, terminalColours] of [['dark', 'theme'], ['sepia', 'theme'], ['custom', 'theme'], ['light', 'contrast']]) {
  test(`every color a program prints can be read: ${theme}, terminal ${terminalColours}`, async ({ page, request }) => {
    await request.patch('/api/preferences', { data: { theme, terminalColours, customTheme: theme === 'custom' ? own : '', system: 'linux' } })
    await page.goto('/learn/file-permissions')
    await page.getByRole('button', { name: 'Open the practice terminal' }).click()
    const terminal = page.getByRole('complementary', { name: 'Practice' }).locator('.xterm')
    await expect(terminal.locator('.xterm-rows')).toContainText('$')
    await terminal.locator('textarea').focus()
    await page.keyboard.type('for i in 30 31 32 33 34 35 36 37 90 91 92 93 94 95 96 97; do echo -e "\\e[${i}mword$i\\e[0m"; done\n')
    await expect(terminal.locator('.xterm-rows')).toContainText('word97')
    const { ground, words } = await terminal.evaluate((screen) => {
      const hex = (color: string) => '#' + color.match(/\d+/g)!.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')
      return {
        ground: hex(getComputedStyle(screen.querySelector('.xterm-scrollable-element') ?? screen).backgroundColor),
        words: [...screen.querySelectorAll('.xterm-rows span')].filter((s) => /^word\d\d/.test(s.textContent)).map((s) => ({ word: s.textContent.trim(), color: hex(getComputedStyle(s).color) })),
      }
    })
    expect(words.length).toBeGreaterThan(14)
    expect(words.filter((w) => contrast(w.color, ground) < 4.5)).toEqual([])
    await request.patch('/api/preferences', { data: { theme: 'system', terminalColours: 'theme', customTheme: '' } })
  })
}
