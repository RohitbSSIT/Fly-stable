import { useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { m, AnimatePresence } from 'motion/react';
import { Package, ShieldCheck, Upload, ChevronRight, ArrowLeft, Info, FileText, History } from 'lucide-react';
import { cn } from '../lib/utils';
import {
  openDownload,
  ApiError,
  rentalApi,
  type KycDocument,
  type KycDocumentType,
  type RentalHistoryEntry,
  type RentalOrder,
  type RentalProduct,
  type RentalQuoteRequest,
} from '@/lib/api';
import { useApi } from '../hooks/useApi';
import { createRequestTicket } from '@/lib/requestTicket';
import { InlineMessage, PageError, PageLoading } from '../components/common/PageState';
import { RecordFields, statusLabel } from '../components/notifications/Notifications';
import { rentalAmount, rentalDays, rentalDuration, rentalEstimate, rentalItems, rentalOption, rentalProductNames, unitDeposit } from '../lib/rentals';

const DOCUMENT_TYPES: { value: KycDocumentType; label: string }[] = [
  { value: 'id_proof', label: 'Government ID (Aadhaar / PAN / Passport)' },
  { value: 'address_proof', label: 'Address proof' },
  { value: 'pilot_licence', label: 'Pilot licence / Student pilot licence' },
  { value: 'other', label: 'Other' },
];

const STATUS_STYLE: Record<RentalOrder['status'], string> = {
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  approved: 'bg-blue-50 text-blue-700 border-blue-200',
  shipped: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  returned: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  cancelled: 'bg-slate-100 text-slate-500 border-slate-200',
};

const inputClass =
  'w-full bg-slate-50 border border-slate-100 focus:outline-none focus:ring-4 focus:ring-fly-blue/10 focus:border-fly-blue/30 transition-all text-slate-900 font-bold p-5 rounded-2xl';

// YYYY-MM-DD of the local calendar day (toISOString would give the UTC day, which in India is still
// yesterday until 05:30).
const isoDate = (offsetDays: number) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
  return rentalEndDate(today, offsetDays + 1);
};

function rentalEndDate(start: string, days: number) {
  const end = new Date(Date.parse(start) + (days - 1) * 86_400_000);
  return Number.isInteger(days) && days > 0 && Number.isFinite(end.getTime()) && end.getUTCFullYear() <= 9999
    ? end.toISOString().slice(0, 10) : '';
}

const rupees = (value: number | string) => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const NO_PRODUCTS: RentalProduct[] = [];

export default function Rentals() {
  const [params] = useSearchParams();
  const orderId = params.get('order');
  return orderId ? <StudentRentalRecord key={orderId} id={orderId} /> : <RentalInventory />;
}

