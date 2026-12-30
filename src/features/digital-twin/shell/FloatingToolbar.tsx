import type { ReactNode, RefObject } from 'react';
import { ArrowDownToLine, Layers3, Maximize2, Rotate3d, RotateCcw } from 'lucide-react';
import type { View } from '../../../logistics-model/Scene';
import { SegmentedControl } from '../ui/controls';

const views = [
  { id: 'overview', label: 'Overview' }, { id: 'inventory', label: 'Stock' },
  { id: 'facade', label: 'Loading bays' }, { id: 'roof', label: 'Roof' },
  { id: 'structure', label: 'Cutaway' }, { id: 'racks', label: 'Racking' },
  { id: 'doors', label: 'Dock door' }, { id: 'forklift', label: 'Reach truck' },
] as const;

/** 视图预设：单选，明确当前视角；与图层/显示选项分离。 */
export function SceneViewPicker({ view, onView, canUseLaboratory }: { view: View; onView: (view: View) => void; canUseLaboratory: boolean }) {
  return <nav className="scene-view-picker" aria-label="Camera views">
    {views.map(({ id, label }) => <button key={id} type="button" disabled={id === 'forklift' && !canUseLaboratory}
      className={view === id ? 'active' : ''} aria-pressed={view === id} onClick={() => onView(id)}>{label}</button>)}
  </nav>;
}

function ToolButton({ label, active, disabled, onClick, children, pressed }: {
  label: string; active?: boolean; pressed?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode;
}) {
  return <button type="button" className="tool-button" aria-label={label} aria-expanded={active} aria-pressed={pressed}
    disabled={disabled} onClick={onClick}>
    {children}<span className="ui-tooltip" data-pos="left" aria-hidden="true">{label}</span>
  </button>;
}

/** 场景快捷工具：44px 浮动工具条，图标 + Tooltip，不改变业务模式。 */
export function FloatingToolbar({ layersTrigger, layersOpen, onLayers, ready, rotate, fullscreen, onReset, onRotate, onCapture, onFullscreen }: {
  layersTrigger: RefObject<HTMLButtonElement | null>; layersOpen: boolean; onLayers: () => void;
  ready: boolean; rotate: boolean; fullscreen: boolean; onReset: () => void; onRotate: () => void; onCapture: () => void; onFullscreen: () => void;
}) {
  return <div className="floating-toolbar" role="toolbar" aria-label="Scene tools">
    <button ref={layersTrigger} type="button" className="tool-button" aria-label="Scene layers" aria-expanded={layersOpen} aria-haspopup="dialog" onClick={onLayers}>
      <Layers3 size={18} /><span className="ui-tooltip" data-pos="left" aria-hidden="true">Scene layers</span>
    </button>
    <span className="tool-divider" aria-hidden="true" />
    <ToolButton label="Reset view" onClick={onReset}><RotateCcw size={18} /></ToolButton>
    <ToolButton label={rotate ? 'Stop orbit' : 'Auto orbit'} pressed={rotate} onClick={onRotate}><Rotate3d size={18} className={rotate ? 'slow-spin' : ''} /></ToolButton>
    <span className="tool-divider" aria-hidden="true" />
    <ToolButton label="Save screenshot" disabled={!ready} onClick={onCapture}><ArrowDownToLine size={18} /></ToolButton>
    <ToolButton label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'} onClick={onFullscreen}><Maximize2 size={18} /></ToolButton>
  </div>;
}

/** 兼容旧导出的分隔控件名，供面板内使用。 */
export { SegmentedControl };
