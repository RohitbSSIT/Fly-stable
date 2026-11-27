import { useState } from 'react';
import { FileText } from 'lucide-react';
import { adminApi, openDownload, rentalApi, type RentalOrder } from '@/lib/api';
import { useApi } from '../../hooks/useApi';
import { NotificationError, RecordFields, statusLabel } from '../../components/notifications/Notifications';
import { InlineMessage } from '../../components/common/PageState';
import { rentalAmount, rentalDuration, rentalItems, rentalProductNames } from '../../lib/rentals';
import { actionButton, card, Empty, Pagination, rupees, SectionTitle, StatusBadge, TableLoading, useAction } from './adminUi';
import { loadStudents } from './studentData';

const filters = [
  ['confirmed', 'Confirmed'], ['shipped', 'Shipped'], ['returned', 'Returned'],
] as const;
const PAGE_SIZE = 20;

export default function RentalManagement() {
  const [status, setStatus] = useState<(typeof filters)[number][0]>('confirmed');
  const [page, setPage] = useState(0);
  const [success, setSuccess] = useState('');
  const students = useApi(loadStudents);
  const orders = useApi(async () => {
    const rows = await adminApi.rentals(status, { limit: PAGE_SIZE + 1, offset: PAGE_SIZE * page });
    return { rows: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE };
  }, [status, page]);
  const { busy, error, run, setError } = useAction(orders.reload);
  const names = new Map(students.data?.map((student) => [student.id, student.name]));

  const transition = (order: RentalOrder, next: 'shipped' | 'returned') => {
    if (busy || (next === 'shipped' ? !['confirmed', 'approved'].includes(order.status) : order.status !== 'shipped')) return;
    setSuccess('');
    void run(order.id, async () => {
      const updated = await adminApi.setRentalStatus(order.id, next);
      if (updated.status !== next || updated.id !== order.id) throw new Error('The server returned an unexpected rental status. Refresh the order before retrying.');
      if (orders.data) orders.setData({ ...orders.data, rows: orders.data.rows.filter(({ id }) => id !== updated.id) });
      setSuccess(`${updated.order_number} was marked ${updated.status}.`);
    });
  };

  return <section className={`${card} p-4 sm:p-6`}>
    <SectionTitle>Rental Management</SectionTitle>
    <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter rental orders">
      {filters.map(([value, label]) => <button key={label} type="button" disabled={busy !== null} aria-pressed={status === value} onClick={() => { setStatus(value); setPage(0); setError(null); }}
        className={`${actionButton} ${status === value ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-700'}`}>
        {label}
      </button>)}
    </div>
    {error && <InlineMessage tone="error">{error}</InlineMessage>}
    {success && <InlineMessage tone="success">{success}</InlineMessage>}
    {students.error && <NotificationError error={students.error} onRetry={students.reload} />}
    {orders.error ? <NotificationError error={orders.error} onRetry={orders.reload} />
      : orders.loading || !orders.data ? <TableLoading label="Loading rental orders" />
      : <>
        <RentalOrders orders={orders.data.rows} studentNames={names} studentsLoading={students.loading} busy={busy} onTransition={transition} />
        {!busy && (page > 0 || orders.data.hasNext) && <Pagination page={page} hasNext={orders.data.hasNext} onPage={setPage} />}
      </>}
  </section>;
}

function RentalOrders({ orders, studentNames, studentsLoading, busy, onTransition }: {
  orders: RentalOrder[];
  studentNames: Map<string, string>;
  studentsLoading: boolean;
  busy: string | null;
  onTransition: (order: RentalOrder, status: 'shipped' | 'returned') => void;
}) {
  const products = useApi(() => rentalProductNames(orders, 'admin'), [orders]);
  if (!orders.length) return <Empty>No rental orders.</Empty>;
  return <div className="space-y-4">
    {products.error && <NotificationError error={products.error} onRetry={products.reload} />}
    {orders.map((order) => {
      const next = ['confirmed', 'approved'].includes(order.status) ? 'shipped' : order.status === 'shipped' ? 'returned' : null;
      return <article key={order.id} className="space-y-3 rounded-xl border border-slate-200 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-slate-900">{order.order_number}</h3>
          <StatusBadge status={order.status} />
        </div>
        <RecordFields fields={[
          ['Student name', studentNames.get(order.student_id) ?? (studentsLoading ? 'Loading…' : 'Unavailable')],
          ['Product name', products.loading ? 'Loading…' : rentalItems(order, products.data ?? new Map())],
          ['Start date', order.start_date], ['End date', order.end_date], ['Duration', `${rentalDuration(order)} days`], ['Rental amount', rupees(rentalAmount(order))],
          ['Refundable deposit', rupees(order.security_deposit)], ['Order total', order.rental_amount !== undefined ? rupees(order.total_amount) : ''], ['Payment status', order.payment_status ? statusLabel(order.payment_status) : 'Unavailable'],
          ['Shipping address', order.shipping_address ?? ''],
        ]} />
        <div className="flex flex-wrap items-start gap-3">
          <KycDocuments id={order.student_id} />
          {next && <button type="button" disabled={busy !== null} onClick={() => onTransition(order, next)} className={`${actionButton} border-emerald-200 text-emerald-800`}>Mark {next}</button>}
        </div>
      </article>;
    })}
  </div>;
}

function KycDocuments({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)} className="text-xs">
    <summary className="cursor-pointer font-semibold text-blue-800">KYC documents</summary>
    {open && <KycList id={id} />}
  </details>;
}

function KycList({ id }: { id: string }) {
  const documents = useApi(() => adminApi.kycDocuments(id), [id]);
  const { busy, error, run } = useAction(() => undefined);
  if (documents.error) return <NotificationError error={documents.error} onRetry={documents.reload} />;
  if (documents.loading) return <TableLoading label="Loading KYC documents" />;
  if (!documents.data?.length) return <Empty>No KYC documents uploaded.</Empty>;
  return <div className="mt-2 space-y-2">
    {error && <InlineMessage tone="error">{error}</InlineMessage>}
    {documents.data.map((document) => <button type="button" key={document.id} disabled={busy !== null} className="flex items-center gap-1 font-semibold text-blue-800 hover:underline" onClick={() => run(document.id, async () => openDownload((await rentalApi.kycDownload(document.id)).url))}>
      <FileText className="size-3" aria-hidden />{document.original_filename}
    </button>)}
  </div>;
}
