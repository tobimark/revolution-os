import { Boxes, MousePointer2, MapPin } from 'lucide-react';
import { WAREHOUSES } from '../../../logistics-model/model';
import type { WarehouseId } from '../../../logistics-model/model';
import type { View } from '../../../logistics-model/Scene';

/** 场景上下文条：仓库、当前对象与库存摘要。轻量、不阻挡场景操作。 */
export function SceneStatusBar({ selected, warehouses, entityLabel, units, locations, executionLabel, onInspectEntity, onWarehousePanel, onExecution, view, onSelectWarehouse }: {
  selected: WarehouseId | null; warehouses: readonly WarehouseId[];
  entityLabel: string; units: number; locations: number;
  executionLabel?: string | null; view: View;
  onInspectEntity: () => void; onWarehousePanel?: () => void; onExecution: () => void;
  onSelectWarehouse: (warehouse: WarehouseId | null) => void;
}) {
  return <section className="scene-context" aria-label="Scene context" data-view={view}>
    <label className="scene-context-field">
      <MapPin size={17} aria-hidden="true" />
      <select aria-label="Scene warehouse" value={selected ?? 'all'} onChange={event => onSelectWarehouse(event.target.value === 'all' ? null : event.target.value as WarehouseId)}>
        <option value="all">All warehouses</option>
        {warehouses.map(id => <option key={id} value={id}>Warehouse {id}</option>)}
      </select>
    </label>
    <span className="scene-context-divider" aria-hidden="true" />
    {selected === null && view === 'overview' ? <div className="site-facts">
      <span><b>{warehouses.length}</b> warehouses</span>
      <span><b>{WAREHOUSES.reduce((n,w) => n+w.docks,0)}</b> dock doors</span>
      <span><b>{locations.toLocaleString()}</b> locations</span>
    </div> : <><button type="button" className="scene-context-entity" onClick={onInspectEntity} title="Inspect selected item">
      <MousePointer2 size={13} aria-hidden="true" /><span>{entityLabel}</span>
    </button>
    <span className="scene-context-meta"><Boxes size={13} aria-hidden="true" />{units.toLocaleString()} pallets · {locations.toLocaleString()} locations</span>
    {onWarehousePanel ? <button type="button" className="scene-context-action" onClick={onWarehousePanel}>Warehouse details</button> : null}</>}
    {executionLabel ? <button type="button" className="scene-context-action is-accent" onClick={onExecution}>{executionLabel}</button> : null}
  </section>;
}
