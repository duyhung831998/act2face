/** The shoppers' species, in the order a look numbers them. */
export const CAST_IDS = ['cat', 'rabbit', 'frog', 'duck', 'panda', 'pig', 'croc', 'buffalo', 'elephant', 'durian', 'carton', 'pineapple'] as const;
/** Clothes in the five shop colours (red, yellow, green, purple, cream) that would melt into the head above them. */
export const CLASH: Partial<Record<(typeof CAST_IDS)[number], number>> = { rabbit: 3, frog: 2, duck: 1, panda: 4, carton: 4, pineapple: 1, durian: 1, cat: 3, buffalo: 3 };
