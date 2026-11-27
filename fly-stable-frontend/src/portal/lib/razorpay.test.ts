import { describe, it, expect, vi, beforeEach } from 'vitest';
import { payOrder } from './razorpay';

const payment = vi.hoisted(() => ({ createOrder: vi.fn(), verify: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), paymentApi: payment }));

type Options = { handler: (r: object) => void; modal: { ondismiss: () => void } };
let checkout: { options: Options; failed?: (r: { error?: { description?: string } }) => void } | undefined;

class FakeRazorpay {
  constructor(options: Options) {
    checkout = { options };
  }
  on(_event: string, handler: (r: { error?: { description?: string } }) => void) {
    checkout!.failed = handler;
  }
  open() {}
}

const success = { razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_2', razorpay_signature: 'sig' };

describe('payOrder', () => {
  beforeEach(() => {
    payment.createOrder.mockReset().mockResolvedValue({ payment_id: 'p1', provider_order_id: 'order_1', amount: 49900, currency: 'INR', key_id: 'rzp' });
    payment.verify.mockReset().mockResolvedValue({});
    window.Razorpay = FakeRazorpay as unknown as Window['Razorpay'];
    checkout = undefined;
  });

  it('succeeds when the student retries after a failed attempt in the same Checkout', async () => {
    const paid = payOrder('o1', 'Pro subscription');
    await vi.waitFor(() => expect(checkout).toBeDefined());
    checkout!.failed?.({ error: { description: 'Card declined' } });
    checkout!.options.handler(success);
    await expect(paid).resolves.toBeUndefined();
    expect(payment.verify).toHaveBeenCalledWith({ payment_id: 'p1', ...success });
  });

  it('reports the last failure when Checkout is closed without paying', async () => {
    const paid = payOrder('o1', 'Pro subscription');
    await vi.waitFor(() => expect(checkout).toBeDefined());
    checkout!.failed?.({ error: { description: 'Card declined' } });
    checkout!.options.modal.ondismiss();
    await expect(paid).rejects.toThrow('Card declined');
  });

  it('reports a cancellation when Checkout is closed straight away', async () => {
    const paid = payOrder('o1', 'Pro subscription');
    await vi.waitFor(() => expect(checkout).toBeDefined());
    checkout!.options.modal.ondismiss();
    await expect(paid).rejects.toThrow('Payment was cancelled.');
  });
});
