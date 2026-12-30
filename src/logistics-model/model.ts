import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BAY_PITCH, PAIR_LOAD_DEPTH, RACK, RACK_BLOCKS, REFERENCE_PERSON_Z, ROW_CENTERS, rackBayCenter, rackFaceCenters } from './rack-layout';
import { BUILDING, BUILDING_SCALE } from './building-scale';
import { RollerDoor } from './roller-door';
import type { DoorCommand } from './roller-door';
import { cargoSlots } from './cargo-layout';
import type { CargoRecord, InstanceHandle } from './cargo-instance';
import { ReachTruck } from './reach-truck';
import type { EntitySelection, InventoryData } from '../../shared/twin/inventory';
import { LOCATION_BY_ID, rackId } from './location-layout';
import { STAGING_AREAS, STAGING_LOCATIONS } from './staging-layout';
import type { ExecutionPose } from '../../shared/twin/execution';

export type Vec3 = [number, number, number];
export type WarehouseId = '03' | '02' | '01';
// Metres. Raised loading dock: the trailer backs against the platform.
export const DOCK = { clearWidth: 3, clearHeight: 3.95 * BUILDING_SCALE, frameSide: .275 * BUILDING_SCALE, truckWidth: 2.55, levelerWidth: 2, bumperOffset: 1.1, bollardOffset: 2 } as const;
export const WAREHOUSES: { id: WarehouseId; x: number; z: number; width: number; depth: number; eave: number; ridge: number; docks: number }[] = [
  { id: '03', x: -(BUILDING.width + BUILDING.gap), z: 0, ...BUILDING, docks: 9 },
  { id: '02', x: 0, z: 0, ...BUILDING, docks: 9 },
  { id: '01', x: BUILDING.width + BUILDING.gap, z: 0, ...BUILDING, docks: 9 },
];

type Placement = InstanceHandle;
type MaterialKey = 'wall' | 'roof' | 'rib' | 'fascia' | 'skylight' | 'red' | 'steel' | 'dark' | 'glass' | 'concrete' | 'paving' | 'white' | 'yellow' | 'green' | 'door' | 'seam' | 'rackBlue' | 'rackOrange' | 'timber' | 'carton' | 'cartonLight' | 'cartonGray' | 'tape' | 'marking';

function metalTexture(roof = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = roof ? '#dfebf5' : '#cedce9'; ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = roof ? '#c1d0e1' : '#b7cada'; ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = '#f2f8ff'; ctx.fillRect(x + 2, 0, 2, 256);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3); texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeMaterials() {
  const wallMap = metalTexture(), roofMap = metalTexture(true);
  const standard = (color: string, metalness = .12, roughness = .75) => new THREE.MeshStandardMaterial({ color, metalness, roughness });
  return {
    wall: new THREE.MeshStandardMaterial({ map: wallMap, color: '#fafbff', metalness: .13, roughness: .74 }),
    roof: new THREE.MeshStandardMaterial({ map: roofMap, color: '#f6faff', metalness: .25, roughness: .68 }),
    fascia: standard('#1d67d1', .12, .58), skylight: standard('#6394c4', .4, .32),
    rib: standard('#b8cadd', .3), red: standard('#e4442a', .15, .56), steel: standard('#8f9d9e', .52, .5),
    dark: standard('#263c59', .22), glass: standard('#34567d', .36, .28), concrete: standard('#93a3b4', 0, .97),
    paving: standard('#d3d3ca', 0, .98), white: standard('#f5f9ff', .05), yellow: standard('#efaa30'),
    green: standard('#91b9ad', 0, 1), door: standard('#637992', .27), seam: standard('#bfc2b9', 0),
    rackBlue: standard('#315a78', .45, .57), rackOrange: standard('#df7637', .25, .6),
    timber: standard('#bb9467', 0, .96), carton: standard('#bba076', 0, 1),
    cartonLight: standard('#d4bd94', 0, 1), cartonGray: standard('#a7b4ae', 0, .9),
    tape: standard('#e0cdaa', 0, .9), marking: standard('#d9b344', 0, .85),
  } satisfies Record<MaterialKey, THREE.MeshStandardMaterial>;
}

