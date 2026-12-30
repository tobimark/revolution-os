import { useEffect, useState } from 'react';
import type { WorkspacePanel as PanelId } from '../state/workspaceState';

/**
 * 面板关闭时保留一帧动画：先播放退出动效，再从 DOM 卸载，
 * 保证面板内容不会在动画期间被清空或闪烁。
 */
export function useClosingPanel(panel: PanelId, duration = 160) {
  const [state, setState] = useState<{ panel: PanelId; closing: boolean }>({ panel, closing: false });
  useEffect(() => {
    setState(current => panel ? { panel, closing: false } : current.panel ? { panel: current.panel, closing: true } : current);
  }, [panel]);
  useEffect(() => {
    if (!state.closing) return;
    const timer = window.setTimeout(() => setState({ panel: null, closing: false }), duration);
    return () => window.clearTimeout(timer);
  }, [state, duration]);
  return state;
}
