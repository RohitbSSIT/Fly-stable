import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { ApiError, type RentalOrder, type RentalProduct } from '@/lib/api';
import Rentals from './Rentals';

const api = vi.hoisted(() => ({ products: vi.fn(), product: vi.fn(), myKyc: vi.fn(), myOrders: vi.fn(), quote: vi.fn(), order: vi.fn(), createOrder: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return { ...actual, rentalApi: { ...actual.rentalApi, ...api } };
});

const basic: RentalProduct = { id: 'basic', name: 'Basic calculator', description: null, category: null, price_per_day: '100', security_deposit: '0', deposit_required: false, deposit_amount: '0', available_quantity: 4, image_url: null, condition: null };
const pro: RentalProduct = { ...basic, id: 'pro', name: 'Pro calculator', price_per_day: '149', security_deposit: '350', deposit_required: true, deposit_amount: '350' };
const pending: RentalOrder = { id: 'rental-1', order_number: 'REN-101', student_id: 'u1', start_date: '2026-11-20', end_date: '2026-11-22', status: 'pending', total_amount: '420', security_deposit: '350', shipping_address: 'Aviation Road, Delhi', created_at: '2026-11-18', items: [{ product_id: 'pro', quantity: 1, price_per_day: '149', total_amount: '420' }] };

const renderRentals = (path = '/rentals') => render(<MemoryRouter initialEntries={[path]}><Rentals /></MemoryRouter>);

describe('Student rentals', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset());
    api.products.mockResolvedValue([basic, pro]);
    api.product.mockResolvedValue(pro);
    api.myOrders.mockResolvedValue([]);
    api.myKyc.mockResolvedValue([{ id: 'doc-1', document_type: 'id_proof', original_filename: 'id.pdf' }]);
    api.createOrder.mockResolvedValue(pending);
    api.order.mockResolvedValue(pending);
  });

  it.each([['basic', '₹800', '₹0', '₹800'], ['pro', '₹1,192', '₹700', '₹1,892']])(
    'recalculates %s pricing and confirms the returned unpaid order',
    async (id, rent, deposit, total) => {
      const product = id === 'basic' ? basic : pro;
      api.quote.mockImplementation(async (body) => {
        const item = body.items[0];
        const selected = item.product_id === 'basic' ? basic : pro;
        const days = (Date.parse(body.end_date) - Date.parse(body.start_date)) / 86_400_000 + 1;
        const amount = Number(selected.price_per_day) * days * item.quantity;
        const refundable = Number(selected.deposit_amount) * item.quantity;
        return { ...body, duration_days: days, rental_amount: String(amount), security_deposit: String(refundable), total_amount: String(amount + refundable), currency: 'INR' };
      });
      const returned = { ...pending, status: 'confirmed', payment_status: 'unpaid', duration_days: 4, rental_amount: '789', security_deposit: String(Number(product.deposit_amount) * 2), total_amount: String(789 + Number(product.deposit_amount) * 2), items: [{ ...pending.items[0], product_name: product.name, quantity: 2 }] };
      api.createOrder.mockResolvedValue(returned);
      api.order.mockResolvedValue(returned);

      renderRentals();
      const select = await screen.findByRole('combobox', { name: 'Rental product' });
      fireEvent.change(select, { target: { value: id } });
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Rental days' }), { target: { value: '4' } });
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Quantity' }), { target: { value: '2' } });
      const pricing = within(screen.getByRole('region', { name: 'Rental price breakdown' }));
      expect(pricing.getByText('Rental amount').nextElementSibling).toHaveTextContent(rent);
      expect(pricing.getByText('Refundable deposit').nextElementSibling).toHaveTextContent(deposit);
      expect(pricing.getByText('Order total').nextElementSibling).toHaveTextContent(total);
      await pricing.findByRole('heading', { name: 'Rental price breakdown' });
      expect(api.quote).toHaveBeenLastCalledWith({ start_date: expect.any(String), end_date: expect.any(String), items: [{ product_id: id, quantity: 2 }] });
      fireEvent.change(screen.getByRole('textbox', { name: 'Shipping address' }), { target: { value: 'Aviation Road, Delhi' } });
      fireEvent.click(screen.getByRole('button', { name: 'Continue to Verification' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Confirm rental order' }));
      expect(api.createOrder).toHaveBeenCalledTimes(1);
      expect(api.createOrder).toHaveBeenCalledWith({ start_date: expect.any(String), end_date: expect.any(String), shipping_address: 'Aviation Road, Delhi', items: [{ product_id: id, quantity: 2 }] }, expect.any(String));
      expect(await screen.findByText('Your rental order has been confirmed successfully!')).toBeInTheDocument();
      expect(await screen.findByText(product.name + ' × 2')).toBeInTheDocument();
      expect(screen.getByText('Rental amount').nextElementSibling).toHaveTextContent('₹789');
      expect(screen.getByText('Unpaid')).toBeInTheDocument();
    },
  );

  it('switches the deposit on the same CX-3 during verification and submits the matching quote', async () => {
    const cx3 = { ...pro, name: 'ASA CX-3 Flight Computer', allows_no_deposit: true };
    const withoutRevision = 'a'.repeat(64);
    api.products.mockResolvedValue([cx3]);
    api.quote.mockImplementation(async (body) => {
      const withoutDeposit = body.items[0].without_deposit;
      return {
        duration_days: 3, rental_amount: '447', security_deposit: withoutDeposit ? '0' : '350',
        total_amount: withoutDeposit ? '447' : '797', quote_revision: withoutDeposit ? withoutRevision : 'b'.repeat(64),
      };
    });

    renderRentals();
    const select = await screen.findByRole('combobox', { name: 'Deposit option' });
    expect(within(select).getByRole('option', { name: 'With Deposit', selected: true })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Without Deposit' })).toBeInTheDocument();
    await screen.findByRole('heading', { name: 'Rental price breakdown' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Shipping address' }), { target: { value: 'Aviation Road, Delhi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Continue to Verification' }));
    const confirm = await screen.findByRole('button', { name: 'Confirm rental order' });
    expect(select).toBeEnabled();

    fireEvent.change(select, { target: { value: 'without' } });
    expect(confirm).toBeDisabled();
    await screen.findByRole('heading', { name: 'Rental price breakdown' });
    const pricing = within(screen.getByRole('region', { name: 'Rental price breakdown' }));
    expect(pricing.getByText('Refundable deposit').nextElementSibling).toHaveTextContent('₹0');
    expect(pricing.getByText('Order total').nextElementSibling).toHaveTextContent('₹447');
    fireEvent.click(confirm);
    expect(api.createOrder).toHaveBeenCalledWith({
      start_date: expect.any(String), end_date: expect.any(String), shipping_address: 'Aviation Road, Delhi',
      items: [{ product_id: cx3.id, quantity: 1, without_deposit: true }], quote_revision: withoutRevision,
    }, expect.any(String));
    expect(await screen.findByText('Your rental order was submitted. Confirmation is pending.')).toBeInTheDocument();
  });

  it('blocks checkout when the server returns a deposit for the no-deposit choice', async () => {
    api.products.mockResolvedValue([{ ...pro, allows_no_deposit: true }]);
    api.quote.mockResolvedValue({ duration_days: 3, rental_amount: '447', security_deposit: '350', total_amount: '797', quote_revision: 'a'.repeat(64) });
    renderRentals();
    const select = await screen.findByRole('combobox', { name: 'Deposit option' });
    fireEvent.change(select, { target: { value: 'without' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The rental service could not verify pricing without a deposit.');
    expect(screen.getByRole('button', { name: 'Continue to Verification' })).toBeDisabled();
    expect(api.createOrder).not.toHaveBeenCalled();
  });

  it('keeps history visible when the catalog is empty', async () => {
    api.products.mockResolvedValue([]);
    api.myOrders.mockResolvedValue([{ ...pending, status: 'shipped' }]);
    renderRentals();
    expect(await screen.findByText('No equipment available right now')).toBeInTheDocument();
    const history = screen.getByRole('region', { name: 'Rental history' });
    expect(await within(history).findByText('REN-101')).toBeInTheDocument();
    expect(await within(history).findByText('Pro calculator × 1')).toBeInTheDocument();
  });

  it('loads, retries after an API failure, and refreshes to the updated backend status', async () => {
    api.order.mockRejectedValueOnce(new ApiError(503, 'Rental service unavailable')).mockResolvedValueOnce(pending).mockResolvedValueOnce({ ...pending, status: 'approved' });
    renderRentals('/rentals?order=rental-1');
    expect(screen.getByRole('status')).toHaveTextContent('Loading rental order');
    expect(await screen.findByRole('alert')).toHaveTextContent('Rental service unavailable');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByText('Your rental order was submitted. Confirmation is pending.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh order status' }));
    await waitFor(() => expect(screen.queryByText('Your rental order was submitted. Confirmation is pending.')).toBeNull());
    expect(screen.getAllByText('Approved').length).toBeGreaterThan(0);
    expect(screen.queryByText('Your rental order has been confirmed successfully!')).toBeNull();
  });
});