class Builder {
  entity?: EntitySelection;
  private batches = new Map<string, { shape: string; material: MaterialKey; placements: Placement[] }>();
  constructor(private materials: ReturnType<typeof makeMaterials>, private geometries: Record<string, THREE.BufferGeometry>) {}
  box(material: MaterialKey, position: Vec3, scale: Vec3, rotation?: Vec3) { return this.add('box', material, { position, scale, rotation }); }
  cylinder(material: MaterialKey, position: Vec3, radius: number, height: number) { this.add('cylinder', material, { position, scale: [radius, height, radius] }); }
  cap(material: MaterialKey, position: Vec3, radius: number, height: number) { this.add('cap', material, { position, scale: [radius, height, radius] }); }
  pallet(position: Vec3) { return this.add('pallet', 'timber', { position, scale: [1, 1, 1] }); }
  beam(material: MaterialKey, a: Vec3, b: Vec3, thickness: number) {
    const av = new THREE.Vector3(...a), bv = new THREE.Vector3(...b), delta = bv.clone().sub(av);
    const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize()));
    this.box(material, av.add(bv).multiplyScalar(.5).toArray() as Vec3, [thickness, delta.length(), thickness], [euler.x, euler.y, euler.z]);
  }
  private add(shape: string, material: MaterialKey, placement: Placement) {
    placement.entity = this.entity;
    const key = `${shape}-${material}`;
    if (!this.batches.has(key)) this.batches.set(key, { shape, material, placements: [] });
    this.batches.get(key)!.placements.push(placement);
    return placement;
  }
  finish(name: string) {
    const group = new THREE.Group(); group.name = name;
    const dummy = new THREE.Object3D();
    for (const { shape, material, placements } of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(this.geometries[shape], this.materials[material], placements.length);
      mesh.userData.entities = placements.map(placement => placement.entity);
      placements.forEach((placement, i) => {
        const { position, scale, rotation } = placement;
        dummy.position.set(...position); dummy.scale.set(...scale); dummy.rotation.set(...(rotation ?? [0, 0, 0]));
        dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
        placement.mesh = mesh; placement.index = i; placement.matrix = dummy.matrix.clone();
      });
      // Small standing ribs are already represented in the mipmapped metal.
      // Their subpixel cast shadows otherwise shimmer in campus-wide views.
      mesh.castShadow = material !== 'seam' && material !== 'rib'; mesh.receiveShadow = true;
      mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); group.add(mesh);
    }
    return group;
  }
}

function sign(text: string, width: number, height: number, background: string, foreground = '#ffffff') {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = background; ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = foreground; ctx.font = '600 136px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 104);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, roughness: .8, side: THREE.DoubleSide }));
  return mesh;
}

function palletGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const board = (position: Vec3, size: Vec3) => parts.push(new THREE.BoxGeometry(...size).translate(...position));
  // Open-fork wooden pallet, generated at the selected actual dimensions below.
  for (let i = 0; i < 5; i++) board([0, .133, -.33 + i * .165], [1.2, .022, .14]);
  for (const z of [-.3275, 0, .3275]) {
    board([0, .011, z], [1.2, .022, .145]);
    for (const x of [-.49, 0, .49]) board([x, .061, z], [.145, .078, .145]);
  }
  for (const x of [-.49, 0, .49]) board([x, .111, 0], [.145, .022, .8]);
  const merged = mergeGeometries(parts);
  merged.scale(RACK.pallet.depth / 1.2, RACK.pallet.height / .144, RACK.pallet.width / .8);
  merged.name = 'pallet-1200x1000x150mm'; parts.forEach(part => part.dispose()); return merged;
}

function truckContactShadow() {
  const size = 64, pixels = new Uint8Array(size * size * 4);
  for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) {
    const s = (x + .5) * 2 / size - 1, t = (y + .5) * 2 / size - 1;
    const falloff = Math.pow(s ** 4 + t ** 4, .25);
    const alpha = 1 - THREE.MathUtils.smoothstep(falloff, .34, 1);
    pixels.set([255, 255, 255, Math.round(255 * alpha)], (y * size + x) * 4);
  }
  const map = new THREE.DataTexture(pixels, size, size);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, color: '#112641', transparent: true, opacity: .36, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.55, 2.12), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(-.13, .036, 0);
  mesh.raycast = () => {};
  return mesh;
}

