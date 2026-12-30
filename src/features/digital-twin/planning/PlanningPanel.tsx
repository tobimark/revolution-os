import { useLayoutEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, Play } from 'lucide-react';
import { WorkspacePanel } from '../shell/WorkspacePanel';
import { useWorkspaceUi } from '../state/workspaceUi';
import { usePlanningState } from '../state/featureDrafts';
import { Button, Stepper } from '../ui/controls';
import { OptimizationPanel } from '../../../logistics-model/PlanningPanels';
import type { PlanningStep } from '../../../logistics-model/PlanningPanels';
import type { EntitySelection, InventoryData } from '../../../../shared/twin/inventory';
import type { PlannedMove, PlanningComparison } from '../../../../shared/twin/optimization';

const steps = [
  { id: 'demand' as const, label: 'Setup' },
  { id: 'compare' as const, label: 'Compare' },
  { id: 'review' as const, label: 'Review' },
];
const modeLabel = { mixed: 'Mixed', putaway: 'Putaway', retrieve: 'Retrieval' } as const;

/** 把 activePanelView 收敛为合法步骤：没有有效结果时只能停留在需求步。 */
function resolveStep(view: string | null, valid: boolean): PlanningStep {
  if (view === 'demand' || view === 'compare' || view === 'review') return valid || view === 'demand' ? view : 'demand';
  return valid ? 'compare' : 'demand';
}

/**
 * 调度规划工作台分为设定、对比和审核三步。
 * 步骤状态写入 useWorkspaceUi().activePanelView，草稿保留在 featureDrafts，关闭面板不丢失。
 * 外壳、固定底部操作与统一确认由 App / WorkspacePanel 提供；本组件不写库存。
 */
export function PlanningPanel({ closing, canExecute, data, warehouseId, onSelect, onPreview, onExecute }: {
  closing?: boolean; canExecute: boolean; data: InventoryData; warehouseId: string;
  onSelect: (selection: EntitySelection) => void;
  onPreview?: (move: PlannedMove | null) => void;
  onExecute: (comparison: PlanningComparison, variant: 'baseline' | 'optimized') => void;
}) {
  const ui = useWorkspaceUi();
  const { mode, count, result } = usePlanningState();
  const valid = Boolean(result && result.data === data && result.warehouseId === warehouseId);
  const step = resolveStep(ui.activePanelView, valid);
  const contextRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = contextRef.current?.closest('.panel-body');
    if (panel) panel.scrollTop = 0;
  }, [step]);
  const comparison = valid && result ? result.comparison : null;
  const recommended = comparison?.[comparison.recommended] ?? null;
  const setStep = (next: PlanningStep) => ui.setPanelView(next);
  const goPrevious = () => setStep(step === 'review' ? 'compare' : 'demand');
  const goNext = () => {
    if (step === 'demand' && valid) setStep('compare');
    else if (step === 'compare') setStep('review');
  };
  const execute = () => { if (comparison) onExecute(comparison, comparison.recommended); };

  return <WorkspacePanel title="Planning" closing={closing} className="planning-panel"
    subtitle={`Warehouse ${warehouseId} · Compare routes before you run.`}
    footer={<>
      <Button variant="outline" onClick={goPrevious} disabled={step === 'demand'}>
        <ArrowLeft size={15} strokeWidth={1.8} aria-hidden="true" />Back
      </Button>
      {step !== 'review' ? <Button variant="outline" onClick={goNext} disabled={step === 'demand' && !valid}>
        Next<ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
      </Button> : null}
      <Button variant="primary" data-primary aria-label="Run recommended plan" disabled={!comparison || !recommended || !canExecute} onClick={execute}>
        <Play size={15} strokeWidth={1.8} aria-hidden="true" />Run plan
      </Button>
    </>}>
    <Stepper steps={steps.map(item => ({ ...item, disabled: item.id !== 'demand' && !valid }))} current={step} onSelect={id => {
      if (id === 'demand') setStep('demand');
      else if (valid) setStep(id as PlanningStep);
    }} />
    <div className="planning-context" ref={contextRef}>
      <span className="ui-badge">Warehouse {warehouseId}</span>
      <span className="ui-badge">{modeLabel[mode]} · {Number.isFinite(count) ? count : '—'} {count === 1 ? 'task' : 'tasks'}</span>
      <span className="ui-badge">{valid ? 'Ready' : 'Draft'}</span>
      <span className="planning-context-hint">{valid ? 'Preview only' : 'Set up a batch'}</span>
    </div>
    <OptimizationPanel data={data} warehouseId={warehouseId} onSelect={onSelect} onPreview={onPreview}
      canExecute={canExecute} step={step} onStep={setStep} />
  </WorkspacePanel>;
}
