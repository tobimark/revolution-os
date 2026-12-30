import { BAY_PITCH, RACK, RACK_BLOCKS } from './rack-layout';
import { animationCargo } from './fixtures/animation-cargo';

export interface CargoSlot {
  id: string; warehouse: string; row: number; face: number; block: number; bay: number; level: number; slot: number;
  x: number; z: number; support: number; color: 'carton' | 'cartonLight' | 'cartonGray';
}
export function cargoSlots(warehouse: string): CargoSlot[] {
  return animationCargo(warehouse).map(({ row, face, block, bay, level, slot, position }) => {
    const pattern = row * 31 + block * 17 + face * 11 + bay * 13 + level * 7 + slot * 3;
    return { id: `${warehouse}-${row}-${face}-${block}-${bay}-${level}-${slot}`, warehouse, row, face, block, bay, level, slot,
      x: position.x, z: position.z, support: position.y - RACK.floorY,
      color: pattern % 5 === 0 ? 'cartonGray' : pattern % 3 === 0 ? 'cartonLight' : 'carton' };
  });
}
export const defaultCargo = (warehouse = '02') => cargoSlots(warehouse).find(slot => slot.row === 3 && slot.face === 1 && slot.block === 1 && slot.bay === RACK_BLOCKS[1].bays - 1 && slot.level === RACK.levels.length - 1 && slot.slot === 0)!;
export function slotLabel(slot: CargoSlot) { return `${slot.block ? 'Front' : 'Rear'} · Bay ${String(slot.bay + 1).padStart(2, '0')} · Position ${slot.slot + 1}`; }
export const stageZ = RACK_BLOCKS[1].start + RACK_BLOCKS[1].bays * BAY_PITCH + 5.6;