function buildRacks(racks: Builder, markings: Builder, building: THREE.Group, inventory: CargoRecord[], dataMode: boolean) {
  const floor = RACK.floorY;
  const slots = new Map((dataMode ? [] : cargoSlots(building.userData.warehouse)).map(slot => [slot.id, slot]));
  for (let row = 0; row < ROW_CENTERS.length; row++) {
    const pair = ROW_CENTERS[row];
    for (const [blockIndex, block] of RACK_BLOCKS.entries()) {
      const end = block.start + block.bays * BAY_PITCH;
      // Floor boundaries stay outside the pallet overhang and end guards.
      for (const x of [pair - PAIR_LOAD_DEPTH / 2 - .12, pair + PAIR_LOAD_DEPTH / 2 + .12]) markings.box('marking', [x, floor + .012, (block.start + end) / 2], [.055, .018, end - block.start + .5]);
      for (const z of [block.start - .25, end + .25]) {
        markings.box('marking', [pair, floor + .012, z], [PAIR_LOAD_DEPTH + .3, .018, .055]);
        // End protection fits within the loaded rack envelope, so it does not narrow the 3.5 m aisles.
        racks.box('marking', [pair, floor + .35, z], [PAIR_LOAD_DEPTH - .1, .16, .1]);
        for (const x of [pair - 1.15, pair + 1.15]) racks.box('marking', [x, floor + .32, z], [.1, .64, .1]);
      }
      for (const [faceIndex, face] of rackFaceCenters(pair).entries()) {
        racks.entity = { kind: 'rack', id: rackId(building.userData.warehouse, row, faceIndex, blockIndex) };
        for (let frame = 0; frame <= block.bays; frame++) {
          const z = block.start + frame * BAY_PITCH;
          for (const side of [-1, 1]) {
            const x = face + side * (RACK.frameDepth - RACK.uprightDepth) / 2;
            racks.box('rackBlue', [x, floor + RACK.height / 2, z], [RACK.uprightDepth, RACK.height, RACK.uprightWidth]);
            racks.box('steel', [x, floor + .014, z], [RACK.footplateDepth, .028, .2]);
          }
          for (let y = .22; y < RACK.height - .5; y += 1.5) {
            racks.box('rackBlue', [face, floor + y, z], [RACK.frameDepth - RACK.uprightDepth, .035, .035]);
            racks.beam('rackBlue', [face - (RACK.frameDepth - RACK.uprightDepth) / 2, floor + y, z], [face + (RACK.frameDepth - RACK.uprightDepth) / 2, floor + Math.min(y + 1.5, RACK.height - .1), z], .025);
          }
          if (faceIndex === 0 && frame % 3 === 0) for (const y of [1, 4, 7]) racks.box('steel', [pair, floor + y, z], [RACK.backGap, .04, .045]);
        }
        for (let bay = 0; bay < block.bays; bay++) {
          const center = rackBayCenter(block.start, bay);
          for (const [level, support] of RACK.levels.entries()) {
            if (level > 0) for (const side of [-1, 1]) racks.box('rackOrange', [face + side * (RACK.frameDepth - .055) / 2, floor + support - .06, center], [.055, .12, RACK.clearSpan]);
            for (let slot = 0; slot < RACK.palletsPerBay; slot++) {
              // Geometry and picking share one inventory definition, including empty positions.
              const cargo = slots.get(`${building.userData.warehouse}-${row}-${faceIndex}-${blockIndex}-${bay}-${level}-${slot}`);
              if (!cargo) continue;
              const z = cargo.z, bottom = floor + support;
              const record: CargoRecord = { slot: cargo, handles: [], status: 'rack' };
              record.handles.push(racks.pallet([face, bottom, z]));
              inventory.push(record);
              const material: MaterialKey = cargo.color;
              // Four cartons form a 1.16 × .96 × 1.25 m load, inside the selected pallet.
              const loadDepth = RACK.pallet.depth - .04, loadWidth = RACK.pallet.width - .04;
              for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
                const center: Vec3 = [face + dx * (loadDepth + .008) / 4, bottom + RACK.pallet.height + RACK.loadHeight / 2, z + dz * (loadWidth + .008) / 4];
                record.handles.push(racks.box(material, center, [(loadDepth - .008) / 2, RACK.loadHeight, (loadWidth - .008) / 2]));
                record.handles.push(racks.box('tape', [center[0], bottom + RACK.pallet.height + RACK.loadHeight + .0015, center[2]], [.045, .003, (loadWidth - .008) / 2]));
              }
            }
          }
        }
        // Small identification plate is 0.45 m wide; it is not enlarged to match the building.
        const tag = sign(`${String(row + 1).padStart(2, '0')}${faceIndex ? 'B' : 'A'}`, .45, .22, '#315a78');
        tag.userData.entity = racks.entity;
        tag.position.set(face, floor + 2.3, end + .055); building.add(tag);
        racks.entity = undefined;
      }
    }
  }
  // A static 1.75 m reference person stands in the front staging area.
  const x = -1, z = REFERENCE_PERSON_Z;
  const figure = new THREE.Group(); figure.name = 'height-reference-1.75m';
  const head = new THREE.Mesh(new THREE.SphereGeometry(.115, 12, 10), new THREE.MeshStandardMaterial({ color: '#c6af91', roughness: .8 }));
  head.position.set(x, floor + 1.635, z); figure.add(head);
  const body = new THREE.Mesh(new THREE.BoxGeometry(.38, .53, .22), new THREE.MeshStandardMaterial({ color: '#bc693c', roughness: .8 }));
  body.position.set(x, floor + 1.2, z); figure.add(body);
  const trousers = new THREE.MeshStandardMaterial({ color: '#33454b', roughness: .8 });
  for (const dx of [-.105, .105]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(.15, .935, .19), trousers); leg.position.set(x + dx, floor + .4675, z); figure.add(leg);
  }
  for (const dx of [-.26, .26]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.095, .5, .095), body.material); arm.position.set(x + dx, floor + 1.15, z); figure.add(arm);
  }
  figure.traverse(object => { if (object instanceof THREE.Mesh) object.castShadow = true; });
  building.add(figure);
}

