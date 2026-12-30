import { useMemo, useState } from 'react';
import { ChevronRight, Search, X } from 'lucide-react';
import { LOCATIONS, LOCATION_BY_ID, locationAreaId, rackId } from '../../../logistics-model/location-layout';
import { STAGING, STAGING_AREAS } from '../../../logistics-model/staging-layout';
import { stagingBlockers } from '../../../../shared/twin/staging-access';
import type { EntitySelection } from '../../../../shared/twin/inventory';
import { EmptyState, Field, IconButton, Input, Section, Select, Stat, StatusBadge } from '../ui/controls';
import { english } from '../ui/english';
import { locationState, useInventorySelection } from './useInventorySelection';
import type { InventoryViewProps } from './useInventorySelection';

const RESULT_LIMIT = 12;
interface SearchResult {
  entity: EntitySelection;
  title: string;
  detail: string;
  inTransit?: boolean;
}

/**
 * 库存查询：库存摘要 → 库区 / 货架筛选 → 货位查询。
 * 摘要、筛选与搜索共用一套控件；货位详情不在此堆叠，点击货位进入「选中对象」面板。
 */
export function InventorySearch({ data, selection, onSelect: select, onInspect }: InventoryViewProps & { onInspect: InventoryViewProps['onSelect'] }) {
  const [query, setQuery] = useState('');
  const { location, areaId, areaSelection, areaSelected, unitsByLocation, stockByUnit, productNames, occupied, rackLocations, rackUnits, rackFrozen, summary } =
    useInventorySelection(data, selection);
  const search = query.trim().toLowerCase();
  const { results, total } = useMemo(() => {
    const results: SearchResult[] = [];
    let total = 0;
    if (!search) return { results, total };
    const matchesUnit = (id: string) => id.toLowerCase().includes(search) || stockByUnit.get(id)?.some(row =>
      `${row.productId} ${productNames.get(row.productId) ?? ''}`.toLowerCase().includes(search));
    // A moving unit has already released its source and occupies no slot.
    for (const unit of data.handlingUnits) {
      const transit = unit.transit;
      if (!transit || (!matchesUnit(unit.id) && !`in transit ${transit.taskId} ${transit.resourceId}`.toLowerCase().includes(search))) continue;
      if (++total <= RESULT_LIMIT) results.push({
        entity: { kind: 'handlingUnit', id: unit.id },
        title: unit.id,
        detail: `${LOCATION_BY_ID.get(transit.fromId)?.code} → ${LOCATION_BY_ID.get(transit.toId)?.code}`,
        inTransit: true,
      });
    }
    for (const item of LOCATIONS) {
      const holder = unitsByLocation.get(item.id);
      if (!`${item.id} ${locationAreaId(item)}`.toLowerCase().includes(search) && !(holder && matchesUnit(holder.id))) continue;
      if (++total <= RESULT_LIMIT) results.push({
        entity: holder ? { kind: 'handlingUnit', id: holder.id } : { kind: 'location', id: item.id },
        title: item.code,
        detail: holder?.id ?? 'Empty',
      });
    }
    return { results, total };
  }, [search, data.handlingUnits, unitsByLocation, stockByUnit, productNames]);
  const staging = location.kind === 'staging';
  const occupancyRatio = summary.capacity ? (summary.stored / summary.capacity) * 100 : 0;
  const meterWidth = occupancyRatio === 0 ? 0 : Math.max(occupancyRatio, 2);
  const areaName = staging
    ? `Door ${location.doorId.slice(-2)} staging`
    : `Rack ${String(location.row + 1).padStart(2, '0')}${location.face ? 'B' : 'A'} · ${location.block ? 'Front' : 'Rear'}`;

  return <div className="inventory-view">
    <Section title="Stock summary" aside={english(data.source.name)}>
      <div className="inventory-summary">
        <Stat label="Pallets" value={summary.pending.toLocaleString('en-US')} />
        <Stat label="Occupied" value={summary.stored.toLocaleString('en-US')} unit={`/ ${summary.capacity.toLocaleString('en-US')}`} />
        <Stat label="In transit" value={summary.inTransit.toLocaleString('en-US')} />
      </div>
      <div className="inventory-meter" role="progressbar" aria-label="Warehouse occupancy" aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Number(occupancyRatio.toFixed(1))} aria-valuetext={`${summary.stored} of ${summary.capacity} locations occupied`}>
        <i style={{ width: `${meterWidth}%` }} />
      </div>
      <p className="ui-caption">
        Racks {summary.rackOccupied.toLocaleString('en-US')} / {summary.rackCapacity.toLocaleString('en-US')} · Staging {summary.stagingOccupied} / {summary.stagingCapacity}
        {summary.frozenRecords > 0 ? ` · ${summary.frozenRecords} on quality hold` : ''}
      </p>
    </Section>

    <Section title="Find inventory">
      <div className="inventory-filters">
        <Field label="Warehouse">
          <Select aria-label="Inventory warehouse" value={location.warehouseId}
            onChange={event => select({ kind: 'rack', id: rackId(event.target.value, location.kind === 'rack' ? location.row : 3, location.kind === 'rack' ? location.face : 1, location.kind === 'rack' ? location.block : 1) })}>
            {['01', '02', '03'].map(id => <option key={id} value={id}>Warehouse {id}</option>)}
          </Select>
        </Field>
        <Field label="Storage">
          <Select aria-label="Storage type" value={location.kind}
            onChange={event => select(event.target.value === 'rack'
              ? { kind: 'rack', id: rackId(location.warehouseId, 3, 1, 1) }
              : { kind: 'stagingArea', id: STAGING_AREAS.find(area => area.warehouseId === location.warehouseId)!.id })}>
            <option value="rack">Rack slots</option>
            <option value="staging">Staging</option>
          </Select>
        </Field>
        <Field label={staging ? 'Staging area' : 'Rack'} className="inventory-field-wide">
          {staging
            ? <Select aria-label="Staging area" value={areaId} onChange={event => select({ kind: 'stagingArea', id: event.target.value })}>
              {STAGING_AREAS.filter(area => area.warehouseId === location.warehouseId)
                .map(area => <option key={area.id} value={area.id}>{english(area.name)}</option>)}
            </Select>
            : <Select aria-label="Inventory rack" value={areaId} onChange={event => select({ kind: 'rack', id: event.target.value })}>
              {Array.from({ length: 8 }, (_, row) => [0, 1].flatMap(face => [1, 0].map(block =>
                <option key={`${row}-${face}-${block}`} value={rackId(location.warehouseId, row, face, block)}>
                  {String(row + 1).padStart(2, '0')}{face ? 'B' : 'A'} · {block ? 'Front' : 'Rear'}
                </option>)))}
            </Select>}
        </Field>
      </div>

      <div className="inventory-search">
        <Search size={15} strokeWidth={1.8} aria-hidden="true" />
        <Input aria-label="Search by location, pallet or SKU" placeholder="Search by location, pallet or SKU" value={query}
          onChange={event => setQuery(event.target.value)} />
        {query ? <IconButton label="Clear search" size="sm" className="inventory-search-clear" onClick={() => setQuery('')}><X size={14} /></IconButton> : null}
      </div>

      {search ? (results.length ? <div className="inventory-results" aria-label="Search results">
        <p className="inventory-results-meta">
          {total} {total === 1 ? 'match' : 'matches'}{total > RESULT_LIMIT ? ` · Showing the first ${RESULT_LIMIT}` : ''}
        </p>
        <div className="inventory-results-list">
          {results.map(({ entity, title, detail, inTransit }) => <button key={`${entity.kind}-${entity.id}`} type="button" className="inventory-result"
            onClick={() => { onInspect(entity); setQuery(''); }}>
            <span className={`inventory-result-main${inTransit ? ' is-transit' : ''}`}>
              <span className="inventory-result-code">{title}</span>
              {inTransit && <StatusBadge tone="accent">In transit</StatusBadge>}
              <span className="inventory-result-hint">{detail}</span>
            </span>
            <ChevronRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>)}
        </div>
      </div> : <EmptyState>No locations, pallets or SKUs match “{query.trim()}”.</EmptyState>) : null}
    </Section>

    <Section title="Location map" aside={`${rackUnits} / ${rackLocations.length} occupied`}>
      <div className="ui-row-between inventory-area-bar">
        <div className="inventory-area-id">
          <strong>{areaName}</strong>
          <span className="ui-caption">{staging ? '3 lanes · 4 deep' : '5 levels · 2 slots per bay'}</span>
        </div>
        <div className="inventory-area-actions">
          <StatusBadge tone={rackFrozen ? 'warning' : rackUnits ? 'accent' : 'neutral'}>
            {rackFrozen ? `${rackFrozen} on hold` : rackUnits === rackLocations.length ? 'Full' : rackUnits ? 'In use' : 'Empty'}
          </StatusBadge>
          <button type="button" className="ui-link" onClick={() => onInspect(areaSelection)}>
            Area details<ChevronRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="inventory-grid-scroll">
        <div className="location-grid" role="group" aria-label="Location grid">
          {(location.kind === 'rack' ? [4, 3, 2, 1, 0] : [3, 2, 1, 0]).map(level => {
            const columns = staging ? STAGING.lanes : location.block ? 16 : 20;
            const cells = rackLocations.filter(item => (item.kind === 'staging' ? item.depthIndex === level : item.level === level));
            const cell = (item: (typeof cells)[number]) => {
              const holder = unitsByLocation.get(item.id);
              const state = locationState(holder, holder ? stockByUnit.get(holder.id) : undefined);
              const blocked = stagingBlockers(item, LOCATIONS, occupied).length > 0;
              return <button key={item.id} type="button"
                aria-label={`View location ${item.code}`}
                aria-pressed={!areaSelected && location.id === item.id}
                className={`location-cell is-${state}`}
                title={`${item.code} · ${holder ? holder.id : 'Empty'}${blocked ? ' · Blocked by an outer slot' : ''}`}
                onClick={() => onInspect({ kind: 'location', id: item.id })}>
                <span aria-hidden="true">{item.kind === 'staging' ? `C${item.lane + 1}` : item.slot + 1}</span>
              </button>;
            };
            const bays: typeof cells[] = [];
            for (let index = 0; index < cells.length; index += 2) bays.push(cells.slice(index, index + 2));
            return <div className="location-grid-row" key={level}
              style={{ gridTemplateColumns: staging ? `26px repeat(${STAGING.lanes}, minmax(0, 1fr))` : `26px repeat(${columns / 2}, minmax(0, 1fr))` }}>
              <span className="location-grid-level" aria-hidden="true">{staging ? `D${level + 1}` : `L${level + 1}`}</span>
              {staging
                ? cells.map(cell)
                : bays.map(bay => <div className="location-bay" key={bay[0].id}>{bay.map(cell)}</div>)}
            </div>;
          })}
        </div>
      </div>

      <div className="inventory-legend">
        <span><i className="is-empty" aria-hidden="true" />Empty</span>
        <span><i className="is-occupied" aria-hidden="true" />Occupied</span>
        <span><i className="is-quarantine" aria-hidden="true" />On hold</span>
        <span className="inventory-legend-selected"><i className="is-selected" aria-hidden="true" />Selected</span>
        <small>{staging ? 'Access from D1. Store deep slots first, retrieve outer slots first.' : 'Two slots per bay, numbered from rear to front.'}</small>
      </div>
    </Section>
  </div>;
}
