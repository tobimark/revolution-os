import { ArrowDownRight, ArrowLeftRight, Check, CircleCheck, Download, Focus, Forklift, Pause, Play, RotateCcw, TriangleAlert, Waypoints } from 'lucide-react';
import { useState } from 'react';
import { executionFile, exportJson } from '../../../logistics-model/inventory-data';
import { LOCATION_BY_ID } from '../../../logistics-model/location-layout';
import type { Demo, DemoScenario } from './useDemo';
import { DEFAULT_SPEED } from './useDemo';
import { RouteMap } from './RouteMap';

function clock(seconds: number) {
  const s = Math.round(seconds);
  return [Math.floor(s / 60), s % 60].map(n => String(n).padStart(2, '0')).join(':');
}
const decrease = (a: number, b: number) => ((a - b) / a * 100).toFixed(1);
const shortLocation = (id: string) => {
  const l = LOCATION_BY_ID.get(id)!;
  return l.kind === 'staging' ? 'Dock ' + l.doorId.slice(-2) : 'Rack ' + l.code.slice(3,6) + ' · L' + (l.level+1);
};

function Comparison({scenario, timing}: {scenario: DemoScenario; timing: boolean}) {
  const {baseline, optimized} = scenario.comparison;
  const wait = scenario.resumeSeconds - scenario.stopSeconds;
  const [before,after] = [baseline,optimized].map(plan => timing ? plan.seconds + wait : plan.emptyMetres);
  const value = (n: number) => timing ? clock(n) : n.toFixed(1) + ' m';
  return <div className="demo-compare">
    <div className="demo-row"><strong>{timing ? 'Total time' : 'Empty travel'}</strong>
      <b className="demo-delta"><ArrowDownRight size={17}/>{decrease(before,after)}%</b></div>
    {[before,after].map((amount,i) => <div key={i} className="demo-bars">
      <span>{i ? 'Optimized' : 'Baseline'}</span>
      <div><i style={{width: amount / before * 100 + '%'}} /></div>
      <strong>{value(amount)}</strong>
    </div>)}
  </div>;
}

export function DemoIntro({demo}: {demo: Demo}) {
  const [timing, setTiming] = useState(false);
  const {scenario} = demo;
  if (!scenario) return <aside className="demo-card demo-preparing" role="status">
    {demo.error ? <button onClick={demo.retry}>Demo unavailable. Retry</button> : 'Preparing routes…'}
  </aside>;
  const {comparison, resumeSeconds, stopSeconds} = scenario;
  const duration = Math.round((comparison.optimized.seconds + resumeSeconds - stopSeconds) / DEFAULT_SPEED);
  return <aside className="demo-card demo-intro" aria-label="Dispatch demo">
    <div className="demo-kicker"><Waypoints size={16}/> Guided demo <span>Warehouse 02</span></div>
    <h1>Forklift dispatch</h1>
    <p className="demo-sub">{comparison.requests.length} tasks · 1 forklift · 1 planned stop</p>
    <RouteMap plan={comparison.optimized} />
    <div className="demo-metric">
      <Comparison scenario={scenario} timing={timing}/>
      <button type="button" onClick={() => setTiming(!timing)}>
        <ArrowLeftRight size={14}/>{timing ? 'Compare empty travel' : 'Compare total time'}
      </button>
    </div>
    <button className="demo-primary" onClick={() => demo.start()} type="button">
      <Play size={16} fill="currentColor" />Start demo<span>~{duration} sec</span>
    </button>
  </aside>;
}

const taskLabels = {reserved:'Awaiting dispatch',emptyTravel:'Going to pickup',picking:'Picking up pallet',loadedTravel:'Moving pallet',placing:'Placing pallet',completed:'Task complete',cancelled:'Task cancelled'};

