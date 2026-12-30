import { Sparkles } from 'lucide-react';
import { english } from '../ui/english';
import { distributionLabel } from './distributionLabels';
import { useGeneratorState } from '../state/featureDrafts';
import type { EntitySelection, GenerationRecipe, InventoryData } from '../../../../shared/twin/inventory';
import { generateInventory } from '../../../../shared/twin/generator';
import { LAYOUT_ID, LOCATIONS } from '../../../logistics-model/location-layout';
import { STAGING } from '../../../logistics-model/staging-layout';
import { Button, ErrorState, Field, InlineNote, Input, Section, Select } from '../ui/controls';

const message = (error: unknown) => (error instanceof Error ? english(error.message) : 'Check the inventory settings and try again.');
/** 清空数字输入时 valueAsNumber 为 NaN，回落为空串避免受控输入告警。 */
const numberValue = (value: number) => (Number.isNaN(value) ? '' : value);

/**
 * 库存生成设置：沿用 featureDrafts 的配方草稿（关闭面板后保留），
 * 应用后整份替换当前快照；只改 UI，生成逻辑仍调用原 generateInventory。
 */
export function ScenarioGenerator({ data, warehouseId, onChange, onSelect, canEdit }: {
  data: InventoryData; warehouseId: string; canEdit: boolean;
  onChange: (data: InventoryData, notice: string) => void; onSelect: (selection: EntitySelection) => void;
}) {
  const {
    seed, setSeed, all, setAll, occupancy, setOccupancy, staging, setStaging,
    skuCount, setSkuCount, quarantine, setQuarantine, distribution, setDistribution, error, setError,
  } = useGeneratorState();

  return <div className="generator-panel">
    <Section title="Settings" aside="Draft retained on close">
      <Field label="Inventory seed" hint="Reuse this seed and the same settings to repeat the scenario.">
        <Input aria-label="Inventory seed" value={seed} required maxLength={100} onChange={event => setSeed(event.target.value)} />
      </Field>
      <div className="ui-grid-2">
        <Field label="Generation scope">
          <Select aria-label="Generation scope" value={all ? 'all' : 'current'} onChange={event => setAll(event.target.value === 'all')}>
            <option value="current">Warehouse {warehouseId}</option>
            <option value="all">All 3 warehouses</option>
          </Select>
        </Field>
        <Field label="Distribution">
          <Select aria-label="Distribution" value={distribution}
            onChange={event => setDistribution(event.target.value as GenerationRecipe['distribution'])}>
            <option value="uniform">{distributionLabel.uniform}</option>
            <option value="near-doors">{distributionLabel['near-doors']}</option>
            <option value="rear-heavy">{distributionLabel['rear-heavy']}</option>
          </Select>
        </Field>
      </div>
    </Section>

    <Section title="Inventory mix" aside="0–100%">
      <div className="ui-grid-2">
        <Field label="Rack occupancy" hint="% of rack locations in use">
          <Input aria-label="Rack occupancy" type="number" min="0" max="100" required
            value={numberValue(occupancy)} onChange={event => setOccupancy(event.target.valueAsNumber)} />
        </Field>
        <Field label="Staging occupancy" hint="% of staging locations in use">
          <Input aria-label="Staging occupancy" type="number" min="0" max="100" required
            value={numberValue(staging)} onChange={event => setStaging(event.target.valueAsNumber)} />
        </Field>
        <Field label="SKU count" hint="1–100 distinct products">
          <Input aria-label="SKU count" type="number" min="1" max="100" required
            value={numberValue(skuCount)} onChange={event => setSkuCount(event.target.valueAsNumber)} />
        </Field>
        <Field label="Quality hold rate" hint="% chance of a quality hold">
          <Input aria-label="Quality hold rate" type="number" min="0" max="100" required
            value={numberValue(quarantine)} onChange={event => setQuarantine(event.target.valueAsNumber)} />
        </Field>
      </div>
      <p className="ui-caption">
        Per warehouse · {Number.isFinite(occupancy) ? Math.round(2880 * occupancy / 100).toLocaleString('en-US') : '—'} racked pallets and {Number.isFinite(staging) ? Math.round(9 * STAGING.slots * staging / 100) : '—'} staged pallets. Uses the snapshot timestamp.
      </p>
    </Section>

    <form className="generator-form" onSubmit={event => {
      event.preventDefault();
      try {
        const recipe: GenerationRecipe = {
          version: 1, seed, warehouseIds: all ? ['01', '02', '03'] : [warehouseId],
          asOf: data.generation?.asOf ?? data.source.updatedAt,
          occupancyPercent: occupancy, stagingPercent: staging, skuCount, distribution, quarantinePercent: quarantine,
        };
        const next = generateInventory(recipe, LOCATIONS, LAYOUT_ID);
        onChange(next, `Generated ${next.handlingUnits.length} pallets with seed ${seed}. You can undo this change.`);
        onSelect(next.handlingUnits[0]
          ? { kind: 'handlingUnit', id: next.handlingUnits[0].id }
          : { kind: 'location', id: LOCATIONS.find(item => item.warehouseId === warehouseId)!.id });
        setError('');
      } catch (caught) { setError(message(caught)); }
    }}>
      <fieldset disabled={!canEdit}>
        <Button type="submit" variant="primary" block>
          <Sparkles size={15} strokeWidth={1.8} aria-hidden="true" />Generate and apply
        </Button>
      </fieldset>
      {!canEdit ? <p className="ui-caption">Finish the active run before generating inventory.</p> : null}
    </form>

    {data.generation ? <InlineNote>
      Current snapshot · {data.generation.seed} · {distributionLabel[data.generation.distribution]} · Warehouses {data.generation.warehouseIds.join(' / ')}. Inventory exports include these settings.
    </InlineNote> : null}
    {error ? <ErrorState>{error}</ErrorState> : null}
  </div>;
}
