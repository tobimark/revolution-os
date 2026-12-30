import { english } from './english';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { Button, IconButton } from './controls';

/* ------------------------------------------------------------------ *
 * 浮层系统：所有业务浮层共用同一外壳、焦点栈与 z-index 层级。
 * 焦点栈保证 Esc 只关闭最上层浮层，关闭后焦点回到触发按钮。
 * ------------------------------------------------------------------ */
const stack: symbol[] = [];
function useSurface(ref: RefObject<HTMLElement | null>, onClose: () => void, modal: boolean) {
  const close = useRef(onClose); close.current = onClose;
  const openingTrigger = useRef(document.activeElement as HTMLElement | null);
  useEffect(() => {
    const token = Symbol(), trigger = openingTrigger.current, surface = ref.current;
    stack.push(token); ref.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (stack.at(-1) !== token) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close.current(); }
      if (modal && event.key === 'Tab') {
        const items = [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"], summary') ?? [])].filter(el => el.getClientRects().length);
        const first = items[0], last = items.at(-1);
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      stack.splice(stack.indexOf(token), 1); document.removeEventListener('keydown', key, true);
      // 面板替换时不能抢走下一个面板的触发点。
      if (trigger?.isConnected && (document.activeElement === document.body || surface?.contains(document.activeElement))) trigger.focus();
    };
  }, [modal, ref]);
}
export function overlayOpen() { return stack.length > 0; }

interface ShellProps {
  title: string; subtitle?: ReactNode; description?: string; onClose: () => void;
  children: ReactNode; footer?: ReactNode; headerExtra?: ReactNode;
  back?: { label: string; onClick: () => void }; className?: string;
}
function ShellFrame({ title, subtitle, description, onClose, children, footer, headerExtra, back, className = '', kind }:
  ShellProps & { kind: 'panel' | 'modal' }) {
  const ref = useRef<HTMLElement>(null), id = useId(), desc = useId(), modal = kind === 'modal';
  useSurface(ref, onClose, modal);
  const section = <section ref={ref} tabIndex={-1}
    className={`workspace-overlay workspace-${kind} ${className}`.trim()}
    role="dialog" aria-modal={modal || undefined} aria-labelledby={id} aria-describedby={description ? desc : undefined}>
    <header className="panel-header">
      {back ? <IconButton label={back.label} className="panel-back" onClick={back.onClick}><ChevronLeft size={18} /></IconButton> : null}
      <div className="panel-heading">
        <h2 id={id}>{title}</h2>
        {subtitle ? <p className="panel-subtitle">{subtitle}</p> : null}
        {description ? <p id={desc} className="panel-description">{description}</p> : null}
      </div>
      {headerExtra ? <div className="panel-header-extra">{headerExtra}</div> : null}
      <IconButton label={`Close ${title}`} onClick={onClose}><X size={18} /></IconButton>
    </header>
    <div className="workspace-overlay-content panel-body">{children}</div>
    {footer ? <footer className="ui-actions panel-footer">{footer}</footer> : null}
  </section>;
  return kind === 'modal'
    ? <div className="workspace-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>{section}</div>
    : section;
}

/** 右侧主业务工作面板（Overlay，不改变 Canvas 尺寸）。 */
export function PanelShell(props: ShellProps) { return <ShellFrame {...props} kind="panel" />; }
/** 居中的模态对话框：数据管理、生成配置、确认操作。 */
export function Dialog(props: ShellProps) { return <ShellFrame {...props} kind="modal" />; }

/* 兼容旧导出：旧业务模块按容器选型，不再各自实现外壳。 */
export const Drawer = (props: ShellProps) => <PanelShell {...props} />;
export const FocusWorkspace = (props: ShellProps) => <PanelShell {...props} />;

export interface Confirmation { title: string; description: string; label: string; action: () => void; }
export function ConfirmDialog({ confirmation, onClose }: { confirmation: Confirmation; onClose: () => void }) {
  const [error, setError] = useState('');
  return <Dialog title={confirmation.title} description={confirmation.description} onClose={onClose}
    footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" data-primary onClick={() => { try { confirmation.action(); onClose(); } catch (e) { setError(e instanceof Error ? e.message : 'Action failed. Please try again.'); } }}>{confirmation.label}</Button></>}>
    {error ? <p role="alert" className="ui-error">{english(error)}</p> : <p className="ui-caption">This change applies to the workspace in this browser.</p>}
  </Dialog>;
}

/* ------------------------------------------------------------------ *
 * 锚定弹出层：场景与图层等紧凑设置。
 * ------------------------------------------------------------------ */
export function Popover({ anchor, title, onClose, children, width = 380 }: {
  anchor: RefObject<HTMLElement | null>; title: string; onClose: () => void; children: ReactNode; width?: number;
}) {
  const ref = useRef<HTMLElement>(null), id = useId();
  const [position, setPosition] = useState({ left: 0, top: 0, width, maxHeight: 500 });
  useSurface(ref, onClose, false);
  useLayoutEffect(() => {
    const update = () => {
      const rect = anchor.current?.getBoundingClientRect(); if (!rect || !ref.current) return;
      const parent = ref.current.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
      const minLeft = 8;
      const desired = Math.min(width, innerWidth - minLeft - 8);
      const left = Math.max(minLeft, Math.min(rect.left - desired - 10, innerWidth - desired - 8));
      const finalWidth = Math.max(220, Math.min(desired, innerWidth - left - 8));
      const top = Math.max(12, Math.min(rect.top, innerHeight - 120));
      setPosition({ left: left - parent.left, top: top - parent.top, width: finalWidth, maxHeight: Math.max(0, Math.min(660, innerHeight - top - 16)) });
    };
    update(); window.addEventListener('resize', update);
    const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node) && !anchor.current?.contains(event.target as Node)) onClose(); };
    document.addEventListener('pointerdown', outside);
    return () => { window.removeEventListener('resize', update); document.removeEventListener('pointerdown', outside); };
  }, [anchor, onClose, width]);
  return <section ref={ref} tabIndex={-1} style={position} className="workspace-overlay workspace-popover" role="dialog" aria-labelledby={id}>
    <header className="panel-header"><div className="panel-heading"><h2 id={id}>{title}</h2></div><IconButton label={`Close ${title}`} onClick={onClose}><X size={18} /></IconButton></header>
    <div className="workspace-overlay-content panel-body">{children}</div>
  </section>;
}

/* ------------------------------------------------------------------ *
 * 全局通知：统一浮层位置，不遮挡场景主操作与面板。
 * ------------------------------------------------------------------ */
export function Toast({ message, warning, onClose }: { message: string; warning?: boolean; onClose: () => void }) {
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => { if (warning) return; const timer = window.setTimeout(() => close.current(), 6000); return () => clearTimeout(timer); }, [message, warning]);
  return <div className={`workspace-feedback ${warning ? 'has-warning' : ''}`} role={warning ? 'alert' : 'status'}>
    <span>{english(message)}</span><IconButton label="Dismiss message" size="sm" onClick={onClose}><X size={14} /></IconButton>
  </div>;
}
export function NotificationRegion({ message, warning, onClose }: { message: string; warning?: boolean; onClose: () => void }) {
  if (!message) return null;
  return <div className="ui-notification-region" aria-live="polite"><Toast message={message} warning={warning} onClose={onClose} /></div>;
}