function StudentRentalRecord({ id }: { id: string }) {
  const order = useApi(() => rentalApi.order(id), [id]);
  const record = order.error ? null : order.data;
  return (
    <section className="mx-auto max-w-5xl space-y-4 px-4 py-8">
      <Link to="/rentals" className="text-sm font-semibold text-blue-800 hover:underline">Back to rentals</Link>
      <h1 className="font-display text-2xl font-black text-slate-900">Rental order</h1>
      {order.error && <PageError error={order.error} onRetry={order.reload} />}
      {record
        ? <>
          {record.status === 'confirmed' && <InlineMessage tone="success">Your rental order has been confirmed successfully!</InlineMessage>}
          {record.status === 'pending' && <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm font-semibold text-amber-900">Your rental order was submitted. Confirmation is pending.</p>}
          <button type="button" onClick={order.reload} disabled={order.loading} className="text-sm font-semibold text-blue-800 hover:underline disabled:opacity-50">{order.loading ? 'Refreshing…' : 'Refresh order status'}</button>
          <MyRentals orders={[record]} />
        </>
        : !order.error && <PageLoading label="Loading rental order…" />}
    </section>
  );
}

function RentalInventory() {
  const data = useApi(() => Promise.all([rentalApi.products(), rentalApi.myKyc()]));
  const orders = useApi(rentalApi.myOrders);
  const [products, documents] = data.data ?? [[], []];
  return <>
    {data.error ? <PageError error={data.error} onRetry={data.reload} /> : data.loading && !data.data
      ? <PageLoading label="Loading rental inventory..." />
      : <RentalDesk products={products} documents={documents} onUploaded={(document) => data.setData([products, [...documents, document]])} />}
    <section className="mx-auto max-w-7xl px-6 py-8" aria-label="Rental history">
      {orders.error ? <PageError error={orders.error} onRetry={orders.reload} /> : orders.loading && !orders.data
        ? <PageLoading label="Loading rental history..." />
        : <MyRentals orders={orders.data ?? []} knownProducts={products} />}
    </section>
  </>;
}

function RentalDesk({
  products,
  documents,
  onUploaded,
}: {
  products: RentalProduct[];
  documents: KycDocument[];
  onUploaded: (document: KycDocument) => void;
}) {
  const navigate = useNavigate();
  const [productId, setProductId] = useState(products[0]?.id ?? '');
  const product = products.find((item) => item.id === productId) ?? products[0];
  const [noDepositSelected, setNoDepositSelected] = useState(false);
  const withoutDeposit = !!product?.allows_no_deposit && noDepositSelected;
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ start: isoDate(1), end: isoDate(3), quantity: 1, address: '' });
  const [ticket] = useState(createRequestTicket);
  const [docType, setDocType] = useState<KycDocumentType>('id_proof');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const duration = rentalDays(form.start, form.end);
  const days = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const validQuantity = !!product && Number.isInteger(form.quantity) && form.quantity > 0 && form.quantity <= product.available_quantity;
  const quoteInput: RentalQuoteRequest | null = product && days >= 1 && days <= 3650 && validQuantity && form.start >= isoDate(0) ? {
    start_date: form.start, end_date: form.end,
    items: [{ product_id: product.id, quantity: form.quantity, ...(withoutDeposit && { without_deposit: true }) }],
  } : null;
  const quoteKey = JSON.stringify(quoteInput);
  const quoteState = useApi(async () => {
    if (!quoteInput) return null;
    const price = await rentalApi.quote(quoteInput);
    if (withoutDeposit && (Number(price.security_deposit) !== 0 || !price.quote_revision)) {
      throw new Error('The rental service could not verify pricing without a deposit.');
    }
    return { key: quoteKey, price };
  }, [quoteKey]);
  const quote = !quoteState.loading && !quoteState.error && quoteState.data?.key === quoteKey ? quoteState.data.price : null;

  if (!product) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center text-center p-12">
        <div>
          <Package className="w-12 h-12 text-slate-300 mx-auto mb-4" />
          <h2 className="text-2xl font-black text-slate-900 mb-2">No equipment available right now</h2>
          <p className="text-slate-500 text-sm">Please check back soon.</p>
        </div>
      </div>
    );
  }

  const estimate = days && validQuantity ? rentalEstimate(product, days, form.quantity, withoutDeposit) : null;
  const priceBreakdown = quote ? { rental: quote.rental_amount, deposit: quote.security_deposit, total: quote.total_amount } : estimate;

  const validateDetails = (): string | null => {
    if (form.start < isoDate(0)) return 'The start date cannot be in the past.';
    if (days < 1) return 'The end date must be on or after the start date.';
    if (days > 3650) return 'Choose up to 3,650 rental days.';
    if (!Number.isInteger(form.quantity) || form.quantity < 1 || form.quantity > product.available_quantity) {
      return `Choose between 1 and ${product.available_quantity} units.`;
    }
    if (form.address.trim().length < 10) return 'Enter the complete shipping address.';
    if (!quote) return 'Wait for the rental price to be verified before continuing.';
    return null;
  };

  const run = async (action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const uploadKyc = () =>
    run(async () => {
      if (!file) throw new Error('Choose a PDF, JPEG or PNG file.');
      const document = await rentalApi.uploadKyc(docType, file);
      setFile(null);
      onUploaded(document);
    });

  const submitOrder = () =>
    run(async () => {
      const problem = validateDetails();
      if (problem) throw new Error(problem);
      if (!quoteInput || !quote) return;
      const body = {
        ...quoteInput,
        shipping_address: form.address.trim(),
      };
      // Same ticket if this exact request is retried, so the order is created once.
      const key = ticket.keyFor(body);
      let order: RentalOrder;
      try {
        order = await rentalApi.createOrder({
          ...body,
          ...(quote.quote_revision && { quote_revision: quote.quote_revision }),
        }, key);
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          quoteState.setData(null);
          quoteState.reload();
        }
        throw err;
      }
      ticket.reset();
      navigate(`/rentals?order=${encodeURIComponent(order.id)}`);
    });

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <section className="bg-white border-b border-slate-200 px-6 py-12 text-center sm:px-8 sm:py-20 lg:py-24">
        <div className="max-w-4xl mx-auto">
          <div className="inline-flex items-center gap-2 text-fly-blue font-black uppercase tracking-[0.3em] text-[10px] mb-6 bg-blue-50 px-4 py-2 rounded-full border border-blue-100">
            Rental Desk
          </div>
          <h1 className="text-5xl lg:text-7xl font-display font-black text-slate-900 tracking-tighter mb-8 italic leading-none">Gear Rental.</h1>
          <p className="text-xl text-slate-500 font-bold max-w-2xl mx-auto italic border-l-4 border-fly-gold pl-8 text-left">
            Browse equipment and submit a rental request with your KYC documents.
          </p>
        </div>
      </section>

      <div className="max-w-7xl mx-auto w-full px-6 py-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-16">
        <aside className="min-w-0 lg:col-span-4 space-y-8">
          <div className="bg-white border border-slate-200 rounded-[3rem] p-5 sm:p-10 shadow-2xl shadow-slate-200/50">
            {products.length > 1 && (
              <label className="mb-4 block text-sm font-bold text-slate-900">
                Rental product
                <select className={`${inputClass} mt-2 text-sm`} value={product.id} disabled={step !== 1 || busy} onChange={(event) => {
                  setProductId(event.target.value);
                  setNoDepositSelected(false);
                  setForm((current) => ({ ...current, quantity: 1 }));
                  setError(null);
                }}>
                  {products.map((item) => <option key={item.id} value={item.id}>{item.name}{products.some((other) => other.id !== item.id && other.name === item.name) ? ` · ${rentalOption(item)}` : ''}</option>)}
                </select>
              </label>
            )}
            {product.allows_no_deposit && (
              <label className="mb-6 block text-sm font-bold text-slate-900">
                Deposit option
                <select
                  className={`${inputClass} mt-2`}
                  value={withoutDeposit ? 'without' : 'with'}
                  disabled={busy}
                  onChange={(event) => {
                    setNoDepositSelected(event.target.value === 'without');
                    setError(null);
                  }}
                >
                  <option value="with">With Deposit</option>
                  <option value="without">Without Deposit</option>
                </select>
              </label>
            )}
            <div className="w-full aspect-square bg-slate-50 rounded-[2.5rem] mb-10 flex items-center justify-center overflow-hidden border border-slate-100">
              <img
                src={product.image_url || '/cx3/calculator-background.png'}
                className="w-4/5 h-4/5 object-contain"
                alt={product.name}
                loading="lazy"
                decoding="async"
              />
            </div>
            <div className="flex items-center justify-between mb-4 gap-4">
              <h3 className="text-2xl font-display font-black text-slate-900 tracking-tighter italic">{product.name}</h3>
              <span
                className={cn(
                  'text-white text-[9px] font-black px-3 py-1 rounded-full uppercase tracking-widest shrink-0',
                  product.available_quantity > 0 ? 'bg-emerald-500' : 'bg-slate-400'
                )}
              >
                {product.available_quantity > 0 ? `${product.available_quantity} in stock` : 'Out of stock'}
              </span>
            </div>
            {product.description && <p className="text-slate-500 font-medium text-sm leading-relaxed mb-8">{product.description}</p>}
            {[
              { label: 'Rent per day', val: rupees(product.price_per_day) },
              { label: 'Rental option', val: withoutDeposit ? 'Without Deposit' : rentalOption(product) },
              { label: 'Refundable deposit per unit', val: rupees(withoutDeposit ? 0 : unitDeposit(product)) },
              { label: 'Condition', val: product.condition || '—' },
            ].map((spec) => (
              <div key={spec.label} className="flex justify-between items-center py-3 border-b border-slate-50">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{spec.label}</span>
                <span className="text-xs font-bold text-slate-900 uppercase">{spec.val}</span>
              </div>
            ))}
          </div>
          <div className="bg-slate-900 text-white p-8 rounded-[2.5rem] flex gap-4">
            <Info className="w-5 h-5 text-fly-blue shrink-0" />
            <p className="text-xs font-bold text-slate-300 leading-relaxed">
              Review the rental total and any refundable deposit before you confirm your booking.
            </p>
          </div>
        </aside>

        <div className="min-w-0 lg:col-span-8">
          <div className="bg-white border border-slate-200 rounded-[3.5rem] overflow-hidden shadow-2xl shadow-slate-200/50">
            <div className="bg-slate-50 border-b border-slate-100 px-5 py-6 sm:px-12 sm:py-10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex gap-4">
                {[1, 2].map((s) => (
                  <div key={s} className={cn('h-1.5 rounded-full transition-all duration-500', step >= s ? 'w-12 bg-fly-blue' : 'w-4 bg-slate-200')} />
                ))}
              </div>
              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-400">
                {step === 1 ? 'Rental Details' : 'Identity Verification'}
              </span>
            </div>

            <div className="p-5 sm:p-10 lg:p-16">
              {error && <div className="mb-8"><InlineMessage tone="error">{error}</InlineMessage></div>}
              {quoteInput && quoteState.error && <div className="mb-4"><InlineMessage tone="error">{quoteState.error.message} <button type="button" onClick={quoteState.reload} className="underline">Retry pricing</button></InlineMessage></div>}
              <AnimatePresence mode="wait">
                {step === 1 && (
                  <m.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-8">
                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                      <label className="space-y-3 block">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Start date</span>
                        <input type="date" min={isoDate(0)} value={form.start} onChange={(e) => setForm({ ...form, start: e.target.value, end: rentalEndDate(e.target.value, days || 1) })} className={inputClass} />
                      </label>
                      <label className="space-y-3 block">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Rental days</span>
                        <input type="number" min={1} max={3650} step={1} value={days || ''} onChange={(e) => setForm({ ...form, end: rentalEndDate(form.start, Number(e.target.value)) })} className={inputClass} />
                      </label>
                      <label className="space-y-3 block">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">End date</span>
                        <input type="date" min={form.start} value={form.end} onChange={(e) => setForm({ ...form, end: e.target.value })} className={inputClass} />
                      </label>
                      <label className="space-y-3 block">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Quantity</span>
                        <input
                          type="number"
                          min={1}
                          max={product.available_quantity}
                          value={form.quantity}
                          onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                          className={inputClass}
                        />
                      </label>
                    </div>
                    <label className="space-y-3 block">
                      <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Shipping address</span>
                      <textarea
                        rows={4}
                        maxLength={500}
                        autoComplete="street-address"
                        value={form.address}
                        onChange={(e) => setForm({ ...form, address: e.target.value })}
                        placeholder="House / street, city, state, PIN code"
                        className={cn(inputClass, 'resize-none leading-relaxed')}
                      />
                    </label>
                    {priceBreakdown && <PriceBreakdown days={quote?.duration_days ?? days} price={priceBreakdown} verified={!!quote} />}
                    <button
                      type="button"
                      disabled={!!quoteInput && !quote}
                      onClick={() => {
                        const problem = validateDetails();
                        setError(problem);
                        if (!problem) setStep(2);
                      }}
                        className="w-full bg-slate-900 text-white p-6 rounded-3xl font-display font-black uppercase tracking-widest text-[11px] hover:bg-fly-blue transition-all flex items-center justify-center gap-3 disabled:opacity-40"
                    >
                      Continue to Verification <ChevronRight className="w-5 h-5" />
                    </button>
                  </m.div>
                )}

                {step === 2 && (
                  <m.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-8">
                    {priceBreakdown && <PriceBreakdown days={quote?.duration_days ?? days} price={priceBreakdown} verified={!!quote} />}
                    <KycList documents={documents} />
                    <div className="border-2 border-dashed border-slate-200 rounded-[2.5rem] p-8 space-y-5">
                      <div className="flex items-center gap-3 text-slate-900 font-black">
                        <Upload className="w-5 h-5 text-fly-blue" /> Upload a KYC document
                      </div>
                      <select aria-label="KYC document type" value={docType} onChange={(e) => setDocType(e.target.value as KycDocumentType)} className={inputClass}>
                        {DOCUMENT_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="file"
                        aria-label="KYC document file"
                        accept="application/pdf,image/jpeg,image/png"
                        onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                        className="block w-full text-sm text-slate-600 file:mr-4 file:py-3 file:px-6 file:rounded-xl file:border-0 file:bg-slate-900 file:text-white file:font-bold"
                      />
                      <p className="text-[11px] text-slate-400">PDF, JPEG or PNG, up to 5 MB. Stored privately; only you and Fly Stable staff can open it.</p>
                      <button
                        type="button"
                        onClick={uploadKyc}
                        disabled={busy || !file}
                        className="bg-fly-blue text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] disabled:opacity-40"
                      >
                        {busy ? 'Uploading...' : 'Upload Document'}
                      </button>
                    </div>
                    <div className="flex gap-4">
                      <button type="button" disabled={busy} onClick={() => setStep(1)} className="p-6 bg-slate-50 border border-slate-100 rounded-3xl text-slate-400 hover:text-slate-900" aria-label="Back">
                        <ArrowLeft className="w-6 h-6" />
                      </button>
                      <button
                        type="button"
                        onClick={submitOrder}
                        disabled={busy || documents.length === 0 || !quote}
                        className="flex-1 bg-fly-blue text-white p-6 rounded-3xl font-display font-black uppercase tracking-widest text-[11px] hover:brightness-110 transition-all flex items-center justify-center gap-4 disabled:opacity-40"
                      >
                        <ShieldCheck className="w-5 h-5" /> {documents.length === 0 ? 'Upload KYC to continue' : busy ? 'Submitting…' : 'Confirm rental order'}
                      </button>
                    </div>
                  </m.div>
                )}

              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function KycList({ documents }: { documents: KycDocument[] }) {
  if (documents.length === 0) {
    return <InlineMessage tone="error">No KYC document on file yet. Upload one below.</InlineMessage>;
  }
  return (
    <div className="space-y-3">
      <div className="text-[10px] font-black uppercase tracking-widest text-slate-400">Documents on file</div>
      {documents.map((doc) => (
        <button
          key={doc.id}
          type="button"
          onClick={() => rentalApi.kycDownload(doc.id).then((link) => openDownload(link.url)).catch(() => undefined)}
          className="w-full flex items-center justify-between gap-4 bg-emerald-50 border border-emerald-100 rounded-2xl px-5 py-4 text-left hover:border-emerald-300"
        >
          <span className="flex items-center gap-3 text-sm font-bold text-emerald-900 min-w-0">
            <FileText className="w-4 h-4 shrink-0" />
            <span className="truncate">{doc.original_filename}</span>
          </span>
          <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700 shrink-0">
            {DOCUMENT_TYPES.find((t) => t.value === doc.document_type)?.label.split(' (')[0] ?? doc.document_type}
          </span>
        </button>
      ))}
    </div>
  );
}

function PriceBreakdown({ days, price, verified }: { days: number; price: { rental: string | number; deposit: string | number; total: string | number }; verified: boolean }) {
  return <section aria-label="Rental price breakdown" className="rounded-2xl bg-slate-50 p-4">
    <h2 className="text-sm font-bold text-slate-900">{verified ? 'Rental price breakdown' : 'Estimated rental price'}</h2>
    <RecordFields fields={[
      ['Rental days', String(days)], ['Rental amount', rupees(price.rental)],
      ['Refundable deposit', rupees(price.deposit)], ['Order total', rupees(price.total)],
    ]} />
  </section>;
}

function MyRentals({ orders, knownProducts = NO_PRODUCTS }: { orders: RentalOrder[]; knownProducts?: RentalProduct[] }) {
  const [history, setHistory] = useState<Record<string, RentalHistoryEntry[]>>({});
  const [message, setMessage] = useState<string | null>(null);
  const products = useApi(() => rentalProductNames(orders, 'student', knownProducts), [orders, knownProducts]);

  if (orders.length === 0) return <p className="text-sm text-slate-600">No rental orders yet.</p>;

  const toggleHistory = async (orderId: string) => {
    if (history[orderId]) {
      setHistory((current) => {
        const next = { ...current };
        delete next[orderId];
        return next;
      });
      return;
    }
    setMessage(null);
    try {
      const entries = await rentalApi.history(orderId);
      setHistory((prev) => ({ ...prev, [orderId]: entries }));
    } catch (error) {
      setMessage((error as Error).message);
    }
  };

  return (
    <div>
      <h3 className="text-xs font-black uppercase tracking-widest text-fly-gold mb-6">My Rentals</h3>
      {message && <div className="mb-4"><InlineMessage tone="error">{message}</InlineMessage></div>}
      {products.error && <div className="mb-4"><InlineMessage tone="error">Product names could not be loaded. <button type="button" onClick={products.reload} className="underline">Retry</button></InlineMessage></div>}
      <div className="space-y-4">
        {orders.map((order) => (
          <div key={order.id} className="bg-white border border-slate-200 rounded-[2rem] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-black text-slate-900">{order.order_number}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className={cn('text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full border', STATUS_STYLE[order.status])}>
                  {statusLabel(order.status)}
                </span>
                <button onClick={() => toggleHistory(order.id)} className="p-2 rounded-xl bg-slate-50 text-slate-500 hover:text-slate-900" aria-label="Show status history">
                  <History className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="mt-4"><RecordFields fields={[
              ['Product', products.loading ? 'Loading…' : rentalItems(order, products.data ?? new Map())],
              ['Rental duration', `${rentalDuration(order)} days`], ['Rental start date', order.start_date], ['Rental end date', order.end_date],
              ['Rental amount', rupees(rentalAmount(order))], ['Refundable deposit', rupees(order.security_deposit)], ['Order total', order.rental_amount !== undefined ? rupees(order.total_amount) : ''],
              ['Rental option', Number(order.security_deposit) ? 'With deposit' : 'Without deposit'],
              ['Order status', statusLabel(order.status)], ['Payment status', order.payment_status ? statusLabel(order.payment_status) : 'Unavailable'],
            ]} /></div>
            {history[order.id] && (
              <ol className="mt-4 border-t border-slate-100 pt-4 space-y-2 text-xs text-slate-600">
                {!history[order.id].length && <li>No status changes yet.</li>}
                {history[order.id].map((entry) => (
                  <li key={entry.id}>
                    <span className="font-bold uppercase">{entry.to_status}</span> · {new Date(entry.created_at).toLocaleString()}
                    {entry.note ? ` · ${entry.note}` : ''}
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
