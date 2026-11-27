import { cloneElement, useId, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { statusLabel } from '../../components/notifications/Notifications';

/** Shared building blocks for the admin panel tabs. */

export const card = 'bg-white border border-slate-200/90 rounded-2xl shadow-sm';
export const actionButton =
  'text-[10px] font-black uppercase tracking-widest px-3 py-1.5 rounded-lg border transition-all disabled:opacity-40';
export const inputClass = 'w-full bg-slate-50 border border-slate-200 px-3 py-2 rounded-lg text-sm font-semibold text-slate-900';
export const primaryButton =
  'bg-slate-900 text-white px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-slate-800 disabled:opacity-40';

export const rupees = (value: string | number) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const date = (value: string | null) => (value ? new Date(value).toLocaleString() : '—');

/** Runs one admin action at a time, keyed by the record it changes, and reloads afterwards. */
export function useAction(onDone: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(key);
    setError(null);
    try {
      await action();
      onDone();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run, setError };
}

/** A labelled control; the label is tied to the control by id, so a select's name is not its option list. */
export function Field({ label, children, className }: { label: string; children: ReactElement<{ id?: string }>; className?: string }) {
  const id = useId();
  return (
    <div className={cn('block', className)}>
      <label htmlFor={id} className="block text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">
        {label}
      </label>
      {cloneElement(children, { id })}
    </div>
  );
}

export function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-600">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-slate-900 w-4 h-4" />
      {label}
    </label>
  );
}

/** A small on/off pill that flips a boolean field. */
export function Toggle({
  on,
  onLabel,
  offLabel,
  disabled,
  onClick,
  title,
}: {
  on: boolean;
  onLabel: string;
  offLabel: string;
  disabled?: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={cn(actionButton, on ? 'border-emerald-200 text-emerald-700 bg-emerald-50' : 'border-slate-200 text-slate-500 bg-white')}
    >
      {on ? onLabel : offLabel}
    </button>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-4">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-900">{children}</h2>
      {action}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-slate-400 py-2">{children}</p>;
}

export function TableLoading({ label }: { label: string }) {
  return <div role="status" aria-busy="true" className="space-y-3 py-4">
    <span className="sr-only">{label}</span>
    {[0, 1, 2].map((row) => <div key={row} aria-hidden className="h-9 rounded-lg bg-slate-100 motion-safe:animate-pulse" />)}
  </div>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone = ['active', 'paid', 'confirmed', 'completed', 'approved', 'shipped', 'returned'].includes(status)
    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
    : ['pending', 'trial'].includes(status) ? 'bg-amber-50 border-amber-200 text-amber-800'
    : 'bg-slate-50 border-slate-200 text-slate-700';
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold ${tone}`}>{statusLabel(status)}</span>;
}

export function Pagination({ page, hasNext, onPage }: { page: number; hasNext: boolean; onPage: (page: number) => void }) {
  return <nav aria-label="Pagination" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
    <button type="button" className={`${actionButton} border-slate-200`} disabled={page === 0} onClick={() => onPage(page - 1)}>Previous</button>
    <span>Page {page + 1}</span>
    <button type="button" className={`${actionButton} border-slate-200`} disabled={!hasNext} onClick={() => onPage(page + 1)}>Next</button>
  </nav>;
}
