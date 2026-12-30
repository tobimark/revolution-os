import { useEffect, useMemo, useState } from 'react';
import { ArrowUp, Pause, Play, RotateCcw, Truck, Undo2 } from 'lucide-react';
import { cargoSlots, slotLabel } from './cargo-layout';
import type { CargoSlot } from './cargo-layout';
import { RACK, ROW_CENTERS } from './rack-layout';
import { maxTruckLift, TRUCK } from './reach-truck';
import type { TruckCommand, TruckStatus } from './reach-truck';

export function ForkliftControls({ target, status, ready, follow, speed, onTarget, onCommand, onFollow, onSpeed }: {
  target: CargoSlot; status: TruckStatus | null; ready: boolean; follow: boolean; speed: number;
  onTarget: (target: CargoSlot) => void; onCommand: (command: Omit<TruckCommand, 'serial'>) => void; onFollow: () => void; onSpeed: (speed: number) => void;
}) {
  const inventory = useMemo(() => cargoSlots(target.warehouse), [target.warehouse]);
  const positions = inventory.filter(slot => slot.row === target.row && slot.face === target.face && slot.level === target.level);
  const active = status?.state === 'running' || status?.state === 'paused';
  const locked = active || status?.state === 'staged';
  const change = (row: number, face: number, level: number) => {
    const options = inventory.filter(slot => slot.row === row && slot.face === face && slot.level === level);
    onTarget(options.find(slot => slot.block === target.block && slot.bay === target.bay && slot.slot === target.slot) ?? options.at(-1)!);
  };
  const maximum = status?.maxLift ?? maxTruckLift();
  const [manualHeight, setManualHeight] = useState(status?.lift ?? .1);
  useEffect(() => { if (!active) setManualHeight(status?.lift ?? .1); }, [active, status?.lift]);
  return <section className="forklift-controls" aria-label="Reach truck controls">
    <div className="forklift-panel-title"><strong><Truck size={15} />Reach truck</strong><span role="status">{status?.state === 'paused' ? 'Paused · ' : ''}{status?.phase ?? 'Preparing'}</span></div>
    <div className="forklift-selectors">
      <label>Row / face<select aria-label="Rack row and face" disabled={!ready || locked} value={`${target.row}-${target.face}`} onChange={event => { const [row, face] = event.target.value.split('-').map(Number); change(row, face, target.level); }}>
        {ROW_CENTERS.flatMap((_, row) => [0, 1].map(face => <option key={`${row}-${face}`} value={`${row}-${face}`}>Row {String(row + 1).padStart(2, '0')} · {face ? 'B' : 'A'}</option>))}
      </select></label>
      <label>Pick level<select aria-label="Rack level" disabled={!ready || locked} value={target.level} onChange={event => change(target.row, target.face, Number(event.target.value))}>
        {RACK.levels.map((height, level) => <option value={level} key={level}>L{level + 1} · {height.toFixed(2)} m</option>)}
      </select></label>
      <label className="forklift-location">Pallet location<select aria-label="Pallet location" disabled={!ready || locked} value={target.id} onChange={event => onTarget(inventory.find(slot => slot.id === event.target.value)!)}>
        {positions.map(slot => <option key={slot.id} value={slot.id}>{slotLabel(slot)}</option>)}
      </select></label>
    </div>
    <div className="forklift-readings"><span>Fork height<strong>{(status?.lift ?? .1).toFixed(2)} m</strong></span><span>Reach<strong>{(status?.reach ?? 0).toFixed(2)} m</strong></span><span>Max. lift<strong>{maximum.toFixed(2)} m</strong></span></div>
    <div className="forklift-progress" role="progressbar" aria-label="Task progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((status?.progress ?? 0) * 100)}><i style={{ width: `${(status?.progress ?? 0) * 100}%` }} /></div>
    <div className="forklift-actions">
      <button disabled={!ready || active || status?.state === 'staged'} onClick={() => onCommand({ action: 'pick' })}><Truck size={13} />Move to staging</button>
      <button disabled={!ready || status?.state !== 'staged'} onClick={() => onCommand({ action: 'return' })}><Undo2 size={13} />Return to rack</button>
      <button disabled={!active} onClick={() => onCommand({ action: status?.state === 'paused' ? 'resume' : 'pause' })}>{status?.state === 'paused' ? <Play size={12} /> : <Pause size={12} />}{status?.state === 'paused' ? 'Resume' : 'Pause'}</button>
      <button disabled={!ready} onClick={() => onCommand({ action: 'reset' })}><RotateCcw size={12} />Reset</button>
    </div>
    <details className="forklift-manual"><summary>Manual lift and reach</summary>
      <label>Fork height <span>{manualHeight.toFixed(2)} m</span><input aria-label="Test lift height" type="range" min="0.06" max={maximum} step=".01" disabled={!ready || locked} value={manualHeight} onChange={event => setManualHeight(Number(event.target.value))} onPointerUp={() => onCommand({ action: 'manual', height: manualHeight })} onKeyUp={() => onCommand({ action: 'manual', height: manualHeight })} /></label>
      <div className="forklift-test-actions"><button disabled={!ready || locked} onClick={() => onCommand({ action: 'manual', height: Math.min(10, maximum) })}><ArrowUp size={12} />Lift to 10 m</button><button disabled={!ready || locked} onClick={() => onCommand({ action: 'manual', reach: (status?.reach ?? 0) < .3 ? TRUCK.reach : 0 })}>{(status?.reach ?? 0) < .3 ? 'Extend forks' : 'Retract forks'}</button></div>
    </details>
    <div className="forklift-options"><button aria-pressed={follow} onClick={onFollow}>{follow ? 'Stop following' : 'Follow truck'}</button><label>Speed <select aria-label="Truck playback speed" value={speed} onChange={event => onSpeed(Number(event.target.value))}><option value={1}>1×</option><option value={2}>2×</option><option value={4}>4×</option></select></label></div>
    <p className="forklift-reserve">Top level {Math.max(...RACK.levels).toFixed(2)} m · Lift margin {(maximum - Math.max(...RACK.levels) - TRUCK.deckUnderside - TRUCK.liftClearance).toFixed(2)} m</p>
  </section>;
}
