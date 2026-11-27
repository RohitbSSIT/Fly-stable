import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, type NotificationQuery, type PortalNotification } from '@/lib/api';
import { useApi } from '../../hooks/useApi';

const POLL_INTERVAL = 15_000;

export interface NotificationSource {
  notifications: (page?: NotificationQuery) => Promise<PortalNotification[]>;
  unreadCount: () => Promise<{ unread_count: number }>;
  notification: (id: string) => Promise<PortalNotification>;
  markNotificationRead: (id: string, signal?: AbortSignal) => Promise<unknown>;
  markAllNotificationsRead: (signal?: AbortSignal) => Promise<unknown>;
}

/**
 * A notification marked read in this tab before the inbox has been reloaded from the server. `settledAfter`
 * is the last inbox load that started before the server confirmed it (Infinity while the request runs):
 * a load that started later already reflects it, so the entry is dropped then.
 */
type LocalRead = { at: string; settledAfter: number };

// Other tabs of the same portal reload their inbox when this one marks something read.
const channelName = (audience: string) => `fly-stable:notifications:${audience}`;

function openChannel(audience: string): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'function' ? new BroadcastChannel(channelName(audience)) : null;
  } catch {
    return null;
  }
}

export function useNotifications(source: NotificationSource, enabled: boolean, audience: 'admin' | 'student') {
  const loads = useRef(0);
  const feed = useApi(async () => {
    if (!enabled) return null;
    const started = ++loads.current;
    const [items, count] = await Promise.all([
      source.notifications(),
      source.unreadCount(),
    ]);
    return { items: [...new Map(items.map((item) => [item.id, item])).values()], unread: count.unread_count, started };
  }, [enabled, source]);
  const { data, error, loading, reload, setData } = feed;
  const [toast, setToast] = useState<{ message: string } | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [actionError, setActionError] = useState('');
  // Reads this tab made that the loaded inbox may not show yet, and the ones still being sent.
  const [localReads, setLocalReads] = useState<ReadonlyMap<string, LocalRead>>(() => new Map());
  const inFlight = useRef(new Set<string>());
  const previousItems = useRef<PortalNotification[] | null>(null);
  const controllers = useRef(new Set<AbortController>());
  const channel = useRef<BroadcastChannel | null>(null);
  const restricted = error?.status === 401 || error?.status === 403;

  useEffect(() => {
    const active = controllers.current;
    return () => active.forEach((controller) => controller.abort());
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const opened = openChannel(audience);
    channel.current = opened;
    if (opened) opened.onmessage = () => reload();
    return () => {
      opened?.close();
      channel.current = null;
    };
  }, [enabled, audience, reload]);

  useEffect(() => {
    if (!restricted) return;
    previousItems.current = null;
    inFlight.current.clear();
    setLocalReads(new Map());
    setData(null);
    setToast(null);
  }, [restricted, setData]);

  // A load that started after the server confirmed a read shows it: the local copy is no longer needed.
  useEffect(() => {
    if (!data) return;
    setLocalReads((current) => {
      const kept = [...current].filter(([, read]) => read.settledAfter >= data.started);
      return kept.length === current.size ? current : new Map(kept);
    });
  }, [data]);

  useEffect(() => {
    if (!enabled || loading || markingAll || restricted) return;
    const refresh = () => {
      if (!document.hidden) reload();
    };
    const interval = window.setInterval(refresh, POLL_INTERVAL);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, loading, markingAll, restricted, reload]);

  useEffect(() => {
    if (!data) return;
    const previous = previousItems.current;
    previousItems.current = data.items;
    if (!previous || document.hidden) return;

    const knownIds = new Set(previous.map((item) => item.id));
    const latest = previous[0]?.created_at;
    const newItems = data.items.filter((item) => (
      !item.read_at && !knownIds.has(item.id) && (!latest || Date.parse(item.created_at) >= Date.parse(latest))
    ));
    if (newItems.length) {
      const label = audience === 'admin' ? 'admin notification' : 'notification';
      setToast({ message: newItems.length === 1 ? `New ${label}` : `${newItems.length} new ${label}s` });
    }
  }, [data, audience]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5_000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Only reads the loaded inbox may not include yet count (the cleanup effect above drops the rest).
  const loadedAt = data?.started ?? 0;
  const pendingReads = useMemo(
    () => new Map([...localReads].filter(([, read]) => read.settledAfter >= loadedAt)),
    [localReads, loadedAt],
  );

  /** The items with this tab's pending reads applied, so a poll that started earlier cannot undo them. */
  const withLocalReads = useCallback((items: PortalNotification[]) => (
    pendingReads.size ? items.map((item) => {
      const read = pendingReads.get(item.id);
      return read && !item.read_at ? { ...item, read_at: read.at, is_read: true } : item;
    }) : items
  ), [pendingReads]);

  const finish = (controller: AbortController) => {
    controllers.current.delete(controller);
    if (controller.signal.aborted) return false;
    reload();
    return true;
  };

  const markOne = async (item: PortalNotification): Promise<boolean> => {
    const id = item.id;
    if (inFlight.current.has(id) || localReads.has(id)) return false;
    inFlight.current.add(id);
    const controller = new AbortController();
    controllers.current.add(controller);
    setActionError('');
    setLocalReads((current) => new Map(current).set(id, { at: new Date().toISOString(), settledAfter: Infinity }));
    try {
      await source.markNotificationRead(id, controller.signal);
      // Loads that started before now may predate the server's change; later ones include it.
      setLocalReads((current) => {
        const read = current.get(id);
        return read ? new Map(current).set(id, { ...read, settledAfter: loads.current }) : current;
      });
      channel.current?.postMessage('read');
      return true;
    } catch (failure) {
      setLocalReads((current) => {
        const next = new Map(current);
        next.delete(id);
        return next;
      });
      if (!controller.signal.aborted) {
        const message = failure instanceof ApiError ? failure.message : 'Try again in a moment.';
        setActionError(`Could not mark the notification as read. ${message}`);
      }
      return false;
    } finally {
      inFlight.current.delete(id);
      finish(controller);
    }
  };

  const markAll = async (): Promise<boolean> => {
    if (markingAll) return false;
    const controller = new AbortController();
    controllers.current.add(controller);
    setMarkingAll(true);
    setActionError('');
    let succeeded = false;
    try {
      await source.markAllNotificationsRead(controller.signal);
      channel.current?.postMessage('read');
      succeeded = true;
    } catch (failure) {
      if (!controller.signal.aborted) {
        const message = failure instanceof ApiError ? failure.message : 'Try again in a moment.';
        setActionError(`Could not finish marking all notifications as read. ${message}`);
      }
    } finally {
      if (finish(controller)) setMarkingAll(false);
    }
    return succeeded && !controller.signal.aborted;
  };

  const markRead = async (item?: PortalNotification): Promise<boolean> => {
    if (!enabled || restricted || item?.read_at) return false;
    return item ? markOne(item) : markAll();
  };

  const items = restricted ? [] : withLocalReads(data?.items ?? []);
  // Reads this tab made that the loaded count does not include yet: a loaded item still unread there, or
  // (for older items not in the loaded list) any read not yet confirmed by a newer load.
  const loadedById = new Map((data?.items ?? []).map((item) => [item.id, item]));
  const unconfirmed = [...pendingReads.keys()].filter((id) => {
    const loaded = loadedById.get(id);
    return loaded ? !loaded.read_at : true;
  }).length;

  return {
    source,
    audience,
    items,
    unread: restricted || !data ? null : Math.max(0, data.unread - unconfirmed),
    loading: enabled && loading && !data,
    error,
    reload,
    toast: enabled && !restricted ? toast?.message : undefined,
    markRead,
    /** True while "Mark all as read" runs (single reads do not block anything). */
    busy: markingAll,
    withLocalReads,
    actionError,
    // Changes when the server's inbox changed (a new item, a read): the Notification Center then refreshes.
    historyRevision: JSON.stringify([data?.unread, data?.items.map(({ id, read_at, request }) => [id, read_at, request?.status])]),
  };
}

export type NotificationFeed = ReturnType<typeof useNotifications>;
