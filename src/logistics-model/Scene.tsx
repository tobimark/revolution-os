import { WarehouseCampusEnvironment, EnvironmentLighting } from './campus/WarehouseCampusEnvironment';
import { SITE } from './campus/layout';
import type { CampusLayers } from './campus/layout';
import { campusFraming, presentationCenter } from './campus/framing';
import type { Presentation } from './campus/framing';
import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import { Canvas, events, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei/core/OrbitControls';
import { Html } from '@react-three/drei/web/Html';
import { Line } from '@react-three/drei/core/Line';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { STAGING_AREAS } from './staging-layout';
import { createCampus, DOCK, WAREHOUSES } from './model';
import type { Vec3, WarehouseId } from './model';
import { BAY_PITCH, RACK, RACK_BLOCKS, RACK_FRONT_END, REFERENCE_PERSON_Z, ROW_CENTERS } from './rack-layout';
import { BUILDING } from './building-scale';
import { BUILDING_SCALE } from './building-scale';
import type { DoorAction, DoorCommand, DoorStatus } from './roller-door';
import type { TruckCommand, TruckStatus } from './reach-truck';
import type { CargoSlot } from './cargo-layout';
import type { EntitySelection, InventoryData, Location } from '../../shared/twin/inventory';
import { LOCATIONS, selectionLocation } from './location-layout';
import { pickedEntity, visibleForPicking } from './cargo-instance';
import { executionPose } from '../../shared/twin/execution';
import type { ExecutionRun, ExecutionPose } from '../../shared/twin/execution';
import { createPlanningModel } from './warehouse-routing';
import type { PlannedMove } from '../../shared/twin/optimization';

export type View = 'overview' | 'facade' | 'roof' | 'structure' | 'racks' | 'doors' | 'forklift' | 'inventory';
export interface SceneProps {
  presentation?: Presentation;
  routePreview?: { move: PlannedMove; warehouseId: string } | null;
  executionRef: MutableRefObject<ExecutionRun | null>;
  executionFollow: boolean;
  onExecutionInteraction: () => void;
  dataMode: boolean;
  inventoryData: InventoryData;
  entity: EntitySelection;
  onEntityPick: (entity: EntitySelection) => void;
  view: View;
  roofVisible: boolean;
  annotations: boolean;
  rotate: boolean;
  shadows: boolean;
  campusLayers: CampusLayers;
  selected: WarehouseId | null;
  resetKey: number;
  onSelect: (id: WarehouseId | null) => void;
  onReady: () => void;
  doorNumber: number | null;
  doorCommand: DoorCommand | null;
  onDoorStatus: (status: DoorStatus) => void;
  onDoorPick: (warehouse: WarehouseId, number: number, action: DoorAction) => void;
  truckTarget: CargoSlot;
  truckCommand: TruckCommand | null;
  truckSpeed: number;
  truckFollow: boolean;
  onTruckStatus: (status: TruckStatus) => void;
  onTruckInteraction: () => void;
}

const DIRECTIONS: Record<View, Vec3> = {
  inventory: [.65, .4, 1.25],
  overview: [-1, .8, 1.4], facade: [-.22, .29, 1.65],
  roof: [-.13, 1.7, .35], structure: [-1, .72, 1.25],
  racks: [.56, .37, 1.25],
  doors: [.24, .1, 1.5],
  forklift: [.14, .4, 1.6],
};

function CameraRig({ presentation, view, selected, resetKey, rotate, doorNumber, truckFollow, truckTarget, onTruckInteraction, truckRef, inventoryLocation, executionRef, executionFollow, onExecutionInteraction, executionPoseRef }: Pick<SceneProps, 'presentation' | 'view' | 'selected' | 'resetKey' | 'rotate' | 'doorNumber' | 'truckFollow' | 'truckTarget' | 'onTruckInteraction' | 'executionRef' | 'executionFollow' | 'onExecutionInteraction'> & { truckRef: MutableRefObject<TruckStatus | null>; inventoryLocation?: Location; executionPoseRef: MutableRefObject<ExecutionPose | null> }) {
  const { camera, size, invalidate, gl } = useThree();
  const controls = useRef<OrbitControlsImpl>(null);
  const destination = useRef(new THREE.Vector3());
  const target = useRef(new THREE.Vector3());
  const moving = useRef(true), first = useRef(true);

  useEffect(() => {
    const lens = camera as THREE.PerspectiveCamera;
    lens.fov = 50;
    const building = WAREHOUSES.find(item => item.id === selected);
    const rackDetail = view === 'racks' || view === 'inventory';
    const doorDetail = view === 'doors';
    const center = doorDetail ? new THREE.Vector3((building?.x ?? 0) + (-24 + 6 * (doorNumber ?? 4)) * BUILDING_SCALE, BUILDING.floorY + DOCK.clearHeight / 2 + .2, BUILDING.depth / 2 + .4) : rackDetail ? new THREE.Vector3(building?.x ?? 0, RACK.floorY + 3.4, RACK_FRONT_END - 2.9) : building ? new THREE.Vector3(building.x, 5, building.z + 4) : new THREE.Vector3(0, 4, 12);
    const halfSize = doorDetail ? new THREE.Vector3(2.6, 2.5, 1.8) : rackDetail ? new THREE.Vector3(6.7, 4.8, 7.5) : building ? new THREE.Vector3(building.width / 2 + 9, 12, building.depth / 2 + 10) : new THREE.Vector3(SITE.right + 3, 14, (SITE.front - SITE.rear) / 2 + 5);
    const direction = new THREE.Vector3(...DIRECTIONS[view]).normalize();
    if (view === 'overview' && !building && size.width < size.height) {
      direction.set(-.85, 1.24, 1.4).normalize();
    }
    if (view === 'inventory' && inventoryLocation) {
      const outward = inventoryLocation.kind === 'rack' && inventoryLocation.face ? 1 : -1;
      center.set((building?.x ?? 0) + inventoryLocation.position.x + outward * 1.8, RACK.floorY + 3.4, inventoryLocation.position.z - 1.2);
      halfSize.set(3.2, 4.8, 4.5);
      direction.set(outward * .65, .4, 1.25).normalize();
      if (inventoryLocation.kind === 'staging') {
        const area = STAGING_AREAS.find(a => a.id === inventoryLocation.areaId)!;
        center.set((building?.x ?? 0) + area.position.x, RACK.floorY + .6, area.position.z);
        halfSize.set(3.4, 2.3, 4.6); direction.set(.35, 1, 1.2).normalize();
      }
    }
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
    const up = new THREE.Vector3().crossVectors(direction, right).normalize();
    const tanV = Math.tan(THREE.MathUtils.degToRad(lens.fov / 2));
    const tanH = tanV * Math.max(size.width / size.height, .1);
    // Fit all box corners in a real perspective frustum, including their depth.
    let distance = 0;
    for (const x of [-halfSize.x, halfSize.x]) for (const y of [-halfSize.y, halfSize.y]) for (const z of [-halfSize.z, halfSize.z]) {
      const corner = new THREE.Vector3(x, y, z);
      distance = Math.max(distance, corner.dot(direction) + Math.abs(corner.dot(right)) / tanH, corner.dot(direction) + Math.abs(corner.dot(up)) / tanV);
    }
    distance *= size.width < 600 ? 1.14 : 1.1;
    const focalPoint = presentationCenter(size.width, presentation === 'follow' ? presentation : undefined);
    let offsetX = .5 - focalPoint.x, offsetY = .5 - focalPoint.y;
    if (view === 'overview' && !building) {
      const fit = campusFraming(direction, tanV, size.width, size.height, presentation);
      center.copy(fit.center);
      distance = fit.distance;
      offsetX = fit.offsetX;
      offsetY = fit.offsetY;
    }
    // A portrait overview can legitimately be more than 800 metres away.
    // OrbitControls must allow the exact destination as well as a little pullback.
    const maxDistance = Math.max(800, distance * 1.15);
    if (controls.current) controls.current.maxDistance = maxDistance;
    lens.far = Math.max(1800, maxDistance + 500);
    lens.setViewOffset(size.width, size.height, size.width * offsetX, size.height * offsetY, size.width, size.height);
    destination.current.copy(center).addScaledVector(direction, distance); target.current.copy(center); moving.current = true;
    gl.domElement.dataset.cameraMoving = 'true';
    if (first.current) {
      camera.position.copy(destination.current); camera.lookAt(center); controls.current?.target.copy(center); first.current = false;
    }
    invalidate();
  }, [presentation, view, selected, resetKey, doorNumber, truckTarget.id, inventoryLocation, size.width, size.height, camera, invalidate, gl]);

  useFrame((_, delta) => {
    // Keep the depth buffer precise enough to distinguish flush road markings
    // from the slab at long range, without clipping an interior close-up.
    const near = THREE.MathUtils.clamp((camera.position.y - 22) * .035, .5, 10);
    if (Math.abs(near - camera.near) > .01) { camera.near = near; camera.updateProjectionMatrix(); }
    const truck = truckRef.current;
    const executing = executionPoseRef.current;
    if (view === 'inventory' && executionFollow && executionRef.current?.status !== 'rolledBack' && executing) {
      const buildingX = WAREHOUSES.find(w => w.id === executing.warehouseId)!.x;
      const height = Math.max(3.7, executing.lift + 1.5), center = new THREE.Vector3(buildingX + executing.x, BUILDING.floorY + height / 2, executing.z);
      const direction = (presentation === 'follow' ? new THREE.Vector3(.12, .8, 1.6) : new THREE.Vector3(...DIRECTIONS.forklift)).normalize();
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize(), up = new THREE.Vector3().crossVectors(direction, right).normalize();
      const tanV = Math.tan(THREE.MathUtils.degToRad(50 / 2)), tanH = tanV * size.width / size.height;
      let distance = 0;
      for (const x of [-3, 3]) for (const y of [-height / 2 - .4, height / 2 + .4]) for (const z of [-2, 2]) {
        const corner = new THREE.Vector3(x, y, z);
        distance = Math.max(distance, corner.dot(direction) + Math.abs(corner.dot(right)) / tanH, corner.dot(direction) + Math.abs(corner.dot(up)) / tanV);
      }
      destination.current.copy(center).addScaledVector(direction, distance * 1.18); target.current.copy(center); moving.current = true;
    }
    if (view === 'forklift' && truckFollow && truck) {
      const height = Math.max(3.7, truck.lift + 1.35), center = new THREE.Vector3(truck.x, BUILDING.floorY + height / 2, truck.z);
      const direction = new THREE.Vector3(...DIRECTIONS.forklift).normalize();
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
      const up = new THREE.Vector3().crossVectors(direction, right).normalize();
      const tanV = Math.tan(THREE.MathUtils.degToRad(50 / 2)), tanH = tanV * size.width / size.height;
      let distance = 0;
      for (const x of [-2.25, 2.25]) for (const y of [-height / 2 - .35, height / 2 + .35]) for (const z of [-1.6, 1.6]) {
        const corner = new THREE.Vector3(x, y, z);
        distance = Math.max(distance, corner.dot(direction) + Math.abs(corner.dot(right)) / tanH, corner.dot(direction) + Math.abs(corner.dot(up)) / tanV);
      }
      destination.current.copy(center).addScaledVector(direction, distance * 1.2); target.current.copy(center); moving.current = true;
    }
    if (!moving.current || !controls.current) return;
    const following = presentation === 'follow' && executionFollow && executing && camera.position.distanceTo(destination.current) < 8;
    const alpha = 1 - Math.exp(-Math.min(delta, .05) * (following ? 18 : 7));
    camera.position.lerp(destination.current, alpha); controls.current.target.lerp(target.current, alpha);
    controls.current.update();
    if (camera.position.distanceTo(destination.current) < .06 && controls.current.target.distanceTo(target.current) < .03) {
      moving.current = false; gl.domElement.dataset.cameraMoving = 'false';
    }
  });

  return <OrbitControls ref={controls} makeDefault enableDamping dampingFactor={.085}
    minDistance={view === 'forklift' ? 3 : view === 'doors' ? 3 : view === 'racks' || view === 'inventory' ? 4 : 32} minPolarAngle={.045} maxPolarAngle={Math.PI / 2 - .035}
    zoomSpeed={.7} rotateSpeed={.55} panSpeed={.75} autoRotate={rotate} autoRotateSpeed={.7}
    onStart={() => { moving.current = false; gl.domElement.dataset.cameraMoving = 'false'; if (view === 'forklift') onTruckInteraction(); if (executionRef.current) onExecutionInteraction(); }} />;
}

function RackDimensions({ visible, selected }: { visible: boolean; selected: WarehouseId | null }) {
  const { gl } = useThree();
  const htmlPortal = useMemo(() => ({ current: gl.domElement.parentElement! }), [gl]);
  const warehouse = WAREHOUSES.find(item => item.id === selected) ?? WAREHOUSES[1];
  const x = warehouse.x, floor = RACK.floorY;
  const end = RACK_BLOCKS[1].start + RACK_BLOCKS[1].bays * BAY_PITCH - RACK.uprightWidth / 2;
  const start = end - RACK.clearSpan;
  const heightLine: Vec3[] = [[x - 4.55, floor, end + .8], [x - 4.55, floor + RACK.height, end + .8]];
  const dimensions = [
    { points: heightLine, label: `Rack height ${RACK.height.toFixed(2)} m`, position: [x - 4.85, floor + RACK.height / 2 + .4, end + .8] as Vec3, ticks: [floor, floor + RACK.height].map(y => [[x - 4.8, y, end + .8], [x - 4.3, y, end + .8]] as Vec3[]) },
    { points: [[x - 1.45, floor + .26, start], [x - 1.45, floor + .26, end]] as Vec3[], label: `Clear span ${RACK.clearSpan.toFixed(2)} m`, position: [x - 1.1, floor + .6, (start + end) / 2] as Vec3, ticks: [start, end].map(z => [[x - 1.6, floor + .26, z], [x - 1.3, floor + .26, z]] as Vec3[]) },
    { points: [[x - RACK.clearAisle / 2, floor + .4, end - 1.35], [x + RACK.clearAisle / 2, floor + .4, end - 1.35]] as Vec3[], label: `Aisle width ${RACK.clearAisle.toFixed(2)} m`, position: [x + .6, floor + .4, end + .65] as Vec3, ticks: [-RACK.clearAisle / 2, RACK.clearAisle / 2].map(dx => [[x + dx, floor + .4, end - 1.55], [x + dx, floor + .4, end - 1.15]] as Vec3[]) },
  ];
  return <group>
    <group visible={visible}>{dimensions.map((dimension, i) => <group key={i}><Line points={dimension.points} color="#745f44" lineWidth={1} />{dimension.ticks.map((points, j) => <Line key={j} points={points} color="#745f44" lineWidth={1} />)}</group>)}</group>
    {dimensions.map((dimension, i) => <Html portal={htmlPortal} key={i} position={dimension.position} center style={{ display: visible ? 'block' : 'none', pointerEvents: 'none' }} zIndexRange={[10, 0]}><span className="dimension-label">{dimension.label}</span></Html>)}
    <Html portal={htmlPortal} position={[x - 1, floor + 2.05, REFERENCE_PERSON_Z]} center style={{ display: visible ? 'block' : 'none', pointerEvents: 'none' }} zIndexRange={[10, 0]}><span className="person-label">Person · 1.75 m</span></Html>
  </group>;
}

function Campus({ roofVisible, view, annotations, selected, onSelect, onReady, doorCommand, doorNumber, onDoorStatus, onDoorPick, truckTarget, truckCommand, truckSpeed, onTruckStatus, truckRef, dataMode, inventoryData, onEntityPick, executionRef, executionPoseRef }: SceneProps & { truckRef: MutableRefObject<TruckStatus | null>; executionPoseRef: MutableRefObject<ExecutionPose | null> }) {
  const campus = useMemo(() => createCampus(dataMode), [dataMode]);
  const { gl } = useThree();
  const htmlPortal = useMemo(() => ({ current: gl.domElement.parentElement! }), [gl]);
  const statusTime = useRef(0);
  useEffect(() => { campus.update(roofVisible, view === 'structure' || view === 'racks' || view === 'forklift' || view === 'inventory', view === 'racks' || view === 'forklift' || view === 'inventory'); if (campus.forklift) { campus.forklift.marker.visible = view === 'forklift'; campus.forklift.pad.visible = view === 'forklift'; } }, [campus, roofVisible, view]);
  useEffect(() => {
    campus.syncInventory(inventoryData);
    gl.domElement.dataset.inventoryMode = String(dataMode);
    gl.domElement.dataset.inventoryUnits = String(dataMode ? campus.unitHandles.size : 0);
    if (dataMode) { delete gl.domElement.dataset.truckState; truckRef.current = null; }
  }, [campus, inventoryData, dataMode, gl, truckRef]);
  useEffect(() => { onReady(); return () => campus.dispose(); }, [campus, onReady]);
  useEffect(() => { if (doorCommand) campus.commandDoors(doorCommand); }, [campus, doorCommand]);
  useEffect(() => { campus.forklift?.select(truckTarget.id); }, [campus, truckTarget.id]);
  useEffect(() => { if (truckCommand) campus.forklift?.command(truckCommand); }, [campus, truckCommand]);
  useFrame((_, delta) => {
    const run = dataMode ? executionRef.current : null;
    const pose = run && run.status !== 'rolledBack' ? executionPose(run, LOCATIONS, createPlanningModel(run.comparison.model.warehouseId)) : null;
    executionPoseRef.current = pose; campus.presentExecution(pose, run?.inventory ?? inventoryData);
    gl.domElement.dataset.executionStatus = run?.status ?? 'none';
    gl.domElement.dataset.executionTask = pose?.taskId ?? '';
    gl.domElement.dataset.executionPhase = pose?.phase ?? '';
    gl.domElement.dataset.executionTime = String(run?.elapsedSeconds ?? 0);
    gl.domElement.dataset.executionCarrying = pose?.handlingUnitId ?? '';
    gl.domElement.dataset.executionLoad = JSON.stringify(pose?.load ?? null);
    gl.domElement.dataset.executionResource = JSON.stringify(pose ? [pose.x, pose.lift, pose.z] : null);
    gl.domElement.dataset.executionEvents = String(run?.events.length ?? 0);
    campus.stepDoors(Math.min(delta, .1));
    campus.forklift?.step(Math.min(delta, .1) * truckSpeed);
    truckRef.current = campus.forklift?.snapshot() ?? null;
    statusTime.current += delta;
    if (statusTime.current < .1) return;
    statusTime.current = 0;
    const controlled = campus.doors.filter(item => item.warehouse === (selected ?? '02') && (doorNumber === null || item.number === doorNumber)).map(door => door.snapshot());
    const progress = controlled.reduce((sum, item) => sum + item.progress, 0) / controlled.length;
    const status: DoorStatus = { progress, state: controlled.some(item => item.state === 'opening') ? 'opening' : controlled.some(item => item.state === 'closing') ? 'closing' : controlled.every(item => item.state === 'closed') ? 'closed' : controlled.every(item => item.state === 'open') ? 'open' : 'paused' };
    gl.domElement.dataset.doorState = status.state;
    gl.domElement.dataset.doorProgress = status.progress.toFixed(4);
    onDoorStatus(status);
    const truck = truckRef.current;
    if (!truck) return;
    gl.domElement.dataset.truckState = truck.state;
    gl.domElement.dataset.truckPhase = truck.phase;
    gl.domElement.dataset.truckLift = truck.lift.toFixed(4);
    gl.domElement.dataset.truckCarrying = String(truck.carrying);
    gl.domElement.dataset.truckTarget = truck.targetId;
    gl.domElement.dataset.truckProgress = truck.progress.toFixed(4);
    onTruckStatus(truck);
  });
  const selection = WAREHOUSES.find(item => item.id === selected);
  return <group>
    <primitive object={campus.root} onClick={(event: { stopPropagation: () => void; object: THREE.Object3D; instanceId?: number }) => {
      const entity = dataMode ? pickedEntity(event.object, event.instanceId) : undefined;
      if (entity) { event.stopPropagation(); onEntityPick(entity); return; }
      let object: THREE.Object3D | null = event.object;
      while (object && !object.userData.shutter && !object.userData.warehouse) object = object.parent;
      if (object?.userData.shutter) {
        const { warehouse, number } = object.userData.shutter;
        const door = campus.doors.find(item => item.warehouse === warehouse && item.number === number)!;
        const state = door.snapshot().state;
        event.stopPropagation(); onDoorPick(warehouse, number, state === 'opening' || state === 'open' ? 'close' : 'open'); return;
      }
      while (object && !object.userData.warehouse) object = object.parent;
      if (object?.userData.warehouse) { event.stopPropagation(); onSelect(object.userData.warehouse as WarehouseId); }
    }} />
    {selection && <mesh position={[selection.x, .13, selection.z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[selection.width + 2.4, selection.depth + 2.4]} />
      <meshBasicMaterial color="#237dff" transparent opacity={.45} depthWrite={false} />
    </mesh>}
    {WAREHOUSES.map(warehouse => <Html portal={htmlPortal} key={warehouse.id} center style={{ display: annotations && view !== 'racks' && view !== 'doors' && view !== 'forklift' && view !== 'inventory' ? 'block' : 'none' }}
      position={[warehouse.x, warehouse.ridge + 1, warehouse.z + warehouse.depth * .22]} zIndexRange={[10, 0]}>
      <button className={`model-label ${selected === warehouse.id ? 'selected' : ''}`} aria-label={`Warehouse ${warehouse.id}`} aria-pressed={selected === warehouse.id} onClick={event => { event.stopPropagation(); onSelect(selected === warehouse.id ? null : warehouse.id); }}>
        <span>{warehouse.id}</span><span>Warehouse</span>
      </button>
    </Html>)}
    <RackDimensions visible={annotations && view === 'racks'} selected={selected} />
    <group visible={annotations && view === 'facade'}>
      <Line points={[-1, 1].map(side => [(selection?.x ?? 0) + side * DOCK.clearWidth / 2, BUILDING.floorY + .35, BUILDING.depth / 2 + 1.8] as Vec3)} color="#745f44" lineWidth={2} />
      {[-1, 1].map(side => <Line key={side} points={[[(selection?.x ?? 0) + side * DOCK.clearWidth / 2, BUILDING.floorY + .1, BUILDING.depth / 2 + 1.8], [(selection?.x ?? 0) + side * DOCK.clearWidth / 2, BUILDING.floorY + .6, BUILDING.depth / 2 + 1.8]]} color="#745f44" lineWidth={2} />)}
    </group>
    <Html portal={htmlPortal} position={[selection?.x ?? 0, BUILDING.floorY + 2.2, BUILDING.depth / 2 + 1.9]} center style={{ display: annotations && view === 'facade' ? 'block' : 'none', pointerEvents: 'none' }} zIndexRange={[10, 0]}><span className="dimension-label">Door opening {DOCK.clearWidth.toFixed(2)} m</span></Html>
  </group>;
}

function InventoryOverlay({ data, location, entity, onSelect, executionPoseRef, executionRef }: { data: InventoryData; location: Location; entity: EntitySelection; onSelect: (entity: EntitySelection) => void; executionPoseRef: MutableRefObject<ExecutionPose | null>; executionRef: SceneProps['executionRef'] }) {
  const { camera, gl } = useThree();
  const locations = useMemo(() => LOCATIONS.filter(item => item.kind === 'rack' && location.kind === 'rack' ? item.rackId === location.rackId : item.kind === 'staging' && location.kind === 'staging' && item.areaId === location.areaId), [location]);
  const occupied = useMemo(() => new Set(data.handlingUnits.map(unit => unit.locationId)), [data.handlingUnits]);
  const warehouseX = WAREHOUSES.find(warehouse => warehouse.id === location.warehouseId)!.x;
  const unit = entity.kind === 'handlingUnit' ? data.handlingUnits.find(unit => unit.id === entity.id) : undefined;
  const markerHeight = unit ? unit.size.height + (data.stock.some(stock => stock.handlingUnitId === unit.id && stock.quantity > 0) ? unit.loadHeight : 0) : 1.4;
  const marker = useRef<THREE.Group>(null);
  const outline = useRef<THREE.LineBasicMaterial>(null);
  const tint = useRef<THREE.MeshBasicMaterial>(null);
  const shape = useMemo(() => new THREE.BoxGeometry(), []);
  useEffect(() => () => shape.dispose(), [shape]);
  useFrame(() => {
    const pose = executionPoseRef.current;
    const load = unit?.transit && pose?.handlingUnitId === unit.id ? pose.load : null;
    const position = load ?? location.position;
    marker.current?.position.set(position.x, position.y + markerHeight / 2, position.z);
    if (marker.current) marker.current.rotation.y = load?.yaw ?? 0;
    const accent = executionRef.current?.status === 'blocked' && load ? '#ff9627' : '#0581ff';
    outline.current?.color.set(accent);
    tint.current?.color.set(accent);
    const screen = new THREE.Vector3(position.x + warehouseX, position.y + markerHeight / 2, position.z).project(camera);
    gl.domElement.dataset.selectedEntity = entity.id;
    gl.domElement.dataset.selectedScreen = JSON.stringify([(screen.x + 1) / 2, (1 - screen.y) / 2]);
  });
  return <group position={[warehouseX, 0, 0]}>
    {locations.filter(item => !occupied.has(item.id)).map(item => <mesh key={item.id} position={[item.position.x, item.position.y + .012, item.position.z]} onClick={event => { event.stopPropagation(); onSelect({ kind: 'location', id: item.id }); }}>
      <boxGeometry args={[item.size.depth, .02, item.size.width]} /><meshBasicMaterial color="#7d9970" transparent opacity={.28} depthWrite={false} />
    </mesh>)}
    {entity.kind !== 'rack' && entity.kind !== 'stagingArea' && <group ref={marker}
      position={[location.position.x, location.position.y + markerHeight / 2, location.position.z]}
      scale={[(unit?.size.depth ?? 1.2) + .05, markerHeight + .035, (unit?.size.width ?? 1) + .05]}>
      <mesh geometry={shape} raycast={() => {}}>
        <meshBasicMaterial ref={tint} toneMapped={false} depthWrite={false} transparent opacity={.105} />
      </mesh>
      <lineSegments raycast={() => {}} renderOrder={1}>
        <edgesGeometry args={[shape]} />
        <lineBasicMaterial ref={outline} toneMapped={false} depthWrite={false} depthTest={false} transparent opacity={.95} />
      </lineSegments>
    </group>}
  </group>;
}

export default function Scene(props: SceneProps) {
  const truckRef = useRef<TruckStatus | null>(null);
  const executionPoseRef = useRef<ExecutionPose | null>(null);
  const inventoryLocation = props.dataMode ? selectionLocation(props.inventoryData, props.entity) : undefined;
  // Three.js raycasting traverses hidden parents; cutaway shells must not intercept clicks.
  return <Canvas shadows={props.shadows ? 'soft' : false} dpr={[1, 1.75]}
    events={state => ({ ...events(state), filter: hits => hits.filter(hit => visibleForPicking(hit.object)) })}
    camera={{ fov: 50, near: .5, far: 1800, position: [-195, 160, 245] }}
    gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true }}
    onCreated={({ gl, camera }) => {
      gl.setClearColor('#e0ecf8'); gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1;
      gl.domElement.dataset.cameraType = camera.type;
      gl.domElement.dataset.cameraFov = String((camera as THREE.PerspectiveCamera).fov);
      gl.domElement.dataset.modelUnit = 'metre';
      gl.domElement.dataset.rackRows = String(ROW_CENTERS.length * 2 * WAREHOUSES.length);
    }}
    onPointerMissed={() => { if (props.view !== 'forklift' && !props.dataMode) props.onSelect(null); }}>
    <EnvironmentLighting shadows={props.shadows} />
    <WarehouseCampusEnvironment layers={props.campusLayers} />
    <Campus {...props} truckRef={truckRef} executionPoseRef={executionPoseRef} />
    {props.routePreview && <group position={[WAREHOUSES.find(w => w.id === props.routePreview!.warehouseId)!.x, BUILDING.floorY + .12, 0]}>
      <Line points={props.routePreview.move.emptyRoute.points.map(p => [p[0], 0, p[1]] as Vec3)} color="#58764b" lineWidth={3} depthTest={false} />
      <Line points={props.routePreview.move.loadedRoute.points.map(p => [p[0], .02, p[1]] as Vec3)} color="#bc583d" lineWidth={3} depthTest={false} />
    </group>}
    {props.dataMode && inventoryLocation && props.view === 'inventory' && <InventoryOverlay data={props.inventoryData} location={inventoryLocation} entity={props.entity} onSelect={props.onEntityPick} executionPoseRef={executionPoseRef} executionRef={props.executionRef} />}
    <CameraRig {...props} truckRef={truckRef} inventoryLocation={inventoryLocation} executionPoseRef={executionPoseRef} />
  </Canvas>;
}
