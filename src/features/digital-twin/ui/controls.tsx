import type {
  ButtonHTMLAttributes, InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes, ReactNode,
} from 'react';

/* ------------------------------------------------------------------ *
 * Design System · Buttons
 * 统一按钮规范：36px 高、8px 圆角、主/次/幽灵/危险四种语义 + 紧凑尺寸。
 * ------------------------------------------------------------------ */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export function Button({ variant = 'secondary', size = 'md', className = '', block, ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: 'md' | 'sm'; block?: boolean }) {
  return <button type="button"
    className={`ui-button ui-${variant} ${size === 'sm' ? 'ui-sm' : ''} ${block ? 'ui-block' : ''} ${className}`.trim()} {...props} />;
}
export function IconButton({ label, size = 'md', className = '', ...props }:
  ButtonHTMLAttributes<HTMLButtonElement> & { label: string; size?: 'md' | 'sm' }) {
  return <button type="button" aria-label={label} title={label}
    className={`ui-icon-button ${size === 'sm' ? 'ui-sm' : ''} ${className}`.trim()} {...props} />;
}

/* ------------------------------------------------------------------ *
 * Design System · FormControls
 * 40px 输入高度、8px 圆角、统一 focus / disabled / invalid 状态。
 * ------------------------------------------------------------------ */
export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`ui-input ${className}`.trim()} {...props} />;
}
export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`ui-select ${className}`.trim()} {...props} />;
}
export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`ui-textarea ${className}`.trim()} {...props} />;
}
export function Checkbox(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="checkbox" className="ui-checkbox" {...props} />;
}
export function Field({ label, hint, error, children, className = '' }:
  { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return <label className={`ui-field ${className}`.trim()}>
    <span className="ui-field-label">{label}</span>{children}
    {error ? <span className="ui-field-error" role="alert">{error}</span> : hint ? <span className="ui-field-hint">{hint}</span> : null}
  </label>;
}
export function Switch({ label, checked, onChange, disabled, icon }: {
  label: ReactNode; checked: boolean; onChange: () => void; disabled?: boolean; icon?: ReactNode;
}) {
  return <button type="button" role="switch" aria-checked={checked} className="ui-switch" disabled={disabled} onClick={onChange}>
    <span className="ui-switch-label">{icon}{label}</span><span className="ui-switch-track" aria-hidden="true" />
  </button>;
}

/* ------------------------------------------------------------------ *
 * Design System · TabsAndStepper
 * ------------------------------------------------------------------ */
export function SegmentedControl({ label, items, value, onChange, className = '' }: {
  label: string; items: { id: string; label: string; disabled?: boolean }[];
  value: string; onChange: (id: string) => void; className?: string;
}) {
  return <nav className={`ui-segmented ${className}`.trim()} aria-label={label}>
    {items.map(item => <button key={item.id} type="button" disabled={item.disabled}
      aria-pressed={item.id === value} onClick={() => onChange(item.id)}>{item.label}</button>)}
  </nav>;
}
export interface StepItem { id: string; label: string; summary?: string; disabled?: boolean }
export function Stepper({ steps, current, onSelect }: { steps: StepItem[]; current: string; onSelect?: (id: string) => void }) {
  const index = Math.max(0, steps.findIndex(step => step.id === current));
  return <ol className="ui-stepper" aria-label="Steps">
    {steps.map((step, i) => <li key={step.id} style={{ display: 'contents' }}>
      <button type="button" className="ui-stepper-item" disabled={step.disabled}
        data-state={i === index ? 'current' : i < index ? 'done' : 'todo'}
        aria-current={i === index ? 'step' : undefined}
        onClick={() => onSelect?.(step.id)}>
        <span>{i < index ? 'Done' : `Step ${i + 1}`}</span><strong>{step.label}</strong>
      </button>
    </li>)}
  </ol>;
}
/** 兼容旧调用：横向标签。 */
export function Tabs({ items, current, onChange }: { items: { id: string; label: string; disabled?: boolean }[]; current: string; onChange: (id: string) => void }) {
  return <SegmentedControl label="Steps" items={items} value={current} onChange={onChange} />;
}

/* ------------------------------------------------------------------ *
 * Design System · StatusIndicators
 * ------------------------------------------------------------------ */
export type StatusTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';
export function StatusBadge({ tone = 'neutral', children, className = '' }:
  { tone?: StatusTone; children: ReactNode; className?: string }) {
  return <span className={`ui-status ${className}`.trim()} data-tone={tone}>{children}</span>;
}
export function Badge({ children }: { children: ReactNode }) { return <span className="ui-badge">{children}</span>; }
export function Stat({ label, value, unit, hint }: { label: ReactNode; value: ReactNode; unit?: ReactNode; hint?: ReactNode }) {
  return <div className="ui-stat"><span>{label}</span><strong>{value}{unit ? <small>{unit}</small> : null}</strong>{hint ? <span>{hint}</span> : null}</div>;
}

/* ------------------------------------------------------------------ *
 * Design System · FeedbackComponents
 * ------------------------------------------------------------------ */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="ui-empty"><p style={{ margin: 0 }}>{children}</p>{action ? <div style={{ marginTop: 12 }}>{action}</div> : null}</div>;
}
export function LoadingState({ children = 'Loading…' }: { children?: ReactNode }) {
  return <p role="status" className="ui-empty">{children}</p>;
}
export function ErrorState({ children }: { children: ReactNode }) {
  return <p role="alert" className="ui-error">{children}</p>;
}
export function InlineNote({ children }: { children: ReactNode }) { return <p className="ui-note">{children}</p>; }
export function Section({ title, aside, children, className = '' }:
  { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`ui-section ${className}`.trim()}>
    {title ? <div className="ui-section-head"><h3>{title}</h3>{aside ? <span>{aside}</span> : null}</div> : null}
    {children}
  </section>;
}
