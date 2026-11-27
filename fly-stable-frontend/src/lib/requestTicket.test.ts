import { describe, it, expect } from 'vitest';
import { createRequestTicket } from './requestTicket';

describe('createRequestTicket', () => {
  it('keeps the ticket for a retried request and changes it for a different one', () => {
    const ticket = createRequestTicket();
    const first = ticket.keyFor({ plan_id: 'pro' });
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(ticket.keyFor({ plan_id: 'pro' })).toBe(first);
    const changed = ticket.keyFor({ plan_id: 'pro-yearly' });
    expect(changed).not.toBe(first);
  });

  it('gives the next request a new ticket after a success', () => {
    const ticket = createRequestTicket();
    const first = ticket.keyFor({ items: [1] });
    ticket.reset();
    expect(ticket.keyFor({ items: [1] })).not.toBe(first);
  });
});
