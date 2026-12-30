import * as THREE from 'three';
import { CampusBuilder, C } from './builder';
import { DOCK_BAYS, ENVELOPE as E, ROAD as R, SITE as S } from './layout';
export function GroundSystem(b: CampusBuilder) {
  const width = S.right - S.left, depth = S.front - S.rear;
  b.box(C.concrete, [0, -.155, (S.front + S.rear) / 2], [width, .4, depth]);
  // Small aggregate texture is shared, generated locally, and never allocated per frame.
  const material = b.material(C.concrete);
  const size = 128, pixels = new Uint8Array(size * size * 4);
  let seed = 714;
  for (let i = 0; i < size * size; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const v = 237 + seed % 14; pixels.set([v, v, v, 255], i * 4); }
  const texture = new THREE.DataTexture(pixels, size, size); texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(65, 45); texture.colorSpace = THREE.SRGBColorSpace; texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter; texture.anisotropy = 4; texture.needsUpdate = true;
  material.map = texture;
  const asphaltMap = texture.clone(); asphaltMap.repeat.set(48, 8); asphaltMap.needsUpdate = true;
  const asphalt = b.material(C.asphalt, .98); asphalt.map = asphaltMap;

  for (let x = S.left + 4; x < S.right; x += 8) b.box(C.joint, [x, .048, (S.front + S.rear) / 2], [.035, .004, depth]);
  for (let z = S.rear + 4; z < S.front; z += 8) b.box(C.joint, [0, .049, z], [width, .004, .035]);
  // Slotted trench sits flush with the apron, beyond dock bumpers.
  for (let x = E.minX; x < E.maxX; x += 1.2) {
    b.box(C.dark, [x, .06, E.front + 22], [1.15, .018, .24]);
    for (let i = 0; i < 4; i++) b.box(C.steel, [x - .4 + i * .26, .073, E.front + 22], [.045, .012, .24]);
  }
  for (const x of [R.west, R.east]) for (const z of [-30, 25, R.front]) { b.box(C.dark, [x + 5, .064, z], [.65, .03, .65]); b.box(C.steel, [x + 5, .082, z], [.5, .01, .5]); }
}
export function RoadSystem(b: CampusBuilder) {
  for (const z of [R.front, R.rear]) b.box(C.asphalt, [0, .05, z], [R.east - R.west + R.width, .014, R.width]);
  for (const x of [R.west, R.east]) b.box(C.asphalt, [x, .05, (R.front + R.rear) / 2], [R.width, .014, R.front - R.rear - R.width]);
  const spurStart = R.front + R.width / 2, spurEnd = S.front + 17;
  for (const x of [-24, 24]) b.box(C.asphalt, [x, .05, (spurEnd + spurStart) / 2], [10, .014, spurEnd - spurStart]);
  // Outside the fence, both access spurs meet the same low-detail industrial access road.
  b.box(C.asphalt, [0, .05, S.front + 22], [1000, .014, 10]);
  for (let x = -496; x < 500; x += 8) b.line(x, S.front + 22, 4, .17, C.white);
  for (let x = R.west + 12; x < R.east - 10; x += 7) for (const z of [R.front, R.rear]) b.line(x, z, 3, .18, C.white);
  for (const x of [R.west, R.east]) for (let z = R.rear + 12; z < R.front - 10; z += 7) b.line(x, z, .18, 3, C.white);
  for (const side of [-1, 1]) {
    b.line(0, S.front + 22 + side * 4.7, 1000, .17, C.white);
    for (const x of [R.west, R.east]) b.line(x + side * 5.7, (R.front + R.rear) / 2, .16, R.front - R.rear - R.width, C.white);
    for (const z of [R.front, R.rear]) {
      if (z === R.front && side > 0) continue;
      b.line(0, z + side * 5.7, R.east - R.west - R.width, .16, C.white);
    }
  }
  for (const x of [R.west - 6.3, R.east + 6.3]) b.box(C.curb, [x, .19, (R.front + R.rear) / 2], [.3, .28, R.front - R.rear + 12]);
  for (const z of [R.rear - 6.3, R.front + 6.3]) {
    if (z < 0) b.box(C.curb, [0, .19, z], [R.east - R.west + 13, .28, .3]);
    else for (const [x, w] of [[0, 37], [-67, 75], [67, 75]]) b.box(C.curb, [x, .19, z], [w, .28, .3]);
  }
  for (const x of [-55, 0, 55]) {
    b.label('FIRE LANE · KEEP CLEAR', [x, .089, R.front + 3.5], 12, 1, true, '#e3ce8d');
    b.line(x, R.front - 3, 2.5, .16, '#e0dfce'); b.line(x + 1, R.front - 2.5, 1.4, .16, '#e0dfce', -.7); b.line(x + 1, R.front - 3.5, 1.4, .16, '#e0dfce', .7);
  }
  b.label('ENTRY', [-24, .09, S.front - 4], 5, 1.2, true); b.label('EXIT', [24, .09, S.front - 4], 5, 1.2, true);
}
export function LoadingYard(b: CampusBuilder) {
  for (const bay of DOCK_BAYS) {
    for (const side of [-1, 1]) b.line(bay.x + side * bay.width / 2, bay.z + bay.length / 2, .16, bay.length);
    b.line(bay.x, bay.z + bay.length, bay.width, .16);
    for (let dz = 3; dz < 17; dz += 3) b.line(bay.x, bay.z + dz, .09, 1.3, C.white);
    b.label(bay.id, [bay.x, .09, bay.z + bay.length + 1.4], 2.6, .8, true, '#455971');
    // Restrained tire wear, aligned to the same reverse approach as each loading bay.
    for (const side of [-1, 1]) b.box(C.joint, [bay.x + side * .85, .052, bay.z + 8], [.14, .005, 11]);
  }
  // Parallel waiting bays outside the east circulation lane; employee parking to the west.
  for (let z = -24; z <= 38; z += 21) {
    for (const x of [R.east + 11, R.east + 16]) b.line(x, z + 8, .12, 18, '#e2dfcd');
    b.line(R.east + 13.5, z - 1, 5, .12, '#e2dfcd');
  }
  b.label('TRUCK HOLDING', [R.east + 13.5, .09, 48], 6, 1, true, '#a59670');
  for (let z = -35; z < 20; z += 3) { b.line(R.west - 15, z, 5.2, .1, '#e0dfce'); b.line(R.west - 17.6, z + 1.5, .1, 3, '#e0dfce'); }
  b.label('STAFF PARKING', [R.west - 14, .09, 25], 7, 1, true, '#9b927d');
}
