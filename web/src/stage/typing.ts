/**
 * Somebody typing is one arrangement, not four things placed apart: from the desk's edge and the way the person
 * faces come the chair they sit on, the keyboard in front of them, and where their two hands go.
 */
export type V = [number, number, number]

export type Workstation = {
  /** Where the person is, and the way they face: 0 is toward +z. */
  person: [number, number]
  /** Their chair, whose back they sit against. Its arms stop short of the desk. */
  chair: [number, number]
  /** How much higher than usual the chair is set, so that the forearms come in level with the keys; and its seat then. */
  raised: number
  seat: number
  /** How far behind the person the chair's back is. */
  rest: number
  yaw: number
  /** The middle of the keyboard, on the surface it lies on. */
  keyboard: V
  /** Left and right, at the height of the keys. */
  hands: [V, V]
}

/** From the edge of the desk to the middle of the person, and on to the middle of the keyboard. */
const BACK = 0.27, IN = 0.14
/** How far behind the middle of an office chair somebody is who sits back in it. */
export const SITS = 0.06
/** From the middle of the office chair to the front of its back. */
export const CHAIR_BACK = 0.204
/** The keys' height above the surface. */
const KEYS = 0.026

/** `edge` is the point of the desk's edge in front of the person, `top` the height of the surface the keys lie on. */
export function workstation(edge: [number, number], top: number, yaw: number): Workstation {
  const ahead = [Math.sin(yaw), Math.cos(yaw)], across = [Math.cos(yaw), -Math.sin(yaw)]
  const keyboard: V = [edge[0] + ahead[0] * IN, top, edge[1] + ahead[1] * IN]
  const hand = (s: number): V => [keyboard[0] + across[0] * s * 0.09 - ahead[0] * 0.02, top + KEYS, keyboard[2] + across[1] * s * 0.09 - ahead[1] * 0.02]
  const person: [number, number] = [edge[0] - ahead[0] * BACK, edge[1] - ahead[1] * BACK]
  const raised = Math.max(0, top - 0.77)
  return { person, chair: [person[0] + ahead[0] * SITS, person[1] + ahead[1] * SITS], raised, seat: 0.5 + raised, rest: CHAIR_BACK - SITS, yaw, keyboard, hands: [hand(-1), hand(1)] }
}
