import { ArrowUpRight, Building2, Check, Eye, Layers3, Ruler, Sun } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import { CAMPUS_LAYER_LABELS } from '../../../logistics-model/campus/layout';
import type { CampusLayers } from '../../../logistics-model/campus/layout';
import type { View } from '../../../logistics-model/Scene';
import { DOCK, WAREHOUSES } from '../../../logistics-model/model';
import type { WarehouseId } from '../../../logistics-model/model';
import { RACK, RACK_CAPACITY } from '../../../logistics-model/rack-layout';
import { BUILDING, BUILDING_SCALE } from '../../../logistics-model/building-scale';
import { SceneViewPicker } from './FloatingToolbar';
import { WorkspacePanel } from './WorkspacePanel';
import { Section, Switch } from '../ui/controls';

const referenceUrl = new URL('logistics-model/reference.png', document.baseURI).href;

export interface SceneSettingsProps {
  campusLayers: CampusLayers; setCampusLayers: Dispatch<SetStateAction<CampusLayers>>;
  view: View; selected: WarehouseId | null; truckLocked: boolean; roofVisible: boolean; annotations: boolean; shadows: boolean;
  selectWarehouse: (id: WarehouseId | null) => void; setView: (view: View) => void; openReference: () => void;
  setRoofVisible: Dispatch<SetStateAction<boolean>>; setAnnotations: Dispatch<SetStateAction<boolean>>; setShadows: Dispatch<SetStateAction<boolean>>;
  canUseLaboratory: boolean;
}

/**
 * 场景与图层内容：性质不同的操作分开表达 —— 视图预设（单选）、
 * 显示图层（开关）、环境图层（开关）、快捷工具（图标按钮）。
 * 只改变可见性与取景，不改变 3D 场景内容与相机行为。
 */
export function SceneSettingsContent({ canUseLaboratory, ...p }: SceneSettingsProps) {
  return <div className="scene-settings-content">
    <Section title="Camera views">
      <SceneViewPicker view={p.view} onView={p.setView} canUseLaboratory={canUseLaboratory} />
    </Section>

    <Section title="Scene warehouse">
      <div className="warehouse-selector" role="group" aria-label="Choose warehouse">
        <button type="button" aria-pressed={p.selected === null} disabled={p.truckLocked}
          onClick={() => { p.selectWarehouse(null); if (p.view === 'racks' || p.view === 'forklift') p.setView('structure'); }}>
          <Building2 size={15} aria-hidden="true" /><span><strong>All warehouses</strong><small>Gap of {BUILDING.gap.toFixed(2)} m</small></span>
          {p.selected === null ? <Check size={14} aria-hidden="true" /> : null}
        </button>
        {[...WAREHOUSES].sort((a, b) => a.id.localeCompare(b.id)).map(warehouse => <button key={warehouse.id} type="button" aria-pressed={p.selected === warehouse.id} disabled={p.truckLocked}
          onClick={() => p.selectWarehouse(p.view === 'racks' || p.view === 'forklift' ? warehouse.id : p.selected === warehouse.id ? null : warehouse.id)}>
          <span className="warehouse-id">{warehouse.id}</span>
          <span><strong>Warehouse {warehouse.id}</strong><small>{warehouse.width.toFixed(2)} × {warehouse.depth.toFixed(2)} m</small></span>
          {p.selected === warehouse.id ? <Check size={14} aria-hidden="true" /> : null}
        </button>)}
      </div>
    </Section>

    <Section title="Visibility">
      <Switch label="Roof panels" icon={<Layers3 size={15} />} checked={p.roofVisible && p.view !== 'structure' && p.view !== 'racks'}
        disabled={p.view === 'structure' || p.view === 'racks'} onChange={() => p.setRoofVisible(value => !value)} />
      <Switch label="Building labels" icon={<Eye size={15} />} checked={p.annotations} onChange={() => p.setAnnotations(value => !value)} />
      <Switch label="Sun shadows" icon={<Sun size={15} />} checked={p.shadows} onChange={() => p.setShadows(value => !value)} />
    </Section>

    <Section title="Campus layers" aside={`${Object.values(p.campusLayers).filter(Boolean).length} / 5 visible`}>
      {(Object.keys(CAMPUS_LAYER_LABELS) as (keyof CampusLayers)[]).map(key =>
        <Switch key={key} label={CAMPUS_LAYER_LABELS[key]} icon={<Layers3 size={15} />} checked={p.campusLayers[key]}
          onChange={() => p.setCampusLayers(previous => ({ ...previous, [key]: !previous[key] }))} />)}
    </Section>

    <Section title="Quick tools">
      <div className="scene-shortcut-row">
        <button type="button" className="ui-button ui-outline ui-sm" onClick={p.openReference}><Eye size={14} />Site photo</button>
        <button type="button" className="ui-button ui-outline ui-sm" disabled={p.truckLocked} onClick={() => p.setView('racks')}><Ruler size={14} />Rack scale</button>
      </div>
    </Section>

    <Section title="Dimensions">
      <details className="scene-specifications">
        <summary>Buildings, racks and doors</summary>
        <dl className="ui-dl">
          <dt>Scale</dt><dd>Based on door width at {(BUILDING_SCALE * 100).toFixed(2)}%. Racks are full scale.</dd>
          <dt>Rack height</dt><dd>{RACK.height.toFixed(2)} m · clear span {RACK.clearSpan.toFixed(2)} m</dd>
          <dt>Aisle width</dt><dd>{RACK.clearAisle.toFixed(2)} m · rack depth {RACK.frameDepth.toFixed(2)} m</dd>
          <dt>Capacity</dt><dd>{RACK_CAPACITY.toLocaleString()} per building · {RACK.levels.length} levels</dd>
          <dt>Dock doors</dt><dd>Width {DOCK.clearWidth.toFixed(2)} m · truck width {DOCK.truckWidth.toFixed(2)} m</dd>
        </dl>
        <p className="ui-caption">Pallet {RACK.pallet.depth * 1000} × {RACK.pallet.width * 1000} × {RACK.pallet.height * 1000} mm. Dimensions reflect the current model.</p>
      </details>
    </Section>

    <div className="scene-reference-card">
      <img src={referenceUrl} alt="Reference photo of the site" />
      <div><strong>Site photo</strong><p>The buildings are based on this photo. Dimensions are estimates.</p>
        <button type="button" className="ui-link" onClick={p.openReference}>View photo<ArrowUpRight size={12} /></button></div>
    </div>
  </div>;
}

/** 右侧“场景配置”工作面板入口。 */
export function SceneConfigPanel({ closing, ...props }: SceneSettingsProps & { closing?: boolean }) {
  return <WorkspacePanel title="Scene" closing={closing} subtitle="Camera views and visibility"
    footer={<p className="ui-caption" style={{ marginRight: 'auto' }}>Camera and layer settings only affect this view.</p>}>
    <SceneSettingsContent {...props} />
  </WorkspacePanel>;
}
