import { Component, Suspense, lazy, memo } from 'react';
import type { ReactNode } from 'react';
import type { SceneProps } from '../../../logistics-model/Scene';
const Scene = lazy(() => import('../../../logistics-model/Scene'));
class SceneBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false };
  static getDerivedStateFromError() { return { error: true }; }
  render() {
    return this.state.error ? <div className="scene-failure"><h2>Unable to load the 3D scene</h2><p>Enable WebGL and hardware acceleration in your browser, then reload.</p><button onClick={() => location.reload()}>Reload</button></div> : this.props.children;
  }
}
/** Scene-only boundary: business UI lives in the workspace overlays. */
export const SceneViewport = memo(function SceneViewport({ ready, ...props }: SceneProps & { ready: boolean }) {
  return <div className="canvas-wrap" data-ready={ready} data-view={props.view} data-selected={props.selected ?? 'campus'}>
    <SceneBoundary><Suspense fallback={null}><Scene {...props} /></Suspense></SceneBoundary>
    {!ready && <div className="model-loading" role="status">Loading warehouse…</div>}
  </div>;
});
