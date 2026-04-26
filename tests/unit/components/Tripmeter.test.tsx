import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { Tripmeter } from '@/components/Tripmeter';
import { useTripmeter } from '@/stores/tripmeterStore';

describe('Tripmeter', () => {
  beforeEach(() => {
    useTripmeter.getState().reset();
  });

  it('shows 0 initially in metric formatting', () => {
    render(<Tripmeter unitSystem="metric" />);
    expect(screen.getByText(/0 m/)).toBeInTheDocument();
  });

  it('updates when distance is added', () => {
    render(<Tripmeter unitSystem="metric" />);
    act(() => useTripmeter.getState().addMeters(150));
    expect(screen.getByText(/150 m/)).toBeInTheDocument();
  });

  it('switches to km when over 1km', () => {
    render(<Tripmeter unitSystem="metric" />);
    act(() => useTripmeter.getState().addMeters(2500));
    expect(screen.getByText(/2\.5 km/)).toBeInTheDocument();
  });

  it('reset returns to zero', () => {
    render(<Tripmeter unitSystem="metric" />);
    act(() => useTripmeter.getState().addMeters(2500));
    act(() => useTripmeter.getState().reset());
    expect(screen.getByText(/0 m/)).toBeInTheDocument();
  });
});
