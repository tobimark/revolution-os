/** Business records only: no React, Three.js or animation dependencies. */
interface LocationBase {
  id: string;
  code: string;
  warehouseId: string;
  position: { x: number; y: number; z: number };
  size: { width: number; depth: number; height: number };
  capacity: number;
  disabled: boolean;
  source: string;
}
export interface RackLocation extends LocationBase {
  kind: 'rack'; rackId: string;
  row: number; face: number; block: number; bay: number; level: number; slot: number;
}
export interface StagingLocation extends LocationBase {
  kind: 'staging'; areaId: string; doorId: string; slot: number;
  lane: number; depthIndex: number; accessFrom: 'warehouse';
}
export type Location = RackLocation | StagingLocation;
export interface StagingArea {
  id: string; warehouseId: string; doorId: string; doorNumber: number; name: string;
  position: { x: number; y: number; z: number }; size: { width: number; depth: number };
  capacity: number; locationIds: string[];
}
export interface GenerationRecipe {
  version: 1; seed: string; warehouseIds: string[]; asOf: string;
  occupancyPercent: number; stagingPercent: number; skuCount: number;
  distribution: 'uniform' | 'near-doors' | 'rear-heavy'; quarantinePercent: number;
}
export interface Product { id: string; name: string; unit: string; unitsPerCase: number }
export interface HandlingUnit {
  id: string;
  kind: 'pallet' | 'container';
  locationId: string | null;
  transit?: { runId: string; taskId: string; resourceId: string; fromId: string; toId: string };
  size: { width: number; depth: number; height: number };
  loadHeight: number;
}
export interface Stock {
  id: string; handlingUnitId: string; productId: string; owner: string; lot: string;
  quantity: number; unit: string; status: 'available' | 'quarantine'; updatedAt: string;
}
export interface DataChange {
  at: string; action: 'move' | 'quantity'; entityId: string; before: string; after: string;
}
export interface InventoryData {
  schemaVersion: 1 | 2;
  layoutId: string;
  source: { name: string; kind: 'sample' | 'unverified' | 'generated'; updatedAt: string };
  products: Product[];
  handlingUnits: HandlingUnit[];
  stock: Stock[];
  changes: DataChange[];
  generation?: GenerationRecipe;
}
export type EntitySelection = { kind: 'location' | 'handlingUnit' | 'rack' | 'stagingArea'; id: string };

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function object(value: unknown, label: string): Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value), `${label} 必须是对象`);
  return value as Record<string, unknown>;
}
function word(value: unknown, label: string): asserts value is string {
  check(typeof value === 'string' && value.trim().length > 0 && value.length <= 240, `${label} 不能为空或过长`);
}
function number(value: unknown, label: string, minimum = 0): asserts value is number {
  check(typeof value === 'number' && Number.isFinite(value) && value >= minimum && value <= 1e12, `${label} 必须是有效的${minimum > 0 ? '正数' : '非负数'}`);
}
function timestamp(value: unknown, label: string) {
  word(value, label);
  check(/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)), `${label} 必须包含日期、时间与时区`);
}
function records(value: unknown, label: string) {
  check(Array.isArray(value) && value.length <= 50000, `${label} 必须是数组，最多 50,000 条`);
  return value.map((row, i) => object(row, `${label}[${i}]`));
}
function unique(rows: Record<string, unknown>[], label: string) {
  const ids = new Set<string>();
  for (const row of rows) { word(row.id, `${label}.id`); check(!ids.has(row.id), `${label} 编号重复：${row.id}`); ids.add(row.id); }
}

