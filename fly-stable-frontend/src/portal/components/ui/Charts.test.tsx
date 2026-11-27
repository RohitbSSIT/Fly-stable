import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PercentColumnChart, ScoreLineChart } from './Charts';

const scores = [
  { label: '#1', value: 55, detail: 'Air Navigation Mock Test 1' },
  { label: '#2', value: 80, detail: 'Meteorology Mock Test 1' },
];

describe('charts', () => {
  afterEach(cleanup);

  it('describes the line chart for screen readers and shows a tooltip on focus', () => {
    render(<ScoreLineChart points={scores} passMark={70} color="#f59e0b" title="Mock exam scores" />);
    expect(screen.getByRole('img', { name: 'Mock exam scores: #1 55%, #2 80%' })).toBeInTheDocument();
    expect(screen.getByText('Pass 70%')).toBeInTheDocument();

    fireEvent.focus(screen.getByLabelText('#1 Air Navigation Mock Test 1: 55%'));
    expect(screen.getByRole('status')).toHaveTextContent('55%#1 · Air Navigation Mock Test 1');
  });

  it('offers every value in a table view', () => {
    render(<PercentColumnChart points={[{ label: 'Air Regulations', value: 0 }, { label: 'Radio Telephony', value: 100 }]} color="#3b82f6" title="Accuracy" />);
    const rows = screen.getAllByRole('row').slice(1).map((row) => row.textContent);
    expect(rows).toEqual(['Air Regulations0%', 'Radio Telephony100%']);
    // A 0% subject draws no column but keeps its label and hit target.
    expect(document.querySelectorAll('svg path')).toHaveLength(1);
    fireEvent.focus(screen.getByLabelText('Air Regulations: 0%'));
    expect(screen.getByRole('status')).toHaveTextContent('0%Air Regulations');
  });
});
