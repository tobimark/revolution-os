import { Boxes, MapPin, Package } from 'lucide-react';
import { LOCATIONS } from '../../../logistics-model/location-layout';
import { PalletDetail } from './PalletDetail';
import type { EditableInventoryProps } from './PalletDetail';
import { english } from '../ui/english';
import { useInventorySelection } from './useInventorySelection';
import { entityName } from '../scene/sceneAdapter';
import { EmptyState, Section, StatusBadge } from '../ui/controls';
import type { ExecutionRun } from '../../../../shared/twin/execution';

/**
 * 选中对象详情：托盘 / 容器 / 货位 / 货架区域共用同一块业务身份区域。
 * 对象身份放在 section[aria-label="Item details"] 上，主面板与三维拾取共用同一选择。
 */
export function LocationDrawer(props: EditableInventoryProps & { reservations?: ExecutionRun['reservations'] }) {
  const { data, selection } = props;
  const { location, blockers, areaId, areaSelected, unit, atLocation, rackLocations, rackUnits, rackFrozen } = useInventorySelection(data, selection);
  const reservations = (props.reservations ?? []).filter(item => (areaSelected ? rackLocations.some(entry => entry.id === item.locationId) : item.locationId === location.id));
  const kindLabel = selection.kind === 'handlingUnit' ? (unit?.kind === 'container' ? 'Container' : 'Pallet')
    : selection.kind === 'rack' ? 'Rack' : selection.kind === 'stagingArea' ? 'Staging area' : 'Location';
  const stateLabel = areaSelected ? 'Overview' : unit?.transit ? 'In transit' : atLocation ? 'Occupied' : 'Empty';
  const stateTone = areaSelected ? 'neutral' : unit?.transit ? 'warning' : atLocation ? 'accent' : 'neutral';
  const frozen = unit ? (data.stock.filter(row => row.handlingUnitId === unit.id && row.status === 'quarantine' && row.quantity > 0).length > 0) : false;
  const supportHeight = (location.position.y - LOCATIONS[0].position.y).toFixed(2);

  return <section className="object-detail" aria-label="Item details" data-kind={selection.kind} data-entity-id={selection.id}>
    <div className="object-head">
      <div className="object-heading">
        <span className="object-kind"><Boxes size={14} strokeWidth={1.8} aria-hidden="true" />{kindLabel}</span>
        <strong>{entityName(data, selection)}</strong>
      </div>
      <div className="object-badges">
        {frozen ? <StatusBadge tone="warning">On hold</StatusBadge> : null}
        <StatusBadge tone={stateTone}>{stateLabel}</StatusBadge>
      </div>
    </div>

    {areaSelected ? <Section title={location.kind === 'rack' ? 'Rack capacity' : 'Staging capacity'} aside={areaId}>
      <dl className="ui-dl">
        <dt>Locations</dt><dd>{rackLocations.length}</dd>
        <dt>Occupied</dt><dd>{rackUnits} · {rackLocations.length - rackUnits} free</dd>
        <dt>On hold</dt><dd>{rackFrozen}</dd>
        <dt>Layout</dt><dd>{location.kind === 'rack' ? `5 levels · 2 slots per bay · ${location.block ? 8 : 10} bays` : `${location.doorId} · 3 lanes × 4 deep · Floor level`}</dd>
        <dt>Source</dt><dd>{english(location.source)}</dd>
      </dl>
      {reservations.length ? <p className="ui-caption">Reserved · {reservations.map(item => `${item.kind === 'source' ? 'Source' : 'Destination'} · ${item.taskId}`).join(', ')}</p> : null}
      <p className="ui-caption">Select a location on the map to inspect its pallet and stock.</p>
    </Section> : <Section title="Location details" aside={location.code}>
      <dl className="ui-dl">
        <dt>{unit?.transit ? 'Transit task' : 'Location'}</dt>
        <dd>{unit?.transit ? `${unit.transit.taskId} · ${unit.transit.resourceId}` : location.code}</dd>
        <dt>Area</dt><dd>{areaId}</dd>
        <dt>Status</dt>
        <dd>{unit?.transit ? 'In transit · Source released, destination pending' : atLocation ? `Occupied · ${atLocation.id}` : 'Empty · One unit available'}</dd>
        <dt>Slot height</dt><dd>{supportHeight} m</dd>
        <dt>Dimensions</dt><dd>{location.size.width.toFixed(2)} × {location.size.depth.toFixed(2)} × {location.size.height.toFixed(2)} m</dd>
        {unit ? <><dt>Unit type</dt><dd>{unit.kind === 'container' ? 'Tote' : 'Standard pallet'} · Load height {unit.loadHeight.toFixed(2)} m</dd></> : null}
      </dl>
      {reservations.length ? <p className="ui-caption">Reserved · {reservations.map(item => `${item.kind === 'source' ? 'Source' : 'Destination'} · ${item.taskId}`).join(', ')}</p> : null}
      {location.kind === 'staging' ? <p className="ui-caption">
        {blockers.length ? `Clear the outer slots first · ${blockers.map(id => id.slice(4)).join(', ')}` : 'Accessible from the aisle. Store the deepest pallet first and retrieve the outermost first.'}
      </p> : null}
    </Section>}

    {unit ? <PalletDetail key={unit.id} {...props} /> : areaSelected ? null : atLocation
      ? <EmptyState>Pallet {atLocation.id} occupies {location.code}. Use the button below to inspect it.</EmptyState>
      : <EmptyState><Package size={16} strokeWidth={1.8} aria-hidden="true" /> This location is empty.</EmptyState>}

    <div className="object-provenance">
      <MapPin size={14} strokeWidth={1.8} aria-hidden="true" />
      <span>{english(data.source.name)} · {english(location.source)}</span>
    </div>
  </section>;
}
