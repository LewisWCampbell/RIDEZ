import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RideChoice } from '@/components/RideChoice';

describe('RideChoice', () => {
  it('shows the RIDEZ brand and a primary CTA', () => {
    render(<RideChoice onStart={() => {}} />);
    expect(screen.getByText('RIDEZ')).toBeInTheDocument();
    // jsdom default — matchMedia returns false → not installed → "PREVIEW IN BROWSER"
    expect(
      screen.getByRole('button', { name: /preview in browser|start drive/i }),
    ).toBeEnabled();
  });

  it('shows install instructions when not running as a PWA', () => {
    render(<RideChoice onStart={() => {}} />);
    // The install card carries an aria-label so we can grab it cleanly.
    expect(screen.getByLabelText('Install instructions')).toBeInTheDocument();
  });

  it('fires onStart("basic") when the CTA is clicked', () => {
    const onStart = vi.fn();
    render(<RideChoice onStart={onStart} />);
    fireEvent.click(
      screen.getByRole('button', { name: /preview in browser|start drive/i }),
    );
    expect(onStart).toHaveBeenCalledOnce();
    expect(onStart).toHaveBeenCalledWith('basic');
  });
});
