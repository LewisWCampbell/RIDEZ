import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { PermissionGate } from '@/components/PermissionGate';

describe('PermissionGate', () => {
  it('shows the unlock CTA initially', () => {
    render(
      <PermissionGate
        onGranted={() => {}}
        requestPermissions={async () => ({ motion: 'granted', location: 'granted' })}
      >
        <div>HUD</div>
      </PermissionGate>,
    );
    expect(screen.getByRole('button', { name: /enable sensors/i })).toBeInTheDocument();
  });

  it('renders children after both permissions granted', async () => {
    const onGranted = vi.fn();
    render(
      <PermissionGate
        onGranted={onGranted}
        requestPermissions={async () => ({ motion: 'granted', location: 'granted' })}
      >
        <div>HUD</div>
      </PermissionGate>,
    );
    fireEvent.click(screen.getByRole('button', { name: /enable sensors/i }));
    await waitFor(() => expect(screen.getByText('HUD')).toBeInTheDocument());
    expect(onGranted).toHaveBeenCalledOnce();
  });

  it('shows targeted error when location denied', async () => {
    render(
      <PermissionGate
        onGranted={() => {}}
        requestPermissions={async () => ({ motion: 'granted', location: 'denied' })}
      >
        <div>HUD</div>
      </PermissionGate>,
    );
    fireEvent.click(screen.getByRole('button', { name: /enable sensors/i }));
    await waitFor(() => expect(screen.getByText('LOCATION')).toBeInTheDocument());
    expect(screen.getByText(/Permission denied/i)).toBeInTheDocument();
  });

  it('shows Continue without sensors when bypass is provided and denied', async () => {
    const onBypass = vi.fn();
    render(
      <PermissionGate
        onGranted={() => {}}
        onBypass={onBypass}
        requestPermissions={async () => ({ motion: 'denied', location: 'denied' })}
      >
        <div>HUD</div>
      </PermissionGate>,
    );
    fireEvent.click(screen.getByRole('button', { name: /enable sensors/i }));
    await waitFor(() => expect(screen.getByText(/continue without sensors/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/continue without sensors/i));
    expect(onBypass).toHaveBeenCalledOnce();
  });

  it('treats unsupported motion as ok', async () => {
    const onGranted = vi.fn();
    render(
      <PermissionGate
        onGranted={onGranted}
        requestPermissions={async () => ({ motion: 'unsupported', location: 'granted' })}
      >
        <div>HUD</div>
      </PermissionGate>,
    );
    fireEvent.click(screen.getByRole('button', { name: /enable sensors/i }));
    await waitFor(() => expect(screen.getByText('HUD')).toBeInTheDocument());
    expect(onGranted).toHaveBeenCalledOnce();
  });
});
