import * as THREE from 'three';
import type { Vec3 } from '../model';
type Shape = 'box' | 'cylinder' | 'crown';
export class CampusBuilder {
  root = new THREE.Group();
  private geometries = { box: new THREE.BoxGeometry(1, 1, 1), cylinder: new THREE.CylinderGeometry(1, 1, 1, 10), crown: new THREE.IcosahedronGeometry(1, 1) };
  private materials = new Map<string, THREE.MeshStandardMaterial>();
  private batches = new Map<string, { shape: Shape; material: THREE.MeshStandardMaterial; poses: { p: Vec3; s: Vec3; yaw: number }[] }>();
  material(color: string, roughness = .85) {
    if (!this.materials.has(color)) this.materials.set(color, new THREE.MeshStandardMaterial({ color, roughness, metalness: .03 }));
    return this.materials.get(color)!;
  }
  add(shape: Shape, color: string, p: Vec3, s: Vec3, yaw = 0) {
    const key = `${shape}:${color}`;
    if (!this.batches.has(key)) this.batches.set(key, { shape, material: this.material(color), poses: [] });
    this.batches.get(key)!.poses.push({ p, s, yaw });
  }
  box(color: string, p: Vec3, s: Vec3, yaw = 0) { this.add('box', color, p, s, yaw); }
  line(x: number, z: number, w: number, d: number, color = C.yellow, yaw = 0) { this.box(color, [x, .073, z], [w, .018, d], yaw); }
  label(text: string, p: Vec3, width: number, height: number, ground = false, color = '#e8e4d4', bg?: string) {
    const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, 512, 128); }
    ctx.fillStyle = color; ctx.font = 'bold 66px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 256, 68, 490);
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, transparent: !bg, roughness: .9, side: THREE.DoubleSide, depthWrite: !!bg, polygonOffset: ground, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    mesh.position.set(...p); if (ground) mesh.rotation.x = -Math.PI / 2;
    mesh.raycast = () => {}; this.root.add(mesh);
  }
  finish(name: string) {
    this.root.name = name;
    const dummy = new THREE.Object3D();
    for (const { shape, material, poses } of this.batches.values()) {
      // Millimetre surface markings need a depth offset when portrait fitting moves
      // the perspective camera hundreds of metres away. Keep physical elevations flush.
      if (name === 'ground' && material !== this.materials.get(C.concrete)) {
        material.polygonOffset = true;
        material.polygonOffsetFactor = material === this.materials.get(C.asphalt) ? -1 : -3;
        material.polygonOffsetUnits = material === this.materials.get(C.asphalt) ? -2 : -4;
        if (material === this.materials.get(C.joint)) { material.polygonOffsetFactor = -.5; material.polygonOffsetUnits = -1; }
      }
      const mesh = new THREE.InstancedMesh(this.geometries[shape], material, poses.length);
      poses.forEach(({ p, s, yaw }, i) => { dummy.position.set(...p); dummy.scale.set(...s); dummy.rotation.set(0, yaw, 0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
      mesh.castShadow = name !== 'ground' && name !== 'distant'; mesh.receiveShadow = true; mesh.raycast = () => {}; mesh.computeBoundingSphere(); this.root.add(mesh);
    }
    // All three shared shapes are owned here, including unused shapes.
    this.root.userData.ownedGeometries = Object.values(this.geometries);
    return this.root;
  }
}
export const C = {
  concrete: '#b3bfca', joint: '#94a4b2', curb: '#dce3ea', asphalt: '#495b70',
  steel: '#6b8297', dark: '#243852', yellow: '#ffbc36', red: '#ee6645',
  grass: '#83b899', leaf: '#41926d', white: '#edf5fc',
};
