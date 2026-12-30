import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { ArrowDown, ArrowUp, Pause } from 'lucide-react';
import type { View } from './Scene';
import type { WarehouseId } from './model';
import { WAREHOUSES } from './model';
import { RACK } from './rack-layout';
import { BUILDING } from './building-scale';
import type { DoorAction, DoorCommand, DoorStatus } from './roller-door';
import type { TruckCommand, TruckStatus } from './reach-truck';
import { defaultCargo } from './cargo-layout';
import { ForkliftControls } from './ForkliftControls';
import { readInventory, readExecutionFile, sampleInventory, STORAGE_KEY } from './inventory-data';
import { selectionLocation, LOCATION_BY_ID, LOCATIONS, LAYOUT_ID, rackId } from './location-layout';
import { validateInventory } from '../../shared/twin/inventory';
import type { EntitySelection, InventoryData } from '../../shared/twin/inventory';
import {
  advanceTimedExecution, createExecution, executionLocked, pauseExecution, resumeExecution, rollbackExecution,
} from '../../shared/twin/execution';
import type { PlannedMove, PlanningComparison } from '../../shared/twin/optimization';
import { createPlanningModel } from './warehouse-routing';
import {
  businessLocations, createBusinessFlow, equipmentAvailable, injectBusinessEvents, pendingBusinessRequests,
} from '../../shared/twin/business-flow';
import { createWorkload, planMoves } from '../../shared/twin/optimization';
import { useSimulationSession } from '../features/digital-twin/state/useSimulationSession';
import { entityName, resolveSceneSelection } from '../features/digital-twin/scene/sceneAdapter';
import { DEFAULT_CAMPUS_LAYERS } from './campus/layout';
import { DigitalTwinWorkspace, ImmersiveExit } from '../features/digital-twin/shell/DigitalTwinWorkspace';
import { DemoIntro, DemoPlayer } from '../features/digital-twin/demo/Showcase';
import { useDemo } from '../features/digital-twin/demo/useDemo';
import { CameraShortcuts } from '../features/digital-twin/shell/CameraShortcuts';
import { GlobalHeader } from '../features/digital-twin/shell/GlobalHeader';
import { NavigationRail } from '../features/digital-twin/shell/NavigationRail';
import { FloatingToolbar } from '../features/digital-twin/shell/FloatingToolbar';
import { SceneStatusBar } from '../features/digital-twin/shell/SceneStatusBar';
import { SceneConfigPanel } from '../features/digital-twin/shell/SceneSettings';
import { SceneSettingsContent } from '../features/digital-twin/shell/SceneSettings';
import { useClosingPanel } from '../features/digital-twin/shell/useClosingPanel';
import { WorkspaceDialog } from '../features/digital-twin/shell/WorkspacePanel';
import { Popover, NotificationRegion, ConfirmDialog } from '../features/digital-twin/ui/surfaces';
import { Button } from '../features/digital-twin/ui/controls';
import { SceneViewport } from '../features/digital-twin/scene/SceneViewport';
import { useWorkspaceState, workspacePermissions } from '../features/digital-twin/state/workspaceState';
import type { WorkspaceMode } from '../features/digital-twin/state/workspaceState';
import { WorkspaceUiProvider } from '../features/digital-twin/state/workspaceUi';
import { useSelectionState } from '../features/digital-twin/state/selectionState';
import { executionPresentation } from '../features/digital-twin/state/executionPresentation';
import { InventoryPanel, ObjectPanel, WarehousePanel } from '../features/digital-twin/inventory/InventoryPanel';
import { DataPanel, GeneratorPanel } from '../features/digital-twin/data/DataPanel';
import { PlanningPanel } from '../features/digital-twin/planning/PlanningPanel';
import { SimulationTimeline } from '../features/digital-twin/simulation/SimulationTimeline';
import { SimulationPanel } from '../features/digital-twin/simulation/SimulationPanel';
import { HistoryPanel } from '../features/digital-twin/simulation/HistoryPanel';
import { EventsPanel } from '../features/digital-twin/events/EventsPanel';
import type { ExecutionControls } from '../features/digital-twin/simulation/SimulationControls';
import type { BusinessFlowControls } from './BusinessFlowPanel';

const ignorePick = () => {};
const referenceUrl = new URL('logistics-model/reference.png', document.baseURI).href;

