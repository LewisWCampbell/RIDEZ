import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PermissionGate } from '@/components/PermissionGate';

describe('PermissionGate', () => {
  it('shows the unlock CTA initially', () => {
    render(
      <PermissionGate onGranted={() => {}} requestPermission={async () => 'granted'}>
        <div>HUD</div>
      </PermissionGate>,
    );
    expect(screen.getByRole('button', { name: /enable sensors/i })).toBeInTheDocument();
  });

  it('renders children after permission granted', async () => {
    const onGranted = vi.fn();
    render(
      <PermissionGate onGranted={onGranted} requestPermission={async () => 'granted'}>
        <div>HUD</div>
      </PermissionGate>,
    );
    fireEvent.click(screen.getByRole('button', { name: /enable sensors/i }));
    await waitFor(() => expect(screen.getByText('HUD')).toBeInTheDocument());
    expect(onGranted).toHaveBeenCalledOnce();
  });

  it('shows fallback message when denied', async () => {
    render(
      <PermissionGate onGranted={() => {}} requestPermission={async () => 'denied'}>
        <div>HUD</div>
      </PermissionGate>,
    );
    fireEvent.click(screen.getByRole('button', { name: /enable sensors/i }));
    await waitFor(() => expect(screen.getByText(/sensor access denied/i)).toBeInTheDocument());
  });
});
