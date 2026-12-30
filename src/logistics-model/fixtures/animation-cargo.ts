import { RACK_BLOCKS } from '../rack-layout';
import { generateLocations } from '../location-layout';

/** Legacy motion laboratory fixture only. Never presented as business inventory. */
export function animationCargo(warehouse: string) {
  return generateLocations([warehouse]).filter(({ row, block, face, bay, level, slot }) => {
    const pattern = row * 31 + block * 17 + face * 11 + bay * 13 + level * 7 + slot * 3;
    return pattern % 10 < 6 || (row === 3 && block === 1 && bay === RACK_BLOCKS[1].bays - 1);
  });
}