export default function App() {
  const [campusLayers, setCampusLayers] = useState({ ...DEFAULT_CAMPUS_LAYERS });
  const [initialInventory] = useState(readInventory);
  const initialLab = new URLSearchParams(location.search).get('view') === 'forklift' && !executionLocked(initialInventory.execution);
  const [view, setView] = useState<View>(initialLab ? 'forklift' : 'overview'), [roofVisible, setRoofVisible] = useState(true);
  const [dataMode, setDataMode] = useState(!initialLab);
  const [{ data: inventoryData, warning }, setInventory] = useState(() => ({ data: initialInventory.data, warning: initialInventory.warning }));
  const inventoryRef = useRef(inventoryData); inventoryRef.current = inventoryData;
  const { execution, setExecution, executionRef, businessFlow, setBusinessFlow, flowRef, flowPlaying, setFlowPlaying,
    executionSpeed, setExecutionSpeed, executionFollow, setExecutionFollow, publishFlow, publishExecution } = useSimulationSession(initialInventory, inventoryRef, setInventory);
  const [entity, setEntity] = useSelectionState(inventoryData);
  const workspace = useWorkspaceState();
  const closing = useClosingPanel(workspace.activePanel);
  const panel = closing.panel;
  const [routePreview, setRoutePreview] = useState<{ move: PlannedMove; data: InventoryData; warehouseId: string } | null>(null);
  const [previousData, setPreviousData] = useState<InventoryData | null>(null);
  const [annotations, setAnnotations] = useState(true), [rotate, setRotate] = useState(false), [shadows, setShadows] = useState(true);
  const [selected, setSelected] = useState<WarehouseId | null>(() => initialLab ? '02' : null), [resetKey, setResetKey] = useState(0);
  const [ready, setReady] = useState(false), [fullscreen, setFullscreen] = useState(false);
  const [doorNumber, setDoorNumber] = useState<number | null>(4), [doorCommand, setDoorCommand] = useState<DoorCommand | null>(null);
  const [doorStatus, setDoorStatus] = useState<DoorStatus>({ progress: 0, state: 'closed' });
  const doorSerial = useRef(0);
  const [truckTarget, setTruckTarget] = useState(defaultCargo), [truckStatus, setTruckStatus] = useState<TruckStatus | null>(null);
  const [truckCommand, setTruckCommand] = useState<TruckCommand | null>(null), [truckSpeed, setTruckSpeed] = useState(2), [truckFollow, setTruckFollow] = useState(true);
  const truckSerial = useRef(0);
  const truckLocked = truckStatus?.state === 'running' || truckStatus?.state === 'paused' || truckStatus?.state === 'staged';
  const { notify } = workspace;

  const onTruckStatus = useCallback((next: TruckStatus) => setTruckStatus(previous => previous && previous.phase === next.phase && previous.state === next.state && previous.targetId === next.targetId && Math.abs(previous.lift - next.lift) < .005 && Math.abs(previous.reach - next.reach) < .005 && Math.abs(previous.x - next.x) < .01 && Math.abs(previous.z - next.z) < .01 && Math.abs(previous.progress - next.progress) < .001 ? previous : next), []);
  const onTruckInteraction = useCallback(() => setTruckFollow(false), []);
  const controlTruck = (command: Omit<TruckCommand, 'serial'>) => { setTruckCommand({ ...command, serial: ++truckSerial.current }); };
  const selectEntity = useCallback((next: EntitySelection, reveal = true) => {
    const resolved = resolveSceneSelection(inventoryData, next);
    setEntity(resolved.entity); if (resolved.warehouseId) setSelected(resolved.warehouseId);
    setView('inventory'); setDataMode(true); setRotate(false);
    setExecutionFollow(next.kind === 'handlingUnit' && inventoryData.handlingUnits.some(unit => unit.id === next.id && !!unit.transit));
    if (reveal) workspace.setPanel('object');
  }, [inventoryData, workspace.setPanel, setExecutionFollow, setEntity]);

  const enterDemo = useCallback(() => {
    setFlowPlaying(false);
    if (executionRef.current?.status === 'running' || executionRef.current?.status === 'blocked') {
      publishExecution(pauseExecution(executionRef.current), true);
    }
    workspace.setPanel(null);
    workspace.dismissNotice();
  }, [executionRef, publishExecution, setFlowPlaying, workspace.setPanel, workspace.dismissNotice]);
  const demo = useDemo(ready, enterDemo);
  const presenting = !!demo.run;
  const intro = !presenting && workspace.activeMode === 'overview' && !workspace.immersiveMode
    && !panel && view === 'overview' && !selected && !truckLocked;

  const changeInventory = (next: InventoryData, message: string) => {
    if (flowRef.current) throw new Error('Exit the scenario before editing inventory.');
    if (executionLocked(executionRef.current)) throw new Error('Finish or roll back the run before editing inventory.');
    const validated = validateInventory(next, LOCATIONS, LAYOUT_ID);
    executionRef.current = null; setExecution(null);
    setPreviousData(inventoryData);
    let saveWarning = '';
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(validated)); }
    catch { saveWarning = 'Your changes could not be saved in this browser. Export inventory to keep a copy.'; }
    setInventory({ data: validated, warning: saveWarning }); notify(message);
    const location = selectionLocation(validated, entity);
    if (location) setSelected(location.warehouseId as WarehouseId);
    else { const fallback: EntitySelection = validated.handlingUnits[0] ? { kind: 'handlingUnit', id: validated.handlingUnits[0].id } : { kind: 'location', id: 'LOC-02-04B-F08-L5-P1' }; setEntity(fallback); setSelected((selectionLocation(validated, fallback)?.warehouseId ?? '02') as WarehouseId); }
  };
  const startExecution = (comparison: PlanningComparison, variant: 'baseline' | 'optimized', timed = false) => {
    if (executionLocked(executionRef.current)) throw new Error('The forklift is reserved. Finish or roll back the current run.');
    const flow = flowRef.current;
    if (flow && !timed) throw new Error('Run released tasks from the event timeline.');
    if (flow && !equipmentAvailable(flow)) throw new Error('Equipment stopped. Wait for a restart event.');
    let run = createExecution(inventoryData, comparison, variant, flow ? businessLocations(flow, LOCATIONS) : LOCATIONS, createPlanningModel(comparison.model.warehouseId), new Date().toISOString());
    if (flow) { run = { ...run, businessFlow: flow, initialBusinessFlow: flow }; setFlowPlaying(true); }
    setPreviousData(inventoryData); publishExecution(run, true); setExecutionFollow(true); setSelected(comparison.model.warehouseId as WarehouseId);
    setView('inventory'); setDataMode(true); setRotate(false); setEntity({ kind: 'handlingUnit', id: run.tasks[0].move.handlingUnitId });
    notify('Simulation started. The forklift and locations are reserved.');
    workspace.setMode('simulation'); workspace.setPanel('simulation');
  };
  const importExecution = (input: unknown) => {
    if (executionLocked(executionRef.current)) throw new Error('Finish or roll back the current run first.');
    const run = readExecutionFile(input);
    setFlowPlaying(false); flowRef.current = run.businessFlow ?? null; setBusinessFlow(run.businessFlow ?? null);
    setPreviousData(inventoryData); publishExecution(run, true); setDataMode(true); setView('inventory'); setRotate(false);
    setSelected(run.comparison.model.warehouseId as WarehouseId); setExecutionFollow(run.status !== 'rolledBack');
    setEntity({ kind: 'handlingUnit', id: run.tasks.find(t => t.move.requestId === run.resourceTaskId)?.move.handlingUnitId ?? run.tasks[0].move.handlingUnitId });
    notify('Run and inventory restored. Unfinished tasks are paused.');
    workspace.setMode('simulation'); workspace.setPanel('simulation');
  };
  const importBusiness = (input: unknown) => {
    if (executionLocked(executionRef.current)) throw new Error('Finish or roll back the current run first.');
    const flow = createBusinessFlow(input, LOCATIONS);
    for (const e of flow.scenario.events) if (e.kind === 'task.release') {
      const unit = inventoryData.handlingUnits.find(u => u.id === e.request.handlingUnitId);
      if (!unit || !LOCATIONS.some(l => l.id === unit.locationId && l.warehouseId === flow.scenario.warehouseId)) throw new Error(`Pallet unavailable in this warehouse · ${e.request.handlingUnitId}`);
    }
    executionRef.current = null; setExecution(null); setFlowPlaying(false);
    flowRef.current = flow; setBusinessFlow(flow);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...inventoryData, businessFlow: flow }));
    notify('Scenario loaded. Play or step through the timeline to release tasks.');
  };
  const demoBusiness = () => {
    const warehouseId = selected ?? '02';
    const requests = createWorkload(inventoryData, LOCATIONS, { warehouseId, count: 2, mode: 'retrieve', seed: 'business-demo' });
    importBusiness({ version: 1, id: 'DEMO-TIMED-INPUT', warehouseId, events: [
      ...requests.map((request, i) => ({ id: `DEMO-RELEASE-${i}`, kind: 'task.release', seconds: i * 30, source: 'demo', sequence: i + 1, request: { ...request, id: `FLOW-${i + 1}`, releaseSeconds: i * 30, priority: i * 10, dueSeconds: 600 } })),
      { id: 'DEMO-STOP', kind: 'equipment.disable', seconds: 45, source: 'demo', sequence: 3, resourceId: `FORKLIFT-${warehouseId}-01` },
      { id: 'DEMO-RESUME', kind: 'equipment.enable', seconds: 60, source: 'demo', sequence: 4, resourceId: `FORKLIFT-${warehouseId}-01` },
    ] });
  };
  const stepBusiness = () => {
    const flow = flowRef.current; if (!flow) return;
    const seconds = flow.scenario.events.find(e => e.seconds > flow.seconds)?.seconds;
    if (seconds === undefined) throw new Error('No events left. Advance the clock or add an event.');
    const run = executionRef.current;
    if (run?.businessFlow && executionLocked(run)) {
      const next = advanceTimedExecution(resumeExecution(run), seconds - flow.seconds, LOCATIONS);
      publishExecution(pauseExecution(next), true);
    } else publishFlow({ ...flow, seconds });
  };
  const planBusiness = () => {
    const flow = flowRef.current; if (!flow) return;
    if (executionLocked(executionRef.current)) throw new Error('Finish the current batch first.');
    if (!equipmentAvailable(flow)) throw new Error('Equipment stopped. Wait for a restart event.');
    // Queue consecutive requests for a pallet across batches, in release order.
    const queue = pendingBusinessRequests(flow);
    const first = new Map<string, (typeof queue)[number]>();
    for (const request of queue) {
      const previous = first.get(request.handlingUnitId);
      if (!previous || request.releaseSeconds! < previous.releaseSeconds!) first.set(request.handlingUnitId, request);
    }
    const requests = queue.filter(r => first.get(r.handlingUnitId) === r).slice(0, 10);
    if (!requests.length) throw new Error('No released tasks are waiting.');
    const comparison = planMoves(inventoryData, businessLocations(flow, LOCATIONS), requests, createPlanningModel(flow.scenario.warehouseId));
    startExecution(comparison, comparison.recommended, true);
  };
  const selectWarehouse = useCallback((warehouse: WarehouseId | null) => {
    if (truckLocked) return;
    setExecutionFollow(false);
    setSelected(warehouse); if (warehouse) { setTruckTarget(defaultCargo(warehouse)); setTruckFollow(true); }
    if (dataMode && warehouse) { const current = selectionLocation(inventoryData, entity); setEntity({ kind: 'rack', id: rackId(warehouse, current?.kind === 'rack' ? current.row : 3, current?.kind === 'rack' ? current.face : 1, current?.kind === 'rack' ? current.block : 1) }); }
  }, [truckLocked, dataMode, inventoryData, entity, setExecutionFollow, setEntity]);
  const viewer = useRef<HTMLElement>(null), layersTrigger = useRef<HTMLButtonElement>(null);
  const onReady = useCallback(() => setReady(true), []);
  const onExecutionInteraction = useCallback(() => setExecutionFollow(false), []);
  const onDoorStatus = useCallback((next: DoorStatus) => setDoorStatus(previous => previous.state === next.state && Math.abs(previous.progress - next.progress) < .001 ? previous : next), []);
  const controlDoor = (action: DoorAction) => {
    const warehouse = selected ?? '02'; setSelected(warehouse); setView('doors'); setRotate(false);
    setDoorCommand({ serial: ++doorSerial.current, warehouse, door: doorNumber, action });
  };
  const onDoorPick = useCallback((warehouse: WarehouseId, number: number, action: DoorAction) => {
    if (truckLocked && warehouse !== truckTarget.warehouse) return;
    setSelected(warehouse); setDoorNumber(number); setView('doors'); setRotate(false);
    if (!truckLocked) setTruckTarget(defaultCargo(warehouse));
    setDoorCommand({ serial: ++doorSerial.current, warehouse, door: number, action });
  }, [truckLocked, truckTarget.warehouse]);
  const doorStateText = { closed: 'Closed', open: 'Open', opening: 'Opening', closing: 'Closing', paused: 'Paused' }[doorStatus.state];

  const openReference = () => workspace.setPanel('reference');
  useEffect(() => {
    const changed = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed); return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  useEffect(() => { if (warning) notify(warning, true); }, [warning, notify]);
  const reset = () => { setView('overview'); setSelected(null); setRotate(false); setResetKey(key => key + 1); };
  const changeView = (next: View) => {
    if (next === 'forklift' && executionLocked(executionRef.current)) return;
    setView(next);
    if (next === 'inventory') { setDataMode(true); setTruckStatus(null); setTruckCommand(null); setSelected((selectionLocation(inventoryData, entity)?.warehouseId ?? '02') as WarehouseId); }
    if (next === 'forklift' && dataMode) { setDataMode(false); setTruckStatus(null); setTruckCommand(null); }
    if (next === 'forklift') { setSelected(truckTarget.warehouse as WarehouseId); setTruckFollow(true); }
    else if ((next === 'racks' || next === 'doors') && selected === null) {
      if (truckLocked) setSelected(truckTarget.warehouse as WarehouseId); else selectWarehouse('02');
    }
    setRotate(false); setResetKey(key => key + 1);
  };
  const toggleFullscreen = async () => {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await viewer.current?.closest('.workspace-shell')?.requestFullscreen(); }
    catch { setFullscreen(false); }
  };
  const downloadImage = () => {
    const canvas = viewer.current?.querySelector('canvas');
    if (!canvas) return;
    const anchor = document.createElement('a');
    anchor.download = `logistics-${view}.png`; anchor.href = canvas.toDataURL('image/png');
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
  };

  const summary = useMemo(() => ({ units: selected ? inventoryData.handlingUnits.filter(u => LOCATION_BY_ID.get(u.locationId ?? u.transit?.fromId ?? '')?.warehouseId === selected).length : inventoryData.handlingUnits.length, locations: selected ? LOCATIONS.filter(l => l.warehouseId === selected).length : LOCATIONS.length }), [inventoryData, selected]);
  const inspectWarehouse = useCallback((id: WarehouseId | null) => { if (truckLocked) return; selectWarehouse(id); workspace.setPanel(id ? 'warehouse' : null); }, [truckLocked, selectWarehouse, workspace.setPanel]);
  const permissions = workspacePermissions(execution, !!businessFlow);
  const executionControls: ExecutionControls = { run: execution, speed: executionSpeed, follow: executionFollow,
    onPause: () => { setFlowPlaying(false); if (executionRef.current) publishExecution(pauseExecution(executionRef.current), true); },
    onResume: () => { if (flowRef.current) setFlowPlaying(true); if (executionRef.current) publishExecution(resumeExecution(executionRef.current), true); },
    onRollback: () => workspace.confirm({ title: 'Confirm rollback', description: `Restore inventory from before run ${executionRef.current?.id}, cancel the current tasks and release reservations? Event history will be kept.`, label: 'Roll back', action: () => { setFlowPlaying(false); if (!executionRef.current || executionRef.current.status === 'rolledBack') throw new Error('This run is unavailable or has already been rolled back.'); publishExecution(rollbackExecution(executionRef.current), true); setPreviousData(null); setExecutionFollow(false); notify('Pre-run inventory restored. Event history kept.'); } }),
    onSpeed: setExecutionSpeed, onFollow: () => setExecutionFollow(value => !value) };
  const businessControls: BusinessFlowControls = { flow: businessFlow, playing: flowPlaying, run: execution,
    onImport: importBusiness, onDemo: demoBusiness, onPlan: planBusiness, onStep: stepBusiness,
    onInject: events => {
      const current = flowRef.current;
      if (!current) return;
      const next = injectBusinessEvents(current, events, LOCATIONS);
      const known = new Set(current.scenario.events.map(event => event.id));
      for (const event of next.scenario.events) {
        if (known.has(event.id) || event.kind !== 'task.release') continue;
        const unit = inventoryRef.current.handlingUnits.find(u => u.id === event.request.handlingUnitId);
        if (LOCATION_BY_ID.get(unit?.locationId ?? unit?.transit?.fromId ?? '')?.warehouseId !== current.scenario.warehouseId)
          throw new Error(`Pallet unavailable in this warehouse · ${event.request.handlingUnitId}`);
      }
      publishFlow(next);
    },
    onToggle: () => { const next = !flowPlaying; setFlowPlaying(next); const run = executionRef.current; if (run?.businessFlow && executionLocked(run)) publishExecution(next ? resumeExecution(run) : pauseExecution(run), true); },
    onClear: () => { if (executionLocked(executionRef.current)) throw new Error('Finish or roll back the current run first.'); executionRef.current = null; setExecution(null); flowRef.current = null; setBusinessFlow(null); setFlowPlaying(false); localStorage.setItem(STORAGE_KEY, JSON.stringify(inventoryData)); } };

  const navigateMode = (mode: WorkspaceMode) => {
    if (mode === 'overview' && workspace.activeMode === 'overview' && !truckLocked) reset();
    workspace.setMode(mode);
    if (mode !== 'overview') setDataMode(true);
    if (view === 'forklift' && mode !== 'overview') setView('inventory');
    if (mode === 'overview') workspace.setPanel(null);
    else if (mode === 'simulation') workspace.setPanel(execution || businessFlow ? 'simulation' : null);
    else workspace.setPanel(mode);
  };
  const onSelectWarehouseFromBar = (warehouse: WarehouseId | null) => {
    selectWarehouse(warehouse);
    if (!warehouse && workspace.activePanel === 'warehouse') workspace.setPanel(null);
    setView(warehouse ? 'structure' : 'overview');
  };
  const dismissNotification = () => { workspace.dismissNotice(); if (warning) setInventory(previous => ({ ...previous, warning: '' })); };

  const sceneProps = { campusLayers, setCampusLayers, view, selected, truckLocked, roofVisible, annotations, shadows,
    selectWarehouse, setView: changeView, openReference, setRoofVisible, setAnnotations, setShadows, canUseLaboratory: !executionLocked(execution) };

  const home = () => {
    workspace.setMode('overview'); workspace.setPanel(null);
    if (!truckLocked) { reset(); setDataMode(true); }
  };
  const source = warning ? 'Save error' : inventoryData.source.kind === 'sample' ? 'Sample data' : inventoryData.source.kind === 'generated' ? 'Simulated data' : 'Local data';
  return <WorkspaceUiProvider value={workspace}>
    <div className="workspace-shell architecture-lab" data-inventory={dataMode} data-showcase={presenting} data-intro={intro}>
      <DigitalTwinWorkspace mode={workspace.activeMode} panel={workspace.panelState} immersive={workspace.immersiveMode}>
        <section className="model-viewer" ref={viewer} aria-label="3D warehouse campus">
          <SceneViewport
            presentation={presenting ? 'follow' : intro ? 'home' : undefined}
            routePreview={!presenting && workspace.activeMode === 'planning' && routePreview?.data === inventoryData && routePreview.warehouseId === (selected ?? '02') ? routePreview : null}
            campusLayers={presenting ? DEFAULT_CAMPUS_LAYERS : campusLayers}
            ready={ready} view={presenting ? 'inventory' : view} roofVisible={roofVisible} annotations={annotations}
            rotate={!presenting && rotate} shadows={shadows} selected={presenting ? '02' : selected} resetKey={resetKey}
            onSelect={presenting ? ignorePick : inspectWarehouse} onReady={onReady}
            doorNumber={doorNumber} doorCommand={doorCommand} onDoorStatus={onDoorStatus} onDoorPick={presenting ? ignorePick : onDoorPick}
            truckTarget={truckTarget} truckCommand={truckCommand} truckSpeed={truckSpeed} truckFollow={truckFollow}
            onTruckStatus={onTruckStatus} onTruckInteraction={onTruckInteraction}
            executionRef={presenting ? demo.live : executionRef} executionFollow={presenting ? demo.follow : executionFollow}
            onExecutionInteraction={presenting ? demo.detach : onExecutionInteraction} dataMode={presenting || dataMode}
            inventoryData={demo.run?.inventory ?? inventoryData} entity={demo.entity ?? entity}
            onEntityPick={presenting ? ignorePick : selectEntity} />
          {!presenting && view === 'forklift' && <ForkliftControls target={truckTarget} status={truckStatus} ready={ready} follow={truckFollow} speed={truckSpeed} onTarget={target => { setTruckTarget(target); setTruckFollow(true); }} onCommand={controlTruck} onFollow={() => setTruckFollow(value => !value)} onSpeed={setTruckSpeed} />}
          {!presenting && view === 'doors' && <section className="door-controls" aria-label="Dock door controls">
            <div className="door-control-title"><strong>Dock doors</strong><span role="status">{doorStateText} · {Math.round(doorStatus.progress * 100)}%</span></div>
            <label>Target<select aria-label="Select dock door" value={doorNumber ?? 'all'} onChange={event => setDoorNumber(event.target.value === 'all' ? null : Number(event.target.value))}>
              <option value="all">WH {selected ?? '02'} · All 9 doors</option>
              {Array.from({ length: 9 }, (_, number) => <option key={number} value={number}>WH {selected ?? '02'} · Door {String(number + 1).padStart(2, '0')}</option>)}
            </select></label>
            <div className="door-progress" role="progressbar" aria-label="Door opening progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(doorStatus.progress * 100)}><i style={{ width: `${doorStatus.progress * 100}%` }} /></div>
            <div className="door-actions"><button onClick={() => controlDoor('open')} disabled={!ready}><ArrowUp size={14} />Open</button><button onClick={() => controlDoor('pause')} disabled={!ready || (doorStatus.state !== 'opening' && doorStatus.state !== 'closing')}><Pause size={13} />Pause</button><button onClick={() => controlDoor('close')} disabled={!ready}><ArrowDown size={14} />Close</button></div>
          </section>}
          {!presenting && view === 'racks' && <div className="rack-scale-note"><span>1 unit = 1 m</span><p>Racks {RACK.height.toFixed(2)} m · Eaves {(BUILDING.eave - BUILDING.floorY).toFixed(2)} m</p><small>Rack dimensions stay at full scale in all views.</small></div>}
        </section>

        <GlobalHeader dataMode={dataMode} source={source} onHome={presenting ? demo.exit : home}
          onToggleImmersive={workspace.toggleImmersive} onData={() => workspace.setPanel('data')}
          onReference={openReference} onExitDemo={presenting ? demo.exit : undefined}>
          {presenting ? <div className="demo-header-title">Warehouse 02 <span>/</span> Forklift dispatch</div> :
            <NavigationRail mode={workspace.activeMode} onNavigate={navigateMode} />}
        </GlobalHeader>
        {presenting ? <DemoPlayer demo={demo} /> : <>
        {intro && <DemoIntro demo={demo} />}
        <SceneStatusBar selected={selected} warehouses={WAREHOUSES.map(warehouse => warehouse.id)} entityLabel={entityName(inventoryData, entity)}
          units={summary.units} locations={summary.locations} view={view}
          executionLabel={execution ? `Run · ${executionPresentation(execution).status}` : null}
          onSelectWarehouse={onSelectWarehouseFromBar} onInspectEntity={() => workspace.setPanel('object')}
          onWarehousePanel={selected ? () => workspace.setPanel('warehouse') : undefined}
          onExecution={() => navigateMode('simulation')} />
        <FloatingToolbar layersTrigger={layersTrigger} layersOpen={workspace.popover} onLayers={() => workspace.setPopover(!workspace.popover)}
          ready={ready} rotate={rotate} fullscreen={fullscreen} onReset={reset} onRotate={() => setRotate(value => !value)} onCapture={downloadImage} onFullscreen={toggleFullscreen} />
        {workspace.activeMode === 'overview' && !workspace.immersiveMode && !panel && !truckLocked &&
          <CameraShortcuts view={view} onView={v => { if (v === 'overview') home(); else changeView(v); }} />}
        {!intro && <div className="viewport-hint" aria-hidden="true">Drag to orbit · Scroll to zoom · Right-drag to pan</div>}

        <div className="ui-overlay-root">
          {panel === 'inventory' && <InventoryPanel closing={closing.closing} data={inventoryData} selection={entity}
            onSelect={next => selectEntity(next, false)} onInspect={selectEntity} />}
          {panel === 'object' && <ObjectPanel closing={closing.closing} data={inventoryData} selection={entity} onSelect={next => selectEntity(next, false)}
            onChange={changeInventory} canEdit={permissions.canEdit} reservations={execution?.reservations}
            onBack={() => workspace.setPanel('inventory')} />}
          {panel === 'warehouse' && selected && <WarehousePanel closing={closing.closing} warehouseId={selected} data={inventoryData}
            onInventory={() => navigateMode('inventory')} />}
          {panel === 'planning' && <PlanningPanel closing={closing.closing} canExecute={permissions.canExecute} data={inventoryData} warehouseId={selected ?? '02'}
            onSelect={next => selectEntity(next, false)}
            onPreview={move => { if (!move) { setRoutePreview(null); return; } selectEntity({ kind: 'location', id: move.fromId }, false); setRoutePreview({ move, data: inventoryData, warehouseId: selected ?? '02' }); }}
            onExecute={(comparison, variant) => workspace.confirm({ title: 'Confirm plan', description: `Warehouse ${comparison.model.warehouseId} · ${comparison.requests.length} tasks · Estimated ${(comparison[variant]!.seconds / 60).toFixed(2)} min. Starting the simulation reserves the forklift and locations.`, label: 'Start simulation', action: () => startExecution(comparison, variant) })} />}
          {panel === 'simulation' && <SimulationPanel closing={closing.closing} run={execution} flow={businessFlow} />}
          {panel === 'events' && <EventsPanel closing={closing.closing} controls={businessControls} onSelect={next => selectEntity(next, false)} />}
          {panel === 'history' && <HistoryPanel closing={closing.closing} run={execution} onSelect={selectEntity} />}
          {panel === 'data' && <DataPanel closing={closing.closing} execution={execution} data={inventoryData} canEdit={permissions.canEdit} canRestore={permissions.canRestore} canUndo={Boolean(previousData)}
            onChange={changeInventory} onSelect={next => selectEntity(next, false)} onExecutionImport={importExecution}
            onGenerator={() => workspace.setPanel('generator')}
            onUndo={() => { if (previousData) { changeInventory(previousData, 'Last change undone.'); setPreviousData(null); } }}
            onRestore={() => workspace.confirm({ title: 'Reset sample inventory', description: 'This replaces your current inventory. You can undo it once. Export any data you want to keep.', label: 'Confirm reset', action: () => { changeInventory(sampleInventory(), 'Sample inventory restored. You can undo this change.'); setEntity({ kind: 'handlingUnit', id: 'HU-0001' }); setSelected('02'); } })} />}
          {panel === 'generator' && <GeneratorPanel closing={closing.closing} data={inventoryData} warehouseId={selected ?? '02'} canEdit={permissions.canEdit}
            onChange={changeInventory} onSelect={next => selectEntity(next, false)} />}
          {panel === 'reference' && <WorkspaceDialog title="Site reference" closing={closing.closing}
            footer={<Button variant="primary" onClick={workspace.requestClosePanel}>Done</Button>}>
            <img className="workspace-reference" src={referenceUrl} alt="Warehouse buildings with light grey roofs, red trim and loading canopies" />
          </WorkspaceDialog>}
          {panel === 'scene' && <SceneConfigPanel closing={closing.closing} {...sceneProps} />}
          {workspace.popover && <Popover anchor={layersTrigger} title="Scene layers" onClose={() => workspace.setPopover(false)}>
            <SceneSettingsContent {...sceneProps} />
          </Popover>}
        </div>

        {workspace.activeMode === 'simulation' && <SimulationTimeline controls={executionControls} flowSeconds={businessFlow?.seconds}
          onEvents={() => workspace.setPanel('events')} onHistory={() => workspace.setPanel('history')} onDetails={() => workspace.setPanel('simulation')} />}
        <NotificationRegion message={workspace.notificationState?.message ?? ''} warning={workspace.notificationState?.warning} onClose={dismissNotification} />
        {workspace.immersiveMode && <ImmersiveExit onExit={workspace.exitImmersive} />}
        {workspace.confirmation && <ConfirmDialog confirmation={workspace.confirmation} onClose={() => workspace.confirm(null)} />}
        </>}
      </DigitalTwinWorkspace>
    </div>
  </WorkspaceUiProvider>;
}
