import { useRef, useState } from 'react';
import { english } from '../ui/english';
import { distributionLabel } from './distributionLabels';
import { Download, History, RotateCcw, Sparkles, Undo2, Upload } from 'lucide-react';
import type { EntitySelection, InventoryData } from '../../../../shared/twin/inventory';
import { LAYOUT_ID, LOCATIONS } from '../../../logistics-model/location-layout';
import { STAGING_AREAS } from '../../../logistics-model/staging-layout';
import { parseInventory, exportJson, executionFile as createExecutionFile } from '../../../logistics-model/inventory-data';
import type { ExecutionRun } from '../../../../shared/twin/execution';
import { Button, ErrorState, InlineNote, Section, Stat, StatusBadge } from '../ui/controls';

const time = (value: string) => new Date(value).toLocaleString('en-GB', { hour12: false });
const kindLabel = { sample: 'Sample', unverified: 'Unverified', generated: 'Generated' } as const;
const kindTone = { sample: 'neutral', unverified: 'warning', generated: 'accent' } as const;
const actionText = { move: 'Location change', quantity: 'Quantity change' } as const;

export interface DataManagementProps {
  execution: ExecutionRun | null;
  data: InventoryData; canEdit: boolean; canRestore: boolean; canUndo: boolean;
  onSelect: (selection: EntitySelection) => void; onChange: (next: InventoryData, message: string) => void;
  onRestore: () => void; onUndo: () => void; onExecutionImport: (input: unknown) => void; onGenerator: () => void;
}

