import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCampus, DOCK, WAREHOUSES } from '../src/logistics-model/model.ts';

import { BUILDING, BUILDING_SCALE } from '../src/logistics-model/building-scale.ts';

// Geometry inspection needs canvas-backed sign textures but no WebGL context.
// The browser screenshots separately verify the real renderer and controls.
const previousDocument = globalThis.document;
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, fillText() {} }) }) };
const campus = createCampus();
campus.root.updateMatrixWorld(true);
after(() => { campus.dispose(); if (previousDocument) globalThis.document = previousDocument; else delete globalThis.document; });

const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-5, `${message}: ${actual} vs ${expected}`);
function instances(group, match = () => true) {
  const items = [];
  group.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh) || !match(object)) return;
    object.geometry.computeBoundingBox();
    for (let index = 0; index < object.count; index++) {
      const local = new THREE.Matrix4(); object.getMatrixAt(index, local);
      const matrix = object.matrixWorld.clone().multiply(local);
      const bounds = object.geometry.boundingBox.clone().applyMatrix4(matrix);
      items.push({ bounds, size: bounds.getSize(new THREE.Vector3()), center: bounds.getCenter(new THREE.Vector3()), local });
    }
  });
  return items;
}
const buildings = WAREHOUSES.map(spec => ({ spec, object: campus.root.getObjectByName(`warehouse-${spec.id}`) }));
const pallets = buildings.map(({ object }) => instances(object.getObjectByName('pallet-racking'), mesh => mesh.geometry.name === 'pallet-1200x1000x150mm'));

test('all three buildings scale uniformly from the original door and remain aligned', () => {
  for (const { spec, object } of buildings) {
    const architecture = object.getObjectByName('scaled-architecture');
    near(architecture.scale.x, 3 / 3.4, 'X architecture scale');
    near(architecture.scale.y, 3 / 3.4, 'Y architecture scale');
    near(architecture.scale.z, 3 / 3.4, 'Z architecture scale');
    const floor = instances(object.getObjectByName('foundation-and-canopy'), mesh => mesh.material.color.getHexString() === 'd3d3ca')[0];
    near(floor.size.x, 60 * 3 / 3.4, 'actual warehouse floor width');
    near(floor.size.z, 88 * 3 / 3.4, 'actual warehouse floor depth');
    near(floor.bounds.max.y, BUILDING.floorY, 'actual floor top');
    near(spec.eave, 16.8 * 3 / 3.4, 'eave height'); near(spec.z, 0, 'front alignment');
  }
  near(buildings[1].spec.x - buildings[0].spec.x - BUILDING.width, BUILDING.gap, 'left wall gap');
  near(buildings[2].spec.x - buildings[1].spec.x - BUILDING.width, BUILDING.gap, 'right wall gap');
});

test('actual pallet geometry is 1200 × 1000 × 150 mm with no display scale multiplier', () => {
  for (const units of pallets) {
    assert.ok(units.length > 1700, 'each building contains a full rack installation');
    for (const unit of units) {
      near(unit.size.x, 1.2, 'pallet depth'); near(unit.size.z, 1, 'pallet width'); near(unit.size.y, .15, 'pallet height');
      const scale = new THREE.Vector3().setFromMatrixScale(unit.local);
      near(scale.x, 1, 'X scale'); near(scale.y, 1, 'Y scale'); near(scale.z, 1, 'Z scale');
    }
  }
});

