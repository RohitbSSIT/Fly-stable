import { ApiError, rentalApi, type RentalOrder, type RentalProduct, type SessionScope } from '@/lib/api';

export const requiresDeposit = (product: RentalProduct) => product.deposit_required ?? Number(product.security_deposit) > 0;
export const unitDeposit = (product: RentalProduct) => requiresDeposit(product) ? product.deposit_amount ?? product.security_deposit : '0';
export const rentalOption = (product: RentalProduct) => requiresDeposit(product) ? 'With Deposit' : 'Without Deposit';

export function rentalEstimate(product: RentalProduct, days: number, quantity: number, withoutDeposit = false) {
  const rental = toPaise(product.price_per_day) * days * quantity;
  const deposit = withoutDeposit ? 0 : toPaise(unitDeposit(product)) * quantity;
  return { rental: rental / 100, deposit: deposit / 100, total: (rental + deposit) / 100 };
}

export function toPaise(amount: string) {
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole) * 100 + Math.sign(Number(amount)) * Number(fraction.padEnd(2, '0').slice(0, 2));
}

export const rentalDays = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1;

export const rentalDuration = (order: RentalOrder) =>
  order.duration_days ?? rentalDays(order.start_date, order.end_date);

export const isConfirmedRental = (order: RentalOrder) => ['confirmed', 'approved', 'shipped', 'returned'].includes(order.status);

export const rentalAmount = (order: RentalOrder) => order.rental_amount ?? order.total_amount;

export async function rentalProductDetails(
  orders: RentalOrder[],
  scope: SessionScope,
  known: RentalProduct[] = [],
  includeNamedItems = false,
) {
  const products = new Map(known.map((product) => [product.id, product]));
  const missing = [...new Set(orders.flatMap((order) => order.items
    .filter((item) => includeNamedItems || !item.product_name)
    .map((item) => item.product_id)))].filter((id) => !products.has(id));
  await Promise.all(missing.map(async (id) => {
    try {
      products.set(id, await rentalApi.product(id, scope));
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) throw error;
    }
  }));
  return products;
}

export async function rentalProductNames(orders: RentalOrder[], scope: SessionScope, known: RentalProduct[] = []) {
  const products = await rentalProductDetails(orders, scope, known);
  const names = new Map([...products].map(([id, product]) => [id, product.name]));
  return names;
}

export function rentalItems(order: RentalOrder, names: ReadonlyMap<string, string>) {
  return order.items.map((item) => `${item.product_name ?? names.get(item.product_id) ?? item.product_id} × ${item.quantity}`).join(', ');
}
