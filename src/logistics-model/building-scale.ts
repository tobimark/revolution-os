// The original 3.40 m door is the reference for uniform architectural scaling.
export const BUILDING_SCALE = 3 / 3.4;
export const BUILDING = { width: 60 * BUILDING_SCALE, depth: 88 * BUILDING_SCALE, eave: 16.8 * BUILDING_SCALE, ridge: 18.8 * BUILDING_SCALE, gap: 1.5 * BUILDING_SCALE, floorY: 1.28 * BUILDING_SCALE } as const;
