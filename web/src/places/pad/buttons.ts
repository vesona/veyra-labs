// The controller's buttons, under the names the settings use, numbered as browsers number them.

export const BUTTONS = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15,
} as const

export type Button = keyof typeof BUTTONS

/** What each is called on screen. */
export const buttonNames: Record<Button, string> = {
  a: 'A', b: 'B', x: 'X', y: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', view: 'View', menu: 'Start',
  ls: 'Left stick press', rs: 'Right stick press', up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right',
}

/** These two always mean the same, so that the menu and the way back can never be lost. */
export const BACK: Button = 'b'
export const MENU: Button = 'menu'
