import * as THREE from 'three';
import { BUILDING } from './building-scale';
import { PAIR_CLEARANCE_DEPTH, RACK, ROW_CENTERS } from './rack-layout';
import { defaultCargo, stageZ } from './cargo-layout';
import type { CargoSlot } from './cargo-layout';
import { setCargoVisible } from './cargo-instance';
import type { CargoRecord } from './cargo-instance';

// Chosen animation dimensions, in metres; the photograph supplies the visual form.
export const TRUCK = { width: 1.27, rear: 1.22, forkLength: 1.15, forkWidth: .10, forkThickness: .04,
  forkSpacing: .5, reach: .75, liftClearance: .12, minimumCapacity: 12, futureReserve: 2,
  travelHeight: .38, insertHeight: .075, deckUnderside: RACK.pallet.height * .122 / .144 } as const;
export const maxTruckLift = (levels: readonly number[] = RACK.levels) => Math.max(TRUCK.minimumCapacity, Math.max(...levels) + TRUCK.deckUnderside + TRUCK.liftClearance + TRUCK.futureReserve);
export const availableTruckLift = (levels: readonly number[], clearance: number) => Math.max(.06, Math.min(maxTruckLift(levels), clearance - 1.3, .75 * (clearance + 2.8)));
export type TruckAction = 'pick' | 'return' | 'pause' | 'resume' | 'reset' | 'manual';
export interface TruckCommand { serial: number; action: TruckAction; height?: number; reach?: number }
export interface TruckPose { x: number; z: number; yaw: number; lift: number; reach: number }
export interface TruckStatus extends TruckPose {
  state: 'idle' | 'running' | 'paused' | 'staged' | 'error'; phase: string; progress: number; carrying: boolean;
  warehouse: string; targetId: string; maxLift: number; message: string;
}
type Materials = Record<'red' | 'dark' | 'steel' | 'white' | 'yellow' | 'timber' | 'carton' | 'cartonLight' | 'cartonGray' | 'tape', THREE.Material>;
interface Motion { label: string; from: TruckPose; to: TruckPose; duration: number; event?: () => void }

export function aisleFor(slot: CargoSlot) {
  const outward = slot.face ? 1 : -1, pair = ROW_CENTERS[slot.row];
  const edge = pair + outward * PAIR_CLEARANCE_DEPTH / 2;
  const outer = (slot.row === 0 && !slot.face) || (slot.row === ROW_CENTERS.length - 1 && slot.face);
  const aisleX = outer ? (edge + outward * (BUILDING.width / 2 - .16)) / 2 : edge + outward * RACK.clearAisle / 2;
  return { outward, aisleX, pickupX: slot.x + outward * 1.35, yaw: outward === 1 ? Math.PI : 0 };
}

export class ReachTruck {
  readonly root = new THREE.Group();
  readonly vehicle = new THREE.Group();
  readonly carriage = new THREE.Group();
  readonly reachFrame = new THREE.Group();
  readonly mastStages: THREE.Group[] = [];
  readonly forks: THREE.Mesh[] = [];
  readonly wheels: THREE.Mesh[] = [];
  readonly marker: THREE.LineSegments;
  readonly pad: THREE.Mesh;
  readonly maximumLift = availableTruckLift(RACK.levels, BUILDING.eave - BUILDING.floorY - .3);
  pose: TruckPose = { x: 0, z: stageZ, yaw: 0, lift: .1, reach: 0 };
  private record!: CargoRecord;
  private motions: Motion[] = [];
  private index = 0;
  private elapsed = 0;
  private duration = 0;
  private completed = 0;
  private paused = false;
  private returning = false;
  private message = '';
  private payload: THREE.Group | null = null;
  private warehouseX = 0;
  private manual = false;
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  private readonly tube = new THREE.CylinderGeometry(1, 1, 1, 16);

