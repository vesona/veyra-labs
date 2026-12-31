export type Gpu = { name: string; totalMb: number; usedMb: number }

/** A graphics card with little left to give. */
export const cardNearlyFull = (gpus: Gpu[]) => gpus.some((g) => g.usedMb / g.totalMb >= 0.85)
