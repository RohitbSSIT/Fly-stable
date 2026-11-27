import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '@testing-library/jest-dom/vitest';
import { ApiError } from '@/lib/api';
import { PageError } from './PageState';

const show = (error: ApiError, onRetry = vi.fn()) => {
  render(<MemoryRouter><PageError error={error} onRetry={onRetry} /></MemoryRouter>);
  return onRetry;
};

describe('PageError retry (LOW-09)', () => {
  it('offers no retry for a record that does not exist', () => {
    show(new ApiError(404, 'Rental order not found.'));
    expect(screen.getByText('Rental order not found.')).toBeInTheDocument();
    expect(screen.getByText(/It may have been removed/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  });

  it('keeps the retry for temporary failures', () => {
    const onRetry = show(new ApiError(503, 'Service unavailable.'));
    fireEvent.click(screen.getByRole('button', { name: /Retry/ }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('asks an expired session to sign in again instead of retrying', () => {
    show(new ApiError(401, 'Your session has expired.'));
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', expect.stringContaining('/login'));
    expect(screen.queryByRole('button', { name: /Retry/ })).not.toBeInTheDocument();
  });
});
