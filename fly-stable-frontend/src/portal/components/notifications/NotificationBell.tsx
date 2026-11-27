import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Bell } from 'lucide-react';

export function NotificationBell({ unread, open, onOpenChange, onViewAll, onRefresh, centerPath, actions, children }: {
  unread: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onViewAll: () => void;
  onRefresh?: () => void;
  centerPath: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const id = useId();
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) onOpenChange(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      onOpenChange(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={container}>
      <button
        ref={trigger}
        type="button"
        aria-label={unread === null ? 'Notifications' : `Notifications, ${unread} unread`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (!open) onRefresh?.();
          onOpenChange(!open);
        }}
        className="relative grid size-11 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:border-blue-200 hover:text-blue-900"
      >
        <Bell className="size-5" aria-hidden />
        {!!unread && <span aria-hidden className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-700 px-1 text-center text-[11px] leading-5 font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <section id={id} aria-labelledby={`${id}-title`} className="absolute inset-x-4 top-full z-20 mt-2 rounded-2xl border border-slate-200 bg-white shadow-xl sm:left-auto sm:right-8 sm:w-96">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div>
              <h2 id={`${id}-title`} className="font-bold text-slate-950">Notifications</h2>
              {unread !== null && <p className="text-xs text-slate-600">{unread} unread</p>}
            </div>
            {actions}
          </div>
          <div className="max-h-[min(23rem,calc(100dvh-11rem))] overflow-y-auto px-3 py-2">
            {children}
          </div>
          <div className="border-t border-slate-200 px-4 py-3 text-center">
            <Link to={centerPath} onClick={onViewAll} className="text-sm font-semibold text-blue-800 hover:underline">View all notifications</Link>
          </div>
        </section>
      )}
    </div>
  );
}
