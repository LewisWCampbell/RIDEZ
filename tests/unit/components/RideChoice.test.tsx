import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { RideChoice } from '@/components/RideChoice';

describe('RideChoice', () => {
  it('starts on Basic and shows START DRIVE enabled', () => {
    render(<RideChoice onStart={() => {}} />);
    expect(screen.getByText('BASIC')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start drive/i })).toBeEnabled();
  });

  it('advances to Rally on next-arrow click and shows UPGRADE', () => {
    render(<RideChoice onStart={() => {}} />);
    fireEvent.click(screen.getByLabelText('Next mode'));
    expect(screen.getByText('RALLY')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /upgrade/i })).toBeInTheDocument();
  });

  it('shows NOTIFY ME for Race', () => {
    render(<RideChoice onStart={() => {}} />);
    fireEvent.click(screen.getByLabelText('Next mode'));
    fireEvent.click(screen.getByLabelText('Next mode'));
    expect(screen.getByText('RACE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /notify me/i })).toBeInTheDocument();
  });

  it('fires onStart only when Basic is current and START is clicked', () => {
    const onStart = vi.fn();
    render(<RideChoice onStart={onStart} />);
    fireEvent.click(screen.getByRole('button', { name: /start drive/i }));
    expect(onStart).toHaveBeenCalledOnce();
  });
});
