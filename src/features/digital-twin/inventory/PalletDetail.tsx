import { useState } from 'react';
import { english } from '../ui/english';
import { Boxes, MoveRight } from 'lucide-react';
import type { InventoryData, Stock } from '../../../../shared/twin/inventory';
import { adjustQuantity, moveHandlingUnit } from '../../../../shared/twin/inventory';
import { LOCATIONS, locationAreaId } from '../../../logistics-model/location-layout';
import { useInventorySelection } from './useInventorySelection';
import type { InventoryViewProps } from './useInventorySelection';
import { Button, EmptyState, ErrorState, Field, Input, Section, StatusBadge } from '../ui/controls';

const time = (value: string) => new Date(value).toLocaleString('en-GB', { hour12: false });

function QuantityEditor({ stock, onSave, canEdit }: { stock: Stock; onSave: (quantity: number) => void; canEdit: boolean }) {
  const [value, setValue] = useState(String(stock.quantity));
  const dirty = value !== String(stock.quantity);
  return <form className="quantity-editor" onSubmit={event => { event.preventDefault(); onSave(value.trim() ? Number(value) : NaN); }}>
    <label className="quantity-field">
      <span className="ui-field-label">Quantity</span>
      <div className="quantity-input">
        <Input aria-label={`Quantity ${stock.id}`} type="number" min="0" step="any" required disabled={!canEdit}
          value={value} onChange={event => setValue(event.target.value)} />
        <span className="quantity-unit">{english(stock.unit)}</span>
      </div>
    </label>
    <Button type="submit" variant="primary" size="sm" disabled={!canEdit || !dirty}>Save quantity</Button>
  </form>;
}

export interface EditableInventoryProps extends InventoryViewProps {
  canEdit: boolean;
  onChange: (next: InventoryData, message: string) => void;
}

/**
 * 托盘 / 容器明细：库存记录就地编辑数量，移位使用独立表单。
 * 业务校验错误留在表单原位（role=alert），不改为全局提示。
 */
export function PalletDetail({ data, selection, canEdit, onChange }: EditableInventoryProps) {
  const { unit, rows, areaId, warehouseLocations, unitsByLocation } = useInventorySelection(data, selection);
  const [destination, setDestination] = useState('');
  const [error, setError] = useState<{ field: 'quantity' | 'move'; message: string } | null>(null);
  const run = (field: 'quantity' | 'move', action: () => void) => {
    try { action(); setError(null); } catch (caught) { setError({ field, message: caught instanceof Error ? english(caught.message) : 'Check the input and try again.' }); }
  };
  if (!unit) return null;
  return <>
    <Section title="Stock details" aside={rows.length ? `${rows.length} ${rows.length === 1 ? 'record' : 'records'}` : 'Empty'}>
      {rows.length ? rows.map(stock => {
        const product = data.products.find(item => item.id === stock.productId);
        return <article className="stock-card" key={stock.id}>
          <div className="stock-card-head">
            <div>
              <strong>{english(product?.name ?? stock.productId)}</strong>
              <p className="ui-caption">{stock.productId} · Lot {stock.lot} · {english(stock.owner)}</p>
            </div>
            <StatusBadge tone={stock.status === 'quarantine' ? 'warning' : 'success'}>
              {stock.status === 'quarantine' ? 'On hold' : 'Available'}
            </StatusBadge>
          </div>
          <p className="ui-caption">1 case = {product?.unitsPerCase ?? 1} {english(stock.unit)} · {stock.id} · Updated {time(stock.updatedAt)}</p>
          <QuantityEditor key={`${stock.id}-${stock.updatedAt}-${stock.quantity}`} stock={stock} canEdit={canEdit}
            onSave={quantity => run('quantity', () => onChange(adjustQuantity(data, stock.id, quantity, LOCATIONS), `Updated ${stock.id} to ${quantity} ${english(stock.unit)}`))} />
          {error?.field === 'quantity' ? <ErrorState>{error.message}</ErrorState> : null}
        </article>;
      }) : <EmptyState>No stock assigned to this unit.</EmptyState>}
    </Section>

    <Section className="inventory-move" title="Relocation" aside={unit.transit ? 'In transit' : undefined}>
      {unit.transit
        ? <p className="ui-caption">Task {unit.transit.taskId} is carrying this unit. Its location will update automatically after delivery.</p>
        : <form onSubmit={event => {
          event.preventDefault();
          run('move', () => {
            const target = LOCATIONS.find(item => item.id === destination.trim() || item.code === destination.trim());
            if (!target) throw new Error('Enter or select a valid location code.');
            onChange(moveHandlingUnit(data, unit.id, target.id, LOCATIONS), `Moved ${unit.id} to ${target.code}. The original location is free.`);
            setDestination('');
          });
        }}>
          <fieldset disabled={!canEdit}>
            <Field label="Destination location" hint="Enter a location code or choose an empty slot. The system checks space and dimensions before saving.">
              <Input aria-label="Destination location" required list="inventory-destinations" placeholder="e.g. 02-04B-F08-L5-P2"
                value={destination} onChange={event => setDestination(event.target.value)} />
            </Field>
            <datalist id="inventory-destinations">
              {warehouseLocations.filter(item => (locationAreaId(item) === areaId || item.kind === 'staging') && !unitsByLocation.has(item.id))
                .map(item => <option key={item.id} value={item.code} />)}
            </datalist>
            <Button type="submit" variant="primary" block disabled={!canEdit}>
              <MoveRight size={15} strokeWidth={1.8} aria-hidden="true" />Move unit
            </Button>
          </fieldset>
          {error?.field === 'move' ? <ErrorState>{error.message}</ErrorState> : null}
        </form>}
      <p className="ui-caption"><Boxes size={14} strokeWidth={1.8} aria-hidden="true" /> Edits replace the snapshot and clear the last run. Export it first to keep a copy.</p>
    </Section>
  </>;
}