/** 数据管理：本地快照、文件导入导出、检查点恢复与生成入口。所有错误留在对话框内。 */
export function DataManagement({ execution, data, canEdit, canRestore, canUndo, onSelect, onChange, onRestore, onUndo, onExecutionImport, onGenerator }: DataManagementProps) {
  const transit = execution && data.handlingUnits.some(unit => unit.transit);
  const file = useRef<HTMLInputElement>(null), executionFile = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const run = (action: () => void) => { try { action(); setError(''); } catch (caught) { setError(caught instanceof Error ? english(caught.message) : 'Try again.'); } };
  const importFile = async (input: File | undefined) => {
    if (!input) return;
    try {
      if (input.size > 20 * 1024 * 1024) throw new Error('Choose a file smaller than 20 MB.');
      const candidate = parseInventory(JSON.parse(await input.text()));
      onChange(candidate, `Imported ${candidate.handlingUnits.length} handling units and ${candidate.stock.length} stock records.`);
      onSelect(candidate.handlingUnits[0] ? { kind: 'handlingUnit', id: candidate.handlingUnits[0].id } : { kind: 'location', id: LOCATIONS[0].id });
    } catch (caught) { setError(`Import failed. ${caught instanceof Error ? english(caught.message) : 'Invalid file format.'}`); }
    finally { if (file.current) file.current.value = ''; }
  };

  return <div className="data-management">
    <Section title="Current snapshot" aside={`JSON / v${data.schemaVersion}`}>
      <div className="data-source-row">
        <div>
          <strong>{english(data.source.name)}</strong>
          <p className="ui-caption">Updated {time(data.source.updatedAt)} · Layout {LAYOUT_ID}</p>
        </div>
        <StatusBadge tone={kindTone[data.source.kind]}>{kindLabel[data.source.kind]}</StatusBadge>
      </div>
      <div className="ui-grid-3">
        <Stat label="Units" value={data.handlingUnits.length.toLocaleString('en-US')} />
        <Stat label="Stock records" value={data.stock.length.toLocaleString('en-US')} />
        <Stat label="Changes" value={data.changes.length.toLocaleString('en-US')} />
      </div>
      {data.generation ? <p className="ui-caption">
        Seed {data.generation.seed} · {distributionLabel[data.generation.distribution]} · Warehouses {data.generation.warehouseIds.join(' / ')} · {data.generation.quarantinePercent}% on hold
      </p> : null}
      {!canEdit ? <InlineNote>Inventory is read-only during a run or active scenario. You can still export a backup.</InlineNote> : null}
    </Section>

    <Section title="Files" aside="JSON">
      <div className="data-actions">
        <div className="data-action">
          <Button aria-label="Import inventory" disabled={!canEdit} onClick={() => file.current?.click()}>
            <Upload size={15} strokeWidth={1.8} aria-hidden="true" />Import inventory
          </Button>
          <p className="ui-caption">Files replace the current snapshot only after layout and capacity checks pass.</p>
        </div>
        <div className="data-action">
          {transit ? <>
            <Button variant="primary" onClick={() => exportJson('warehouse-execution.json', createExecutionFile(execution))}>
              <Download size={15} aria-hidden="true" />Export full run
            </Button>
            <p className="ui-caption">A pallet is in transit. Use Restore run to reopen this inventory and its progress together.</p>
          </> : <><Button aria-label="Export inventory" onClick={() => exportJson('warehouse-inventory.json', data)}>
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />Export inventory
          </Button>
          <p className="ui-caption">Download inventory, changes and generator settings. To save progress, export the run from Run history.</p></>}
        </div>
        <div className="data-action">
          <Button aria-label="Export locations" onClick={() => exportJson('warehouse-locations.json', { layoutId: LAYOUT_ID, stagingAreas: STAGING_AREAS, locations: LOCATIONS })}>
            <Download size={15} strokeWidth={1.8} aria-hidden="true" />Export locations
          </Button>
          <p className="ui-caption">Download rack and staging locations for this layout.</p>
        </div>
      </div>
      <input ref={file} type="file" aria-label="Import inventory JSON file" accept=".json,application/json" hidden
        onChange={event => void importFile(event.target.files?.[0])} />
      <input ref={executionFile} type="file" aria-label="Import run file" accept=".json,application/json" hidden
        onChange={async event => {
          const input = event.target.files?.[0];
          if (!input) return;
          try {
            if (input.size > 20 * 1024 * 1024) throw new Error('File exceeds 20 MB.');
            onExecutionImport(JSON.parse(await input.text()));
            setError('');
          } catch (caught) { setError(`Restore failed. ${caught instanceof Error ? english(caught.message) : 'Invalid file format.'}`); }
          finally { if (executionFile.current) executionFile.current.value = ''; }
        }} />
    </Section>

    <Section title="Recovery">
      <div className="data-actions">
        <div className="data-action">
          <Button aria-label="Undo last change" disabled={!canEdit || !canUndo} onClick={onUndo}>
            <Undo2 size={15} strokeWidth={1.8} aria-hidden="true" />Undo last change
          </Button>
          <p className="ui-caption">Return to the previous inventory snapshot.</p>
        </div>
        <div className="data-action">
          <Button aria-label="Restore run" disabled={!canRestore} onClick={() => executionFile.current?.click()}>
            <History size={15} strokeWidth={1.8} aria-hidden="true" />Restore run
          </Button>
          <p className="ui-caption">Load a validated checkpoint. Unfinished tasks stay paused.</p>
        </div>
        <div className="data-action">
          <Button aria-label="Reset sample inventory" variant="outline" disabled={!canEdit} onClick={() => run(onRestore)}>
            <RotateCcw size={15} strokeWidth={1.8} aria-hidden="true" />Reset sample inventory
          </Button>
          <p className="ui-caption">Restore the original sample after confirmation.</p>
        </div>
      </div>
    </Section>

    <Section title="Sample data">
      <div className="data-action">
        <Button aria-label="Generate inventory" variant="primary" disabled={!canEdit} onClick={onGenerator}>
          <Sparkles size={15} strokeWidth={1.8} aria-hidden="true" />Generate inventory
        </Button>
        <p className="ui-caption">Create repeatable inventory for one warehouse or the whole site.</p>
      </div>
    </Section>

    {data.changes.length > 0 ? <details className="data-history">
      <summary>Recent changes ({data.changes.length})</summary>
      <ul className="ui-list">
        {data.changes.slice(-10).reverse().map((change, index) => <li key={`${change.at}-${index}`}>
          <div className="ui-row-between">
            <strong>{change.entityId} · {actionText[change.action]}</strong>
            <span className="ui-caption">{time(change.at)}</span>
          </div>
          <span className="ui-caption">{change.before} → {change.after}</span>
        </li>)}
      </ul>
    </details> : null}

    {error ? <ErrorState>{error}</ErrorState> : null}
    <p className="ui-caption">Changes are saved in this browser. Check item details for exact quantities. Site dimensions and load limits are estimates.</p>
  </div>;
}
