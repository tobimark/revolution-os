import { memo } from 'react';
import type { CandidatePlan, Point2 } from '../../../../shared/twin/optimization';
import { BAY_PITCH, PAIR_FRAME_DEPTH, RACK_BLOCKS, ROW_CENTERS } from '../../../logistics-model/rack-layout';
import { STAGING_AREAS } from '../../../logistics-model/staging-layout';
import { LOCATION_BY_ID } from '../../../logistics-model/location-layout';

// A floor-plan overlay uses the same metre coordinates and paths as the execution model.
const x = (z: number) => 128 + z * 3.22;
const y = (axis: number) => 68 - axis * 2.45;
const points = (path: Point2[]) => path.map(([a, b]) => x(b) + ',' + y(a)).join(' ');
function slot(id: string) {
  const point = LOCATION_BY_ID.get(id)!.position;
  return {cx: x(point.z), cy: y(point.x)};
}

export const RouteMap = memo(function RouteMap({plan, current}: {plan: CandidatePlan; current?: string}) {
  return <svg className="route-map" viewBox="0 0 256 136" role="img" aria-label="Route plan for Warehouse 02">
    <rect x="6" y="4" width="244" height="128" fill="none" stroke="#9db6d2" strokeDasharray="3 3" />
    {ROW_CENTERS.map(center => RACK_BLOCKS.map(block => <g key={center+'-'+block.start}>
      {Array.from({length:block.bays}, (_, i) => <rect key={i}
        x={x(block.start + i * BAY_PITCH)} y={y(center + PAIR_FRAME_DEPTH / 2)}
        width={BAY_PITCH * 3.22 - 1.1} height={PAIR_FRAME_DEPTH * 2.45} fill="#c5d6ea" />)}
    </g>))}
    {STAGING_AREAS.filter(a => a.warehouseId === '02').map(a => <rect key={a.id}
      x={x(a.position.z) - 7} y={y(a.position.x) - 4} width="14" height="8" fill="#a5bede" />)}
    {plan.moves.map(move => <g key={move.requestId} opacity={!current || move.requestId === current ? 1 : .19}>
      <polyline points={points(move.emptyRoute.points)} fill="none" stroke="#7188ab" strokeWidth="1.3" strokeDasharray="3 2" />
      <polyline points={points(move.loadedRoute.points)} fill="none" stroke="#195dea" strokeWidth="2" strokeLinejoin="round" />
      {[move.fromId,move.toId].map((id,i) => <g key={id}>
        <circle {...slot(id)} r="6" fill={i ? '#009877' : '#1960ed'} opacity=".22" />
        <circle {...slot(id)} r="3.2" fill={i ? '#009275' : '#1355d0'} stroke="#fff" strokeWidth="1" />
      </g>)}
    </g>)}
  </svg>;
});
