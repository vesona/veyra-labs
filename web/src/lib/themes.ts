/** The page themes. Their full palettes are in index.css; these are what the settings and the terminal need to know. */
export const themes = {
  light: { name: 'Paper', scheme: 'light', panel: '#fdfcf9', paper: '#f6f5f1', sunk: '#eceae3', ink: '#1b201d' },
  white: { name: 'Chalk', scheme: 'light', panel: '#ffffff', paper: '#ffffff', sunk: '#f1f2f0', ink: '#16191a' },
  sepia: { name: 'Sepia', scheme: 'light', panel: '#f7f0e0', paper: '#f0e7d4', sunk: '#e7dcc4', ink: '#2a2216' },
  mist: { name: 'Mist', scheme: 'light', panel: '#f8fafb', paper: '#edf0f3', sunk: '#e1e6eb', ink: '#17202a' },
  dark: { name: 'Night', scheme: 'dark', panel: '#1c1f1b', paper: '#161815', sunk: '#242822', ink: '#e8e6dd' },
  midnight: { name: 'Midnight', scheme: 'dark', panel: '#161c28', paper: '#10151f', sunk: '#1e2635', ink: '#e2e7f0' },
  umber: { name: 'Umber', scheme: 'dark', panel: '#221c17', paper: '#1b1612', sunk: '#2b231c', ink: '#ede4d6' },
  black: { name: 'Black', scheme: 'dark', panel: '#0c0c0c', paper: '#000000', sunk: '#171717', ink: '#e6e6e6' },
  // The themes with color (themes.css). `bar` is the top bar: 'system' where it takes the system's color.
  blueprint: { name: 'Blueprint', scheme: 'dark', panel: '#122b50', paper: '#0c2140', sunk: '#183660', ink: '#edf4ff', bar: '#071730', head: '#1b3d6c', accents: ['#63e2b2', '#74cdff', '#e9aef2', '#ffc56e'],
    terminal: { background: '#071730', foreground: '#e4efff', black: '#5a78a8', red: '#ff9d8c', green: '#63e2b2', yellow: '#ffd25e', blue: '#74b8ff', magenta: '#e9aef2', cyan: '#6fe0ee', white: '#cfe0f8' } },
  wren: { name: 'Wren House', scheme: 'dark', panel: '#113637', paper: '#0c2b2c', sunk: '#184445', ink: '#f8eeda', bar: '#3b2315', head: '#1a4543', accents: ['#7fe0a2', '#93ceff', '#efb4e6', '#ffbf78'],
    terminal: { background: '#081f20', foreground: '#f4e9d2', black: '#5f857f', red: '#ffa48f', green: '#8fe38f', yellow: '#ffca5c', blue: '#93ceff', magenta: '#efb4e6', cyan: '#7fdccb', white: '#e6dcc6' } },
  patch: { name: 'Patch Bay', scheme: 'dark', panel: '#17191f', paper: '#101115', sunk: '#22252e', ink: '#f1f3f8', bar: 'system', head: '#1d3a32', accents: ['#3ddc97', '#4fb8ff', '#f590d4', '#ffa640'],
    terminal: { background: '#0a0b0f', foreground: '#eef1f7', black: '#676e80', red: '#ff8a7a', green: '#3ddc97', yellow: '#ffd147', blue: '#4fb8ff', magenta: '#f590d4', cyan: '#4fe3e0', white: '#d5d9e4' } },
  manual: { name: 'Field Manual', scheme: 'light', panel: '#fff9ec', paper: '#f7ead0', sunk: '#f1ddb4', ink: '#231a0f', bar: 'system', head: '#e0e2cf', accents: ['#096146', '#134f9f', '#82297a', '#963a00'],
    terminal: { background: '#fff6e2', foreground: '#231a0f', black: '#231a0f', red: '#a82510', green: '#1d642b', yellow: '#744800', blue: '#134f9f', magenta: '#82297a', cyan: '#0a5f66', white: '#5d5240' } },
  daylight: { name: 'Daylight', scheme: 'light', panel: '#ffffff', paper: '#dff0f3', sunk: '#d0e9ee', ink: '#0d2531', bar: '#0f2c47', head: '#e6f0ed', accents: ['#006a4e', '#0857c3', '#8e2295', '#944800'],
    terminal: { background: '#f3fbfc', foreground: '#0d2531', black: '#0d2531', red: '#b3261e', green: '#126a33', yellow: '#7a5000', blue: '#0857c3', magenta: '#8e2295', cyan: '#04636f', white: '#4a616b' } },
} as const

/** The quiet themes share their accents: Linux, Windows Server, Rocky Linux and Operations (index.css). */
export const quietAccents = { light: ['#1f5c46', '#22508a', '#6a3f86', '#6a5536'], dark: ['#86c2a2', '#96bbe8', '#cda9e0', '#dcc7a1'] }

export type ThemeId = keyof typeof themes
/** A built-in theme, or the one the learner made (customTheme.ts). */
export type ActiveTheme = ThemeId | 'custom'
export const themeIds = Object.keys(themes) as ThemeId[]
