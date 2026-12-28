// How far a stick is pushed, turned into how much of the full speed to use.

/** How far a stick has to be pushed before anything happens (0 to 1). Raise it if something drifts by itself. */
const DEAD_ZONE = 0.2
/** A push this far already counts as all the way (0 to 1). */
const FULL_PUSH = 0.95
/** How evenly speed grows with the push. Near 0, small pushes are very slow. At 1 it grows evenly. */
const GENTLE_START = 0.15

/** A stick's two axes as one push: x and y keep their direction, and together are never longer than 1. */
export function push(x = 0, y = 0) {
  const far = Math.hypot(x, y)
  const beyond = Math.min(1, Math.max(0, (far - DEAD_ZONE) / (FULL_PUSH - DEAD_ZONE)))
  if (beyond === 0) return { x: 0, y: 0 }
  const amount = beyond * (GENTLE_START + (1 - GENTLE_START) * beyond)
  return { x: (x / far) * amount, y: (y / far) * amount }
}
