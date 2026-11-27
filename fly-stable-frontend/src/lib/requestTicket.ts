/**
 * Idempotency keys ("tickets") for requests that create something (a booking, a rental order, a checkout
 * order). A retry of the same request reuses its ticket, so the backend returns the record it already
 * created instead of making a duplicate (lost reply, double click, second attempt). A changed request
 * gets a new ticket, and so does the next request after a success (call `reset`).
 */
export interface RequestTicket {
  /** The ticket for this request: the same one while `payload` is unchanged. */
  keyFor(payload: unknown): string;
  /** The request succeeded: the next one gets a new ticket. */
  reset(): void;
}

export function createRequestTicket(): RequestTicket {
  let current: { key: string; fingerprint: string } | null = null;
  return {
    keyFor(payload) {
      const fingerprint = JSON.stringify(payload);
      if (!current || current.fingerprint !== fingerprint) current = { key: newKey(), fingerprint };
      return current.key;
    },
    reset() {
      current = null;
    },
  };
}

/** A random UUID (the backend expects one); getRandomValues covers browsers without randomUUID. */
function newKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