test('all 27 roller curtains close 3 m openings at floor level and levelers fit a truck body', () => {
  for (const { object } of buildings) {
    const doors = campus.doors.filter(door => door.warehouse === object.userData.warehouse).map(door => {
      const panels = instances(door.group, mesh => mesh.name === 'shutter-curtain');
      const bounds = panels.reduce((box, panel) => box.union(panel.bounds), new THREE.Box3());
      return { bounds, size: bounds.getSize(new THREE.Vector3()) };
    });
    assert.equal(doors.length, 9);
    for (const door of doors) {
      near(door.size.x, 3, 'door width'); near(door.size.y, DOCK.clearHeight, 'door height'); near(door.bounds.min.y, BUILDING.floorY, 'door threshold');
      near((door.size.x - 2.55) / 2, .225, 'centred body clearance per side');
    }
    const plates = instances(object.getObjectByName('foundation-and-canopy'), mesh => mesh.material.color.getHexString() === '8f9d9e').filter(unit => Math.abs(unit.size.z - 1.2 * BUILDING_SCALE) < 1e-5);
    assert.equal(plates.length, 9);
    for (const plate of plates) { near(plate.size.x, 2, 'leveler width'); near(plate.bounds.max.y, BUILDING.floorY, 'leveler top'); }
  }
});

test('all actual rack uprights are 8 m high and stand on the warehouse floor', () => {
  for (const { object } of buildings) {
    const columns = instances(object.getObjectByName('pallet-racking'), mesh => mesh.material.color.getHexString() === '315a78').filter(unit => Math.abs(unit.size.y - 8) < 1e-5);
    assert.equal(columns.length, 640);
    for (const column of columns) {
      near(column.bounds.min.y, BUILDING.floorY, 'upright base'); near(column.bounds.max.y, BUILDING.floorY + 8, 'upright top');
      near(column.size.x, .07, 'upright depth'); near(column.size.z, .09, 'upright width');
    }
  }
});

test('actual orange beam spans are 2.5 m and provide four raised levels above the ground level', () => {
  for (const { object } of buildings) {
    const beams = instances(object.getObjectByName('pallet-racking'), mesh => mesh.material.color.getHexString() === 'df7637');
    assert.equal(beams.length, 2304);
    for (const beam of beams) { near(beam.size.z, 2.5, 'clear beam span'); near(beam.size.y, .12, 'beam height'); }
    assert.equal(new Set(beams.map(beam => beam.bounds.max.y.toFixed(3))).size, 4);
  }
});

test('the outside faces of each upright frame are 1.2 m apart and the back-to-back frame gap is .3 m', () => {
  for (const { object } of buildings) {
    const columns = instances(object.getObjectByName('pallet-racking'), mesh => mesh.material.color.getHexString() === '315a78')
      .filter(unit => Math.abs(unit.size.y - 8) < 1e-5 && Math.abs(unit.center.z - 4.5) < 1e-5).sort((a, b) => a.center.x - b.center.x);
    assert.equal(columns.length, 32);
    for (let column = 0; column < columns.length; column += 2) near(columns[column + 1].bounds.max.x - columns[column].bounds.min.x, 1.2, 'frame outside depth');
    for (let column = 0; column < columns.length; column += 4) near(columns[column + 2].bounds.min.x - columns[column + 1].bounds.max.x, .3, 'back-to-back frame gap');
  }
});

test('aisles retain 3.5 m between outermost footplates and 3.59 m between pallet edges', () => {
  for (let index = 0; index < buildings.length; index++) {
    const { spec } = buildings[index];
    const rows = Array.from({ length: 8 }, (_, row) => {
      const center = spec.x + (row - 3.5) * 6.29;
      const units = pallets[index].filter(unit => Math.abs(unit.center.x - center) < 1.35);
      return { min: Math.min(...units.map(unit => unit.bounds.min.x)), max: Math.max(...units.map(unit => unit.bounds.max.x)) };
    });
    for (let row = 1; row < rows.length; row++) near(rows[row].min - rows[row - 1].max, 3.59, 'loaded aisle clearance');
    rows.forEach(row => near(row.max - row.min, 2.7, 'back-to-back loaded envelope'));
    const feet = instances(buildings[index].object.getObjectByName('pallet-racking'), mesh => mesh.material.color.getHexString() === '8f9d9e').filter(unit => Math.abs(unit.size.y - .028) < 1e-5);
    const footRows = Array.from({ length: 8 }, (_, row) => {
      const center = spec.x + (row - 3.5) * 6.29;
      const units = feet.filter(unit => Math.abs(unit.center.x - center) < 1.4);
      return { min: Math.min(...units.map(unit => unit.bounds.min.x)), max: Math.max(...units.map(unit => unit.bounds.max.x)) };
    });
    for (let row = 1; row < footRows.length; row++) near(footRows[row].min - footRows[row - 1].max, 3.5, 'footplate aisle clearance');
  }
});

