/** A timed round of drills: ten questions, scored on how many are right and then on how long they took. */

export const ROUND = 10

/** `ms` counts only the time a question was waiting for its answer, so reading why one was wrong costs nothing. */
export type Round = { asked: number; right: number; ms: number }

export const emptyRound: Round = { asked: 0, right: 0, ms: 0 }

export const answered = (round: Round, correct: boolean, ms: number): Round =>
  finished(round) ? round : { asked: round.asked + 1, right: round.right + (correct ? 1 : 0), ms: round.ms + Math.max(0, ms) }

export const finished = (round: Round) => round.asked >= ROUND

/** More right wins. The clock only separates rounds with the same number right. */
export const beats = (round: Round, best: Round | undefined) =>
  !best || round.right > best.right || (round.right === best.right && round.ms < best.ms)

/** 75 000 ms as 1:15. */
export const clock = (ms: number) => {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