export function DemoPlayer({demo}: {demo: Demo}) {
  const {scenario, run, focus, playing, follow, total, speed} = demo;
  if (!run || !focus || !scenario) return null;
  const {stopSeconds, resumeSeconds,comparison} = scenario;
  const {baseline, optimized} = comparison;
  const elapsed = run.businessFlow!.seconds;
  const finished = run.status === 'completed';
  const blocked = run.status === 'blocked';
  const optimizedRun = run.variant === 'optimized';
  const task = focus.move;
  const done = run.tasks.filter(t => t.status === 'completed').length;
  const title = finished ? 'All tasks complete' : blocked ? 'Forklift stopped' : taskLabels[focus.status];
  const seek = (n:number) => {demo.seek(n); demo.setFollow(true);};
  const chapter = elapsed < stopSeconds ? 0 : elapsed < resumeSeconds ? 1 : finished ? 3 : 2;
  const duration = resumeSeconds - stopSeconds;
  return <div className="demo-player" data-phase={run.status}>
    <aside className={'demo-card demo-live'+ (blocked ? ' is-blocked' : '') + (finished ? ' is-finished' : '')} aria-label="Demo progress">
      <div className="demo-kicker">{finished ? <CircleCheck size={17}/> : blocked ? <TriangleAlert size={17}/> : <Forklift size={18}/>}
        {optimizedRun ? 'Optimized' : 'Baseline'} <span>{done} / {run.tasks.length} complete</span>
      </div>
      <h1 aria-live="polite">{title}</h1>
      {finished ? <>
        <p className="demo-sub">{clock(elapsed)} simulated · Includes a {duration}s stop</p>
        <div className="demo-summary"><strong>{(baseline.emptyMetres-optimized.emptyMetres).toFixed(1)} m less empty travel</strong>
          <p>The optimized route saves {Math.round(baseline.seconds-optimized.seconds)} seconds with the same inventory and downtime.</p>
        </div>
        <Comparison scenario={scenario} timing />
        <button type="button" className="demo-primary" onClick={() => demo.start(optimizedRun ? 'baseline' : 'optimized')}>
          <Play size={15} fill="currentColor" />{optimizedRun ? 'Play baseline' : 'Play optimized plan'}</button>
        <button type="button" className="demo-export" onClick={() => exportJson('evolution-'+run.variant+'.json', executionFile(run))}>
          <Download size={15}/>Export run</button>
      </> : <>
        <p className="demo-sub">{task.direction === 'putaway' ? 'Inbound' : 'Outbound'} · {task.handlingUnitId}</p>
        <RouteMap plan={run.plan} current={task.requestId} />
        <div className="demo-route"><div>{shortLocation(task.fromId)}</div><div>{shortLocation(task.toId)}</div></div>
        <div className="demo-note" aria-live="polite">{blocked
          ? <>{run.inventory.handlingUnits.some(u => u.transit?.taskId === task.requestId) ? "Pallet held on forks." : "Task on hold."} Locations stay reserved. <strong>Restart in {Math.ceil(resumeSeconds-elapsed)}s</strong></>
          : done === 0 && elapsed >= resumeSeconds && elapsed < resumeSeconds + 40
            ? 'The forklift is back in service and continues the same task.'
            : <>Estimated empty travel for this run is <strong>{run.plan.emptyMetres.toFixed(1)} m</strong>.</>}
        </div>
      </>}
    </aside>
    <div className="demo-console" role="region" aria-label="Demo controls">
      <div className="demo-chapters">
        {['Dispatch','Stop','Restart','Results'].map((name,index) =>
          <button type="button" key={name} aria-current={chapter === index ? 'step' : undefined}
            className={chapter > index ? 'passed' : ''} onClick={() => seek([0,stopSeconds,resumeSeconds,total][index])}>
            <span>{index < chapter ? <Check size={12}/> : '0'+(index+1)}</span>{name}
          </button>)}
      </div>
      <div className="demo-controls">
        <button type="button" className="demo-toggle" aria-label={finished ? 'Replay demo' : playing ? 'Pause demo' : 'Resume demo'} onClick={demo.toggle}>
          {finished ? <RotateCcw size={17}/> : playing ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>}
        </button>
        <output>{clock(elapsed)} <span>/ {clock(total)}</span></output>
        <input aria-label="Demo timeline" type="range" min="0" step="any" max={total} value={elapsed}
          style={{background: 'linear-gradient(to right,#125bdf '+elapsed/total*100+'%,#d9e2ee 0)'}}
          onChange={e=>seek(e.target.valueAsNumber)} />
        <select aria-label="Demo speed" value={speed} onChange={e => demo.setSpeed(Number(e.target.value))}>
          {[1,4,8,12,24,48].map(n => <option key={n} value={n}>{n}×</option>)}
        </select>
        <button type="button" className="demo-follow" aria-label="Follow forklift" aria-pressed={follow} onClick={()=>demo.setFollow(!follow)}>
          <Focus size={16}/><span>{follow ? 'Following' : 'Follow forklift'}</span>
        </button>
      </div>
    </div>
  </div>;
}
