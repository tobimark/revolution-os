import * as THREE from 'three';
import type { CargoSlot } from './cargo-layout';
import type { EntitySelection } from '../../shared/twin/inventory';

export interface InstanceHandle {
  position: [number, number, number]; scale: [number, number, number]; rotation?: [number, number, number];
  mesh?: THREE.InstancedMesh; index?: number; matrix?: THREE.Matrix4;
  entity?: EntitySelection;
}
export interface CargoRecord { slot: CargoSlot; handles: InstanceHandle[]; status: 'rack' | 'forks' | 'staged' }
export function visibleForPicking(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object;
  while (current) { if (!current.visible) return false; current = current.parent; }
  return true;
}
export function pickedEntity(object: THREE.Object3D, instanceId?: number): EntitySelection | undefined {
  if (instanceId !== undefined && object.userData.entities?.[instanceId]) return object.userData.entities[instanceId];
  let current: THREE.Object3D | null = object;
  while (current) { if (current.userData.entity) return current.userData.entity; current = current.parent; }
  return undefined;
}
export function setCargoVisible(record: CargoRecord, visible: boolean) {
  for (const handle of record.handles) {
    if (!handle.mesh || handle.index === undefined || !handle.matrix) continue;
    handle.mesh.setMatrixAt(handle.index, visible ? handle.matrix : new THREE.Matrix4().makeScale(0, 0, 0));
    handle.mesh.instanceMatrix.needsUpdate = true;
  }
}