export function validateRecipe(input: unknown): GenerationRecipe {
  const recipe = object(input, '生成参数'); check(recipe.version === 1, '不支持的生成器版本');
  word(recipe.seed, '随机种子'); timestamp(recipe.asOf, '快照时间');
  check(Array.isArray(recipe.warehouseIds) && recipe.warehouseIds.length > 0 && recipe.warehouseIds.length <= 3, '请选择生成范围');
  check(recipe.warehouseIds.every(id => ['01', '02', '03'].includes(id)) && new Set(recipe.warehouseIds).size === recipe.warehouseIds.length, '生成范围包含未知或重复仓库');
  for (const key of ['occupancyPercent', 'stagingPercent', 'quarantinePercent']) { number(recipe[key], key); check((recipe[key] as number) <= 100, `${key} 不能超过 100%`); }
  number(recipe.skuCount, 'SKU 数量', 1); check(Number.isInteger(recipe.skuCount) && recipe.skuCount <= 100, 'SKU 数量须为 1–100 的整数');
  check(['uniform', 'near-doors', 'rear-heavy'].includes(String(recipe.distribution)), '未知存储分布方式');
  return { version: 1, seed: recipe.seed, warehouseIds: [...recipe.warehouseIds] as string[], asOf: recipe.asOf as string,
    occupancyPercent: recipe.occupancyPercent as number, stagingPercent: recipe.stagingPercent as number,
    skuCount: recipe.skuCount, distribution: recipe.distribution as GenerationRecipe['distribution'], quarantinePercent: recipe.quarantinePercent as number };
}

/** Validate the whole candidate before replacing any current data. Layout is authoritative. */
export function validateInventory(input: unknown, locations: readonly Location[], layoutId: string): InventoryData {
  const data = object(input, '数据');
  check(data.schemaVersion === 1 || data.schemaVersion === 2, '不支持的数据版本（需要 schemaVersion: 1 或 2）');
  check(data.layoutId === layoutId, '布局版本不匹配，不能将库存映射到当前货架');
  const source = object(data.source, 'source'); word(source.name, '来源名称'); timestamp(source.updatedAt, '来源更新时间');
  check(source.kind === 'sample' || source.kind === 'unverified' || source.kind === 'generated', '来源类型必须是 sample、generated 或 unverified');
  const products = records(data.products, 'products'), units = records(data.handlingUnits, 'handlingUnits'), stock = records(data.stock, 'stock');
  unique(products, '货品'); unique(units, '容器'); unique(stock, '库存');
  const productMap = new Map(products.map(row => [row.id, row]));
  for (const row of products) {
    word(row.name, '货品名称'); word(row.unit, '计量单位'); number(row.unitsPerCase, '每箱基本单位数', 1);
    check(Number.isInteger(row.unitsPerCase), '每箱基本单位数必须是整数');
  }
  const locationMap = new Map(locations.map(row => [row.id, row])), occupied = new Map<string, number>(), transitResources = new Set<string>();
  for (const row of units) {
    check(row.kind === 'pallet' || row.kind === 'container', '容器类型必须是 pallet 或 container');
    let location: Location | undefined;
    if (row.locationId === null) {
      check(data.schemaVersion === 2, '在途状态需要 schemaVersion: 2');
      const transit = object(row.transit, '在途任务');
      for (const key of ['runId', 'taskId', 'resourceId', 'fromId', 'toId']) word(transit[key], `在途 ${key}`);
      check(!transitResources.has(transit.resourceId as string), '同一设备不能同时携带多个托盘'); transitResources.add(transit.resourceId as string);
      const from = locationMap.get(transit.fromId as string), to = locationMap.get(transit.toId as string);
      check(from && to && from.id !== to.id && from.warehouseId === to.warehouseId, '在途任务源/目标位置无效');
      location = to;
    } else {
      word(row.locationId, '容器货位'); location = locationMap.get(row.locationId);
      check(location, `未知货位：${row.locationId}`); check(row.transit === undefined, '已落位容器不能同时处于在途状态');
    }
    const size = object(row.size, '容器尺寸');
    for (const axis of ['width', 'depth', 'height']) number(size[axis], `容器 ${axis}`, .001);
    number(row.loadHeight, '载荷高度');
    check((size.width as number) <= location.size.width + 1e-6 && (size.depth as number) <= location.size.depth + 1e-6 && (size.height as number) + row.loadHeight <= location.size.height + 1e-6, `容器 ${row.id} 超出货位尺寸`);
    if (row.locationId !== null) {
      const count = (occupied.get(location.id) ?? 0) + 1; occupied.set(location.id, count);
      check(count <= location.capacity, `货位 ${location.code} 超出容量，存在重复占位`);
    }
  }
  const unitIds = new Set(units.map(row => row.id));
  for (const row of stock) {
    word(row.handlingUnitId, '库存容器'); check(unitIds.has(row.handlingUnitId), `库存引用未知容器：${row.handlingUnitId}`);
    word(row.productId, 'SKU'); const product = productMap.get(row.productId); check(product, `未知 SKU：${row.productId}`);
    word(row.owner, '货主'); word(row.lot, '批次'); number(row.quantity, '库存数量');
    check(row.unit === product.unit, `SKU ${row.productId} 的单位必须为 ${product.unit}`);
    check(row.status === 'available' || row.status === 'quarantine', '库存状态必须是 available 或 quarantine');
    timestamp(row.updatedAt, '库存更新时间');
  }
  const changes = records(data.changes, 'changes'); check(changes.length <= 100, '本地变更记录最多保留 100 条');
  for (const change of changes) {
    timestamp(change.at, '变更时间'); check(change.action === 'move' || change.action === 'quantity', '未知变更类型');
    for (const key of ['entityId', 'before', 'after']) word(change[key], `变更 ${key}`);
  }
  // Return a detached, whitelisted value. Unknown imported keys never become application state.
  return {
    schemaVersion: data.schemaVersion, layoutId,
    source: { name: source.name as string, kind: source.kind as InventoryData['source']['kind'], updatedAt: source.updatedAt as string },
    products: products.map(p => ({ id: p.id, name: p.name, unit: p.unit, unitsPerCase: p.unitsPerCase })) as Product[],
    handlingUnits: units.map(u => { const s = u.size as HandlingUnit['size'], t = u.transit as HandlingUnit['transit']; return { id: u.id, kind: u.kind, locationId: u.locationId, size: { width: s.width, depth: s.depth, height: s.height }, loadHeight: u.loadHeight,
      ...(u.locationId === null && t ? { transit: { runId: t.runId, taskId: t.taskId, resourceId: t.resourceId, fromId: t.fromId, toId: t.toId } } : {}) }; }) as HandlingUnit[],
    stock: stock.map(s => ({ id: s.id, handlingUnitId: s.handlingUnitId, productId: s.productId, owner: s.owner, lot: s.lot, quantity: s.quantity, unit: s.unit, status: s.status, updatedAt: s.updatedAt })) as Stock[],
    changes: changes.map(c => ({ at: c.at, action: c.action, entityId: c.entityId, before: c.before, after: c.after })) as DataChange[],
    ...(data.generation === undefined ? {} : { generation: validateRecipe(data.generation) }),
  };
}

