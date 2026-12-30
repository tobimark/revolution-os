import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CampusBuilder } from './builder';
import { GroundSystem, RoadSystem, LoadingYard } from './GroundSystem';
import { LogisticsFacilities, VegetationSystem, DistantContext } from './LogisticsFacilities';
import { VehicleSystem } from './VehicleSystem';
import type { CampusLayers } from './layout';
export function createWarehouseEnvironment() {
  const ground = new CampusBuilder(); GroundSystem(ground); RoadSystem(ground); LoadingYard(ground);
  const facilities = new CampusBuilder(); LogisticsFacilities(facilities);
  const vegetation = new CampusBuilder(); VegetationSystem(vegetation);
  const distant = new CampusBuilder(); DistantContext(distant);
  const groups = { ground: ground.finish('ground'), facilities: facilities.finish('facilities'), vegetation: vegetation.finish('vegetation'), distant: distant.finish('distant'), vehicles: VehicleSystem() };
  const root = new THREE.Group(); root.name = 'WarehouseCampusEnvironment'; root.add(...Object.values(groups));
  return { root, groups, dispose() {
    const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
    root.traverse(object => {
      for (const geometry of object.userData.ownedGeometries ?? []) resources.add(geometry);
      if (!(object instanceof THREE.Mesh)) return;
      if (object instanceof THREE.InstancedMesh) object.dispose();
      resources.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
        resources.add(material);
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) resources.add(value);
      }
    });
    resources.forEach(resource => resource.dispose());
  } };
}
export function WarehouseCampusEnvironment({ layers }: { layers: CampusLayers }) {
  const environment = useMemo(createWarehouseEnvironment, []);
  const { gl } = useThree();
  const sample = useRef({ seconds: 0, frames: 0 });
  useFrame((_, delta) => {
    sample.current.seconds += delta; sample.current.frames++;
    if (sample.current.seconds < 1) return;
    gl.domElement.dataset.renderStats = JSON.stringify({ calls: gl.info.render.calls, triangles: gl.info.render.triangles, geometries: gl.info.memory.geometries, textures: gl.info.memory.textures, fps: Math.round(sample.current.frames / sample.current.seconds) });
    sample.current = { seconds: 0, frames: 0 };
  });
  useEffect(() => { for (const key of Object.keys(layers) as (keyof CampusLayers)[]) environment.groups[key].visible = layers[key];
    gl.domElement.dataset.campusLayers = JSON.stringify(layers);
    environment.root.updateMatrixWorld(true);
    gl.domElement.dataset.campusVehicles = JSON.stringify(environment.groups.vehicles.children.filter(o => o.userData.dispatch).map(o => ({ id: o.name, bounds: new THREE.Box3().setFromObject(o).min.toArray(), position: o.position.toArray() })));
  }, [environment, layers, gl]);
  useEffect(() => () => environment.dispose(), [environment]);
  return <primitive object={environment.root} dispose={null} />;
}
export function EnvironmentLighting({ shadows }: { shadows: boolean }) {
  const { scene, camera } = useThree();
  const grid = useMemo(() => {
    // A quiet 12 m survey grid outside the apron keeps the scale legible.
    const size = 128;
    const data = new Uint8Array(size * size * 4);
    for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) {
      const line = x < 2 || y < 2;
      data.set(line ? [184, 204, 222, 255] : [208, 223, 237, 255], (y * size + x) * 4);
    }
    const map = new THREE.DataTexture(data, size, size);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(200, 200);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  }, []);
  useEffect(() => () => grid.dispose(), [grid]);
  useFrame(() => {
    // Perspective fitting pulls the camera back on portrait screens. Keep haze beyond
    // the warehouse rather than letting a fixed fog range erase the entire campus.
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = Math.max(260, camera.position.length() + 10);
      scene.fog.far = scene.fog.near + 245;
    }
  });
  return <>
    <color attach="background" args={['#eaf3fc']} /><fog attach="fog" args={['#eaf3fc', 300, 545]} />
    <hemisphereLight args={['#e3f0ff', '#9aaec2', 1.85]} />
    <directionalLight position={[116, 148, 49]} intensity={3.15} color="#fff9eb" castShadow={shadows}
      shadow-mapSize={[2048, 2048]} shadow-camera-left={-155} shadow-camera-right={155}
      shadow-camera-top={135} shadow-camera-bottom={-135} shadow-camera-near={10} shadow-camera-far={400}
      shadow-normalBias={.15} shadow-bias={-.00012} shadow-radius={3} />
    <directionalLight position={[-70, 60, 110]} intensity={.65} color="#d6e8ff" />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -.37, 0]} raycast={() => {}} receiveShadow>
      <planeGeometry args={[2400, 2400]} /><meshBasicMaterial map={grid} toneMapped={false} />
    </mesh>
  </>;
}