test('each full bay has two 1 m pallets within a 2.5 m clear span and actual 166.7 mm gaps', () => {
  for (let index = 0; index < buildings.length; index++) {
    const { spec } = buildings[index];
    const reference = pallets[index].filter(unit => Math.abs(unit.center.x - (spec.x - 2.395)) < 1e-4 && Math.abs(unit.bounds.min.y - BUILDING.floorY) < 1e-4 && unit.center.z > 22.63 && unit.center.z < 25.22).sort((a, b) => a.center.z - b.center.z);
    assert.equal(reference.length, 2, 'two pallets in fully occupied front bay');
    const left = 22.675, right = 25.175;
    near(reference[0].bounds.min.z - left, 1 / 6, 'left gap');
    near(reference[1].bounds.min.z - reference[0].bounds.max.z, 1 / 6, 'middle gap');
    near(right - reference[1].bounds.max.z, 1 / 6, 'right gap');
    const allLevels = pallets[index].filter(unit => Math.abs(unit.center.x - (spec.x - 2.395)) < 1e-4 && unit.center.z > 22.63 && unit.center.z < 25.22);
    assert.equal(allLevels.length, 10, 'five levels and two pallets per level');
  }
});

test('racks remain inside the building, below the roof, and leave the staging area clear', () => {
  for (const { spec, object } of buildings) {
    const units = instances(object.getObjectByName('pallet-racking'));
    for (const { bounds } of units) {
      assert.ok(bounds.min.x > spec.x - spec.width / 2 + .2 && bounds.max.x < spec.x + spec.width / 2 - .2);
      assert.ok(bounds.min.z > -spec.depth / 2 + .2 && bounds.max.z < spec.depth / 2 - 11, 'front 11 m is reserved for staging');
      assert.ok(bounds.min.y >= BUILDING.floorY - 1e-5 && bounds.max.y < spec.eave - .3);
    }
  }
});

test('actual pallets do not intersect building columns or the central cross-aisle', () => {
  for (let index = 0; index < buildings.length; index++) {
    const columns = instances(buildings[index].object.getObjectByName('steel-structure')).filter(unit => unit.size.y > 10 && unit.size.x < 1 && unit.size.z < 1);
    for (const pallet of pallets[index]) {
      assert.ok(pallet.bounds.max.z < -5.4 || pallet.bounds.min.z > 4.5, 'central column zone remains clear');
      assert.ok(columns.every(column => !column.bounds.intersectsBox(pallet.bounds)), 'pallet avoids structural columns');
    }
  }
});

test('reference person is actually 1.75 m tall', () => {
  for (const { object } of buildings) {
    const bounds = new THREE.Box3().setFromObject(object.getObjectByName('height-reference-1.75m'));
    near(bounds.max.y - bounds.min.y, 1.75, 'person height'); near(bounds.min.y, BUILDING.floorY, 'feet on floor');
  }
});

test('cutaway toggles do not change the actual scale or rack matrices', () => {
  const group = buildings[1].object.getObjectByName('pallet-racking');
  const before = new THREE.Box3().setFromObject(group);
  campus.update(false, true, true);
  assert.equal(buildings[1].object.getObjectByName('front-columns').visible, false);
  assert.equal(buildings[1].object.getObjectByName('loading-canopy').visible, false);
  const during = new THREE.Box3().setFromObject(group); assert.ok(before.equals(during));
  campus.update(true, false, false);
  assert.equal(buildings[1].object.getObjectByName('front-columns').visible, true);
  assert.ok(before.equals(new THREE.Box3().setFromObject(group)));
});

