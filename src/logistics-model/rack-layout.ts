// All lengths are metres. These values drive the actual geometry, labels and checks.
import { BUILDING } from './building-scale';
export const RACK = {
  clearSpan: 2.5,
  uprightWidth: .09,
  uprightDepth: .07,
  frameDepth: 1.2,
  footplateDepth: .16,
  height: 8,
  backGap: .3,
  clearAisle: 3.5,
  levels: [0, 1.6, 3.2, 4.8, 6.4],
  pallet: { width: 1, depth: 1.2, height: .15 },
  loadHeight: 1.25,
  floorY: BUILDING.floorY,
  pairs: 8,
  palletsPerBay: 2,
} as const;

export const BAY_PITCH = RACK.clearSpan + RACK.uprightWidth;
export const PAIR_FRAME_DEPTH = 2 * RACK.frameDepth + RACK.backGap;
export const PAIR_LOAD_DEPTH = PAIR_FRAME_DEPTH + Math.max(0, RACK.pallet.depth - RACK.frameDepth);
// With pallets flush to the frame, the footplates project farther than the load.
// Reserve 3.5 m between the actual outermost hardware, including those footplates.
export const PAIR_CLEARANCE_DEPTH = Math.max(PAIR_LOAD_DEPTH, PAIR_FRAME_DEPTH + RACK.footplateDepth - RACK.uprightDepth);
export const ROW_PITCH = PAIR_CLEARANCE_DEPTH + RACK.clearAisle;
export const ROW_CENTERS = Array.from({ length: RACK.pairs }, (_, index) => (index - (RACK.pairs - 1) / 2) * ROW_PITCH);
// The large central gap surrounds the existing column line at Z=0. It leaves
// separate cross-aisles on both sides of those columns rather than placing racks through them.
export const RACK_BLOCKS = [{ start: -33.6, bays: 10 }, { start: 4.5, bays: 8 }] as const;
export const RACK_FRONT_END = RACK_BLOCKS[1].start + RACK_BLOCKS[1].bays * BAY_PITCH;
export const REFERENCE_PERSON_Z = RACK_FRONT_END + 1.6;
export const RACK_CAPACITY = RACK.pairs * 2 * RACK_BLOCKS.reduce((sum, block) => sum + block.bays, 0) * RACK.levels.length * RACK.palletsPerBay;

export function rackFaceCenters(pair: number) {
  const offset = (RACK.frameDepth + RACK.backGap) / 2;
  return [pair - offset, pair + offset];
}

export function rackBayCenter(start: number, bay: number) { return start + (bay + .5) * BAY_PITCH; }

export function palletSlotZ(center: number, slot: number) {
  const gap = (RACK.clearSpan - RACK.palletsPerBay * RACK.pallet.width) / (RACK.palletsPerBay + 1);
  return center - RACK.clearSpan / 2 + gap + RACK.pallet.width / 2 + slot * (RACK.pallet.width + gap);
}