function changed(data: InventoryData, change: DataChange) {
  data.changes = [...data.changes, change].slice(-100);
  return data;
}
export function moveHandlingUnit(data: InventoryData, unitId: string, destinationId: string, locations: readonly Location[], at = new Date().toISOString()) {
  const next = structuredClone(data), unit = next.handlingUnits.find(u => u.id === unitId);
  check(unit, '托盘或容器不存在');
  check(unit.locationId !== null, '在途托盘必须通过执行任务放货');
  const destination = locations.find(l => l.id === destinationId); check(destination, '目标货位不存在');
  check(!destination.disabled, '目标货位已禁用'); check(destination.id !== unit.locationId, '托盘已经位于该货位');
  const before = unit.locationId; unit.locationId = destinationId;
  return validateInventory(changed(next, { at, action: 'move', entityId: unit.id, before, after: destinationId }), locations, data.layoutId);
}
export function adjustQuantity(data: InventoryData, stockId: string, quantity: number, locations: readonly Location[], at = new Date().toISOString()) {
  const next = structuredClone(data), row = next.stock.find(s => s.id === stockId); check(row, '库存记录不存在');
  const before = String(row.quantity); row.quantity = quantity; row.updatedAt = at;
  return validateInventory(changed(next, { at, action: 'quantity', entityId: row.id, before, after: String(quantity) }), locations, data.layoutId);
}
