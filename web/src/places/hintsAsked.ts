/**
 * How many hints have been asked for in a place, by the job's list of them. Putting the phone away does not take them
 * back. A job started again has had none.
 */
export const asked = new Map<string, number>()
export const forgetHints = () => asked.clear()