  constructor(private scene: THREE.Group, readonly inventory: CargoRecord[], private palletGeometry: THREE.BufferGeometry, private materials: Materials, presentationOnly = false) {
    this.root.name = 'reach-truck-system'; this.vehicle.name = 'reach-truck'; this.root.add(this.vehicle);
    this.reachFrame.name = 'reach-mechanism'; this.carriage.name = 'fork-carriage';
    this.vehicle.add(this.reachFrame); this.reachFrame.add(this.carriage);
    const part = (parent: THREE.Object3D, name: string, material: THREE.Material, position: [number, number, number], size: [number, number, number], rotation = 0) => {
      const mesh = new THREE.Mesh(this.box, material); mesh.name = name; mesh.position.set(...position); mesh.scale.set(...size); mesh.rotation.y = rotation;
      mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
    };
    part(this.vehicle, 'lower-chassis', materials.dark, [-.5, .22, 0], [1.42, .28, 1.27]);
    part(this.vehicle, 'red-battery-body', materials.red, [-.83, .83, -.06], [.75, 1.12, 1.1]);
    part(this.vehicle, 'battery-lid', materials.dark, [-.83, 1.42, -.06], [.78, .09, 1.12]);
    part(this.vehicle, 'rear-white-panel', materials.white, [-1.208, 1.05, 0], [.015, .42, .65]);
    part(this.vehicle, 'side-step', materials.steel, [-.48, .34, .48], [.62, .08, .31]);
    for (const side of [-1, 1]) {
      part(this.vehicle, 'reach-leg', materials.dark, [.28, .16, side * .56], [1.32, .17, .09]);
      const wheel = new THREE.Mesh(this.tube, materials.dark); wheel.name = 'front-load-wheel';
      wheel.rotation.x = Math.PI / 2; wheel.scale.set(.14, .08, .14); wheel.position.set(.84, .14, side * .555); this.vehicle.add(wheel); this.wheels.push(wheel);
      const hub = new THREE.Mesh(this.tube, materials.steel); hub.rotation.x = Math.PI / 2; hub.scale.set(.07, .09, .07); hub.position.copy(wheel.position); this.vehicle.add(hub);
      part(this.vehicle, 'overhead-guard-post', materials.dark, [-.36, 1.35, side * .51], [.055, 1.62, .055]);
      part(this.vehicle, 'rear-guard-post', materials.dark, [-1.12, 1.49, side * .51], [.055, 1.34, .055]);
    }
    const drive = new THREE.Mesh(this.tube, materials.dark); drive.rotation.x = Math.PI / 2; drive.scale.set(.18, .19, .18); drive.position.set(-1.02, .18, 0); this.vehicle.add(drive); this.wheels.push(drive);
    part(this.vehicle, 'overhead-guard', materials.dark, [-.76, 2.18, 0], [.90, .09, 1.17]);
    for (let x = -.98; x < -.35; x += .16) part(this.vehicle, 'guard-crossbar', materials.steel, [x, 2.24, 0], [.045, .04, 1.08]);
    part(this.vehicle, 'operator-seat', materials.dark, [-.74, .96, .16], [.45, .13, .52]);
    part(this.vehicle, 'seat-backrest', materials.dark, [-.98, 1.19, .16], [.12, .55, .52]);
    part(this.vehicle, 'control-console', materials.dark, [-.27, 1.12, -.18], [.25, .27, .48]);
    part(this.vehicle, 'console-screen', materials.white, [-.23, 1.29, -.18], [.16, .025, .22]);
    part(this.vehicle, 'joystick', materials.steel, [-.2, 1.39, .11], [.035, .16, .035]);
    part(this.vehicle, 'joystick-grip', materials.dark, [-.2, 1.48, .11], [.075, .07, .075]);
    // Four nested stages retain their section sizes; stage travel grows with actual lift.
    const stageHeight = Math.max(3.4, (this.maximumLift - 2.4) / 3 + .2);
    for (let stage = 0; stage < 4; stage++) {
      const group = new THREE.Group(); group.name = `mast-stage-${stage + 1}`; this.mastStages.push(group); this.reachFrame.add(group);
      for (const side of [-1, 1]) part(group, 'mast-rail', materials.dark, [-.12 + stage * .025, .2 + stageHeight / 2, side * (.40 - stage * .05)], [.10 - stage * .009, stageHeight, .10]);
      for (const y of [.26, stageHeight + .12]) part(group, 'mast-cross-member', materials.steel, [-.12 + stage * .025, y, 0], [.11, .09, .85 - stage * .1]);
    }
    part(this.carriage, 'carriage-backplate', materials.dark, [-.045, .34, 0], [.09, .76, .84]);
    for (const side of [-1, 1]) {
      const fork = part(this.carriage, 'fork-tine', materials.steel, [TRUCK.forkLength / 2, -TRUCK.forkThickness / 2, side * TRUCK.forkSpacing / 2], [TRUCK.forkLength, TRUCK.forkThickness, TRUCK.forkWidth]);
      this.forks.push(fork);
      part(this.carriage, 'fork-heel', materials.steel, [.025, .23, side * TRUCK.forkSpacing / 2], [.05, .5, TRUCK.forkWidth]);
      part(this.carriage, 'load-backrest-upright', materials.dark, [-.08, .66, side * .39], [.045, 1.28, .045]);
    }
    for (const y of [.6, .94, 1.27]) part(this.carriage, 'load-backrest-bar', materials.dark, [-.08, y, 0], [.045, .035, .82]);
    const ram = new THREE.Mesh(this.tube, materials.steel); ram.name = 'hydraulic-cylinder'; ram.scale.set(.045, 2.65, .045); ram.position.set(-.24, 1.6, 0); this.reachFrame.add(ram);
    const markerGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.25, RACK.loadHeight + RACK.pallet.height + .05, 1.05));
    this.marker = new THREE.LineSegments(markerGeometry, new THREE.LineBasicMaterial({ color: '#db963d', transparent: true, opacity: .85 })); this.marker.name = 'selected-cargo-outline'; this.root.add(this.marker);
    this.pad = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.3), new THREE.MeshBasicMaterial({ color: '#b5c1a2', transparent: true, opacity: .5, depthWrite: false })); this.pad.rotation.x = -Math.PI / 2; this.pad.name = 'forklift-staging-pad'; this.root.add(this.pad);
    if (presentationOnly) { this.marker.visible = false; this.pad.visible = false; this.root.visible = false; scene.add(this.root); return; }
    this.record = inventory.find(record => record.slot.id === defaultCargo().id)!;
    scene.add(this.root); this.select(this.record.slot.id);
  }

  /** Presentation adapter only; task state and inventory are owned by the execution engine. */
  present(pose: TruckPose | null) {
    this.root.visible = !!pose;
    if (pose) { this.pose = pose; this.applyPose(); }
  }

  select(id: string) {
    if (this.motions.length || this.record.status !== 'rack') return false;
    const record = this.inventory.find(item => item.slot.id === id); if (!record) return false;
    this.record = record; this.warehouseX = this.scene.getObjectByName(`warehouse-${record.slot.warehouse}`)!.position.x;
    this.duration = this.completed = 0; this.manual = false;
    const aisle = aisleFor(record.slot);
    const stageYaw = aisle.aisleX > BUILDING.width / 2 - 3.5 ? Math.PI : 0;
    this.pose = { x: this.warehouseX + aisle.aisleX, z: stageZ, yaw: stageYaw, lift: .1, reach: 0 };
    this.marker.position.set(this.warehouseX + record.slot.x, BUILDING.floorY + record.slot.support + (RACK.loadHeight + RACK.pallet.height) / 2, record.slot.z);
    this.pad.position.set(this.pose.x + Math.cos(stageYaw) * 1.35, BUILDING.floorY + .006, stageZ);
    this.message = ''; this.applyPose(); return true;
  }

  command(command: TruckCommand) {
    if (command.action === 'reset') { this.reset(); return; }
    if (command.action === 'pause') { this.paused = true; return; }
    if (command.action === 'resume') { this.paused = false; return; }
    if (this.motions.length) return;
    if (command.action === 'manual') {
      if (this.record.status !== 'rack') return;
      const height = THREE.MathUtils.clamp(command.height ?? this.pose.lift, .06, this.maximumLift);
      this.manual = true; this.start([{ ...this.pose, lift: height, reach: THREE.MathUtils.clamp(command.reach ?? this.pose.reach, 0, TRUCK.reach) }], ['Testing forks']); return;
    }
    if (command.action === 'pick' && this.record.status !== 'rack') return;
    if (command.action === 'return' && this.record.status !== 'staged') return;
    const required = this.record.slot.support + TRUCK.deckUnderside + TRUCK.liftClearance;
    if (required > this.maximumLift || BUILDING.floorY + required - TRUCK.deckUnderside + RACK.pallet.height + RACK.loadHeight > BUILDING.eave - .3) {
      this.message = 'Insufficient lift height or clearance'; return;
    }
    this.manual = false; this.returning = command.action === 'return'; this.plan();
  }

  private start(poses: TruckPose[], labels: string[], events: Map<number, () => void> = new Map()) {
    this.motions = []; let previous = { ...this.pose };
    poses.forEach((next, i) => {
      const angle = Math.atan2(Math.sin(next.yaw - previous.yaw), Math.cos(next.yaw - previous.yaw));
      const to = { ...next, yaw: previous.yaw + angle };
      const distance = Math.hypot(to.x - previous.x, to.z - previous.z);
      const duration = Math.max(.16, distance / 1.4, Math.abs(to.lift - previous.lift) / (this.payload?.parent === this.carriage ? .48 : .65), Math.abs(to.reach - previous.reach) / .35, Math.abs(angle) / 1.2);
      this.motions.push({ label: labels[i], from: previous, to, duration, event: events.get(i) }); previous = to;
    });
    this.index = this.elapsed = this.completed = 0; this.paused = false;
    this.duration = this.motions.reduce((sum, motion) => sum + motion.duration, 0);
  }

  private plan() {
    const slot = this.record.slot, aisle = aisleFor(slot), homeX = this.warehouseX + aisle.aisleX;
    const stageYaw = aisle.aisleX > BUILDING.width / 2 - 3.5 ? Math.PI : 0;
    const pickupX = this.warehouseX + aisle.pickupX, insert = slot.support + TRUCK.insertHeight, contact = slot.support + TRUCK.deckUnderside;
    const poses: TruckPose[] = [], labels: string[] = [], events = new Map<number, () => void>();
    let cursor = { ...this.pose };
    const add = (label: string, delta: Partial<TruckPose>, event?: () => void) => { cursor = { ...cursor, ...delta }; poses.push(cursor); labels.push(label); if (event) events.set(poses.length - 1, event); };
    const route = (inward: boolean) => {
      const zGoal = inward ? slot.z : stageZ, travelYaw = inward ? Math.PI / 2 : -Math.PI / 2;
      add('Aligning with aisle', { yaw: travelYaw });
      if (slot.z < 0) {
        // Bypass the central structural column in the clear cross-aisle.
        const bypass = homeX + (aisle.aisleX > 0 ? -1.5 : 1.5);
        add('Entering cross aisle', { z: inward ? 2.3 : -3.5 });
        add('Turning around columns', { yaw: bypass > homeX ? 0 : Math.PI }); add('Entering bypass', { x: bypass });
        add('Turning into cross aisle', { yaw: travelYaw }); add('Clearing center column', { z: inward ? -3.5 : 2.3 });
        add('Turning back into aisle', { yaw: homeX > bypass ? 0 : Math.PI }); add('Centering in aisle', { x: homeX }); add('Driving down aisle', { yaw: travelYaw });
      }
      add(inward ? 'Approaching rack' : 'Returning to staging', { z: zGoal });
    };
    const fromStaging = () => {
      add('Aligning with staged pallet', { yaw: stageYaw, lift: TRUCK.insertHeight, reach: 0 });
      add('Inserting forks', { reach: TRUCK.reach }); add('Engaging pallet', { lift: TRUCK.deckUnderside }, () => this.attach());
      add('Lifting staged load', { lift: TRUCK.deckUnderside + TRUCK.liftClearance }); add('Retracting pallet', { reach: 0 }); add('Lowering for travel', { lift: TRUCK.travelHeight });
    };
    if (this.returning) fromStaging(); else add('Lowering forks for travel', { lift: .1, reach: 0 });
    route(true);
    add('Aligning with slot', { yaw: aisle.yaw });
    add(this.returning ? 'Raising load to rack' : 'Raising forks to pick level', { lift: this.returning ? contact + TRUCK.liftClearance : insert });
    add('Approaching rack', { x: pickupX });
    if (!this.returning) {
      add('Inserting forks', { reach: TRUCK.reach });
      add('Engaging pallet', { lift: contact }, () => this.attach()); add('Lifting clear of beams', { lift: contact + TRUCK.liftClearance });
      add('Retracting load', { reach: 0 });
    } else {
      add('Placing load in original slot', { reach: TRUCK.reach });
      add('Setting pallet on beams', { lift: contact }, () => this.restoreRack()); add('Lowering forks', { lift: insert }); add('Retracting forks', { reach: 0 });
    }
    add('Reversing from rack', { x: homeX }); add('Lowering forks for travel', { lift: this.returning ? .1 : TRUCK.travelHeight });
    route(false); add('Aligning with staging slot', { yaw: stageYaw });
    if (!this.returning) {
      add('Extending over staging slot', { reach: TRUCK.reach }); add('Setting down pallet', { lift: TRUCK.deckUnderside }, () => this.stage());
      add('Lowering forks', { lift: TRUCK.insertHeight }); add('Retracting forks', { reach: 0 });
    }
    this.start(poses, labels, events);
  }

  private makePayload() {
    const group = new THREE.Group(); group.name = `handled-cargo-${this.record.slot.id}`; group.userData.cargoId = this.record.slot.id;
    const pallet = new THREE.Mesh(this.palletGeometry, this.materials.timber); pallet.name = 'handled-pallet'; group.add(pallet);
    const depth = RACK.pallet.depth - .04, width = RACK.pallet.width - .04;
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const carton = new THREE.Mesh(this.box, this.materials[this.record.slot.color]); carton.position.set(dx * (depth + .008) / 4, RACK.pallet.height + RACK.loadHeight / 2, dz * (width + .008) / 4); carton.scale.set((depth - .008) / 2, RACK.loadHeight, (width - .008) / 2); group.add(carton);
      const tape = new THREE.Mesh(this.box, this.materials.tape); tape.position.set(carton.position.x, RACK.pallet.height + RACK.loadHeight + .0015, carton.position.z); tape.scale.set(.045, .003, (width - .008) / 2); group.add(tape);
    }
    group.traverse(object => { if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; } });
    return group;
  }

  private attach() {
    if (!this.payload) {
      this.payload = this.makePayload(); const slot = this.record.slot;
      this.payload.position.set(this.warehouseX + slot.x, BUILDING.floorY + slot.support, slot.z); this.scene.add(this.payload);
      setCargoVisible(this.record, false);
    }
    this.scene.updateMatrixWorld(true); this.carriage.attach(this.payload); this.record.status = 'forks';
  }
  private stage() { if (!this.payload) return; this.scene.updateMatrixWorld(true); this.scene.attach(this.payload); this.record.status = 'staged'; }
  private restoreRack() { if (this.payload) { this.payload.removeFromParent(); this.payload = null; } setCargoVisible(this.record, true); this.record.status = 'rack'; }

  reset() {
    this.restoreRack(); this.motions = []; this.paused = false; this.index = this.elapsed = this.completed = 0; this.message = '';
    this.select(this.record.slot.id);
  }
  step(seconds: number) {
    if (this.paused || !this.motions.length) return;
    let remaining = Math.max(0, seconds);
    while (remaining > 0 && this.index < this.motions.length) {
      const motion = this.motions[this.index], used = Math.min(remaining, motion.duration - this.elapsed);
      this.elapsed += used; this.completed += used; remaining -= used;
      const t = THREE.MathUtils.smoothstep(this.elapsed / motion.duration, 0, 1);
      this.pose = Object.fromEntries(Object.keys(motion.to).map(key => [key, THREE.MathUtils.lerp(motion.from[key as keyof TruckPose], motion.to[key as keyof TruckPose], t)])) as unknown as TruckPose;
      this.applyPose();
      if (this.elapsed >= motion.duration - 1e-8) { this.pose = { ...motion.to }; this.applyPose(); motion.event?.(); this.index++; this.elapsed = 0; }
    }
    if (this.index >= this.motions.length) { this.motions = []; this.completed = this.duration; }
  }
  snapshot(): TruckStatus {
    return { ...this.pose, state: this.message ? 'error' : this.motions.length ? this.paused ? 'paused' : 'running' : this.record.status === 'staged' ? 'staged' : 'idle',
      phase: this.message || this.motions[this.index]?.label || (this.record.status === 'staged' ? 'Pallet staged' : this.manual ? 'Test complete' : 'Idle'),
      progress: this.duration ? Math.min(1, this.completed / this.duration) : 0, carrying: this.record.status === 'forks', warehouse: this.record.slot.warehouse,
      targetId: this.record.slot.id, maxLift: this.maximumLift, message: this.message };
  }
  private applyPose() {
    this.vehicle.position.set(this.pose.x, BUILDING.floorY, this.pose.z); this.vehicle.rotation.y = this.pose.yaw;
    this.reachFrame.position.x = this.pose.reach; this.carriage.position.y = this.pose.lift;
    const extension = Math.max(0, this.pose.lift - 2.4);
    this.mastStages.forEach((stage, index) => { stage.position.y = extension * index / 3; });
    this.wheels.forEach(wheel => { wheel.rotation.y = (this.pose.x + this.pose.z) / .18; });
    this.vehicle.userData.forkHeight = this.pose.lift; this.vehicle.userData.reach = this.pose.reach;
  }
}
