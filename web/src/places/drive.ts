/**
 * How the player is walked and turned by anything that is not the mouse and keyboard: a game controller now, a finger
 * on a touch screen later. A device writes here, and every walked place reads it once a frame.
 */
export const drive = {
  /** How far the stick or thumb is pushed: right and forward are positive, each from -1 to 1. */
  side: 0,
  forward: 0,
  run: false,
  /** Turning asked for since the last frame, in radians: right and down are positive. */
  yaw: 0,
  pitch: 0,
}

export const turnBy = (yaw: number, pitch: number) => {
  drive.yaw += yaw
  drive.pitch += pitch
}

/** What was asked for since the last time, which is then forgotten. */
export function takeTurn() {
  const turn = { yaw: drive.yaw, pitch: drive.pitch }
  drive.yaw = drive.pitch = 0
  return turn
}

/** Nobody is walking or turning. */
export function rest() {
  drive.side = drive.forward = drive.yaw = drive.pitch = 0
  drive.run = false
}

export const driven = () => drive.side !== 0 || drive.forward !== 0
