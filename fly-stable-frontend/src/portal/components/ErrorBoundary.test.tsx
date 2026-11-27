import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ErrorBoundary } from './ErrorBoundary';
import '@testing-library/jest-dom/vitest';

// A mock component that throws an error during render
const BuggyComponent = ({ shouldThrow = false }: { shouldThrow?: boolean }) => {
  if (shouldThrow) {
    throw new Error('Explosion in tactical silo');
  }
  return <div>Operational Child Content</div>;
};

describe('ErrorBoundary Component', () => {
  let consoleSpy: any;

  beforeEach(() => {
    vi.restoreAllMocks();
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('renders children correctly when there are no exceptions', () => {
    render(
      <ErrorBoundary>
        <BuggyComponent shouldThrow={false} />
      </ErrorBoundary>
    );

    expect(screen.getByText('Operational Child Content')).toBeInTheDocument();
    expect(consoleSpy).not.toHaveBeenCalled();
  });

  it('catches render errors, logs to telemetry, and displays fallback UI', () => {
    render(
      <ErrorBoundary>
        <BuggyComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    // 1. Check fallback header
    expect(screen.getByText('System Exception.')).toBeInTheDocument();

    // 2. Check the caught error message
    expect(screen.getByText('Explosion in tactical silo')).toBeInTheDocument();

    // 3. Verify console logging happened
    expect(consoleSpy).toHaveBeenCalled();
  });
});