export function createCampus(dataMode = false) {
  const materials = makeMaterials();
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 12),
    cap: new THREE.CylinderGeometry(.82, 1, 1, 14),
    pallet: palletGeometry(),
  };
  const root = new THREE.Group(), roofGroups: THREE.Group[] = [], facadeGroups: THREE.Group[] = [], frontObstructions: THREE.Group[] = [];
  const doors: RollerDoor[] = [];
  const inventory: CargoRecord[] = [];
  const make = () => new Builder(materials, geometries);

  for (const warehouse of WAREHOUSES) {
    const { id, x: cx, z: cz, docks } = warehouse;
    const w = 60, d = 88, h = 16.8, ridge = 18.8;
    const building = new THREE.Group(); building.name = `warehouse-${id}`; building.userData.warehouse = id; building.position.set(cx, 0, cz);
    const architecture = new THREE.Group(); architecture.name = 'scaled-architecture'; architecture.scale.setScalar(BUILDING_SCALE); building.add(architecture);
    const dock = Object.fromEntries(Object.entries(DOCK).map(([key, value]) => [key, value / BUILDING_SCALE])) as Record<keyof typeof DOCK, number>;
    const baseBuilder = make(), shell = make(), roof = make(), frame = make(), racks = make(), canopy = make(), frontColumns = make();
    const front = d / 2, rear = -d / 2, rise = ridge - h;
    const dockCenters = Array.from({ length: docks }, (_, i) => -w / 2 + 6 + i * ((w - 12) / (docks - 1)));
    const doorTop = 1.28 + dock.clearHeight;
    const slope = Math.atan2(rise, d / 2 + .7), slopeLength = Math.hypot(d / 2 + .7, rise);
    baseBuilder.box('concrete', [0, .6, 0], [w + .5, 1.2, d + .6]);
    baseBuilder.box('paving', [0, 1.22, 0], [w, .12, d]);
    baseBuilder.box('dark', [0, .67, front + .7], [w + .4, 1.1, 1.4]);
    baseBuilder.box('concrete', [0, 1.2, front + .75], [w + .6, .16, 1.8]);

    // The long facades, corner service cores and clerestory windows are separate from the roof.
    // Real wall openings: upper infill, lower plinth and the piers between doors.
    shell.box('wall', [0, (h + doorTop) / 2, front], [w, h - doorTop, .32]);
    shell.box('wall', [0, 1.24, front], [w, .08, .32]);
    let pierStart = -w / 2;
    for (const center of dockCenters) {
      const edge = center - dock.clearWidth / 2;
      shell.box('wall', [(pierStart + edge) / 2, (doorTop + 1.28) / 2, front], [edge - pierStart, doorTop - 1.28, .32]);
      pierStart = center + dock.clearWidth / 2;
    }
    shell.box('wall', [(pierStart + w / 2) / 2, (doorTop + 1.28) / 2, front], [w / 2 - pierStart, doorTop - 1.28, .32]);
    shell.box('wall', [0, (h + 1.2) / 2, rear], [w, h - 1.2, .32]);
    for (const side of [-1, 1]) {
      shell.box('wall', [side * w / 2, (h + 1.2) / 2, 0], [.32, h - 1.2, d]);
      shell.box('fascia', [side * (w / 2 + .22), h - .35, 0], [.22, .95, d + .7]);
      for (let z = rear + .6; z < front; z += 1.2) shell.box('rib', [side * (w / 2 + .2), (h + 1.5) / 2, z], [.075, h - 1.5, .045]);
      // Gable infill closes the low-pitched roof ends.
      const triangle = new THREE.BufferGeometry();
      triangle.setAttribute('position', new THREE.Float32BufferAttribute([side * w / 2, h, rear, side * w / 2, h, front, side * w / 2, ridge, 0], 3));
      triangle.computeVertexNormals();
      const gable = new THREE.Mesh(triangle, new THREE.MeshStandardMaterial({ color: '#cadbea', side: THREE.DoubleSide, roughness: .8 }));
      gable.castShadow = true; architecture.add(gable); gable.userData.gable = true;
    }
    for (let x = -w / 2 + .7; x < w / 2; x += 1.2) {
      const ribBottom = dockCenters.some(center => Math.abs(x - center) < dock.clearWidth / 2 + .023) ? doorTop : 1.5;
      shell.box('rib', [x, (h + ribBottom) / 2, front + .19], [.045, h - ribBottom, .065]);
      shell.box('rib', [x, (h + 1.5) / 2, rear - .19], [.045, h - 1.5, .065]);
    }
    shell.box('fascia', [0, h - .35, front + .26], [w + .5, .95, .3]);
    shell.box('fascia', [0, h - .35, rear - .26], [w + .5, .95, .3]);
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - 1.65);
      shell.box('dark', [x, (h + 1.2) / 2, front + .27], [3.3, h - 1.2, .35]);
      shell.box('fascia', [x, h - 1.3, front + .52], [3.3, 2.85, .1]);
      baseBuilder.box('steel', [side * (w / 2 - .45), h / 2, front + .57], [.13, h - 1.3, .13]);
      const number = sign(id, 2.95, 2.05, '#1d67d1'); number.position.set(x, h - 1.3, front + .59); architecture.add(number); number.userData.facadeSign = true;
    }
    for (let i = 0; i < docks; i++) {
      const x = dockCenters[i];
      shell.box('glass', [x, 8.2, front + .23], [3.45, .82, .09]);
      shell.box('glass', [x, 11.9, front + .23], [3.45, .66, .09]);
      for (const y of [8.2, 11.9]) {
        shell.box('white', [x, y - .46, front + .31], [3.65, .1, .18]);
        for (const dx of [-1.75, -.58, .58, 1.75]) shell.box('white', [x + dx, y, front + .32], [.065, .9, .08]);
      }
      const doorCenterY = 1.28 + dock.clearHeight / 2;
      for (const side of [-1, 1]) shell.box('dark', [x + side * (dock.clearWidth + dock.frameSide) / 2, doorCenterY, front + .34], [dock.frameSide, dock.clearHeight, .26]);
      shell.box('dark', [x, doorTop + .11, front + .34], [dock.clearWidth + dock.frameSide * 2, .22, .26]);
      const shutter = new RollerDoor(id, i, DOCK.clearWidth, DOCK.clearHeight, BUILDING.floorY, [x * BUILDING_SCALE, (front + .5) * BUILDING_SCALE], geometries.box, materials);
      doors.push(shutter); building.add(shutter.group);
      baseBuilder.box('steel', [x, 1.24, front + .9], [dock.levelerWidth, .08, 1.2]);
      for (const dx of [-dock.bumperOffset, dock.bumperOffset]) {
        baseBuilder.box('dark', [x + dx, .95, front + 1.5], [.3, .9, .25]);
      }
      for (const dx of [-dock.bollardOffset, dock.bollardOffset]) {
        baseBuilder.cylinder('yellow', [x + dx, .8, front + 2.1], .095, 1.55);
        baseBuilder.cylinder('dark', [x + dx, 1.05, front + 2.1], .102, .23);
      }
      const dockSign = sign(`${id} · ${String(i + 1).padStart(2, '0')}`, 1.65, .5, '#33454b', '#e6e9e2');
      dockSign.position.set(x, 5.7, front + .4); architecture.add(dockSign); dockSign.userData.facadeSign = true;
    }
    // Continuous loading canopy with a shallow fall, edge gutter, and diagonal tension rods.
    canopy.box('roof', [0, 6.12, front + 2.25], [w + 1, .16, 4.6], [.075, 0, 0]);
    canopy.box('fascia', [0, 5.96, front + 4.5], [w + 1, .34, .18]);
    for (let x = -w / 2 + 2; x < w / 2; x += 5.5) {
      canopy.beam('steel', [x, 6.27, front + .2], [x, 5.92, front + 4.5], .1);
      canopy.beam('steel', [x, 8.3, front + .3], [x, 6.02, front + 4.35], .065);
    }
    // Structural portal frames remain available when the envelope is removed.
    const portalCount = Math.ceil(w / 7.5);
    for (let i = 0; i <= portalCount; i++) {
      const x = -w / 2 + .7 + i * (w - 1.4) / portalCount;
      for (const z of [rear + .6, 0, front - .6]) {
        const height = z === 0 ? ridge - .6 : h - .4;
        const columnGroup = z === front - .6 ? frontColumns : frame;
        // Front columns sit on wall piers, leaving the full door opening clear.
        const columnX = z === front - .6 ? THREE.MathUtils.clamp(Math.round((x - 3) / 6) * 6 + 3, -w / 2 + .7, w / 2 - .7) : x;
        columnGroup.box('steel', [columnX, (height + 1.2) / 2, z], [.24, height - 1.2, .48]);
        for (const dx of [-.2, .2]) columnGroup.box('steel', [columnX + dx, (height + 1.2) / 2, z], [.09, height - 1.2, .58]);
        columnGroup.box('steel', [columnX, 1.35, z], [.85, .15, .85]);
      }
      frame.beam('steel', [x, h - .3, rear + .3], [x, ridge - .3, 0], .38);
      frame.beam('steel', [x, ridge - .3, 0], [x, h - .3, front - .3], .38);
      for (const side of [-1, 1]) frame.beam('steel', [x, h - 3.7, side * (d / 2 - .6)], [x, h, side * (d / 2 - 6.8)], .2);
    }
    for (let z = rear + 2; z < front; z += 6) {
      const y = ridge - .45 - Math.abs(z) / (d / 2) * rise;
      frame.box('steel', [0, y, z], [w - 1, .16, .12]);
    }
    frame.box('steel', [0, h - .3, front - .6], [w - .8, .36, .24]);
    for (const side of [-1, 1]) {
      frame.beam('steel', [-w / 2 + .8, 2, side * (d / 2 - .5)], [-w / 2 + 8, h - 1, side * (d / 2 - .5)], .12);
      frame.beam('steel', [-w / 2 + 8, 2, side * (d / 2 - .5)], [-w / 2 + .8, h - 1, side * (d / 2 - .5)], .12);
      roof.box('roof', [0, (h + ridge) / 2 + .18, side * (d / 4 + .35)], [w + 1.2, .19, slopeLength], [side * slope, 0, 0]);
      // Broken roof-light strips follow the slope and leave both vent rows clear.
      for (const z of [5, 24]) for (const x of [-20, 0, 20]) {
        const y = ridge - z / (d / 2 + .7) * rise;
        roof.box('steel', [x, y + .36, side * z], [16.8, .15, 2.25], [side * slope, 0, 0]);
        for (let i = -2; i <= 2; i++) roof.box('skylight', [x + i * 3.3, y + .46, side * z], [3.16, .07, 1.95], [side * slope, 0, 0]);
      }
      // Raised standing seams, transverse flashings, and repeated turbine ventilators.
      for (let x = -w / 2; x <= w / 2; x += 1.25) roof.box('rib', [x, (h + ridge) / 2 + .31, side * (d / 4 + .35)], [.045, .07, slopeLength], [side * slope, 0, 0]);
      for (let z = 9; z < d / 2 - 3; z += 10) {
        const y = ridge - z / (d / 2) * rise + .32;
        roof.box('rib', [0, y, side * z], [w + .8, .09, .16]);
      }
      for (let x = -w / 2 + 6; x <= w / 2 - 4; x += 7.5) for (const fraction of [.3, .72]) {
        const z = side * d / 2 * fraction, y = ridge - Math.abs(z) / (d / 2) * rise + .32;
        roof.box('steel', [x, y, z], [1.05, .12, 1.05], [side * slope, 0, 0]);
        roof.cylinder('steel', [x, y + .3, z], .27, .5);
        roof.cap('steel', [x, y + .69, z], .52, .43);
        roof.cap('rib', [x, y + .94, z], .51, .1);
      }
    }
    roof.box('steel', [0, ridge + .35, 0], [w + 1.4, .18, .5]);
    const rackMarkings = make();
    buildRacks(racks, rackMarkings, building, inventory, dataMode);
    if (dataMode) {
      const staging = make();
      for (const area of STAGING_AREAS.filter(area => area.warehouseId === warehouse.id)) {
        staging.entity = { kind: 'stagingArea', id: area.id };
        const { x, y, z } = area.position, { width, depth } = area.size;
        for (const edge of [-1, 1]) {
          staging.box('marking', [x + edge * width / 2, y + .018, z], [.06, .024, depth]);
          staging.box('marking', [x, y + .018, z + edge * depth / 2], [width, .024, .06]);
        }
        const label = sign(`${area.warehouseId} / ${String(area.doorNumber + 1).padStart(2, '0')}`, 2.6, .52, '#667e6b');
        label.rotation.set(-Math.PI / 2, 0, 0); label.position.set(x, y + .025, z + depth / 2 + .4);
        label.userData.entity = { kind: 'stagingArea', id: area.id }; building.add(label);
        for (const location of STAGING_LOCATIONS.filter(l => l.areaId === area.id)) {
          staging.entity = { kind: 'location', id: location.id };
          staging.box('green', [location.position.x, y + .008, location.position.z], [1.25, .008, 1.05]);
        }
      }
      building.add(staging.finish('door-staging-areas'));
    }
    const canopyGroup = canopy.finish('loading-canopy'), frontColumnGroup = frontColumns.finish('front-columns');
    architecture.add(canopyGroup, frontColumnGroup); frontObstructions.push(canopyGroup, frontColumnGroup);
    architecture.add(baseBuilder.finish('foundation-and-canopy'), frame.finish('steel-structure'));
    building.add(racks.finish('pallet-racking'), rackMarkings.finish('rack-floor-markings'));
    const cladding = shell.finish('facade'), roofGroup = roof.finish('roof');
    architecture.add(cladding, roofGroup); facadeGroups.push(cladding); roofGroups.push(roofGroup); root.add(building);
  }
  const forklift = dataMode ? null : new ReachTruck(root, inventory, geometries.pallet, materials);
  const executionTruck = dataMode ? new ReachTruck(root, [], geometries.pallet, materials, true) : null;
  executionTruck?.vehicle.add(truckContactShadow());
  const unitHandles = new Map<string, InstanceHandle[]>();
  // Rebuild only small dynamic cargo batches; buildings, racks, camera and doors remain stable.
  const syncInventory = (data: InventoryData) => {
    if (!dataMode) return;
    unitHandles.clear();
    const stockByUnit = new Map<string, typeof data.stock>();
    for (const stock of data.stock) {
      const rows = stockByUnit.get(stock.handlingUnitId) ?? []; rows.push(stock); stockByUnit.set(stock.handlingUnitId, rows);
    }
    for (const warehouse of WAREHOUSES) {
      const building = root.getObjectByName(`warehouse-${warehouse.id}`)!;
      const previous = building.getObjectByName('business-inventory');
      previous?.removeFromParent(); previous?.traverse(object => { if (object instanceof THREE.InstancedMesh) object.dispose(); });
      const cargo = make();
      for (const unit of data.handlingUnits) {
        const location = LOCATION_BY_ID.get(unit.locationId ?? unit.transit?.fromId ?? '')!;
        if (location.warehouseId !== warehouse.id) continue;
        const { x, y, z } = location.position, { width, depth, height } = unit.size;
        const handles: InstanceHandle[] = []; unitHandles.set(unit.id, handles);
        cargo.entity = { kind: 'handlingUnit', id: unit.id };
        if (unit.kind === 'pallet') {
          const handle = cargo.pallet([x, y, z]); handle.scale = [depth / RACK.pallet.depth, height / RACK.pallet.height, width / RACK.pallet.width]; handles.push(handle);
        } else handles.push(cargo.box('rackBlue', [x, y + height / 2, z], [depth, height, width]));
        const rows = (stockByUnit.get(unit.id) ?? []).filter(stock => stock.quantity > 0);
        if (rows.length && unit.loadHeight > 0) {
          const material = rows.some(stock => stock.status === 'quarantine') ? 'cartonGray' : 'cartonLight';
          for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
            const center: Vec3 = [x + dx * depth / 4, y + height + unit.loadHeight / 2, z + dz * width / 4];
            handles.push(cargo.box(material, center, [depth * .46, unit.loadHeight, width * .46]));
            handles.push(cargo.box('tape', [center[0], y + height + unit.loadHeight + .0015, center[2]], [depth * .04, .003, width * .46]));
          }
        }
      }
      building.add(cargo.finish('business-inventory'));
    }
  };
  return {
    root,
    forklift,
    doors,
    inventory,
    unitHandles,
    syncInventory,
    presentExecution(pose: ExecutionPose | null, data: InventoryData) {
      const warehouse = WAREHOUSES.find(w => w.id === pose?.warehouseId);
      executionTruck?.present(pose && warehouse ? { ...pose, x: pose.x + warehouse.x } : null);
      if (!pose?.load || !pose.handlingUnitId) return;
      const unit = data.handlingUnits.find(u => u.id === pose.handlingUnitId);
      const source = LOCATION_BY_ID.get(unit?.transit?.fromId ?? '');
      if (!source) return;
      const dummy = new THREE.Object3D();
      const loadRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), pose.load.yaw);
      for (const handle of unitHandles.get(pose.handlingUnitId) ?? []) {
        if (!handle.mesh || handle.index === undefined) continue;
        // Rotate the complete load around its pallet origin, including carton/tape offsets.
        dummy.position.set(handle.position[0] - source.position.x, handle.position[1] - source.position.y, handle.position[2] - source.position.z)
          .applyQuaternion(loadRotation).add(new THREE.Vector3(pose.load.x, pose.load.y, pose.load.z));
        dummy.scale.set(...handle.scale); dummy.rotation.set(...(handle.rotation ?? [0, 0, 0]));
        dummy.quaternion.premultiply(loadRotation); dummy.updateMatrix();
        handle.mesh.setMatrixAt(handle.index, dummy.matrix); handle.mesh.instanceMatrix.needsUpdate = true;
        // A carried unit may leave its original instance bounds.
        handle.mesh.frustumCulled = false; handle.mesh.boundingSphere = null;
      }
    },
    commandDoors(command: DoorCommand) {
      doors.filter(door => door.warehouse === command.warehouse && (command.door === null || door.number === command.door)).forEach(door => door.command(command.action));
    },
    stepDoors(seconds: number) { doors.forEach(door => door.step(seconds)); },
    update(roofVisible: boolean, cutaway: boolean, rackFocus = false) {
      roofGroups.forEach(group => { group.visible = roofVisible && !cutaway; });
      facadeGroups.forEach(group => { group.visible = !cutaway; });
      frontObstructions.forEach(group => { group.visible = !rackFocus; });
      root.traverse(object => { if (object.userData.facadeSign || object.userData.gable || object.userData.facadeDoor) object.visible = !cutaway; });
    },
    dispose() {
      const disposed = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
      root.traverse(object => {
        if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.LineSegments)) return;
        if (object instanceof THREE.InstancedMesh) object.dispose();
        if (!disposed.has(object.geometry)) { disposed.add(object.geometry); object.geometry.dispose(); }
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          if (disposed.has(material)) continue;
          disposed.add(material);
          const map = (material as THREE.MeshStandardMaterial).map;
          if (map && !disposed.has(map)) { disposed.add(map); map.dispose(); }
          material.dispose();
        }
      });
    },
  };
}
