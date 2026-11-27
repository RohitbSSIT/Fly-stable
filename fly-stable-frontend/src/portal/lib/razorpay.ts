import { ApiError, paymentApi } from '@/lib/api';

/** Pays a pending backend order with Razorpay Checkout; resolves once the backend has verified the payment. */

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  on: (event: 'payment.failed', handler: (response: { error?: { description?: string } }) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptPromise: Promise<void> | null = null;

function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = CHECKOUT_SCRIPT;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        scriptPromise = null;
        reject(new ApiError(0, 'Could not load Razorpay Checkout. Check your connection and try again.'));
      };
      document.head.appendChild(script);
    });
  }
  return scriptPromise;
}

export async function payOrder(
  orderId: string,
  description: string,
  prefill: { name?: string; email?: string; contact?: string } = {}
): Promise<void> {
  const checkout = await paymentApi.createOrder(orderId);
  await loadCheckout();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new ApiError(0, 'Razorpay Checkout is unavailable.');

  await new Promise<void>((resolve, reject) => {
    // Checkout stays open after a failed attempt so the student can retry; remember the error and
    // report it only if they close Checkout without a successful payment.
    let lastFailure: string | null = null;
    const razorpay = new Razorpay({
      key: checkout.key_id,
      amount: checkout.amount,
      currency: checkout.currency,
      order_id: checkout.provider_order_id,
      name: 'Fly Stable',
      description,
      prefill,
      theme: { color: '#B8860B' },
      handler: (response: RazorpayResponse) => {
        paymentApi
          .verify({ payment_id: checkout.payment_id, ...response })
          .then(() => resolve())
          .catch(reject);
      },
      modal: { ondismiss: () => reject(new ApiError(0, lastFailure ?? 'Payment was cancelled.')) },
    });
    razorpay.on('payment.failed', (response) => {
      lastFailure = response.error?.description || 'The payment failed. Please try again.';
    });
    razorpay.open();
  });
}
