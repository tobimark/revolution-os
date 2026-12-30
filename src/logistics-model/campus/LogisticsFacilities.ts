import { CampusBuilder, C } from './builder';
import { ENVELOPE as E, SITE as S, ROAD as R } from './layout';
export function LogisticsFacilities(b: CampusBuilder) {
  // Fence gates align with the two 10 m wide access roads.
  for (const z of [S.rear, S.front]) for (let x = S.left; x < S.right; x += 3) {
    if (z === S.front && (Math.abs(x + 24) < 7 || Math.abs(x - 24) < 7)) continue;
    b.box(C.steel, [x, 1.25, z], [.09, 2.4, .09]);
    for (const y of [.35, 2.25]) b.box(C.steel, [x + 1.45, y, z], [2.9, .065, .065]);
    for (let dx = .3; dx < 3; dx += .45) b.box('#85918a', [x + dx, 1.3, z], [.025, 1.85, .025]);
  }
  for (const x of [S.left, S.right]) for (let z = S.rear; z < S.front; z += 3) {
    b.box(C.steel, [x, 1.25, z], [.09, 2.4, .09]);
    for (const y of [.35, 2.25]) b.box(C.steel, [x, y, z + 1.45], [.065, .065, 2.9]);
    for (let dz = .3; dz < 3; dz += .45) b.box('#85918a', [x, 1.3, z + dz], [.025, 1.85, .025]);
  }
  for (const x of [R.west - 7.5, R.east + 7.5]) for (const z of [S.rear + 10, -20, 24, R.front - 6]) {
    b.box(C.curb, [x, .3, z], [.8, .5, .8]); b.add('cylinder', C.steel, [x, 5.2, z], [.09, 10, .09]);
    b.box(C.steel, [x + (x < 0 ? 1 : -1), 10.15, z], [2.4, .14, .22]); b.box('#e3e4cf', [x + (x < 0 ? 2 : -2), 10.03, z], [.85, .1, .5]);
  }
  for (const x of [-17.5, 17.5]) {
    b.box(C.yellow, [x, .65, S.front - 2], [.5, 1.2, .5]);
    b.box(C.white, [x + (x < 0 ? -3 : 3), 1.15, S.front - 2], [6, .15, .15]);
    for (let dx = 1; dx < 6; dx += 1) b.box(C.red, [x + (x < 0 ? -dx : dx), 1.15, S.front - 1.99], [.4, .16, .17]);
  }
  // Gatehouse and maintenance facilities stay in non-operational perimeter pockets.
  b.box(C.curb, [0, .22, S.front - 7], [9, .35, 7]);
  b.box(C.white, [0, 1.6, S.front - 7], [7, 3.1, 4.5]); b.box(C.red, [0, 3.25, S.front - 7], [7.4, .22, 4.9]);
  b.box(C.dark, [0, 1.9, S.front - 4.72], [5.8, 1.3, .06]); b.label('GATE / SECURITY', [0, 2.95, S.front - 4.68], 5.8, .4);
  for (const x of [-33, 33]) { b.box(C.steel, [x, 1.5, S.front - 4], [.08, 3, .08]); b.label('10', [x, 2.7, S.front - 3.9], 1, 1, false, '#b64736', '#eee9dc'); }
  for (const x of [E.minX - 3, E.maxX + 3]) for (const z of [E.rear + 3, E.front - 5]) {
    b.add('cylinder', C.red, [x, .5, z], [.15, .9, .15]); b.box(C.red, [x, .8, z], [.55, .1, .13]);
    for (const dx of [-.6, .6]) b.add('cylinder', C.yellow, [x + dx, .55, z], [.07, 1, .07]);
  }
  for (let i = 0; i < 3; i++) {
    b.box('#919d96', [E.maxX - 7 + i * 2.3, 1.1, E.rear - 3], [1.6, 2.1, .9]);
    b.box(C.dark, [E.maxX - 7 + i * 2.3, 1.2, E.rear - 2.53], [.5, .1, .03]);
  }
  b.box(C.curb, [R.west - 14, .15, 60], [10, .2, 12]);
  for (let i = 0; i < 3; i++) { b.box('#627f72', [R.west - 16 + i * 2, .65, 60], [1.3, 1.2, 1.2]); b.box(C.dark, [R.west - 16 + i * 2, 1.29, 60], [1.4, .12, 1.3]); }
  b.box(C.white, [R.west - 14, 1.8, 73], [8, 3.5, 5]); b.box(C.steel, [R.west - 14, 3.65, 73], [8.5, .2, 5.5]);
  b.label('SERVICE', [R.west - 14, 2.7, 75.55], 4, .5, false, '#46575b');
}
export function VegetationSystem(b: CampusBuilder) {
  const tree = (x: number, z: number, n: number) => {
    const size = 1 + .13 * Math.sin(n * 3.5);
    b.add('cylinder', '#73685c', [x, 1.6, z], [.15, 3.1, .15]);
    b.add('crown', n % 2 ? '#568f60' : C.leaf, [x, 3.8 * size, z], [2.15 * size, 2.35 * size, 1.95], n * .7);
    b.add('crown', '#72ac69', [x - .65, 4.7 * size, z + .4], [1.65 * size, 1.9, 1.65], n);
    b.add('crown', '#4c9968', [x + .95, 3.35 * size, z - .3], [1.45, 1.5, 1.55], n);
  };
  for (const x of [S.left + 3, S.right - 3]) {
    b.box(C.grass, [x, .17, (S.rear + S.front) / 2], [4, .24, S.front - S.rear - 5]);
    for (let z = S.rear + 8, i = 0; z < S.front - 5; z += 11, i++) tree(x, z, i);
  }
  b.box(C.grass, [0, .16, S.rear + 4], [S.right - S.left - 7, .22, 5]);
  for (let x = S.left + 12; x < S.right; x += 14) tree(x, S.rear + 4, Math.round(x));
  for (const [x, w] of [[-70, 60], [0, 22], [70, 60]]) {
    b.box(C.grass, [x, .17, S.front - 5], [w, .24, 6]);
    for (let dx = -w / 2 + 2; dx < w / 2; dx += 4) b.add('crown', '#539570', [x + dx, .65, S.front - 5], [1.4, .65, 1.2]);
    if (x) for (let i = -2; i <= 2; i++) tree(x + i * 12, S.front - 4, i);
  }
}
export function DistantContext(b: CampusBuilder) {
  for (let i = 0; i < 6; i++) {
    const x = -185 + i * 72, z = S.rear - 65 - (i % 2) * 24;
    b.box('#b6c7d9', [x, -.15, z + 6], [58, .4, 44]);
    b.box(i % 2 ? '#b4c6d9' : '#c6d4e2', [x, 5, z], [48, 10, 26]); b.box('#bfccdd', [x, 10.2, z], [49, .4, 27]);
    b.box('#a4b6ca', [x, 6.8, z + 13.6], [47, .28, 1.6]);
    for (let dx = -18; dx <= 18; dx += 9) b.box('#91a8bf', [x + dx, 3, z + 13.05], [4, 6, .08]);
  }
  for (let i = 0; i < 24; i++) b.add('crown', '#8cadad', [-170 + i * 15, 3.3, S.rear - 24 - (i % 3) * 4], [3.3, 4, 3.1]);
}
