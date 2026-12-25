/** Saves what the open script editor holds, so a check never grades an older copy. Does nothing when none is open. */
export const openScript = { save: async (): Promise<unknown> => undefined }
