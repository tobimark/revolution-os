import { validateInventory, validateRecipe } from './inventory';
import type { GenerationRecipe, InventoryData, Location } from './inventory';

/** Stable PRNG; no time, Math.random(), rendering or network dependency. */
export function seededRandom(seed: string) {
  let state = 2166136261;
  for (const char of seed) { state ^= char.charCodeAt(0); state = Math.imul(state, 16777619); }
  return () => { state += 0x6D2B79F5; let value = Math.imul(state ^ state >>> 15, 1 | state); value ^= value + Math.imul(value ^ value >>> 7, 61 | value); return ((value ^ value >>> 14) >>> 0) / 4294967296; };
}
export function shuffled<T>(input: readonly T[], random: () => number): T[] {
  const result = [...input];
  for (let i = result.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}

/** Occupancy is rounded separately for each warehouse and each location kind. */
export function generateInventory(input: GenerationRecipe, locations: readonly Location[], layoutId: string): InventoryData {
  const recipe = validateRecipe(input);
  const random = seededRandom(recipe.seed);
  const data: InventoryData = {
    schemaVersion: 1, layoutId, source: { name: `生成状态 · ${recipe.seed}`, kind: 'generated', updatedAt: recipe.asOf },
    generation: recipe, products: Array.from({ length: recipe.skuCount }, (_, i) => ({ id: `SKU-G${String(i + 1).padStart(3, '0')}`, name: `测试货品 ${i + 1}`, unit: '件', unitsPerCase: [8, 12, 24][i % 3] })),
    handlingUnits: [], stock: [], changes: [],
  };
  let serial = 0;
  for (const warehouseId of [...recipe.warehouseIds].sort()) for (const kind of ['rack', 'staging'] as const) {
    const candidates = locations.filter(l => l.warehouseId === warehouseId && l.kind === kind && !l.disabled && l.capacity === 1 && l.size.width >= 1 && l.size.depth >= 1.2 && l.size.height >= 1.4).sort((a, b) => a.id.localeCompare(b.id));
    if (!candidates.length) throw new Error(`${warehouseId} 仓没有可生成的${kind === 'rack' ? '货架位' : '暂存位'}`);
    let order = shuffled(candidates, random);
    if (kind === 'staging') order.sort((a, b) => (b.kind === 'staging' ? b.depthIndex : 0) - (a.kind === 'staging' ? a.depthIndex : 0));
    if (kind === 'rack' && recipe.distribution !== 'uniform') {
      // Stable shuffle breaks ties; spatial bias changes occupancy, never the layout.
      order = order.sort((a, b) => recipe.distribution === 'near-doors' ? b.position.z - a.position.z : a.position.z - b.position.z);
    }
    const count = Math.round(candidates.length * (kind === 'rack' ? recipe.occupancyPercent : recipe.stagingPercent) / 100);
    for (const location of order.slice(0, count)) {
      const suffix = String(++serial).padStart(5, '0'), id = `HU-G${suffix}`;
      const product = data.products[Math.floor(random() * data.products.length)];
      data.handlingUnits.push({ id, kind: 'pallet', locationId: location.id, size: { width: 1, depth: 1.2, height: .15 }, loadHeight: 1.25 });
      data.stock.push({ id: `INV-G${suffix}`, handlingUnitId: id, productId: product.id, owner: '生成测试货主', lot: `LOT-G${1 + Math.floor(random() * 6)}`,
        quantity: (4 + Math.floor(random() * 21)) * product.unitsPerCase, unit: product.unit,
        status: random() * 100 < recipe.quarantinePercent ? 'quarantine' : 'available', updatedAt: recipe.asOf });
    }
  }
  return validateInventory(data, locations, layoutId);
}
