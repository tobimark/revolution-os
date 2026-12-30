import * as THREE from 'three';
import { CampusBuilder, C } from './builder';
import { CAMPUS_VEHICLES, ROAD, SITE } from './layout';
export function VehicleSystem() {
  const root = new THREE.Group(); root.name = 'vehicles';
  for (const [index, pose] of CAMPUS_VEHICLES.entries()) {
    const b = new CampusBuilder();
    // 12 m trailer + tractor, 2.55 m body width, 4.05 m overall height.
    b.box(C.dark, [0, .72, 7.8], [2.25, .25, 14.5]);
    b.box(index === 1 ? '#c0d4ed' : '#e8f0fa', [0, 2.64, 6.05], [2.55, 2.9, 12]);
    b.box('#a5afad', [0, 1.15, 6.05], [2.55, .12, 12]);
    b.box(index === 1 ? '#ee6134' : '#286fe2', [0, 2, 13.55], [2.5, 2.5, 2.8]);
    b.box(C.dark, [0, 2.6, 14.98], [2.18, .9, .04]);
    for (const side of [-1, 1]) {
      b.box(C.dark, [side * 1.26, 2.6, 13.9], [.04, .9, 1.4]);
      b.box(C.steel, [side * 1.43, 2.5, 14.7], [.22, .35, .16]);
      b.box('#eae4c2', [side * .85, 1.1, 15], [.42, .18, .05]);
      for (let z = 1; z < 12; z += .65) b.box('#c2cac6', [side * 1.28, 2.65, z], [.025, 2.6, .035]);
      b.box('#286fe2', [side * 1.3, 2.45, 6.05], [.035, .38, 11.9]);
    }
    b.box(C.dark, [0, .8, 15], [2.5, .3, .15]);
    b.box(C.red, [0, 1, -.03], [2.45, .1, .06]);
    b.label('EVOLUTION LOGISTICS', [0, 2.9, -.035], 2.2, .45, false, '#53666b');
    // Wheel axes run across the vehicle; shared geometry within each pose group.
    const tireGeo = new THREE.CylinderGeometry(.49, .49, .28, 14); tireGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: '#2c3234', roughness: .94 });
    for (const x of [-1.12, 1.12]) for (const z of [2, 3.2, 4.4, 10.5, 11.7, 14]) {
      const tire = new THREE.Mesh(tireGeo, tireMat); tire.position.set(x, SITE.y + .49, z); tire.castShadow = true; tire.raycast = () => {}; b.root.add(tire);
    }
    const group = b.finish(pose.id); group.position.set(pose.x, 0, pose.z); group.rotation.y = pose.yaw; group.userData.dispatch = pose; root.add(group);
  }
  const staff = new CampusBuilder();
  for (let i = 0; i < 7; i++) {
    const x = ROAD.west - 15, z = -33.5 + i * 6;
    staff.box(i % 2 ? '#a3afb1' : '#e0e2dc', [x, .65, z], [4.4, 1.1, 1.8]);
    staff.box(C.dark, [x + .1, 1.35, z], [2.3, .6, 1.6]);
    for (const dx of [-1.4, 1.4]) for (const dz of [-.9, .9]) staff.box('#303738', [x + dx, .4, z + dz], [.6, .65, .18]);
  }
  root.add(staff.finish('staff-vehicles')); return root;
}
