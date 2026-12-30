import type { ReactNode } from 'react';
import { Database, Expand, Image, X } from 'lucide-react';

export function GlobalHeader({ dataMode, onToggleImmersive, onData, onReference, children, onExitDemo, source, onHome }: {
  dataMode: boolean; onToggleImmersive: () => void; onData: () => void; onReference: () => void;
  children: ReactNode; onExitDemo?: () => void; source: string; onHome: () => void;
}) {
  return <header className="global-header" aria-label="Main header">
    <button type="button" className="global-brand" aria-label="Back to overview" onClick={onHome}>
      <img src="./evolution.svg" alt="" width="35" height="35" />
      <strong>EVOLUTION <span>OS</span></strong>
    </button>
    {children}
    <div className="global-header-right">
      <span className="global-status" role="status">{onExitDemo ? 'Demo mode' : dataMode ? source : 'Equipment lab'}</span>
      {onExitDemo ? <button className="exit-demo" type="button" onClick={onExitDemo}><X size={16} />Exit demo</button> : <>
        <button type="button" aria-label="Data manager" title="Data manager" onClick={onData}><Database size={17} /></button>
        <button type="button" aria-label="Reference photo" title="Reference photo" onClick={onReference}><Image size={17} /></button>
        <button type="button" aria-label="Enter immersive mode" title="Enter immersive mode" onClick={onToggleImmersive}><Expand size={17} /></button>
      </>}
    </div>
  </header>;
}
