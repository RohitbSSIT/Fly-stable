import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import MentorshipPurposes from './MentorshipPurposes';
import { ApiError, type MentorshipPurpose } from '@/lib/api';

const cms = vi.hoisted(() => ({ purposes: vi.fn(), createPurpose: vi.fn(), updatePurpose: vi.fn() }));
vi.mock('@/lib/api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/api')>()), cmsApi: cms }));

const guidance: MentorshipPurpose = { id: 'p1', name: 'Career Guidance', description: 'Career planning.', price: '1500.00', is_active: true };

describe('MentorshipPurposes (admin)', () => {
  beforeEach(() => {
    Object.values(cms).forEach((fn) => fn.mockReset());
    cms.purposes.mockResolvedValue([guidance]);
  });

  it('adds a purpose with name, description and price', async () => {
    cms.createPurpose.mockResolvedValue({});
    render(<MentorshipPurposes />);
    const form = await screen.findByRole('form', { name: 'New purpose' });
    fireEvent.change(within(form).getByLabelText('Purpose name'), { target: { value: '  Interview Preparation ' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'Mock interviews.' } });
    fireEvent.change(within(form).getByLabelText('Price (₹)'), { target: { value: '1800' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add purpose' }));
    await waitFor(() =>
      expect(cms.createPurpose).toHaveBeenCalledWith({ name: 'Interview Preparation', description: 'Mock interviews.', price: '1800', is_active: true })
    );
    await waitFor(() => expect(cms.purposes).toHaveBeenCalledTimes(2));
  });

  it('refuses missing fields and prices that are not above zero', async () => {
    render(<MentorshipPurposes />);
    const form = await screen.findByRole('form', { name: 'New purpose' });
    fireEvent.click(within(form).getByRole('button', { name: 'Add purpose' }));
    expect(within(form).getByText('Enter the purpose name.')).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Purpose name'), { target: { value: 'X' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add purpose' }));
    expect(within(form).getByText('Enter a description.')).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'd' } });
    for (const price of ['0', '-10', '']) {
      fireEvent.change(within(form).getByLabelText('Price (₹)'), { target: { value: price } });
      fireEvent.click(within(form).getByRole('button', { name: 'Add purpose' }));
      expect(within(form).getByText('Enter a price above ₹0.')).toBeInTheDocument();
    }
    expect(cms.createPurpose).not.toHaveBeenCalled();
  });

  it('shows the server message for a duplicate name', async () => {
    cms.createPurpose.mockRejectedValue(new ApiError(409, 'A purpose with this name already exists.'));
    render(<MentorshipPurposes />);
    const form = await screen.findByRole('form', { name: 'New purpose' });
    fireEvent.change(within(form).getByLabelText('Purpose name'), { target: { value: 'career guidance' } });
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'd' } });
    fireEvent.change(within(form).getByLabelText('Price (₹)'), { target: { value: '10' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add purpose' }));
    expect(await within(form).findByText('A purpose with this name already exists.')).toBeInTheDocument();
  });

  it('edits the description and price, and switches a purpose off', async () => {
    cms.updatePurpose.mockResolvedValue({});
    render(<MentorshipPurposes />);
    const item = await screen.findByRole('listitem', { name: 'Career Guidance' });
    fireEvent.click(within(item).getByRole('button', { name: 'active' }));
    await waitFor(() => expect(cms.updatePurpose).toHaveBeenCalledWith('p1', { is_active: false }));

    fireEvent.click(within(item).getByRole('button', { name: 'edit' }));
    const form = within(item).getByRole('form', { name: 'Edit Career Guidance' });
    expect(within(form).getByLabelText('Price (₹)')).toHaveValue(1500);
    fireEvent.change(within(form).getByLabelText('Description'), { target: { value: 'Updated.' } });
    fireEvent.change(within(form).getByLabelText('Price (₹)'), { target: { value: '1750.50' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(cms.updatePurpose).toHaveBeenLastCalledWith('p1', { name: 'Career Guidance', description: 'Updated.', price: '1750.50', is_active: true })
    );
  });
});
