import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { Minimize2 } from 'lucide-react';
import type { PanelState, WorkspaceMode } from '../state/workspaceState';
import { overlayOpen } from '../ui/surfaces';

/**
 * 工作区根容器：3D Canvas 永远是全屏视觉主体，所有 UI 以 Overlay 层叠加，
 * 打开/关闭面板不改变 Canvas 尺寸，也不触发场景重建。
 */
export function DigitalTwinWorkspace({ mode, panel, immersive, children }: {
  mode: WorkspaceMode; panel: PanelState; immersive: boolean; children: ReactNode;
}) {
  return <main className="digital-twin-workspace" data-workspace-mode={mode}
    data-workspace-panel={panel} data-immersive={immersive ? 'true' : 'false'}>
    {children}
  </main>;
}

/** 沉浸模式保留唯一清晰退出入口；Esc 在无浮层时退出。 */
export function ImmersiveExit({ onExit }: { onExit: () => void }) {
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !overlayOpen()) { event.preventDefault(); onExit(); }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onExit]);
  return <div className="immersive-exit" role="region" aria-label="Immersive mode">
    <button type="button" className="ui-button ui-outline" onClick={onExit}>
      <Minimize2 size={15} />Exit immersive mode<kbd aria-hidden="true">Esc</kbd>
    </button>
  </div>;
}
