import * as THREE from 'three';

export type DoorAction = 'open' | 'close' | 'pause';
export type DoorState = 'closed' | 'open' | 'opening' | 'closing' | 'paused';
export interface DoorStatus { progress: number; state: DoorState }
export interface DoorCommand { serial: number; warehouse: string; door: number | null; action: DoorAction }

/** Fixed-size slats feed into a rotating head roll; the curtain never stretches. */
export class RollerDoor {
  readonly group = new THREE.Group();
  readonly curtain: THREE.InstancedMesh;
  readonly ribs: THREE.InstancedMesh;
  readonly bottomRail: THREE.Mesh;
  readonly roll: THREE.Mesh;
  private progress = 0;
  private target = 0;
  private from = 0;
  private elapsed = 0;
  private duration = 0;
  private readonly slatCount = 40;
  private readonly dummy = new THREE.Object3D();
  private readonly rollCore = .11;

  constructor(readonly warehouse: string, readonly number: number, readonly width: number, readonly height: number, readonly floorY: number,
    position: [number, number], geometry: THREE.BoxGeometry,
    materials: { door: THREE.Material; steel: THREE.Material; dark: THREE.Material; rib: THREE.Material }) {
    this.group.name = `roller-door-${warehouse}-${String(number + 1).padStart(2, '0')}`;
    this.group.position.set(position[0], 0, position[1]);
    this.group.userData.shutter = { warehouse, number };
    this.group.userData.facadeDoor = true;
    this.curtain = new THREE.InstancedMesh(geometry, materials.door, this.slatCount); this.curtain.name = 'shutter-curtain';
    this.ribs = new THREE.InstancedMesh(geometry, materials.rib, this.slatCount); this.ribs.name = 'shutter-ribs';
    for (const mesh of [this.curtain, this.ribs]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false;
      mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh);
    }
    const box = (name: string, material: THREE.Material, p: [number, number, number], size: [number, number, number]) => {
      const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.position.set(...p); mesh.scale.set(...size);
      mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh); return mesh;
    };
    for (const side of [-1, 1]) {
      box('shutter-guide', materials.steel, [side * (width / 2 + .055), floorY + height / 2, -.015], [.11, height + .05, .17]);
      box('shutter-roll-bracket', materials.dark, [side * (width / 2 + .055), floorY + height + .23, -.015], [.11, .46, .48]);
    }
    box('shutter-head-cover', materials.steel, [0, floorY + height + .48, -.025], [width + .22, .045, .52]);
    this.bottomRail = box('shutter-bottom-rail', materials.dark, [0, floorY + .035, .025], [width, .07, .11]);
    const drumGeometry = new THREE.CylinderGeometry(1, 1, 1, 28);
    drumGeometry.rotateZ(Math.PI / 2);
    this.roll = new THREE.Mesh(drumGeometry, materials.door); this.roll.name = 'shutter-roll';
    this.roll.position.set(0, floorY + height + .23, -.015); this.roll.castShadow = true; this.group.add(this.roll);
    for (let i = 0; i < 4; i++) {
      const seam = new THREE.Mesh(geometry, materials.rib), angle = i * Math.PI / 2;
      seam.scale.set(.99, .025, .035); seam.position.set(0, Math.sin(angle), Math.cos(angle)); seam.rotation.x = -angle;
      this.roll.add(seam);
    }
    this.render();
  }

  command(action: DoorAction) {
    this.from = this.progress;
    this.target = action === 'pause' ? this.progress : action === 'open' ? 1 : 0;
    this.elapsed = 0;
    // Four seconds for a complete travel; reversals always start at the current position.
    this.duration = Math.abs(this.target - this.progress) * 4;
  }

  step(seconds: number) {
    if (this.progress === this.target) return;
    this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, seconds));
    const t = this.duration === 0 ? 1 : this.elapsed / this.duration;
    const eased = t * t * (3 - 2 * t);
    this.progress = t === 1 ? this.target : THREE.MathUtils.lerp(this.from, this.target, eased);
    this.render();
  }

  snapshot(): DoorStatus {
    return { progress: this.progress, state: this.progress < this.target ? 'opening' : this.progress > this.target ? 'closing' : this.progress === 0 ? 'closed' : this.progress === 1 ? 'open' : 'paused' };
  }

  private render() {
    const lift = this.progress * (this.height + .08), pitch = this.height / this.slatCount, top = this.floorY + this.height;
    for (let i = 0; i < this.slatCount; i++) {
      const bottom = this.floorY + i * pitch + lift;
      const remaining = Math.max(0, Math.min(pitch, top - bottom));
      // Only the one slat entering the head pocket is clipped at the opening's top.
      this.dummy.position.set(0, remaining > 0 ? bottom + remaining / 2 : top, 0);
      this.dummy.rotation.set(0, 0, 0); this.dummy.scale.set(this.width, Math.max(remaining, 1e-8), .06);
      this.dummy.updateMatrix(); this.curtain.setMatrixAt(i, this.dummy.matrix);
      this.dummy.position.z = .034; this.dummy.position.y = remaining > 0 ? bottom + Math.min(.009, remaining / 2) : top;
      this.dummy.scale.y = Math.max(1e-8, Math.min(.015, remaining)); this.dummy.scale.z = .015;
      this.dummy.updateMatrix(); this.ribs.setMatrixAt(i, this.dummy.matrix);
    }
    this.curtain.instanceMatrix.needsUpdate = this.ribs.instanceMatrix.needsUpdate = true;
    this.bottomRail.position.y = this.floorY + lift + .035;
    const radius = Math.sqrt(this.rollCore ** 2 + this.progress * this.height * .018 / Math.PI);
    this.roll.scale.set(this.width, radius, radius);
    this.roll.rotation.x = -lift / ((this.rollCore + radius) / 2);
    this.group.userData.progress = this.progress;
  }
}
